---

id: "maintain-wiki"
title: "Maintain pages, sections, and Markdown"
revision: 17
trailingNewlines: 1
description: "Maintain wiki content with Rust CLI/API revision checks and transactional Markdown synchronization."
quadrant: how_to
---

# Maintain pages, sections, and Markdown

Use the `source-wiki` CLI or the Rust `source-explainer` library. Both route mutations through Rust validation, optimistic revision checks, and the edit-history table. Treat the revision returned by each read as a concurrency token; never guess or silently retry a stale write.

## Page workflow

Read the page and record its current revision:

```sh
source-wiki read first-steps
```

Pass that exact revision to an update or delete. Page updates may change title, quadrant, body, description, or the complete provenance tuple. A successful update increments the page revision and records an `Edit` snapshot in the same SQL transaction.

```sh
source-wiki update-page '{"id":"first-steps","expectedRevision":4,"body":"Updated Markdown body.","actor":"agent","message":"Clarify setup"}'
source-wiki history first-steps
```

Delete is a soft delete: it sets `deletedAt`, increments the page revision, and records the old page content. The page disappears from active reads, but its history remains. Existing section and edit rows are not physically removed.

## Section workflow

Sections use stable IDs scoped to a page. Create with `pageId`, `id`, `title`, and `body`; update/delete with the section's own `expectedRevision`. Each successful section mutation also increments the parent page revision. See [Create and revise a section](../tutorials/first-steps/create-a-section.md) for a complete example.

## Markdown workflow

For normal authoring, mutate through the `source-wiki` CLI, then regenerate the projection:

```sh
source-wiki read <page-id>
source-wiki update-page '<page-json>'
source-wiki generate
```

The page is `<root>/<category>/<page-id>.md`; sections are in `<root>/<category>/<page-id>/<section-id>.md`. Missing files never mean deletion, and export does not remove obsolete or untracked files. Use explicit delete commands to remove content. `source-wiki update` parses and validates files, checks revision conflicts, and applies all page/section changes in one database transaction. The database transaction commits before the command exports Markdown; if export fails, rerun `source-wiki generate` after fixing the filesystem. See [Markdown synchronization](../explanations/markdown-sync.md).

For stale external content, preserve it separately, compare with `source-wiki read` and `source-wiki history`, merge the desired content, then apply it with `source-wiki update-page` or `source-wiki update-section` using the latest revision. Regenerate afterward; never edit generated Markdown or frontmatter by hand. See [Resolve conflicts](maintain-wiki/resolve-conflicts.md).

## API lifecycle

Create one `DoltServer` for a data directory, use its `Wiki` pool, and keep the server alive until operations finish; dropping it stops the Dolt subprocess. Do not concurrently start independent processes against the same data directory. See the [Rust API reference](../reference/api-reference.md).
