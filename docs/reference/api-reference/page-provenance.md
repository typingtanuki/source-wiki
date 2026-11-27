---

id: "page-provenance"
title: "Optional page source provenance"
revision: 3
trailingNewlines: 0
---

# Optional page source provenance

The Rust `CreatePage` and `UpdatePage` inputs accept `source_paths`, `source_revision`, and `verified_at` as one complete tuple. Paths are unique, project-relative references; the revision is a full 40- or 64-character Git hash, and the timestamp is an ISO-8601 string. Updates distinguish unchanged from clearing with nested options: outer `None` leaves provenance unchanged; set all three to `Some(None)` to clear, or provide all three values. Partial tuples and absolute, traversal, backslash, or newline paths are invalid.

The returned `Page` and `Edit` models expose the tuple as optional paths, revision, and UTC timestamp. `Wiki::search_pages_for_review()` returns active pages with complete provenance using `PageForReview`; it does not inspect Git. The CLI's `source-wiki review` compares those paths with the recorded revision and reports changes for human review, not as a correctness verdict.
