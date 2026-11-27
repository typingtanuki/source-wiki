---

id: "page-descriptions"
title: "Optional page descriptions"
revision: 2
trailingNewlines: 0
---

# Optional page descriptions

`Page.description` is a nullable `VARCHAR(500)` concise summary. Page create/update mutations snapshot it in `Edit.description`; section history includes the parent page's description. Migration `20261030170000_page_descriptions` adds nullable columns without rewriting existing rows. `source-wiki prime` lists the description when present, without loading page bodies.
