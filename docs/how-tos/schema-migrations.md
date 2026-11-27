---

id: "schema-migrations"
title: "Add and apply SQL schema migrations"
revision: 5
trailingNewlines: 0
description: "Change the Dolt schema safely with ordered SQL migrations embedded in the Rust binary."
quadrant: how_to
---

# Add and apply SQL schema migrations

The Rust server applies checked-in SQL migrations from `migrations/` when it starts. Migration scripts are embedded with `include_str!` in `rust/src/server.rs`; there is no Prisma schema, generated ORM client, or network migration service.

## Add a migration

1. Create a new timestamp-prefixed directory under `migrations/`, for example `migrations/20270101120000_add_feature/`.
2. Add `migration.sql` with SQL supported by Dolt's MySQL-compatible server. Never edit a migration already applied to a data directory; add a new migration instead.
3. Register the migration name and `include_str!` path in the ordered `MIGRATIONS` list in `rust/src/server.rs`.
4. Add or update an isolated Dolt integration test for the changed schema/behavior. Run `cargo test --manifest-path rust/Cargo.toml`.
5. Back up and test with a disposable data root before deploying the new binary against important data.

## Startup behavior

`DoltServer::start(data_root)` initializes the Dolt database directory if needed, launches `dolt sql-server` on `127.0.0.1` with an ephemeral port, authenticates the local SQL connection, and applies each unrecorded script in order. The `_WikiMigration` table records the migration directory name and apply time only after the script succeeds.

For an existing pre-migration database, startup recognizes the legacy `Page`, `Section`, and `Edit` tables and verifies required columns before marking the initial migration as a baseline. It avoids replaying the initial `CREATE TABLE` statements over existing data. An incomplete schema is not marked as migrated.

## Failure and recovery

Dolt/MySQL DDL may apply statement by statement. A failed multi-statement migration can therefore leave partial schema changes even though the migration name is not recorded. Do not blindly rerun it. Stop the application, back up the data directory, inspect the current schema, and repair or restore it before retrying. Migration bookkeeping is not a Dolt commit and does not replace a database backup.

The Rust integration suite creates temporary data directories, applies migrations, exercises migration re-entry and the CLI, and verifies persisted history after restart. See [Contribute and test](contribute-and-test.md) for the full checks.
