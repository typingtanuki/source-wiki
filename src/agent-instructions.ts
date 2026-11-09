import { randomUUID } from "node:crypto";
import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const startMarker = "<!-- BEGIN SOURCE-WIKI MANAGED INSTRUCTIONS -->";
const endMarker = "<!-- END SOURCE-WIKI MANAGED INSTRUCTIONS -->";
const managedBlock = [
  startMarker,
  "## Source Wiki",
  "",
  "Run `source-wiki init [technology ...]` to initialize the local database and replace its technology-hint list stored in Dolt; rerun it with the desired complete list, or with no names to clear the list. `typescript` and `java` enable their matching prime hints. Then run `source-wiki prime` before answering project questions. Use `source-wiki list` and `source-wiki read` to inspect pages. Manage page and section content only through `source-wiki add`, `update-page`, `delete`, `create-section`, `update-section`, and `delete-section`; read first and pass the current revision. Include a short description when creating or updating a page; ask for one if needed.",
  "",
  "Run `source-wiki generate` to render all Source Wiki pages under `docs/` (Diataxis folders: `tutorials/`, `how-tos/`, `reference/`, `explanations/`). Never directly create, edit, rename, or delete generated Markdown files or frontmatter. `source-wiki update [docs-directory]` imports Markdown with Source Wiki metadata. For metadata-free legacy documents, preview with `source-wiki update --legacy --dry-run [docs-directory]`, then apply with `source-wiki update --legacy [docs-directory]` only when the migration is explicitly requested. Update is never the normal authoring workflow.",
  endMarker,
].join("\n");

export async function updateAgentInstructions(projectRoot: string) {
  const root = resolve(projectRoot);
  const candidates = [join(root, "AGENTS.md"), join(root, "agents.md")];
  const existing: Array<{ path: string; dev: number; ino: number }> = [];
  for (const candidate of candidates) {
    try {
      const stats = await lstat(candidate);
      if (
        !existing.some(
          (entry) =>
            stats.ino !== 0 &&
            entry.ino !== 0 &&
            stats.dev === entry.dev &&
            stats.ino === entry.ino,
        )
      )
        existing.push({ path: candidate, dev: stats.dev, ino: stats.ino });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  if (existing.length > 1)
    throw new Error(
      "Both AGENTS.md and agents.md exist; choose one before running source-wiki init",
    );

  const instructionsPath = existing[0]?.path ?? join(root, "AGENTS.md");
  let contents = "";
  if (existing.length) {
    const stats = await lstat(instructionsPath);
    if (stats.isSymbolicLink() || !stats.isFile())
      throw new Error(
        `Refusing to modify non-file instructions at ${instructionsPath}`,
      );
    contents = await readFile(instructionsPath, "utf8");
  }

  const start = contents.indexOf(startMarker);
  const end = contents.indexOf(endMarker);
  if (start !== -1 || end !== -1) {
    if (start === -1 || end < start)
      throw new Error(
        `Source Wiki instruction markers are incomplete in ${instructionsPath}`,
      );
    if (
      contents.indexOf(startMarker, start + startMarker.length) !== -1 ||
      contents.indexOf(endMarker, end + endMarker.length) !== -1
    )
      throw new Error(
        `Multiple Source Wiki instruction sections found in ${instructionsPath}`,
      );
    const previous = contents.slice(start, end + endMarker.length);
    if (previous !== managedBlock)
      await replaceFile(
        instructionsPath,
        contents.replace(previous, managedBlock),
      );
    return instructionsPath;
  }

  const separator =
    contents && !contents.endsWith("\n") ? "\n\n" : contents ? "\n" : "";
  await writeFile(
    instructionsPath,
    `${contents}${separator}${managedBlock}\n`,
    {
      encoding: "utf8",
      flag: existing.length ? "w" : "wx",
    },
  );
  return instructionsPath;
}

async function replaceFile(filePath: string, contents: string) {
  const temporaryPath = join(dirname(filePath), `.${randomUUID()}.tmp`);
  try {
    await writeFile(temporaryPath, contents, { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, filePath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
