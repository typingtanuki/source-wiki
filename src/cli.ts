#!/usr/bin/env node
import { createPrismaClient } from "./client.js";
import { setupLocalDolt, startDoltServer } from "./dolt.js";
import { WikiMarkdownSync } from "./sync.js";
import { Wiki } from "./wiki.js";

const [command, ...args] = process.argv.slice(2);
const parseJson = (value: string | undefined) => {
  if (!value) throw new Error("Expected a JSON argument");
  return JSON.parse(value) as unknown;
};

async function main() {
  if (!command)
    throw new Error(
      "Usage: wiki <setup|server start|list|get|history|create-page|update-page|delete-page|create-section|update-section|delete-section|sync> ...",
    );
  if (command === "setup") {
    await setupLocalDolt();
    return;
  }
  if (command === "server") {
    if (args[0] !== "start") throw new Error("Usage: wiki server start");
    await startDoltServer();
    return;
  }
  const db = createPrismaClient();
  try {
    const wiki = new Wiki(db);
    let result: unknown;
    switch (command) {
      case "list":
        result = await wiki.searchPages(args[0]);
        break;
      case "get":
        if (!args[0]) throw new Error("Usage: wiki get <page-id>");
        result = await wiki.queryPage(args[0]);
        break;
      case "history":
        if (!args[0]) throw new Error("Usage: wiki history <page-id>");
        result = await wiki.history(args[0]);
        break;
      case "create-page":
        result = await wiki.createPage(parseJson(args[0]));
        break;
      case "update-page":
        result = await wiki.updatePage(parseJson(args[0]));
        break;
      case "delete-page":
        result = await wiki.deletePage(parseJson(args[0]));
        break;
      case "create-section":
        result = await wiki.createSection(parseJson(args[0]));
        break;
      case "update-section":
        result = await wiki.updateSection(parseJson(args[0]));
        break;
      case "delete-section":
        result = await wiki.deleteSection(parseJson(args[0]));
        break;
      case "sync": {
        const [direction, root] = args;
        if ((direction !== "export" && direction !== "import") || !root)
          throw new Error("Usage: wiki sync <export|import> <directory>");
        const sync = new WikiMarkdownSync(wiki, root);
        result =
          direction === "export" ? await sync.export() : await sync.import();
        break;
      }
      default:
        throw new Error(`Unknown command: ${command}`);
    }
    if (result !== undefined)
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
