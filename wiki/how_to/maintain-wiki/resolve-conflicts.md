---
id: "resolve-conflicts"
title: "Resolve stale edits"
revision: 2
trailingNewlines: 0
---

# Resolve stale edits

A stale `expectedRevision` raises `WikiConflictError`; Markdown import raises the same conflict when a file's revision differs from the database and its content also differs. This prevents overwriting another writer's changes without review.

1. Save a copy of the edited Markdown if it is not already under version control.
2. Read the current item with `pnpm wiki get <page-id>` and inspect `pnpm wiki history <page-id>`.
3. Compare the local edit with the latest database content. Choose one version or manually merge them.
4. Export the wiki to obtain the current page/section revision in frontmatter.
5. Reapply the chosen content to that fresh file and run `pnpm wiki sync import ./wiki`.
6. Export again and inspect the result.

A sync import processes files sequentially rather than as one all-or-nothing batch. If one file conflicts, earlier files may already have been imported; use the returned changed IDs and current database revisions to continue safely. Do not change a revision number merely to force an import, and do not delete files to represent deletion. Use `delete-page` or `delete-section` with the current expected revision.
