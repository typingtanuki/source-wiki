import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../src/client.js";
import { Wiki } from "../src/wiki.js";

const url = process.env.DATABASE_URL;
describe.skipIf(!url)("Dolt/Prisma integration", () => {
  let db: ReturnType<typeof createPrismaClient>;
  let wiki: Wiki;
  beforeAll(() => {
    db = createPrismaClient(url);
    wiki = new Wiki(db);
  });
  const pageId = `integration-${randomUUID()}`;

  afterAll(async () => {
    await db.$transaction(async (tx) => {
      await tx.section.deleteMany({ where: { pageId } });
      await tx.edit.deleteMany({ where: { pageId } });
      await tx.page.deleteMany({ where: { id: pageId } });
    });
    await db.$disconnect();
  });

  it("persists pages, section edits, and an ordered audit history", async () => {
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
  });
});
