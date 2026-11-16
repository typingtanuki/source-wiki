---

id: "provenance-frontmatter"
title: "Optional provenance frontmatter"
revision: 1
trailingNewlines: 0
---

# Optional provenance frontmatter

When page provenance is set, generated frontmatter includes `sourcePaths` as a JSON array, `sourceRevision` as a JSON-quoted full Git commit hash, and `verifiedAt` as a JSON-quoted ISO timestamp. Older files without these keys remain valid; import treats absent keys as unchanged and preserves provenance stored in the database. Clear provenance with an explicit page update that sets all three fields to `null`, then regenerate. A provenance change participates in the same page revision conflict check as title, body, quadrant, or description changes.

The `source-wiki review` command uses the recorded paths and revision to identify pages whose referenced files changed. This is a review hint, not a correctness verdict.
