import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix, relative, resolve, sep } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../src/client.js";
import { setupLocalDolt } from "../src/dolt.js";
import {
  getProjectTechnologies,
  replaceProjectTechnologies,
} from "../src/project-technologies.js";
import { WikiMarkdownSync } from "../src/sync.js";
import { Wiki } from "../src/wiki.js";

const projectDirectory = await mkdtemp(join(tmpdir(), "source-explainer-"));
const dataDirectory = join(projectDirectory, ".dolt");
let db: ReturnType<typeof createPrismaClient> | undefined;
let wiki: Wiki;
const pageId = `integration-${randomUUID()}`;

async function markdownFiles(root: string) {
  const files = new Map<string, string>();
  async function visit(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && entry.name.endsWith(".md"))
        files.set(
          relative(root, file).split(sep).join("/"),
          await readFile(file, "utf8"),
        );
    }
  }
  await visit(root);
  return files;
}

function expectLocalMarkdownLinksResolve(files: Map<string, string>) {
  for (const [file, markdown] of files) {
    for (const match of markdown.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      const target = match[1]?.split(/\s+/)[0]?.replace(/^<|>$/g, "");
      if (!target || /^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(target)) continue;
      const path = decodeURIComponent(target.split(/[?#]/, 1)[0] ?? "");
      if (!path) continue;
      const linkedFile = posix.normalize(posix.join(posix.dirname(file), path));
      expect(files.has(linkedFile), `${file}: ${target}`).toBe(true);
    }
  }
}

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

  it("imports and round-trips tracked documentation in a fresh database", async () => {
    const client = db;
    if (!client) throw new Error("integration database was not initialized");
    const trackedRoot = resolve(process.cwd(), "docs");
    const trackedFiles = await markdownFiles(trackedRoot);
    expectLocalMarkdownLinksResolve(trackedFiles);

    const sync = new WikiMarkdownSync(wiki, trackedRoot);
    expect(await sync.import()).toHaveLength(trackedFiles.size);
    expect(await wiki.queryPage("first-steps")).not.toBeNull();

    const exportRoot = join(projectDirectory, "docs-export");
    await new WikiMarkdownSync(wiki, exportRoot).export();
    const exportedFiles = await markdownFiles(exportRoot);
    expect([...exportedFiles.keys()].sort()).toEqual(
      [...trackedFiles.keys()].sort(),
    );
    for (const [file, markdown] of trackedFiles) {
      expect(
        exportedFiles
          .get(file)
          ?.replace(/^revision: \d+$/m, "revision: <local>"),
      ).toBe(markdown.replace(/^revision: \d+$/m, "revision: <local>"));
    }
  });
  it("persists and replaces repository technologies in Dolt", async () => {
    const client = db;
    if (!client) throw new Error("integration database was not initialized");

    await replaceProjectTechnologies(client, [
      " TypeScript ",
      "java",
      "TYPESCRIPT",
    ]);
    expect(await getProjectTechnologies(client)).toEqual([
      "java",
      "typescript",
    ]);

    await replaceProjectTechnologies(client, ["java"]);
    expect(await getProjectTechnologies(client)).toEqual(["java"]);

    await replaceProjectTechnologies(client, []);
    expect(await getProjectTechnologies(client)).toEqual([]);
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
    await wiki.updatePage({
      id: pageId,
      expectedRevision: 3,
      description: "Updated integration fixture summary.",
      sourcePaths: ["src/wiki.ts", "prisma/schema.prisma"],
      sourceRevision: "a".repeat(40),
      verifiedAt: "2026-11-16T12:00:00.000Z",
    });
    const result = await wiki.queryPage(pageId);
    expect(result).toMatchObject({
      description: "Updated integration fixture summary.",
      revision: 4,
      sections: [
        {
          id: "setup",
          revision: 2,
          body: "Second",
        },
      ],
    });
    expect(result?.sourcePaths).toEqual([
      "src/wiki.ts",
      "prisma/schema.prisma",
    ]);
    expect(result?.sourceRevision).toBe("a".repeat(40));
    expect(result?.verifiedAt).toEqual(new Date("2026-11-16T12:00:00.000Z"));
    const history = await wiki.history(pageId);
    expect(history.map(({ operation, target }) => [operation, target])).toEqual(
      [
        ["create", "page"],
        ["create", "section"],
        ["update", "section"],
        ["update", "page"],
      ],
    );
    expect(history[0]?.description).toBeNull();
    expect(history[3]?.description).toBe(
      "Updated integration fixture summary.",
    );
    expect(history[3]?.sourcePaths).toEqual([
      "src/wiki.ts",
      "prisma/schema.prisma",
    ]);
    expect(history[3]?.verifiedAt).toEqual(
      new Date("2026-11-16T12:00:00.000Z"),
    );
    await client.$executeRaw`UPDATE Edit SET createdAt = ${new Date("2026-01-01T00:00:00.000Z")} WHERE pageId = ${pageId}`;
    const tiedHistory = await wiki.history(pageId);
    expect(tiedHistory.map(({ id }) => id)).toEqual(
      tiedHistory.map(({ id }) => id).sort(),
    );

    await db?.$disconnect();
    db = createPrismaClient(dataDirectory);
    wiki = new Wiki(db);
    expect(await wiki.queryPage(pageId)).toMatchObject({
      title: "Integration test",
      description: "Updated integration fixture summary.",
      revision: 4,
      sourcePaths: ["src/wiki.ts", "prisma/schema.prisma"],
      sourceRevision: "a".repeat(40),
      verifiedAt: new Date("2026-11-16T12:00:00.000Z"),
    });
  });
});
