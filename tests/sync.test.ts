import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WikiMarkdownSync } from "../src/sync.js";
import { type Wiki, WikiConflictError } from "../src/wiki.js";

const page = {
  id: "getting-started",
  title: "Getting started",
  quadrant: "tutorial" as const,
  body: "Run the tool.",
  revision: 1,
  sections: [],
};
let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = "";
});

function fakeWiki(current = { ...page }) {
  const api = {
    searchPages: async () => [current],
    queryPage: async () => current,
    history: async () => [],
    createPage: async (data: typeof page) => {
      current = { ...data, revision: 1, sections: [] };
      return current;
    },
    updatePage: async (data: Partial<typeof page>) => {
      current = { ...current, ...data, revision: current.revision + 1 };
      return current;
    },
    transaction: async (callback: (wiki: Wiki) => Promise<unknown>) => {
      const before = { ...current, sections: [...current.sections] };
      try {
        return await callback(api as unknown as Wiki);
      } catch (error) {
        current = before;
        throw error;
      }
    },
  };
  return { api, sync: new WikiMarkdownSync(api as unknown as Wiki, "") };
}

describe("Markdown sync", () => {
  it("exports stable frontmatter and imports edits with optimistic revisions", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const { api } = fakeWiki();
    const exporter = new WikiMarkdownSync(api as unknown as Wiki, root);
    await exporter.export();
    const file = path.join(root, "tutorial", "getting-started.md");
    expect(await readFile(file, "utf8")).toContain("revision: 1\n");
    await writeFile(
      file,
      (await readFile(file, "utf8")).replace("Run the tool.", "Use the tool."),
    );
    expect(
      await new WikiMarkdownSync(api as unknown as Wiki, root).import(),
    ).toEqual(["getting-started"]);
    expect((await api.queryPage())?.body).toBe("Use the tool.");
  });

  it("rolls back earlier mutations when a later write fails", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const { api } = fakeWiki();
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    await mkdir(path.join(root, "tutorial"), { recursive: true });
    await writeFile(
      path.join(root, "tutorial", "getting-started.md"),
      '---\nid: "getting-started"\ntitle: "Getting started"\nrevision: 1\nquadrant: tutorial\n---\n\nImported change.',
    );
    const updatePage = api.updatePage;
    api.updatePage = async (data) => {
      await updatePage(data);
      throw new Error("write failed");
    };

    await expect(sync.import()).rejects.toThrow("write failed");
    expect((await api.queryPage())?.body).toBe(page.body);
  });

  it("preflights later conflicts before applying earlier file updates", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const currentPages = new Map([
      ["a-first", { ...page, id: "a-first" }],
      ["z-stale", { ...page, id: "z-stale", revision: 2, body: "Database" }],
    ]);
    const updates: string[] = [];
    const api = {
      queryPage: async (id: string) => currentPages.get(id) ?? null,
      history: async () => [],
      updatePage: async (data: { id: string }) => updates.push(data.id),
      transaction: async (callback: (wiki: Wiki) => Promise<unknown>) =>
        callback(api as unknown as Wiki),
    };
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    const directory = path.join(root, "tutorial");
    await import("node:fs/promises").then(({ mkdir }) =>
      mkdir(directory, { recursive: true }),
    );
    await writeFile(
      path.join(directory, "a-first.md"),
      '---\nid: "a-first"\ntitle: "Getting started"\nrevision: 1\nquadrant: tutorial\n---\n\nChanged.',
    );
    await writeFile(
      path.join(directory, "z-stale.md"),
      '---\nid: "z-stale"\ntitle: "Getting started"\nrevision: 1\nquadrant: tutorial\n---\n\nLocal edit.',
    );

    await expect(sync.import()).rejects.toBeInstanceOf(WikiConflictError);
    expect(updates).toEqual([]);
    expect(currentPages.get("a-first")?.body).toBe(page.body);
  });

  it("rejects stale files rather than overwriting newer database edits", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const current = { ...page, revision: 2, body: "New database text." };
    const { api } = fakeWiki(current);
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    const directory = path.join(root, "tutorial");
    await import("node:fs/promises").then(({ mkdir }) =>
      mkdir(directory, { recursive: true }),
    );
    await writeFile(
      path.join(directory, "getting-started.md"),
      '---\nid: "getting-started"\ntitle: "Getting started"\nrevision: 1\nquadrant: tutorial\n---\n\nLocal edit.',
    );
    await expect(sync.import()).rejects.toBeInstanceOf(WikiConflictError);
  });
});
