import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import {
  createPageSchema,
  createSectionSchema,
  quadrantSchema,
  type Wiki,
  WikiConflictError,
  WikiNotFoundError,
} from "./wiki.js";

const biomeExecutable = createRequire(import.meta.url).resolve(
  "@biomejs/biome/bin/biome",
);

const headerSchema = z.object({
  id: z.string().min(1).max(191),
  title: z.string().min(1).max(255),
  revision: z.coerce.number().int().positive(),
  description: z.string().trim().min(1).max(500).nullable().optional(),
  sourcePaths: z.array(z.string()).max(100).optional(),
  sourceRevision: z
    .string()
    .regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i)
    .optional(),
  verifiedAt: z.string().datetime().optional(),
});
const quadrants = ["tutorial", "how_to", "reference", "explanation"] as const;
type Quadrant = (typeof quadrants)[number];

const quadrantDirectories: Record<Quadrant, string> = {
  tutorial: "tutorials",
  how_to: "how-tos",
  reference: "reference",
  explanation: "explanations",
};

function serialize(
  header: {
    id: string;
    title: string;
    revision: number;
    quadrant?: Quadrant;
    description?: string | null;
    sourcePaths?: string[] | null;
    sourceRevision?: string | null;
    verifiedAt?: Date | null;
  },
  body: string,
): string {
  const trailingNewlines = body.match(/\n*$/)?.[0].length ?? 0;
  const lines = [
    "---",
    "",
    `id: ${JSON.stringify(header.id)}`,
    `title: ${JSON.stringify(header.title)}`,
    `revision: ${header.revision}`,
    `trailingNewlines: ${trailingNewlines}`,
  ];
  if (header.description)
    lines.push(`description: ${JSON.stringify(header.description)}`);
  if (header.sourcePaths !== null && header.sourcePaths !== undefined)
    lines.push(`sourcePaths: ${JSON.stringify(header.sourcePaths)}`);
  if (header.sourceRevision)
    lines.push(`sourceRevision: ${JSON.stringify(header.sourceRevision)}`);
  if (header.verifiedAt)
    lines.push(
      `verifiedAt: ${JSON.stringify(header.verifiedAt.toISOString())}`,
    );
  if (header.quadrant) lines.push(`quadrant: ${header.quadrant}`);
  return `${lines.join("\n")}\n---\n\n# ${header.title}\n\n${body.replace(/\n+$/, "")}\n`;
}

function parse(content: string) {
  const match = /^---\n([\s\S]*?)\n---\n(?:\n)?([\s\S]*)$/.exec(content);
  if (!match?.[1] || match[2] === undefined)
    throw new Error("Invalid wiki Markdown frontmatter");
  const values: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    if (!line) continue;
    const pair = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (!pair?.[1] || pair[2] === undefined || pair[1] in values)
      throw new Error("Invalid or duplicate wiki frontmatter field");
    values[pair[1]] = pair[2];
  }
  const header = headerSchema.parse({
    ...(values.description !== undefined
      ? { description: JSON.parse(values.description) }
      : {}),
    ...(values.sourcePaths !== undefined
      ? { sourcePaths: JSON.parse(values.sourcePaths) }
      : {}),
    ...(values.sourceRevision !== undefined
      ? { sourceRevision: JSON.parse(values.sourceRevision) }
      : {}),
    ...(values.verifiedAt !== undefined
      ? { verifiedAt: JSON.parse(values.verifiedAt) }
      : {}),
    id: JSON.parse(values.id ?? "null"),
    title: JSON.parse(values.title ?? "null"),
    revision: values.revision,
  });
  const quadrant =
    values.quadrant === undefined
      ? undefined
      : quadrantSchema.parse(values.quadrant);
  const trailingNewlines = z.coerce
    .number()
    .int()
    .min(0)
    .parse(values.trailingNewlines ?? 0);
  const heading = /^# (.*)\n(?:\n)?/.exec(match[2]);
  if (heading && heading[1] !== header.title)
    throw new Error("Markdown heading does not match frontmatter title");
  const rawBody = heading ? match[2].slice(heading[0].length) : match[2];
  const body = rawBody.replace(/\n$/, "") + "\n".repeat(trailingNewlines);
  return { ...header, ...(quadrant ? { quadrant } : {}), body };
}
function pageProvenanceChanged(
  page: {
    sourcePaths: string[] | null;
    sourceRevision: string | null;
    verifiedAt: Date | null;
  },
  data: {
    sourcePaths?: string[] | null | undefined;
    sourceRevision?: string | null | undefined;
    verifiedAt?: string | null | undefined;
  },
) {
  return (
    data.sourcePaths !== undefined &&
    (JSON.stringify(page.sourcePaths) !== JSON.stringify(data.sourcePaths) ||
      page.sourceRevision !== data.sourceRevision ||
      (page.verifiedAt?.toISOString() ?? null) !== data.verifiedAt)
  );
}

async function atomicWrite(file: string, content: string) {
  const directory = path.dirname(file);
  await mkdir(directory, { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content, { flag: "wx" });
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

type LegacySection = {
  file: string;
  data: z.infer<typeof createSectionSchema>;
};
type LegacyPage = {
  file: string;
  data: z.infer<typeof createPageSchema>;
  sections: LegacySection[];
};

function titleFromId(id: string) {
  return id
    .split(/[-_.]+/u)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
}

function parseLegacyMarkdown(content: string, file: string, id: string) {
  if (/^(?:\uFEFF)?---\r?\n/u.test(content))
    throw new Error(
      `Legacy import does not accept frontmatter; remove or migrate it first: ${file}`,
    );
  const heading =
    /^(?:\uFEFF)?(?:[ \t]*\r?\n)*#\s+([^\r\n]+)\r?\n(?:\r?\n)?/u.exec(content);
  return {
    title: heading?.[1]?.trim() || titleFromId(id),
    body: heading ? content.slice(heading[0].length) : content,
  };
}
function validateWithBiome(files: Array<{ file: string; content: string }>) {
  for (const { file, content } of files) {
    const result = spawnSync(
      process.execPath,
      [
        biomeExecutable,
        "format",
        `--stdin-file-path=${path.join(process.cwd(), `.source-wiki-${randomUUID()}.md`)}`,
      ],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        input: content,
        maxBuffer: 5_000_000,
      },
    );
    if (result.error)
      throw new Error(
        `Could not run Biome for generated Markdown ${file}: ${result.error.message}`,
        { cause: result.error },
      );
    if (result.status !== 0)
      throw new Error(
        `Biome rejected generated Markdown ${file}: ${result.stderr.trim()}`,
      );
    const originalFrontmatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/u.exec(
      content,
    )?.[0];
    const formattedFrontmatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/u.exec(
      result.stdout,
    )?.[0];
    if (originalFrontmatter !== formattedFrontmatter)
      throw new Error(`Biome changes Source Wiki frontmatter in ${file}`);
  }
}

export class WikiMarkdownSync {
  constructor(
    private readonly wiki: Wiki,
    private readonly root: string,
  ) {}

  async render() {
    const files: Array<{ file: string; content: string }> = [];
    const pages = await this.wiki.searchPages();
    for (const page of pages) {
      const withSections = await this.wiki.queryPage(page.id);
      if (!withSections) continue;
      const category = quadrantDirectories[page.quadrant];
      files.push({
        file: path.join(this.root, category, `${page.id}.md`),
        content: serialize(
          {
            id: page.id,
            title: page.title,
            revision: page.revision,
            quadrant: page.quadrant,
            description: page.description,
            sourcePaths: page.sourcePaths,
            sourceRevision: page.sourceRevision,
            verifiedAt: page.verifiedAt,
          },
          page.body,
        ),
      });
      for (const section of withSections.sections) {
        files.push({
          file: path.join(this.root, category, page.id, `${section.id}.md`),
          content: serialize(
            {
              id: section.id,
              title: section.title,
              revision: section.revision,
            },
            section.body,
          ),
        });
      }
    }
    return files;
  }

  async export() {
    const files = await this.render();
    validateWithBiome(files);
    for (const { file, content } of files) await atomicWrite(file, content);
  }

  private async readLegacyPages(): Promise<LegacyPage[]> {
    const pages: LegacyPage[] = [];
    const ids = new Set<string>();
    for (const quadrant of quadrants) {
      const directory = path.join(this.root, quadrantDirectories[quadrant]);
      let entries: Dirent[];
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
        const file = path.join(directory, entry.name);
        const id = path.basename(entry.name, ".md");
        if (ids.has(id)) throw new Error(`Duplicate legacy page ID: ${id}`);
        const source = parseLegacyMarkdown(
          await readFile(file, "utf8"),
          file,
          id,
        );
        const data = createPageSchema.parse({
          id,
          title: source.title,
          quadrant,
          body: source.body,
        });
        const sections: LegacySection[] = [];
        const sectionsDirectory = path.join(directory, id);
        let sectionEntries: Dirent[];
        try {
          sectionEntries = await readdir(sectionsDirectory, {
            withFileTypes: true,
          });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT")
            sectionEntries = [];
          else throw error;
        }
        sectionEntries.sort((a, b) => a.name.localeCompare(b.name));
        for (const sectionEntry of sectionEntries) {
          if (!sectionEntry.isFile() || !sectionEntry.name.endsWith(".md"))
            continue;
          const sectionFile = path.join(sectionsDirectory, sectionEntry.name);
          const sectionId = path.basename(sectionEntry.name, ".md");
          const sectionSource = parseLegacyMarkdown(
            await readFile(sectionFile, "utf8"),
            sectionFile,
            sectionId,
          );
          sections.push({
            file: sectionFile,
            data: createSectionSchema.parse({
              pageId: id,
              id: sectionId,
              title: sectionSource.title,
              body: sectionSource.body,
            }),
          });
        }
        ids.add(id);
        pages.push({ file, data, sections });
      }
    }
    return pages;
  }

  async previewLegacyImport() {
    const pages = await this.readLegacyPages();
    const preview = [];
    for (const { file, data, sections } of pages) {
      const current = await this.wiki.queryPage(data.id);
      if (!current && (await this.wiki.history(data.id)).length)
        throw new WikiNotFoundError(data.id);
      const pageChanged =
        !current ||
        current.title !== data.title ||
        current.quadrant !== data.quadrant ||
        current.body !== data.body;
      const sectionPreview = [];
      for (const { file: sectionFile, data: sectionData } of sections) {
        const currentSection = current?.sections.find(
          (section) => section.id === sectionData.id,
        );
        if (
          current &&
          !currentSection &&
          (await this.wiki.history(data.id)).some(
            (edit) =>
              edit.target === "section" && edit.targetId === sectionData.id,
          )
        )
          throw new WikiNotFoundError(`${data.id}/${sectionData.id}`);
        sectionPreview.push({
          file: path.relative(this.root, sectionFile),
          id: sectionData.id,
          action: !currentSection
            ? "create"
            : currentSection.title !== sectionData.title ||
                currentSection.body !== sectionData.body
              ? "update"
              : "unchanged",
          current: currentSection
            ? { title: currentSection.title, body: currentSection.body }
            : null,
          proposed: { title: sectionData.title, body: sectionData.body },
        });
      }
      preview.push({
        file: path.relative(this.root, file),
        id: data.id,
        quadrant: data.quadrant,
        action: !current ? "create" : pageChanged ? "update" : "unchanged",
        current: current
          ? {
              title: current.title,
              quadrant: current.quadrant,
              body: current.body,
            }
          : null,
        proposed: {
          title: data.title,
          quadrant: data.quadrant,
          body: data.body,
        },
        sections: sectionPreview,
      });
    }
    return preview;
  }

  async importLegacy() {
    const pages = await this.readLegacyPages();
    return this.wiki.transaction(async (wiki) => {
      for (const { data, sections } of pages) {
        const current = await wiki.queryPage(data.id);
        if (!current && (await wiki.history(data.id)).length)
          throw new WikiNotFoundError(data.id);
        for (const { data: sectionData } of sections) {
          if (
            current &&
            !current.sections.some(
              (section) => section.id === sectionData.id,
            ) &&
            (await wiki.history(data.id)).some(
              (edit) =>
                edit.target === "section" && edit.targetId === sectionData.id,
            )
          )
            throw new WikiNotFoundError(`${data.id}/${sectionData.id}`);
        }
      }

      const changed: string[] = [];
      for (const { file, data, sections } of pages) {
        let current = await wiki.queryPage(data.id);
        if (!current) {
          await wiki.createPage({
            ...data,
            message: `Legacy import from ${file}`,
          });
          changed.push(data.id);
          current = await wiki.queryPage(data.id);
        } else if (
          current.title !== data.title ||
          current.quadrant !== data.quadrant ||
          current.body !== data.body
        ) {
          await wiki.updatePage({
            id: data.id,
            expectedRevision: current.revision,
            title: data.title,
            quadrant: data.quadrant,
            body: data.body,
            message: `Legacy import from ${file}`,
          });
          changed.push(data.id);
          current = await wiki.queryPage(data.id);
        }
        if (!current) throw new WikiNotFoundError(data.id);
        for (const { file: sectionFile, data: sectionData } of sections) {
          const currentSection = current.sections.find(
            (section) => section.id === sectionData.id,
          );
          if (!currentSection) {
            await wiki.createSection({
              ...sectionData,
              message: `Legacy import from ${sectionFile}`,
            });
            changed.push(`${data.id}/${sectionData.id}`);
          } else if (
            currentSection.title !== sectionData.title ||
            currentSection.body !== sectionData.body
          ) {
            await wiki.updateSection({
              pageId: data.id,
              id: sectionData.id,
              expectedRevision: currentSection.revision,
              title: sectionData.title,
              body: sectionData.body,
              message: `Legacy import from ${sectionFile}`,
            });
            changed.push(`${data.id}/${sectionData.id}`);
          }
          current = await wiki.queryPage(data.id);
          if (!current) throw new WikiNotFoundError(data.id);
        }
      }
      return changed;
    });
  }

  async import() {
    const pages: Array<{
      quadrant: Quadrant;
      file: string;
      data: z.infer<typeof createPageSchema> & { revision: number };
      sections: Array<{
        file: string;
        data: z.infer<typeof createSectionSchema> & { revision: number };
      }>;
    }> = [];
    for (const quadrant of quadrants) {
      const directory = path.join(this.root, quadrantDirectories[quadrant]);
      let entries: Dirent[];
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
        const file = path.join(directory, entry.name);
        const pageData = parse(await readFile(file, "utf8"));
        if (
          pageData.quadrant !== quadrant ||
          entry.name !== `${pageData.id}.md`
        )
          throw new Error(`Markdown path does not match metadata: ${file}`);
        const data = {
          ...createPageSchema.parse({ ...pageData, quadrant }),
          title: pageData.title,
          revision: pageData.revision,
        };
        const sectionsPath = path.join(directory, data.id);
        let sectionEntries: Dirent[];
        try {
          sectionEntries = await readdir(sectionsPath, { withFileTypes: true });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT")
            sectionEntries = [];
          else throw error;
        }
        sectionEntries.sort((a, b) => a.name.localeCompare(b.name));
        const sections = [];
        for (const sectionEntry of sectionEntries) {
          if (!sectionEntry.isFile() || !sectionEntry.name.endsWith(".md"))
            continue;
          const sectionFile = path.join(sectionsPath, sectionEntry.name);
          const sectionData = parse(await readFile(sectionFile, "utf8"));
          if (sectionEntry.name !== `${sectionData.id}.md`)
            throw new Error(
              `Section path does not match metadata: ${sectionFile}`,
            );
          sections.push({
            file: sectionFile,
            data: {
              ...createSectionSchema.parse({
                pageId: data.id,
                id: sectionData.id,
                title: sectionData.title,
                body: sectionData.body,
              }),
              title: sectionData.title,
              revision: sectionData.revision,
            },
          });
        }
        pages.push({ quadrant, file, data, sections });
      }
    }

    return this.wiki.transaction(async (wiki) => {
      for (const { quadrant, data, sections } of pages) {
        const page = await wiki.queryPage(data.id);
        const descriptionChanged =
          page &&
          data.description !== undefined &&
          page.description !== data.description;
        const provenanceChanged = page && pageProvenanceChanged(page, data);
        const pageChanged =
          page &&
          (page.title !== data.title ||
            page.quadrant !== quadrant ||
            page.body !== data.body ||
            descriptionChanged ||
            provenanceChanged);
        if (page && page.revision !== data.revision && pageChanged)
          throw new WikiConflictError(data.id);
        const missingSections = sections.filter(
          ({ data: sectionData }) =>
            !page?.sections.some((section) => section.id === sectionData.id),
        );
        const history =
          !page || missingSections.length ? await wiki.history(data.id) : [];
        if (!page && history.length) throw new WikiNotFoundError(data.id);
        for (const { data: sectionData } of sections) {
          const current = page?.sections.find(
            (section) => section.id === sectionData.id,
          );
          const sectionChanged =
            current &&
            (current.title !== sectionData.title ||
              current.body !== sectionData.body);
          if (
            current &&
            current.revision !== sectionData.revision &&
            sectionChanged
          )
            throw new WikiConflictError(`${data.id}/${sectionData.id}`);
          if (
            !current &&
            history.some(
              (edit) =>
                edit.target === "section" && edit.targetId === sectionData.id,
            )
          )
            throw new WikiNotFoundError(`${data.id}/${sectionData.id}`);
        }
      }

      const changed: string[] = [];
      for (const { quadrant, file, data, sections } of pages) {
        const page = await wiki.queryPage(data.id);
        const descriptionChanged =
          page &&
          data.description !== undefined &&
          page.description !== data.description;
        const provenanceChanged = page && pageProvenanceChanged(page, data);
        if (!page) {
          if ((await wiki.history(data.id)).length)
            throw new WikiNotFoundError(data.id);
          await wiki.createPage({
            id: data.id,
            title: data.title,
            quadrant,
            body: data.body,
            ...(data.description !== undefined
              ? { description: data.description }
              : {}),
            ...(data.sourcePaths !== undefined
              ? {
                  sourcePaths: data.sourcePaths,
                  sourceRevision: data.sourceRevision,
                  verifiedAt: data.verifiedAt,
                }
              : {}),
            message: `Imported from ${file}`,
          });
          changed.push(data.id);
        } else if (page.revision !== data.revision) {
          if (
            page.title !== data.title ||
            page.quadrant !== quadrant ||
            page.body !== data.body ||
            descriptionChanged ||
            provenanceChanged
          )
            throw new WikiConflictError(data.id);
        } else if (
          page.title !== data.title ||
          page.quadrant !== quadrant ||
          page.body !== data.body ||
          descriptionChanged ||
          provenanceChanged
        ) {
          await wiki.updatePage({
            id: page.id,
            expectedRevision: page.revision,
            title: data.title,
            quadrant,
            body: data.body,
            ...(data.description !== undefined
              ? { description: data.description }
              : {}),
            ...(data.sourcePaths !== undefined
              ? {
                  sourcePaths: data.sourcePaths,
                  sourceRevision: data.sourceRevision,
                  verifiedAt: data.verifiedAt,
                }
              : {}),
            message: `Imported from ${file}`,
          });
          changed.push(page.id);
        }
        for (const { file: sectionFile, data: sectionData } of sections) {
          const currentPage = await wiki.queryPage(data.id);
          if (!currentPage) throw new WikiNotFoundError(data.id);
          const current = currentPage.sections.find(
            (section) => section.id === sectionData.id,
          );
          if (!current) {
            await wiki.createSection({
              pageId: data.id,
              id: sectionData.id,
              title: sectionData.title,
              body: sectionData.body,
              message: `Imported from ${sectionFile}`,
            });
            changed.push(`${data.id}/${sectionData.id}`);
          } else if (current.revision !== sectionData.revision) {
            if (
              current.title !== sectionData.title ||
              current.body !== sectionData.body
            )
              throw new WikiConflictError(`${data.id}/${sectionData.id}`);
          } else if (
            current.title !== sectionData.title ||
            current.body !== sectionData.body
          ) {
            await wiki.updateSection({
              pageId: data.id,
              id: current.id,
              expectedRevision: current.revision,
              title: sectionData.title,
              body: sectionData.body,
              message: `Imported from ${sectionFile}`,
            });
            changed.push(`${data.id}/${sectionData.id}`);
          }
        }
      }
      return changed;
    });
  }
}
