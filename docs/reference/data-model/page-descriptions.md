---

id: "page-descriptions"
title: "Optional page descriptions"
revision: 1
trailingNewlines: 0
---

# Optional page descriptions

`Page.description` is a nullable `VARCHAR(500)` containing a concise page summary; existing and newly created pages may omit it, which stores `NULL`. Page create/update edits snapshot the value in `Edit.description`, and section edit history records the parent page description. The Prisma migration adds both nullable columns without rewriting existing rows. `source-wiki prime` applies pending migrations before reading the database, then lists only quadrant, title, and a non-null description.
