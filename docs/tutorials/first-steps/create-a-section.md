---

id: "create-a-section"
title: "Create and revise a section"
revision: 2
trailingNewlines: 0
---

# Create and revise a section

A section is identified by the pair `(pageId, id)`. The ID is stable when the title changes and unique only within its parent page. Create one with `pageId`, `id`, `title`, and Markdown `body`:

```sh
pnpm wiki create-section '{"pageId":"first-steps","id":"prerequisites","title":"Prerequisites","body":"Install Node.js, Go, pkg-config, and ICU."}'
```

Read the page with `pnpm wiki get <page-id>` to find a section's revision. Update it with `expectedRevision`; deleting is a soft delete and also needs that revision. Every section create/update/delete increments the parent page revision and writes an `Edit` row. The section's own revision starts at 1 and increases on its update or deletion; use the returned section revision, not the page revision, for a section mutation.
