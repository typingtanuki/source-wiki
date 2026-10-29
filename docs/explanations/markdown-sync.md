---
id: "markdown-sync"
title: "Markdown projection and synchronization model"
revision: 5
trailingNewlines: 0
quadrant: explanation
---

# Markdown projection and synchronization model

The database is canonical; `WikiMarkdownSync` renders pages into `docs/` for version control. Normal authoring uses `source-wiki` page/section commands, followed by `source-wiki generate`; import is explicit and revision-aware, not a filesystem watcher or bidirectional database replacement.

## File layout and representation

For each active page, export writes:

```text
<root>/<category>/<page-id>.md
<root>/<category>/<page-id>/<section-id>.md
```

The category folders are `tutorials`, `how-tos`, `reference`, and `explanations`, mapped from the four stored quadrants. Page frontmatter contains JSON-quoted `id` and `title`, page `revision`, `trailingNewlines`, and `quadrant`. Section frontmatter has `id`, `title`, its own `revision`, and `trailingNewlines` (no quadrant). An H1 must match the frontmatter title when present. Remaining file text is the Markdown body. The trailing-newline count preserves the body's final newline state across an export/import round trip.

## Export

`export()` reads active pages, then active sections, and writes each destination using a unique temporary sibling followed by rename. It is repeatable for unchanged database content and protects an individual file from a partial write. It does not delete files for soft-deleted pages/sections or remove untracked files; inspect obsolete projections manually.

## Import

`import()` reads the four known quadrant directories in stable order, parses every recognized page and section file, validates frontmatter, paths, IDs, and mutation inputs, then performs conflict preflight and all writes inside one database transaction. For each item:

- Missing database item: create it through `Wiki`, with a normal edit-history row.
- Matching revision and changed content: update using the current revision, recording history.
- Mismatched revision but identical content: treat as already synchronized.
- Mismatched revision and different content: throw `WikiConflictError` instead of overwriting.

It returns IDs of changed pages and sections. A file deletion is ignored; use the explicit API/CLI delete operation instead. Page moves between quadrant directories and mismatched metadata are rejected.

## Failure and recovery boundary

The preflight and writes share one transaction. A rejected import, including a database/write failure or concurrent revision conflict during apply, rolls back every page and section mutation in that import. After failure, no imported changes are applied; query/history and export remain useful when diagnosing external database changes. Each mutation still records its normal edit-history row in the same transaction.

For an explicit Markdown import conflict, preserve the external content outside generated `docs/`, inspect the current page with `source-wiki read` and `source-wiki history`, then apply the chosen content through `source-wiki update-page` or `source-wiki update-section` using the current revision. Run `source-wiki generate` afterward. Missing files never represent deletion, and export intentionally avoids destructive cleanup. See [Conflict recovery](../how-tos/maintain-wiki/resolve-conflicts.md).
