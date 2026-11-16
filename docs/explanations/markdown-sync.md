---

id: "markdown-sync"
title: "Markdown projection and synchronization model"
revision: 10
trailingNewlines: 0
description: "Explain Markdown projection, import, and conflict behavior."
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

The category folders are `tutorials`, `how-tos`, `reference`, and `explanations`, mapped from the four stored quadrants. Frontmatter uses JSON-quoted `id` and `title`, `revision`, and `trailingNewlines`; page frontmatter also includes `quadrant` and includes a JSON-quoted `description` when set. Omitted descriptions preserve existing values on import; explicit `description: null` clears one. A blank line follows the opening `---` delimiter so Biome's Markdown formatter preserves the metadata layout. Section frontmatter omits `quadrant`. An H1 must match the frontmatter title when present. Remaining file text is the Markdown body. The trailing-newline count preserves the body's final newline state across an export/import round trip.

## Export

`render()` materializes all active pages and sections as `{file, content}` records without writing. Before writing any file, `export()` passes every rendered document through Biome in memory. It rejects formatter errors and any formatter change to Source Wiki frontmatter, but preserves the database Markdown instead of rewriting body text; no file is written until the complete batch passes. It then writes each destination using a unique temporary sibling followed by rename. Tests verify serializer/frontmatter compatibility and that a later formatter failure leaves earlier destinations untouched. Export is repeatable for unchanged database content and protects an individual file from a partial write. It does not delete files for soft-deleted pages/sections or remove untracked files; inspect obsolete projections manually.

## Import

`import()` reads the four known quadrant directories in stable order, parses every recognized page and section file, validates frontmatter, paths, IDs, and mutation inputs, then performs conflict preflight and all writes inside one database transaction. For each item:

- Missing database item: create it through `Wiki`, with a normal edit-history row.
- Matching revision and changed content: update using the current revision, recording history.
- Mismatched revision but identical content: treat as already synchronized.
- Mismatched revision and different content: throw `WikiConflictError` instead of overwriting.

It returns IDs of changed pages and sections. A file deletion is ignored; use the explicit API/CLI delete operation instead. Page moves between quadrant directories and mismatched metadata are rejected.

## Legacy migration

`update --legacy` imports metadata-free Markdown from the four Diataxis category folders. The page ID comes from the Markdown filename, the quadrant from its category folder, and the title from the first H1; without an H1, the filename becomes a readable title. Section IDs/titles follow the same filename/H1 rules under `<category>/<page-id>/`. Legacy files with existing frontmatter are rejected rather than silently discarding metadata.

`update --legacy --dry-run` reads the initialized database and returns a JSON plan containing each inferred item, its current value, proposed value, and create/update/unchanged action. It performs no database or filesystem writes. Applying the legacy mode uses normal page/section mutations and history, then exports the normalized projection. Unrepresented database pages are not deleted.

## Failure and recovery boundary

The preflight and writes share one transaction. A rejected import, including a database/write failure or concurrent revision conflict during apply, rolls back every page and section mutation in that import. After failure, no imported changes are applied; query/history and export remain useful when diagnosing external database changes. Each mutation still records its normal edit-history row in the same transaction.

For an explicit Markdown import conflict, preserve the external content outside generated `docs/`, inspect the current page with `source-wiki read` and `source-wiki history`, then apply the chosen content through `source-wiki update-page` or `source-wiki update-section` using the current revision. Run `source-wiki generate` afterward. Missing files never represent deletion, and export intentionally avoids destructive cleanup. See [Conflict recovery](../how-tos/maintain-wiki/resolve-conflicts.md).
