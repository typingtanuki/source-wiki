import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../src/client.js";
import { setupLocalDolt } from "../src/dolt.js";
import { Wiki } from "../src/wiki.js";

const projectDirectory = await mkdtemp(join(tmpdir(), "source-explainer-"));
const dataDirectory = join(projectDirectory, ".dolt");
let db: ReturnType<typeof createPrismaClient> | undefined;
let wiki: Wiki;
const pageId = `integration-${randomUUID()}`;

describe("embedded Dolt/Prisma integration", () => {
  beforeAll(async () => {
    await setupLocalDolt(projectDirectory);
    await setupLocalDolt(projectDirectory);
    db = createPrismaClient(dataDirectory);
    wiki = new Wiki(db);
  });

  afterAll(async () => {
    try {
      if (db) {
        await db.$transaction(async (tx) => {
          await tx.section.deleteMany({ where: { pageId } });
          await tx.edit.deleteMany({ where: { pageId } });
          await tx.page.deleteMany({ where: { id: pageId } });
        });
        await db.$disconnect();
      }
    } finally {
      await rm(projectDirectory, { recursive: true, force: true });
    }
  });

  it("sets up a database and persists atomic edits across helper restarts", async () => {
    const client = db;
    if (!client) throw new Error("integration database was not initialized");
    const rollbackId = `${pageId}-rollback`;
    await expect(
      client.$transaction(async (tx) => {
        await tx.page.create({
          data: {
            id: rollbackId,
            title: "Must roll back",
            quadrant: "reference",
            body: "temporary",
          },
        });
        throw new Error("force rollback");
      }),
    ).rejects.toThrow("force rollback");
    expect(
      await client.page.findUnique({ where: { id: rollbackId } }),
    ).toBeNull();

    await wiki.createPage({
      id: pageId,
      title: "Integration test",
      quadrant: "reference",
      body: "Initial",
      actor: "test",
    });
    await wiki.createSection({
      pageId,
      id: "setup",
      title: "Setup",
      body: "First",
      actor: "test",
    });
    await wiki.updateSection({
      pageId,
      id: "setup",
      expectedRevision: 1,
      body: "Second",
      actor: "test",
    });
    const result = await wiki.queryPage(pageId);
    expect(result?.sections[0]).toMatchObject({
      id: "setup",
      revision: 2,
      body: "Second",
    });
    const history = await wiki.history(pageId);
    expect(history.map(({ operation, target }) => [operation, target])).toEqual(
      [
        ["create", "page"],
        ["create", "section"],
        ["update", "section"],
      ],
    );

    await db?.$disconnect();
    db = createPrismaClient(dataDirectory);
    wiki = new Wiki(db);
    expect(await wiki.queryPage(pageId)).toMatchObject({
      title: "Integration test",
      revision: 3,
    });
  });
});
