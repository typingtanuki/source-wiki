---

id: "maintain-wiki"
title: "Maintain pages, sections, and Markdown"
revision: 15
trailingNewlines: 0
description: "Maintain wiki pages, sections, and Markdown projections."
quadrant: how_to
---

# Maintain pages, sections, and Markdown

Use the `source-wiki` CLI or the TypeScript `Wiki` API. Both route mutations through Zod validation, Prisma transactions, optimistic revision checks, and the edit-history table. Treat the revision returned by each read as a concurrency token; never guess or silently retry a stale write.

## Page workflow

Read the page and record its current revision:

```sh
source-wiki read first-steps
```

Pass that exact revision to an update or delete. Page updates may change title, quadrant, body, description, or the complete provenance tuple; pass the current revision. A successful page update increments its revision once and records a snapshot in `Edit`.

```sh
source-wiki update-page '{"id":"first-steps","expectedRevision":4,"body":"Updated Markdown body.","actor":"agent","message":"Clarify setup"}'
source-wiki history first-steps
```

Delete is a soft delete: it sets `deletedAt`, increments the page revision, and records the old page content. The page disappears from list/get, but its history remains. Existing section and edit rows are not physically removed.

## Section workflow

Sections use stable IDs scoped to a page. Create with `pageId`, `id`, `title`, and `body`; update/delete with the section's own `expectedRevision`. Each successful section mutation also increments the parent page revision. See [Create and revise a section](../tutorials/first-steps/create-a-section.md) for a complete example.

## Markdown workflow

For normal authoring, do not edit generated Markdown. Read the current page/section, mutate it through the `source-wiki` CLI, then regenerate the projection:

```sh
source-wiki read <page-id>
source-wiki update-page '<page-json>'
source-wiki generate
pnpm lint:md
```

The page is `<root>/<category>/<page-id>.md`; its sections are in `<root>/<category>/<page-id>/<section-id>.md`. Missing files never mean deletion, and export does not remove obsolete or untracked files. Use CLI/API deletion operations to remove content. `source-wiki update` validates every file and checks known revision conflicts before applying page/section changes in one database transaction; failures roll back the import. After an error, inspect `source-wiki read`/`source-wiki history` and regenerate from the database before continuing.

For stale external content, preserve it separately, compare it with `source-wiki read` and `source-wiki history`, choose or merge the desired content, then apply it with `source-wiki update-page` or `source-wiki update-section` using the latest revision. Run `source-wiki generate` afterward. Do not edit generated Markdown or frontmatter by hand; see [Resolve conflicts](maintain-wiki/resolve-conflicts.md).

## API lifecycle

Create one client for a data directory, construct `Wiki`, and always disconnect in `finally`. Do not concurrently open the same Dolt directory from separate Prisma clients or processes. See the complete [TypeScript API reference](../reference/api-reference.md).
