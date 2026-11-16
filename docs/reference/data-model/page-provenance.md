---

id: "page-provenance"
title: "Optional page source provenance"
revision: 1
trailingNewlines: 0
---

# Optional page source provenance

`Page` optionally records a complete provenance tuple: `sourcePaths` is a nullable `LONGTEXT` JSON array of unique project-relative paths, `sourceRevision` is a nullable `VARCHAR(64)` full Git commit hash, and `verifiedAt` is a nullable `DATETIME(3)` verification timestamp. The fields are either all null or all populated. `Edit` stores the same values in each page or section snapshot so historical page context includes its provenance. Migration `20261116120000_page_provenance` adds nullable columns to both tables without changing existing records.

The CLI review queue compares only each recorded path against its recorded Git commit and reports changed references for human review. A change does not establish that page content is incorrect.
