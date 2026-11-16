import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export type AuditFinding = { code: string; path: string; message: string };

const requiredDirectories = [
  "docs/tutorials",
  "docs/how-tos",
  "docs/reference",
  "docs/explanations",
  "docs/investigations",
];
const requiredFiles = [
  "README.md",
  "docs/ROADMAP.md",
  "docs/RELEASE_NOTES.md",
  "docs/reference/dependencies.md",
  "docs/reference/configuration.md",
  "docs/reference/data-models.md",
  "docs/reference/cli.md",
  "docs/reference/repository-map.md",
  "docs/reference/adr.md",
  "docs/explanations/feature-list.md",
];
const readmeTargets = [
  "docs/tutorials",
  "docs/how-tos",
  "docs/reference",
  "docs/explanations",
  "docs/investigations",
  "docs/ROADMAP.md",
  "docs/RELEASE_NOTES.md",
  "docs/reference/adr.md",
  "docs/explanations/feature-list.md",
];

async function exists(
  file: string,
  kind?: "file" | "directory",
): Promise<boolean> {
  try {
    const info = await stat(file);
    return kind === "file"
      ? info.isFile()
      : kind === "directory"
        ? info.isDirectory()
        : true;
  } catch (error) {
    if (
      ["ENOENT", "ENOTDIR"].includes(
        (error as NodeJS.ErrnoException).code ?? "",
      )
    )
      return false;
    throw error;
  }
}

async function markdownFiles(directory: string): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (
      ["ENOENT", "ENOTDIR"].includes(
        (error as NodeJS.ErrnoException).code ?? "",
      )
    )
      return [];
    throw error;
  }
  const files: string[] = [];
  for (const entry of entries.sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  )) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await markdownFiles(name)));
    else if (entry.isFile() && /\.md$/i.test(entry.name)) files.push(name);
  }
  return files;
}

// Ignore fenced and inline code so example links and headings are not treated as content.
function prose(markdown: string): string {
  let fence: { character: string; length: number } | undefined;
  return markdown
    .split(/\r?\n/)
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (!fence)
          fence = { character: marker.charAt(0), length: marker.length };
        else if (
          marker[0] === fence.character &&
          marker.length >= fence.length &&
          /^ {0,3}(?:`+|~+)\s*$/.test(line)
        )
          fence = undefined;
        return "";
      }
      if (fence || /^(?: {4}|\t)/.test(line)) return "";
      return line.replace(/(`+)(.*?)\1/g, "");
    })
    .join("\n");
}

function links(markdown: string): string[] {
  const text = prose(markdown);
  const references = new Map<string, string>();
  const normalize = (label: string) =>
    label.trim().replace(/\s+/g, " ").toLowerCase();
  for (const match of text.matchAll(
    /^ {0,3}\[([^\]]+)\]:\s*(?:<([^>]+)>|(\S+))/gm,
  )) {
    const label = match[1];
    const target = match[2] ?? match[3];
    if (label && target && !references.has(normalize(label)))
      references.set(normalize(label), target);
  }
  const result: string[] = [];
  const pattern = /!?\[([^\]\n]*)\](?:\(|\[([^\]\n]*)\])/g;
  for (const match of text.matchAll(pattern)) {
    if (match[0].endsWith("(")) {
      let cursor = (match.index ?? 0) + match[0].length;
      while (/\s/.test(text[cursor] ?? "") && cursor < text.length) cursor++;
      let target = "";
      if (text[cursor] === "<") {
        const end = text.indexOf(">", cursor + 1);
        if (end < 0 || text.slice(cursor, end).includes("\n")) continue;
        target = text.slice(cursor + 1, end);
        cursor = end + 1;
      } else {
        let depth = 0;
        while (cursor < text.length) {
          const char = text.charAt(cursor);
          if (char === "\\" && cursor + 1 < text.length) {
            target += text[cursor + 1];
            cursor += 2;
            continue;
          }
          if (char === "(") depth++;
          if (char === ")") {
            if (depth === 0) break;
            depth--;
          }
          if (/\s/.test(char)) break;
          target += char;
          cursor++;
        }
      }
      if (/^\s*(?:["'][^\n]*["']\s*)?\)/.test(text.slice(cursor)) && target)
        result.push(target);
    } else {
      const target = references.get(normalize(match[2] || match[1] || ""));
      if (target) result.push(target);
    }
  }
  return result;
}

function localTarget(target: string, source: string): string | undefined {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/|#|\?)/i.test(target)) return undefined;
  const pathname = target.split(/[?#]/, 1)[0];
  if (!pathname) return undefined;
  try {
    return path.resolve(path.dirname(source), decodeURIComponent(pathname));
  } catch {
    return path.resolve(path.dirname(source), pathname);
  }
}

function frontmatter(
  content: string,
): { header: string; body: string } | undefined {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  return match
    ? { header: match[1] ?? "", body: content.slice(match[0].length) }
    : undefined;
}

export async function auditDocumentation(
  projectRoot: string,
): Promise<{ findings: AuditFinding[]; review: string[] }> {
  const root = path.resolve(projectRoot);
  const findings: AuditFinding[] = [];
  const add = (code: string, file: string, message: string) =>
    findings.push({ code, path: file, message });
  for (const directory of requiredDirectories) {
    if (!(await exists(path.join(root, directory), "directory")))
      add(
        "missing-directory",
        directory,
        "Required documentation directory is missing.",
      );
  }
  for (const file of requiredFiles) {
    if (!(await exists(path.join(root, file), "file")))
      add(
        "missing-file",
        file,
        "Required documentation deliverable is missing.",
      );
  }
  const readme = path.join(root, "README.md");
  const files = await markdownFiles(path.join(root, "docs"));
  if (await exists(readme, "file")) files.push(readme);
  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join("/");
    const content = await readFile(file, "utf8");
    const metadata = frontmatter(content);
    const body = metadata?.body ?? content;
    const destinations = links(body);
    for (const destination of destinations) {
      const target = localTarget(destination, file);
      if (target && !(await exists(target)))
        add(
          "broken-link",
          relative,
          `Relative link target does not exist: ${destination}`,
        );
    }
    if (file === readme) {
      const targets = new Set(
        destinations
          .map((destination) => localTarget(destination, file))
          .filter(Boolean),
      );
      for (const target of readmeTargets) {
        if (!targets.has(path.join(root, target)))
          add(
            "missing-readme-link",
            relative,
            `README must link to ${target}.`,
          );
      }
    }
    const isWikiPage =
      metadata &&
      /^quadrant:\s*(?:tutorial|how_to|reference|explanation)\s*$/m.test(
        metadata.header,
      );
    if (isWikiPage) {
      const description = /^description:\s*(.*)$/m
        .exec(metadata.header)?.[1]
        ?.trim();
      let value: unknown = description;
      if (description?.startsWith('"')) {
        try {
          value = JSON.parse(description);
        } catch {
          value = undefined;
        }
      }
      if (
        typeof value !== "string" ||
        !value.trim() ||
        value === "null" ||
        value === "''"
      ) {
        add(
          "missing-description",
          relative,
          "Source Wiki page has no non-empty description.",
        );
      }
    }
    // Source Wiki sections have metadata but no quadrant; they are not standalone pages.
    if (
      relative.startsWith("docs/explanations/") &&
      (!metadata || isWikiPage)
    ) {
      const headings = [
        ...prose(body).matchAll(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/gm),
      ];
      const firstSection = headings.find(
        (heading) => (heading[1]?.length ?? 0) > 1,
      );
      if (
        firstSection?.[1] !== "##" ||
        firstSection[2]?.trim() !== "Overview"
      ) {
        add(
          "missing-overview",
          relative,
          "Explanation page must start its sections with ## Overview.",
        );
      }
    }
  }
  findings.sort((a, b) =>
    a.path < b.path
      ? -1
      : a.path > b.path
        ? 1
        : a.code < b.code
          ? -1
          : a.code > b.code
            ? 1
            : a.message < b.message
              ? -1
              : a.message > b.message
                ? 1
                : 0,
  );
  return {
    findings,
    review: [
      "Does the project expose an API or define an API schema? If so, review docs/reference/api.md and api-schema.md as applicable.",
      "Does the project have a CLI or shell scripts? If so, review CLI and scripts references and task-specific how-tos.",
      "Does the project have a database, build, CI/CD workflows, source code, or commit history? If so, review the corresponding database-schema, build-and-test, ci-cd, source-structure-and-conventions, and commit-conventions deliverables.",
      "Is architecture documented? If so, review the project-specific C4 system-context diagram and its evidence.",
      "Do the required pages, README links, roadmap task links, release ordering, feature explanations, how-tos, and descriptions accurately and completely cover the project? Review their content and applicability against project evidence.",
    ],
  };
}
