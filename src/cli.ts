#!/usr/bin/env node
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { updateAgentInstructions } from "./agent-instructions.js";
import { createPrismaClient } from "./client.js";
import { setupLocalDolt } from "./dolt.js";
import {
  buildPrimeReport,
  renderPrimeJson,
  renderPrimeMarkdown,
} from "./prime.js";
import { WikiMarkdownSync } from "./sync.js";
import { Wiki, WikiNotFoundError } from "./wiki.js";

const usage = `Usage: source-wiki <command>

Commands:
  init [project-directory]
  prime [--json]
  list [search text]
  read <page-id>
  add '<page-json>'
  delete <page-id>
  generate [output-directory]
  update [docs-directory]
  update-page '<page-json>'
  create-section '<section-json>'
  update-section '<section-json>'
  delete-section '<page-id>' '<section-id>' <expected-revision>

Use 'source-wiki help' to show this list. Wiki page additions use the same JSON fields as create-page.`;

const parseJson = (value: string | undefined) => {
  if (!value) throw new Error("Expected a JSON argument");
  return JSON.parse(value) as unknown;
};
function requiredArg(value: string | undefined, usageMessage: string) {
  if (value === undefined) throw new Error(usageMessage);
  return value;
}

function localDataDirectory(projectRoot: string) {
  return resolve(projectRoot, process.env.DOLT_DATA_DIR ?? ".dolt");
}
async function requireInitializedDatabase() {
  try {
    await access(localDataDirectory(process.cwd()));
  } catch {
    throw new Error(
      "Local wiki database not found; run `source-wiki init` first",
    );
  }
}

async function main(args: string[]) {
  const [command, ...rest] = args;
  if (
    !command ||
    command === "help" ||
    command === "--help" ||
    command === "-h"
  ) {
    process.stdout.write(`${usage}\n`);
    return;
  }

  if (command === "init") {
    if (rest.length > 1)
      throw new Error("init accepts at most one project directory");
    const projectRoot = resolve(process.cwd(), rest[0] ?? ".");
    await setupLocalDolt(projectRoot);
    const instructionsPath = await updateAgentInstructions(projectRoot);
    process.stdout.write(
      `Initialized local wiki at ${localDataDirectory(projectRoot)}; updated ${instructionsPath}\n`,
    );
    return;
  }

  if (command === "setup") {
    await setupLocalDolt();
    return;
  }

  if (command === "prime") {
    if (rest.length > 1 || (rest.length === 1 && rest[0] !== "--json"))
      throw new Error("prime accepts only the optional --json flag");
    await requireInitializedDatabase();
    const db = createPrismaClient();
    try {
      const report = await buildPrimeReport(new Wiki(db));
      const output =
        rest[0] === "--json"
          ? renderPrimeJson(report)
          : renderPrimeMarkdown(report);
      process.stdout.write(`${output}\n`);
    } finally {
      await db.$disconnect();
    }
    return;
  }

  if (command === "generate") {
    if (rest.length > 1)
      throw new Error("generate accepts at most one output directory");
    const outputDirectory = resolve(process.cwd(), rest[0] ?? "docs");
    await requireInitializedDatabase();
    const db = createPrismaClient();
    try {
      const wiki = new Wiki(db);
      const pages = await wiki.searchPages();
      await new WikiMarkdownSync(wiki, outputDirectory).export();
      process.stdout.write(
        `Generated Markdown for ${pages.length} page(s) in ${outputDirectory}\n`,
      );
    } finally {
      await db.$disconnect();
    }
    return;
  }

  if (command === "update") {
    if (rest.length > 1)
      throw new Error("update accepts at most one documentation directory");
    const requestedDirectory = resolve(process.cwd(), rest[0] ?? "docs");
    let markdownRoot = requestedDirectory;
    try {
      await access(resolve(requestedDirectory, "docs"));
      markdownRoot = resolve(requestedDirectory, "docs");
    } catch {}
    await setupLocalDolt();
    const db = createPrismaClient();
    try {
      const sync = new WikiMarkdownSync(new Wiki(db), markdownRoot);
      const changed = await sync.import();
      await sync.export();
      process.stdout.write(
        `Imported ${changed.length} changed item(s) from ${markdownRoot}\n`,
      );
    } finally {
      await db.$disconnect();
    }
    return;
  }

  const db = createPrismaClient();
  try {
    const wiki = new Wiki(db);
    let result: unknown;
    switch (command) {
      case "list":
        if (rest.length > 1)
          throw new Error("list accepts at most one search term");
        result = await wiki.searchPages(rest[0]);
        break;
      case "read":
      case "get":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki read <page-id>");
        result = await wiki.queryPage(
          requiredArg(rest[0], "Usage: source-wiki read <page-id>"),
        );
        break;
      case "add":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki add '<page-json>'");
        result = await wiki.createPage(parseJson(rest[0]));
        break;
      case "create-page":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki create-page '<page-json>'");
        result = await wiki.createPage(parseJson(rest[0]));
        break;
      case "delete": {
        const id = requiredArg(rest[0], "Usage: source-wiki delete <page-id>");
        const page = await wiki.queryPage(id);
        if (!page) throw new WikiNotFoundError(id);
        result = await wiki.deletePage({
          id: page.id,
          expectedRevision: page.revision,
        });
        break;
      }
      case "delete-page":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki delete-page '<page-json>'");
        result = await wiki.deletePage(parseJson(rest[0]));
        break;
      case "update-page":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki update-page '<page-json>'");
        result = await wiki.updatePage(parseJson(rest[0]));
        break;
      case "history":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki history <page-id>");
        result = await wiki.history(
          requiredArg(rest[0], "Usage: source-wiki history <page-id>"),
        );
        break;
      case "create-section":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki create-section '<section-json>'");
        result = await wiki.createSection(parseJson(rest[0]));
        break;
      case "update-section":
        if (rest.length !== 1)
          throw new Error("Usage: source-wiki update-section '<section-json>'");
        result = await wiki.updateSection(parseJson(rest[0]));
        break;
      case "delete-section":
        if (rest.length !== 3)
          throw new Error(
            "Usage: source-wiki delete-section <page-id> <section-id> <expected-revision>",
          );
        result = await wiki.deleteSection({
          pageId: rest[0],
          id: rest[1],
          expectedRevision: Number(rest[2]),
        });
        break;
      default:
        throw new Error(`Unknown command: ${command}\n\n${usage}`);
    }
    if (result !== undefined)
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    await db.$disconnect();
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
