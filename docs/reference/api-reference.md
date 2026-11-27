---

id: "api-reference"
title: "Rust library API reference"
revision: 15
trailingNewlines: 0
description: "Document the public Rust crate, server lifecycle, wiki operations, and synchronization contracts."
quadrant: reference
---

# Rust library API reference

The Rust crate package is `source-explainer`; its library crate is `source_explainer`, and its executable is `source-wiki`. Public library types are exposed from the crate root except Markdown sync, which is under `source_explainer::sync`. The crate uses Rust 2024 edition and requires Rust 1.85 or newer. It has no generated ORM client or schema-generation step.

## Server and client lifecycle

Dolt must be installed and discoverable as `dolt` (or configured with `SOURCE_WIKI_DOLT_BIN`/`DOLT_BIN`). Start a managed local server, use its `Wiki` pool, and keep the server alive for the full lifetime of database operations:

```rust
use source_explainer::DoltServer;

let server = DoltServer::start(".dolt")?;
let wiki = server.wiki();
let page = wiki.query_page("first-steps")?;
println!("{page:?}");
// The server variable owns and stops the Dolt subprocess when dropped.
```

`DoltServer::start(data_root)` initializes the data root/database if needed, starts the loopback SQL process, and applies migrations. `DoltServer::wiki()` returns a cloneable `Wiki` using the server's connection pool. `Wiki::new(mysql::Pool)` is also public when the caller manages its own compatible pool and schema. `ServerError` reports executable, startup, connection, credential, and migration failures.

## Public models and reads

The crate root exports `Quadrant`, `Page`, `Section`, `Edit`, `PageSummary`, and `PageForReview`. These models serialize with camelCase field names. `Page.sections` is optional: a page query includes its active sections; summary/review projections do not load them. Stored soft-deleted records are not returned by active reads.

- `query_page(id)`: active page and active sections, or `None`.
- `search_pages(query)`: active matching pages; use an empty string for all pages.
- `search_page_summaries()`: page ID/title/quadrant/description without bodies.
- `search_pages_for_review()`: active pages with complete provenance; it does not inspect Git.
- `project_technologies()`: configured technology names.
- `history(page_id)`: edit snapshots, including soft-deleted content.

## Mutations and concurrency

The crate exports `CreatePage`, `UpdatePage`, `CreateSection`, `UpdateSection`, `DeleteItem`, `DeleteSection`, and `DeleteResult`. Update and delete requests carry `expected_revision`; a stale token returns `WikiError::Conflict(WikiConflictError)` rather than overwriting newer data. Page/section mutations write their `Edit` snapshot in the same SQL transaction. Section mutations also increment the parent page revision.

`UpdatePage` uses `Option<T>` for ordinary optional fields: `None` leaves a field unchanged. Nullable fields such as description and provenance use nested options: outer `None` leaves the value unchanged; `Some(None)` clears it; `Some(Some(value))` sets it. On create, nullable fields default to SQL null when omitted. Provenance must be set or cleared as a complete tuple. IDs, paths, titles, body sizes, and metadata are validated before writes.

`WikiError` distinguishes invalid input, not-found, revision conflict, database, invalid stored data, and JSON failures. `WikiNotFoundError` and `WikiConflictError` are exported error types; pattern-match the `WikiError` variants rather than parsing display text.

## Markdown synchronization

`source_explainer::sync::WikiMarkdownSync::new(&wiki, root)` provides `render()`, `export()`, and `import()`. Legacy migration is exposed as `preview_legacy_import()` and `import_legacy()`. Import validates paths/frontmatter and applies all database mutations in one transaction. Export is a subsequent filesystem operation; if it fails after an import, the database is committed and `export()` can be rerun. See [Markdown synchronization](../explanations/markdown-sync.md) for format and recovery details.
