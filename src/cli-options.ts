const usage = `Usage: source-wiki <command> [options]

Commands:
  init [technology ...]
  prime [--json]
  review
  audit [project-directory]
  list [search text]
  read <page-id>
  add '<page-json>'
  delete <page-id>
  generate [output-directory]
  update [--legacy] [--dry-run] [docs-directory]
  update-page '<page-json>'
  create-section '<section-json>'
  update-section '<section-json>'
  delete-section <page-id> <section-id> <expected-revision>
  history <page-id>

Use 'source-wiki help <command>' for command-specific help.`;

const commands: Record<string, string> = {
  init: `Usage: source-wiki init [technology ...]
Initialize the current project's local wiki database, update managed agent instructions, and replace the Dolt technology hints with this list. No technologies clears the configured hints.`,
  setup: `Usage: source-wiki setup
Legacy alias for initializing and migrating the local wiki database.`,
  prime: `Usage: source-wiki prime [--json]
Migrate the initialized local database if needed, then print each active page's quadrant, name, and optional short description with authoring guidance. Page and section bodies are omitted.`,
  review: `Usage: source-wiki review
List pages whose recorded source files changed since their verification commit. A review listing is not evidence that the page is incorrect.`,
  audit: `Usage: source-wiki audit [project-directory]
Audit documentation without modifying files or accessing the database; print a JSON report. Defaults to the current directory.`,
  list: `Usage: source-wiki list [search-text]
List active pages; an optional term searches page IDs, titles, and bodies.`,
  read: `Usage: source-wiki read <page-id>
Print an active page and its sections.`,
  get: `Usage: source-wiki get <page-id>
Alias for read.`,
  add: `Usage: source-wiki add '<page-json>'
Create a page. JSON fields: id, title, quadrant, body, and optional description.`,
  "create-page": `Usage: source-wiki create-page '<page-json>'
Alias for add. JSON fields: id, title, quadrant, body, and optional description.`,
  delete: `Usage: source-wiki delete <page-id>
Soft-delete an active page using its current revision.`,
  "delete-page": `Usage: source-wiki delete-page '<page-json>'
Soft-delete a page using JSON fields id and expectedRevision.`,
  "update-page": `Usage: source-wiki update-page '<page-json>'
Update a page using JSON fields id, expectedRevision, and at least one changed field; description is optional.`,
  generate: `Usage: source-wiki generate [output-directory]
Render active wiki pages and sections as Markdown; defaults to ./docs.`,
  update: `Usage: source-wiki update [--legacy] [--dry-run] [docs-directory]
Import Markdown then regenerate the projection. Without --legacy, files require Source Wiki frontmatter.
--legacy infers page/section IDs from filenames and titles from H1 headings (or filenames).
--dry-run previews legacy changes without writing to the database or filesystem; it requires --legacy.`,
  "create-section": `Usage: source-wiki create-section '<section-json>'
Create a section. JSON fields: pageId, id, title, body.`,
  "update-section": `Usage: source-wiki update-section '<section-json>'
Update a section using JSON fields pageId, id, expectedRevision, and at least one changed field.`,
  "delete-section": `Usage: source-wiki delete-section <page-id> <section-id> <expected-revision>
Soft-delete a section using its current revision.`,
  history: `Usage: source-wiki history <page-id>
List the edit history for a page.`,
};

const allowedFlags: Record<string, ReadonlySet<string>> = {
  prime: new Set(["--json"]),
  update: new Set(["--legacy", "--dry-run"]),
};

export function getHelpText(command?: string) {
  if (command === undefined) return usage;
  const help = commands[command];
  if (!help) throw new Error(`Unknown command: ${command}\n\n${usage}`);
  return help;
}

export function validateFlags(command: string, args: string[]) {
  const allowed = allowedFlags[command] ?? new Set<string>();
  for (const arg of args) {
    if (!arg.startsWith("-") || arg === "--help" || arg === "-h") continue;
    if (!allowed.has(arg))
      throw new Error(`Unknown flag for ${command}: ${arg}`);
  }
}

export function parseAuditArgs(args: string[]) {
  if (args.length > 1)
    throw new Error("audit accepts at most one project directory");
  return { directory: args[0] };
}

export function parseUpdateArgs(args: string[]) {
  const legacy = args.includes("--legacy");
  const dryRun = args.includes("--dry-run");
  if (dryRun && !legacy)
    throw new Error("--dry-run is available only with update --legacy");
  const directories = args.filter(
    (arg) => arg !== "--legacy" && arg !== "--dry-run",
  );
  if (directories.length > 1)
    throw new Error("update accepts at most one documentation directory");
  return { legacy, dryRun, directory: directories[0] };
}
