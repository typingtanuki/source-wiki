---
id: "maintain-wiki"
title: "Maintain pages, sections, and Markdown"
revision: 4
trailingNewlines: 0
quadrant: how_to
---

# Maintain pages, sections, and Markdown

Use the CLI (`pnpm wiki ...`) or the TypeScript `Wiki` API. Both route mutations through Zod validation, Prisma transactions, optimistic revision checks, and the edit-history table. Treat the revision returned by each read as a concurrency token; never guess or silently retry a stale write.

## Page workflow

Read the page and record its current revision:

```sh
pnpm wiki get first-steps
```

Pass that exact revision to an update or delete. Page updates may change title, quadrant, or body, and must change at least one of those fields. A successful page update increments its revision once and records a snapshot in `Edit`.

```sh
pnpm wiki update-page '{"id":"first-steps","expectedRevision":4,"body":"Updated Markdown body.","actor":"agent","message":"Clarify setup"}'
pnpm wiki history first-steps
```

Delete is a soft delete: it sets `deletedAt`, increments the page revision, and records the old page content. The page disappears from list/get, but its history remains. Existing section and edit rows are not physically removed.

## Section workflow

Sections use stable IDs scoped to a page. Create with `pageId`, `id`, `title`, and `body`; update/delete with the section's own `expectedRevision`. Each successful section mutation also increments the parent page revision. See [Create and revise a section](../tutorial/first-steps/create-a-section.md) for a complete example.

## Markdown workflow

Export the database projection before editing files, then import explicitly and export again to refresh revision frontmatter:

```sh
pnpm wiki sync export ./wiki
# edit a page or section .md file
pnpm wiki sync import ./wiki
pnpm wiki sync export ./wiki
pnpm lint:md
```

The page is `<root>/<quadrant>/<page-id>.md`; its sections are in `<root>/<quadrant>/<page-id>/<section-id>.md`. Missing files never mean deletion, and export does not remove obsolete or untracked files. Use the CLI/API to delete content. Import validates every file and checks known revision conflicts before applying changes sequentially. A database/write failure or concurrent change during application can still leave partial changes; after an error, inspect `get`/`history` and export the current state before continuing.

For stale edits, preserve the local version, compare it with `pnpm wiki get` and `pnpm wiki history`, choose or merge the desired content, export the current database revision, then reapply. Do not edit frontmatter revisions by hand to bypass the check; see [Resolve conflicts](maintain-wiki/resolve-conflicts.md).

## API lifecycle

Create one client for a data directory, construct `Wiki`, and always disconnect in `finally`. Do not concurrently open the same Dolt directory from separate Prisma clients or processes. See the complete [TypeScript API reference](../reference/api-reference.md).
