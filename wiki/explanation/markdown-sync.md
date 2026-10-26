---
id: "markdown-sync"
title: "Markdown projection and synchronization model"
revision: 1
trailingNewlines: 0
quadrant: explanation
---

# Markdown projection and synchronization model

The database is canonical; `WikiMarkdownSync` makes it practical to review and edit content in Git. Synchronization is explicit and revision-aware rather than a filesystem watcher or bidirectional database replacement.

## File layout and representation

For each active page, export writes:

```text
<root>/<quadrant>/<page-id>.md
<root>/<quadrant>/<page-id>/<section-id>.md
```

Page frontmatter contains JSON-quoted `id` and `title`, page `revision`, `trailingNewlines`, and `quadrant`. Section frontmatter has `id`, `title`, its own `revision`, and `trailingNewlines` (no quadrant). An H1 must match the frontmatter title when present. Remaining file text is the Markdown body. The trailing-newline count preserves the body's final newline state across an export/import round trip.

## Export

`export()` reads active pages, then active sections, and writes each destination using a unique temporary sibling followed by rename. It is repeatable for unchanged database content and protects an individual file from a partial write. It does not delete files for soft-deleted pages/sections or remove untracked files; inspect obsolete projections manually.

## Import

`import()` reads the four known quadrant directories in stable order, parses every recognized page and section file, validates frontmatter, paths, IDs, and mutation inputs, then checks all known revision conflicts before writing. If preflight succeeds, it applies the prepared changes sequentially. For each item:

- Missing database item: create it through `Wiki`, with a normal edit-history row.
- Matching revision and changed content: update using the current revision, recording history.
- Mismatched revision but identical content: treat as already synchronized.
- Mismatched revision and different content: throw `WikiConflictError` instead of overwriting.

It returns IDs of changed pages and sections. A file deletion is ignored; use the explicit API/CLI delete operation instead. Page moves between quadrant directories and mismatched metadata are rejected.

## Failure and recovery boundary

Import is not transactional across the entire directory. Preflight prevents malformed files and already-stale content from causing earlier files to be applied, but a database/write failure or concurrent change during the sequential apply phase can still leave partial changes; a rejected call does not return its accumulated IDs. After such a failure, query/history and export to inspect current state before continuing.

To resolve a conflict, copy the local edit, inspect `pnpm wiki get` and `pnpm wiki history`, choose/merge content, export the latest revision, reapply the merged body, then import. Do not change frontmatter revisions to suppress conflict checks. Missing files never represent deletion, and export intentionally avoids destructive cleanup. See [Conflict recovery](../how_to/maintain-wiki/resolve-conflicts.md).
