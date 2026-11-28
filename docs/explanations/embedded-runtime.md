---

id: "embedded-runtime"
title: "Dolt SQL server lifecycle and security"
revision: 7
trailingNewlines: 0
description: "Explain how the Rust runtime manages a local Dolt SQL server and protects its data directory."
quadrant: explanation
---

# Dolt SQL server lifecycle and security

## Overview

The Rust library and CLI use a managed Dolt SQL server subprocess. The Rust crate does not link to Dolt's storage engine and does not use Go, Prisma, ICU, or a private stdin/stdout protocol. The external Dolt CLI is a runtime prerequisite on Windows, Linux, and macOS.

## Startup and connection flow

1. `DoltServer::start(data_root)` creates the data root if needed. If `<data_root>/source_wiki/.dolt` is absent, it runs `dolt init` in that directory.
2. The Rust process binds a temporary TCP listener to `127.0.0.1:0` to choose a free port, then starts `dolt sql-server` bound to `127.0.0.1` on that port. `DOLT_METRICS_DISABLED=1` is set for Dolt commands.
3. The first connection creates a random 32-character hexadecimal password and stores it in `<data_root>/.source-wiki-root-password`; on Unix the file is created with mode `0600`. The runtime authenticates as Dolt's local root user and revokes its SQL FILE privilege.
4. The server applies embedded SQL migrations, then creates a pooled Rust MySQL connection. `DoltServer::wiki()` returns a `Wiki` using that pool.
5. Dropping `DoltServer` kills and waits for its child process. Keep the server alive until all `Wiki` calls finish. The CLI owns the server for one command and shuts it down at command exit.

The server listens only on IPv4 loopback; it is not a remote database service. The secret file and database are local state and should be protected together. Dolt itself may log a `secure_file_priv` warning on startup; the runtime separately revokes FILE privilege from the SQL root account.

## Configuration and existing databases

The default data root is `.source-wiki/`; `DOLT_DATA_DIR` can select an absolute or project-relative directory. Executable discovery checks `SOURCE_WIKI_DOLT_BIN`, then `DOLT_BIN`, then `PATH` (using `dolt.exe` on Windows). Existing data directories are preserved. On first startup, the legacy default `.dolt/` root is moved to `.source-wiki/` and its database directory is renamed from `source_explainer` to `source_wiki` when the destination is absent. If both roots contain databases that cannot be safely reconciled, startup refuses to merge or overwrite them. On a pre-migration database, startup checks legacy table columns before recording the initial migration as a baseline instead of replaying table creation.

Migrations are ordered in `rust/src/server.rs` and embedded from `migrations/`. `_WikiMigration` records applied migration names. Keep applied SQL immutable and back up important data before schema upgrades; DDL may leave partial changes if a multi-statement migration fails.

Do not start independent processes against the same data root concurrently. See the [schema migration guide](../how-tos/schema-migrations.md), [Dolt schema reference](../reference/data-model.md), and [Rust API reference](../reference/api-reference.md).
