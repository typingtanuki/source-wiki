---

id: "page-provenance"
title: "Optional page provenance and review"
revision: 1
trailingNewlines: 0
---

# Optional page provenance and review

Page create/update JSON may include the complete optional provenance tuple: `sourcePaths` is an array of up to 100 unique project-relative file paths, `sourceRevision` is a full 40- or 64-character Git commit hash, and `verifiedAt` is an ISO-8601 timestamp. Supply all three together or clear all three with `null`; partial tuples are invalid. The Markdown projection preserves the tuple in page frontmatter, and older files without those fields remain importable and do not clear stored provenance.

Run `source-wiki review` from the project Git working tree to get a JSON queue of pages whose referenced files differ from their recorded commit. The comparison includes committed, staged, and unstaged tracked changes plus non-ignored untracked files. The command is read-only: it does not edit pages, update verification dates, or label a page incorrect. Review the returned paths and decide whether the documentation needs an update or a fresh verification. Missing Git repositories or unavailable recorded commits produce an error rather than an empty queue.
