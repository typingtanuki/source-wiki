---

id: "resolve-conflicts"
title: "Resolve stale edits"
revision: 7
trailingNewlines: 0
---

# Resolve stale edits

A stale `expectedRevision` returns a conflict error; Markdown import reports the conflict when a file revision differs from the database and its content also differs. This prevents overwriting another writer's changes without review.

1. Preserve the external change separately; never edit generated files in `docs/`.
2. Read the current item with `source-wiki read <page-id>` and inspect `source-wiki history <page-id>`.
3. Compare the external change with the latest database content and choose or merge the desired result.
4. Apply the resolved content with `source-wiki update-page` or `source-wiki update-section`, passing the latest revision.
5. Run `source-wiki generate` and inspect the rendered result.

`source-wiki update` parses and validates files, checks known revision conflicts, and applies page/section changes in one database transaction. A rejected import rolls back its database changes. The command commits before exporting Markdown; if export fails, the database remains updated and the projection may be stale. After fixing the filesystem, rerun `source-wiki generate`. Use `source-wiki delete` or `source-wiki delete-section` to delete content, then regenerate.
