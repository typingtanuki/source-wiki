---

id: "design-and-storage"
title: "Rust and Dolt storage design"
revision: 16
trailingNewlines: 0
description: "Explain the Rust runtime, Dolt server boundary, revisions, history, and Markdown projection."
quadrant: explanation
---

# Rust and Dolt storage design

## Overview

Source Wiki is a local Rust library and CLI for a revision-aware project wiki. Dolt is the durable relational store; tracked Markdown under `docs/` is a generated projection. The Rust program does not embed Dolt's storage engine: it owns a Dolt SQL server subprocess and connects through the MySQL protocol on loopback. The accepted architecture and trade-offs are recorded in the [architecture decision record](../reference/adr.md).

## Why these layers

- **Rust CLI and library:** command workflows, input validation, Markdown sync, audit, provenance review, and wiki operations live in one crate.
- **Dolt CLI and SQL server:** the external `dolt` executable initializes the database and serves SQL from the local data directory. `DoltServer` binds the server to `127.0.0.1` on an ephemeral port, and the Rust `mysql` client connects to it.
- **Relational schema and SQL migrations:** checked-in scripts under `migrations/` are embedded in the binary and applied on server startup. There is no Prisma or runtime code generation.
- **Markdown files:** the database is canonical. `source-wiki generate` writes an inspectable projection; imports are explicit, and absent files do not delete database content.

Dolt can version database state, but the application does not issue a Dolt commit per page mutation. The `Edit` table is the per-mutation application history; an edit row does not imply a Dolt commit.

## Revision and history invariants

Pages have monotonically increasing revisions. Sections have independent revisions scoped by `(pageId, id)`; each section mutation also increments its parent page revision. Updates/deletes require the expected current revision. Content changes and their `Edit` snapshots run inside the same SQL transaction, so a failed write does not leave a partial history entry. Markdown imports preflight revisions and apply all page/section mutations in one database transaction; failures roll back the whole import.

Deletes set `deletedAt` and retain rows/history. Reads omit soft-deleted items; `history(pageId)` still returns their snapshots. Page deletion does not separately soft-delete section rows. This is an application audit trail, not a tamper-proof security log; users with access to the local Dolt files can alter it.

## Runtime, data, and security boundaries

The data root defaults to `.source-wiki/`; `DOLT_DATA_DIR` selects another root. The Dolt database name is `source_wiki`. On first startup, an existing `.dolt/` root is moved to `.source-wiki/` and its `source_explainer` database directory is renamed to `source_wiki` when the destination is absent; existing and new roots are never merged. `SOURCE_WIKI_DOLT_BIN` and `DOLT_BIN` override executable discovery. The server disables Dolt telemetry, creates a random root password persisted under the data root, revokes SQL FILE privilege, and accepts connections only on IPv4 loopback. Protect the data directory as local application state; do not concurrently start independent server processes against the same root. Keep the `DoltServer` owner alive while its `Wiki` pool is in use; dropping it stops the server process.

## Markdown projection and failure boundary

Export renders every active page and section before writing, then replaces each destination via a temporary sibling and rename. It does not prune files. Each file replacement is atomic where the host filesystem supports rename; a failure while writing a multi-file projection can leave earlier files updated. Database import is atomic, but `source-wiki update` exports only after the import transaction commits; if export fails, rerun `source-wiki generate` to repair the projection. See [Markdown sync](markdown-sync.md), [runtime](embedded-runtime.md), and [schema migrations](../how-tos/schema-migrations.md).
