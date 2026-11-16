import { spawnSync } from "node:child_process";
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
  description: "A concise setup summary.",
  body: "Run the tool.",
  sourcePaths: null as string[] | null,
  sourceRevision: null as string | null,
  verifiedAt: null as Date | null,
  revision: 1,
  sections: [],
};
let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = "";
});

type FakePage = Omit<typeof page, "sections"> & {
  sections: Array<{
    id: string;
    pageId?: string;
    title: string;
    body: string;
    revision: number;
  }>;
};

function fakeWiki(current: FakePage = { ...page, sections: [] }) {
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
    createSection: async (data: {
      pageId: string;
      id: string;
      title: string;
      body: string;
    }) => {
      current = {
        ...current,
        sections: [...current.sections, { ...data, revision: 1 }],
      };
      return current.sections.at(-1);
    },
    updateSection: async (data: {
      id: string;
      title?: string;
      body?: string;
    }) => {
      current = {
        ...current,
        sections: current.sections.map((section) =>
          section.id === data.id
            ? { ...section, ...data, revision: section.revision + 1 }
            : section,
        ),
      };
      return current.sections.find((section) => section.id === data.id);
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
    const file = path.join(root, "tutorials", "getting-started.md");
    expect(await readFile(file, "utf8")).toContain(
      'description: "A concise setup summary."',
    );
    expect(await readFile(file, "utf8")).toContain("revision: 1\n");
    const original = await readFile(file, "utf8");
    await writeFile(
      file,
      original
        .replace("Run the tool.", "Use the tool.")
        .replace(
          'description: "A concise setup summary."',
          'description: "A revised setup summary."',
        ),
    );
    expect(
      await new WikiMarkdownSync(api as unknown as Wiki, root).import(),
    ).toEqual(["getting-started"]);
    expect((await api.queryPage())?.body).toBe("Use the tool.");
    expect((await api.queryPage())?.description).toBe(
      "A revised setup summary.",
    );
  });

  it("round-trips optional page provenance through frontmatter imports", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-provenance-"));
    const verifiedAt = new Date("2026-11-16T12:00:00.000Z");
    const { api } = fakeWiki({
      ...page,
      sourcePaths: ["src/wiki.ts"],
      sourceRevision: "a".repeat(40),
      verifiedAt,
    });
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    const [generated] = await sync.render();
    expect(generated?.content).toContain('sourcePaths: ["src/wiki.ts"]');
    expect(generated?.content).toContain(`sourceRevision: "${"a".repeat(40)}"`);
    expect(generated?.content).toContain(
      'verifiedAt: "2026-11-16T12:00:00.000Z"',
    );
    await sync.export();
    const file = path.join(root, "tutorials", "getting-started.md");
    const original = await readFile(file, "utf8");
    await writeFile(
      file,
      original.replace('"src/wiki.ts"', '"src/wiki.ts", "src/cli.ts"'),
    );
    expect(await sync.import()).toEqual(["getting-started"]);
    expect((await api.queryPage())?.sourcePaths).toEqual([
      "src/wiki.ts",
      "src/cli.ts",
    ]);
    expect((await api.queryPage())?.sourceRevision).toBe("a".repeat(40));
    expect((await api.queryPage())?.verifiedAt).toBe(verifiedAt.toISOString());
    const currentMarkdown = await readFile(file, "utf8");
    await writeFile(
      file,
      currentMarkdown.replace(
        /^sourcePaths:.*\nsourceRevision:.*\nverifiedAt:.*\n/m,
        "",
      ),
    );
    expect(await sync.import()).toEqual([]);
    expect((await api.queryPage())?.sourcePaths).toEqual([
      "src/wiki.ts",
      "src/cli.ts",
    ]);
  });
  it("renders frontmatter that Biome formats unchanged before export writes it", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const { api } = fakeWiki({
      ...page,
      title: 'Read "this": first',
    });
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    const [generated] = await sync.render();
    expect(generated).toBeDefined();
    if (!generated) throw new Error("Expected one rendered page");

    const formatted = spawnSync(
      "pnpm",
      [
        "exec",
        "biome",
        "format",
        `--stdin-file-path=${path.relative(process.cwd(), generated.file)}`,
      ],
      { input: generated.content, encoding: "utf8" },
    );
    expect(formatted.error).toBeUndefined();
    expect(formatted.status).toBe(0);
    expect(formatted.stdout).toBe(generated.content);
    await expect(readFile(generated.file, "utf8")).rejects.toThrow();

    await sync.export();
    expect(await readFile(generated.file, "utf8")).toBe(generated.content);
  });
  it("validates the whole rendered batch before writing any file", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-preflight-"));
    const { api } = fakeWiki();
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    const [formatted] = await sync.render();
    if (!formatted) throw new Error("Expected rendered Markdown");
    const firstFile = path.join(root, "tutorials", "first.md");
    const secondFile = path.join(root, "tutorials", "second.md");
    sync.render = async () => [
      { file: firstFile, content: formatted.content },
      {
        file: secondFile,
        content: formatted.content.replace("---\n\nid:", "---\nid:"),
      },
    ];

    await expect(sync.export()).rejects.toThrow(
      "Biome changes Source Wiki frontmatter",
    );
    await expect(readFile(firstFile, "utf8")).rejects.toThrow();
    await expect(readFile(secondFile, "utf8")).rejects.toThrow();
  });

  it("previews and imports legacy pages and sections inferred from their paths", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-legacy-"));
    const pageDirectory = path.join(root, "tutorials");
    const sectionDirectory = path.join(pageDirectory, "getting-started");
    await mkdir(sectionDirectory, { recursive: true });
    await writeFile(
      path.join(pageDirectory, "getting-started.md"),
      "# Getting started\n\nWalk through setup.\n",
    );
    await writeFile(
      path.join(sectionDirectory, "verify.md"),
      "Run pnpm test.\n",
    );

    const { api } = fakeWiki();
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    const preview = await sync.previewLegacyImport();
    expect(preview).toMatchObject([
      {
        id: "getting-started",
        quadrant: "tutorial",
        action: "update",
        proposed: {
          title: "Getting started",
          body: "Walk through setup.\n",
        },
        sections: [
          {
            id: "verify",
            action: "create",
            proposed: { title: "Verify", body: "Run pnpm test.\n" },
          },
        ],
      },
    ]);
    expect((await api.queryPage())?.body).toBe(page.body);
    expect((await api.queryPage())?.sections).toEqual([]);

    expect(await sync.importLegacy()).toEqual([
      "getting-started",
      "getting-started/verify",
    ]);
    expect((await api.queryPage())?.body).toBe("Walk through setup.\n");
    expect((await api.queryPage())?.sections).toMatchObject([
      { id: "verify", title: "Verify", body: "Run pnpm test.\n" },
    ]);
  });

  it("exports each wiki quadrant under its Diataxis documentation folder", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const pages = [
      { ...page, id: "tutorial-page", quadrant: "tutorial" as const },
      { ...page, id: "how-to-page", quadrant: "how_to" as const },
      { ...page, id: "reference-page", quadrant: "reference" as const },
      { ...page, id: "explanation-page", quadrant: "explanation" as const },
    ];
    const wiki = {
      searchPages: async () => pages,
      queryPage: async (id: string) => pages.find((item) => item.id === id),
    } as unknown as Wiki;

    await new WikiMarkdownSync(wiki, root).export();
    for (const [folder, id, quadrant] of [
      ["tutorials", "tutorial-page", "tutorial"],
      ["how-tos", "how-to-page", "how_to"],
      ["reference", "reference-page", "reference"],
      ["explanations", "explanation-page", "explanation"],
    ] as const) {
      const markdown = await readFile(
        path.join(root, folder, `${id}.md`),
        "utf8",
      );
      expect(markdown).toContain(`quadrant: ${quadrant}`);
    }
  });

  it("rolls back earlier mutations when a later write fails", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-sync-"));
    const { api } = fakeWiki();
    const sync = new WikiMarkdownSync(api as unknown as Wiki, root);
    await mkdir(path.join(root, "tutorials"), { recursive: true });
    await writeFile(
      path.join(root, "tutorials", "getting-started.md"),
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
    const directory = path.join(root, "tutorials");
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
    const directory = path.join(root, "tutorials");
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
