---

id: "create-a-section"
title: "Create and revise a section"
revision: 4
trailingNewlines: 0
---

# Create and revise a section

A section is identified by the pair (pageId, id). Its ID is stable when the title changes and unique only within its parent. Create it with pageId, id, title, and Markdown body:

```sh
source-wiki create-section '{"pageId":"first-steps","id":"prerequisites","title":"Prerequisites","body":"Install Rust and Dolt."}'
```

Read the page with source-wiki read <page-id> to get the section revision. Updates and deletes require the section's current expectedRevision. A section mutation also increments the parent page revision and writes an Edit row in the same transaction.
