---

id: "provenance-frontmatter"
title: "Optional provenance frontmatter"
revision: 2
trailingNewlines: 0
---

# Optional provenance frontmatter

When page provenance is set, generated frontmatter includes `sourcePaths` as a JSON array, `sourceRevision` as a full Git hash, and `verifiedAt` as an ISO timestamp. Older files without these keys remain valid; import treats absent keys as unchanged and preserves database provenance. Clear the complete tuple with an explicit page update setting all three values to `null`, then regenerate. Provenance participates in the page revision check.

The `source-wiki review` command compares recorded paths against their Git revision and returns changed references for human review. A result is not a correctness verdict.
