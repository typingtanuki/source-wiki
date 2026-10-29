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

const headerSchema = z.object({
  id: z.string().min(1).max(191),
  title: z.string().min(1).max(255),
  revision: z.coerce.number().int().positive(),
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
  header: { id: string; title: string; revision: number; quadrant?: Quadrant },
  body: string,
): string {
  const trailingNewlines = body.match(/\n*$/)?.[0].length ?? 0;
  const lines = [
    "---",
    `id: ${JSON.stringify(header.id)}`,
    `title: ${JSON.stringify(header.title)}`,
    `revision: ${header.revision}`,
    `trailingNewlines: ${trailingNewlines}`,
  ];
  if (header.quadrant) lines.push(`quadrant: ${header.quadrant}`);
  return `${lines.join("\n")}\n---\n\n# ${header.title}\n\n${body.replace(/\n+$/, "")}\n`;
}

function parse(content: string) {
  const match = /^---\n([\s\S]*?)\n---\n(?:\n)?([\s\S]*)$/.exec(content);
  if (!match?.[1] || match[2] === undefined)
    throw new Error("Invalid wiki Markdown frontmatter");
  const values: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (!pair?.[1] || pair[2] === undefined || pair[1] in values)
      throw new Error("Invalid or duplicate wiki frontmatter field");
    values[pair[1]] = pair[2];
  }
  const header = headerSchema.parse({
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

export class WikiMarkdownSync {
  constructor(
    private readonly wiki: Wiki,
    private readonly root: string,
  ) {}

  async export() {
    const pages = await this.wiki.searchPages();
    for (const page of pages) {
      const withSections = await this.wiki.queryPage(page.id);
      if (!withSections) continue;
      const directory = path.join(
        this.root,
        quadrantDirectories[page.quadrant],
        page.id,
      );
      await atomicWrite(
        path.join(
          this.root,
          quadrantDirectories[page.quadrant],
          `${page.id}.md`,
        ),
        serialize(
          {
            id: page.id,
            title: page.title,
            revision: page.revision,
            quadrant: page.quadrant,
          },
          page.body,
        ),
      );
      for (const section of withSections.sections) {
        await atomicWrite(
          path.join(directory, `${section.id}.md`),
          serialize(
            {
              id: section.id,
              title: section.title,
              revision: section.revision,
            },
            section.body,
          ),
        );
      }
    }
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
        const pageChanged =
          page &&
          (page.title !== data.title ||
            page.quadrant !== quadrant ||
            page.body !== data.body);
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
        if (!page) {
          if ((await wiki.history(data.id)).length)
            throw new WikiNotFoundError(data.id);
          await wiki.createPage({
            id: data.id,
            title: data.title,
            quadrant,
            body: data.body,
            message: `Imported from ${file}`,
          });
          changed.push(data.id);
        } else if (page.revision !== data.revision) {
          if (
            page.title !== data.title ||
            page.quadrant !== quadrant ||
            page.body !== data.body
          )
            throw new WikiConflictError(data.id);
        } else if (
          page.title !== data.title ||
          page.quadrant !== quadrant ||
          page.body !== data.body
        ) {
          await wiki.updatePage({
            id: page.id,
            expectedRevision: page.revision,
            title: data.title,
            quadrant,
            body: data.body,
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
