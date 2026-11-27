---

id: "markdown-sync"
title: "Markdown projection and synchronization"
revision: 14
trailingNewlines: 0
description: "Explain Rust Markdown serialization, atomic imports, legacy preview, and export recovery."
quadrant: explanation
---

# Markdown projection and synchronization

## Overview

The Dolt database is canonical; Rust `WikiMarkdownSync` renders active pages into `docs/` for version control. Normal authoring uses `source-wiki` page/section commands followed by `source-wiki generate`. Import is explicit and revision-aware; there is no filesystem watcher or bidirectional database replacement.

## File layout and representation

For each active page, export writes:

```text
<root>/<category>/<page-id>.md
<root>/<category>/<page-id>/<section-id>.md
```

The category folders are `tutorials`, `how-tos`, `reference`, and `explanations`, mapped from the four stored quadrants. Frontmatter uses JSON-quoted `id` and `title`, a positive `revision`, and `trailingNewlines`; page frontmatter also includes `quadrant`, optional `description`, and optional provenance. Section frontmatter omits page-only fields. Generated Markdown uses canonical LF line endings and JSON strings, not a YAML dependency. If an H1 is present it must match the frontmatter title. The trailing-newline count preserves body-ending newlines across export/import.

## Export

`render()` materializes all active pages and sections as destination/content pairs without writing. `export()` renders the full database projection before creating output directories, then writes each file through a temporary sibling and rename. Serialization is canonical in Rust; no Node, Biome, or formatter subprocess is required. Export does not prune stale files for deleted pages/sections, and a failure during a multi-file write can leave earlier files updated. Rerun `source-wiki generate` after resolving filesystem errors.

## Frontmatter import

`import()` reads the four known quadrant folders, parses recognized page/section Markdown, validates file paths and metadata, then performs revision preflight and every page/section mutation inside one SQL transaction:

- A missing active item is created unless its ID appears in deletion history.
- Matching revision plus changed content is updated and recorded in `Edit`.
- A mismatched revision with identical content is already synchronized.
- A mismatched revision with changed content fails with a conflict instead of overwriting.
- Missing files are ignored; use explicit delete commands to remove content.

The result lists changed page and section IDs. A file in the wrong quadrant folder or a path inconsistent with its frontmatter is rejected. An import failure rolls back all database writes made by that import.

## Legacy migration

`source-wiki update --legacy` imports metadata-free Markdown from the four category folders. Page/section IDs come from filenames, quadrant from the page folder, and titles from an H1 or a readable filename fallback. Existing frontmatter is rejected rather than silently discarded. `source-wiki update --legacy --dry-run` reads the initialized database and returns current/proposed values and create/update/unchanged actions without database or filesystem writes. Applying legacy mode uses the normal mutations, then exports the projection.

## Recovery boundary

The `update` command commits the database import before exporting Markdown. If the export phase fails, database mutations remain committed and the projection may be stale; after repairing the filesystem, run `source-wiki generate`. For a revision conflict, inspect `source-wiki read` and `source-wiki history`, merge externally, then use `source-wiki update-page` or `update-section` with the current revision. See [Conflict recovery](../how-tos/maintain-wiki/resolve-conflicts.md).
