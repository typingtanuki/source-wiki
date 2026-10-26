# Using the project wiki

## Setup

The wiki keeps its TypeScript and Prisma API while running Dolt's Go engine in a local helper process. It does not start a Dolt SQL server and does not use `DATABASE_URL`.

Building requires Node.js 24, pnpm, Go 1.26.5+, pkg-config, and ICU development headers/libraries. For Ubuntu/Debian:

```sh
sudo apt-get install libicu-dev pkg-config
```

On macOS, install ICU and pkg-config with Homebrew and ensure `pkg-config` can find ICU (set `PKG_CONFIG_PATH` to the Homebrew ICU `lib/pkgconfig` directory if needed). The runtime machine must also have compatible ICU shared libraries. Builds are native to the current host; build the package on each target platform.

```sh
pnpm install
pnpm build
pnpm wiki setup
pnpm wiki sync import ./wiki
```

`pnpm build` compiles the embedded helper for the build host and generates the Prisma client. `pnpm wiki setup` creates `.dolt/` if needed and applies versioned SQL migrations. Since `.dolt/` is ignored, a clean checkout needs the explicit import to seed its database from tracked Markdown. The import creates current content and new local edit history; it does not restore another database's history. For an existing database, imports use normal revision-conflict rules and do not overwrite divergent content. Before editing Markdown, export the local database projection to refresh revision frontmatter. The project database stays in `.dolt/`; set `DOLT_DATA_DIR` to change its location. The migration scripts are generated from `prisma/schema.prisma` with `prisma migrate diff`; add a new versioned migration when the schema changes. `pnpm db:migrate` reruns setup and applies any unapplied migration files. The helper tracks applied migrations in `_WikiMigration`.

The built helper uses the Dolt embedded driver and the MySQL-compatible Prisma provider over a private stdin/stdout pipe. It disables Dolt telemetry. Use one Prisma client per data directory at a time; do not concurrently open the same data directory from multiple processes. Existing Dolt server data under `.dolt/` is retained; stop the old SQL server before running the embedded helper for the first time. Local setup recognizes the existing wiki tables and baselines the initial migration instead of recreating them.

## Agent API

The TypeScript package exports `Wiki`, `createPrismaClient`, `WikiMarkdownSync`, input schemas, and typed conflict/not-found errors from `src/index.ts` (built package entry at `dist/src/index.js`). `createPrismaClient()` uses `.dolt/` in the current working directory by default; pass a data directory or set `DOLT_DATA_DIR` to override it. Instantiate `Wiki` with a Prisma client. Public mutation arguments are validated with Zod. Always pass `expectedRevision` to updates/deletes; a stale value raises `WikiConflictError`, while an absent or soft-deleted item raises `WikiNotFoundError`.

Quadrants use `tutorial`, `how_to`, `reference`, or `explanation`. Page and section IDs are stable path-safe identifiers (letters/digits followed by letters, digits, `.`, `_`, or `-`). Content and section bodies are Markdown. Section edits increment the containing page revision as well as the section revision. Each successful create/update/delete is committed together with an immutable history record. Deletes are soft deletes; query/list omit deleted content, while `history(pageId)` retains its edits. Actor and message metadata are optional.

Example:

```ts
import { createPrismaClient, Wiki } from "source-explainer";

const db = createPrismaClient();
try {
  const wiki = new Wiki(db);
  const page = await wiki.createPage({
    id: "database-setup",
    title: "Database setup",
    quadrant: "how_to",
    body: "Build the package, then run `pnpm wiki setup`.",
    actor: "agent",
    message: "Document initial setup",
  });
  const updated = await wiki.updatePage({
    id: page.id,
    expectedRevision: page.revision,
    body: "Run `pnpm wiki setup` to initialize embedded Dolt.",
    actor: "agent",
  });
  console.log(await wiki.history(updated.id));
} finally {
  await db.$disconnect();
}
```

## CLI

Build the package before using the CLI. The database location is `.dolt/` by default or `DOLT_DATA_DIR` when set. The CLI prints results as JSON and returns a non-zero exit status for invalid input, conflicts, or database errors:

```sh
pnpm wiki setup
pnpm wiki list [search text]
pnpm wiki get database-setup
pnpm wiki history database-setup
pnpm wiki create-page '{"id":"database-setup","title":"Database setup","quadrant":"how_to","body":"Run pnpm wiki setup."}'
pnpm wiki update-page '{"id":"database-setup","expectedRevision":1,"body":"Updated instructions."}'
pnpm wiki create-section '{"pageId":"database-setup","id":"prerequisites","title":"Prerequisites","body":"Install Go and ICU before building."}'
pnpm wiki delete-section '{"pageId":"database-setup","id":"prerequisites","expectedRevision":1}'
pnpm wiki delete-page '{"id":"database-setup","expectedRevision":2}'
```

JSON is passed as one shell argument. Updates and deletes require the latest item revision; retrieve it with `get` (for pages and sections) or inspect the query result before changing content.

## Markdown sync and conflicts

Export creates a human-readable projection under `<directory>/<quadrant>/<page-id>.md`; section files are in a sibling `<page-id>/` directory. Frontmatter records stable IDs and revisions. Repeated exports are deterministic and write atomically. Existing untracked files are never deleted, and missing files never mean deletion.

```sh
pnpm wiki sync export ./wiki
# edit Markdown
pnpm wiki sync import ./wiki
pnpm wiki sync export ./wiki
pnpm lint:md
```

Import is explicit, validates paths/frontmatter, and routes changes through normal mutation/history operations. New page/section files create items; edited files update only when their recorded revision matches the database revision. Divergent stale content fails with a conflict. Import processes files sequentially, not as one all-or-nothing operation, so earlier files may already have been applied when a later file fails. Resolve by comparing Markdown with `get`/`history`, choosing the desired content, and exporting the current revision before reapplying. To delete an item, use the CLI/API's explicit delete operation; removing a file is not deletion. Export does not remove obsolete projection files, preserving local data for review.

## Quality checks

Run `pnpm lint`, `pnpm lint:md`, `pnpm build`, and `pnpm test`. After `pnpm build`, the integration test creates a temporary embedded Dolt database and exercises setup, transactions, audit history, and persistence across helper restarts. It does not use the local project database.
