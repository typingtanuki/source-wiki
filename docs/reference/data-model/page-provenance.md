---

id: "page-provenance"
title: "Optional page source provenance"
revision: 2
trailingNewlines: 0
---

# Optional page source provenance

`Page` optionally stores a complete provenance tuple: `sourcePaths` is a nullable JSON array of unique project-relative paths, `sourceRevision` is a nullable 40- or 64-character Git commit hash, and `verifiedAt` is a nullable `DATETIME(3)`. The fields are either all null or all populated. `Edit` snapshots the tuple for page and section history. Migration `20261116120000_page_provenance` adds nullable columns without changing existing rows.

`source-wiki review` compares recorded paths with the recorded Git revision and reports changed references for human review. A change does not establish that page content is incorrect.
