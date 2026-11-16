---

id: "page-provenance"
title: "Optional page provenance"
revision: 2
trailingNewlines: 0
---

# Optional page provenance

`createPage` and `updatePage` accept the optional `sourcePaths`, `sourceRevision`, and `verifiedAt` fields together. `sourcePaths` is a unique array of up to 100 project-relative paths, `sourceRevision` is a full 40- or 64-character Git commit hash, and `verifiedAt` is an ISO-8601 timestamp string. Supply the complete tuple, omit all fields, or set all three to `null` to clear provenance. Partial tuples and absolute, traversal, backslash, or newline paths are invalid. Successful mutations return provenance with `sourcePaths` as a string array and `verifiedAt` as a `Date`; page and section history snapshots preserve the same values.

`Wiki.searchPagesForReview()` returns active pages with complete provenance using the exported `PageForReview` type. It does not inspect Git. The CLI's `source-wiki review` command compares those paths with the current working tree and emits only pages with changed references; a result means review is warranted, not that the page is wrong.
