---

id: "resolve-conflicts"
title: "Resolve stale edits"
revision: 6
trailingNewlines: 0
---

# Resolve stale edits

A stale `expectedRevision` raises `WikiConflictError`; Markdown import raises the same conflict when a file's revision differs from the database and its content also differs. This prevents overwriting another writer's changes without review.

1. Preserve the external change separately; never edit generated files in `docs/`.
2. Read the current item with `source-wiki read <page-id>` and inspect `source-wiki history <page-id>`.
3. Compare the external change with the latest database content and choose or merge the desired result.
4. Apply the resolved content with `source-wiki update-page` or `source-wiki update-section`, passing the latest revision.
5. Run `source-wiki generate` and inspect the rendered result.

`source-wiki update` parses and validates the docs files, checks known revision conflicts, and applies page/section changes in one database transaction. A rejected import rolls back all changes. After an error, inspect the current page and history with `source-wiki read` and `source-wiki history`; do not change revisions to force an import. Use `source-wiki delete` or `source-wiki delete-section` to delete content, then run `source-wiki generate`.
