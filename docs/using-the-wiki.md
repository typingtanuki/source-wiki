# Using the project wiki

## Setup

Dolt is bundled for the build host (Linux/macOS, amd64/arm64), pinned to 2.6.0 like Beads, and checked against the upstream release SHA-256 before packaging. No separate system Dolt installation is needed. Build and initialize this repository's ignored `.dolt/` data directory and private `.env` connection string:

```sh
pnpm install
pnpm build
pnpm dolt:setup
```

Start the bundled Dolt SQL server in a separate terminal and apply the Prisma schema:

```sh
pnpm dolt:start
pnpm db:push
pnpm db:generate
pnpm build
```

The default local URL points to database `source_explainer` in this repository's `.dolt/` directory. `pnpm dolt:setup` bundles the host Dolt binary if needed, generates credentials, and writes them to the git-ignored `.env`; it leaves an existing `.env` untouched. The build package includes the matching native binary, so the runtime can start it with `pnpm dolt:start` / `project-wiki server start` without a system Dolt install. This is a bundled sidecar SQL server (Prisma uses MySQL protocol), unlike Beads' in-process embedded engine. `.env.example` is only a template. Do not expose credentials in agent prompts or committed files. `DATABASE_URL` must use `mysql://user:password@host:port/database`. Prisma migrations are preferable for deployed schema evolution; use the schema push command for a fresh local development database.

## Agent API

The TypeScript package exports `Wiki`, `createPrismaClient`, `WikiMarkdownSync`, input schemas, and typed conflict/not-found errors from `src/index.ts` (built package entry at `dist/src/index.js`). Instantiate `Wiki` with a Prisma client. Public mutation arguments are validated with Zod. Always pass `expectedRevision` to updates/deletes; a stale value raises `WikiConflictError`, while an absent or soft-deleted item raises `WikiNotFoundError`.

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
    body: "Start Dolt, then run the migration command.",
    actor: "agent",
    message: "Document initial setup",
  });
  const updated = await wiki.updatePage({
    id: page.id,
    expectedRevision: page.revision,
    body: "Start Dolt, then run `pnpm db:push`.",
    actor: "agent",
  });
  console.log(await wiki.history(updated.id));
} finally {
  await db.$disconnect();
}
```

## CLI

Build the package and set `DATABASE_URL` in the environment. The CLI prints results as JSON and returns a non-zero exit status for invalid input, conflicts, or database errors:

```sh
pnpm wiki list [search text]
pnpm wiki get database-setup
pnpm wiki history database-setup
pnpm wiki create-page '{"id":"database-setup","title":"Database setup","quadrant":"how_to","body":"Start Dolt."}'
pnpm wiki update-page '{"id":"database-setup","expectedRevision":1,"body":"Updated instructions."}'
pnpm wiki create-section '{"pageId":"database-setup","id":"prerequisites","title":"Prerequisites","body":"Install Dolt first."}'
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

Import is explicit, validates paths/frontmatter, and routes changes through normal mutation/history operations. New page/section files create items; edited files update only when their recorded revision matches the database revision. Divergent stale content fails with a conflict. Resolve by comparing Markdown with `get`/`history`, choosing the desired content, and updating the file's revision through a fresh export before reapplying. To delete an item, use the CLI/API's explicit delete operation; removing a file is not deletion. Export does not remove obsolete projection files, preserving local data for review.

## Quality checks

Run `pnpm lint`, `pnpm lint:md`, `pnpm build`, and `pnpm test`. Dolt/Prisma integration tests run when `DATABASE_URL` is set and the database schema has been applied. The integration test uses real Dolt/MySQL protocol operations; it is skipped in environments without a configured database.
