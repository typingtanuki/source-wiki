---

id: "embedded-runtime"
title: "Embedded Dolt and Prisma runtime"
revision: 4
trailingNewlines: 0
description: "Explain the embedded Dolt and Prisma runtime."
quadrant: explanation
---

# Embedded Dolt and Prisma runtime

TypeScript is retained without running a Dolt SQL server. The bridge is a local Go child process because Dolt's embedded driver is a Go `database/sql` driver, while the project API and Prisma models remain TypeScript.

## Connection flow

1. `createPrismaClient()` builds a Prisma Client with the `EmbeddedAdapterFactory` in `src/embedded.ts`.
2. On the first Prisma connection, the factory resolves the native helper under `vendor/embedded-dolt/<os>-<arch>/` and spawns it with `serve --data-dir <root> --database source_explainer`.
3. Prisma sends SQL, argument values, and argument types to the adapter. The adapter writes one JSON request per line to helper stdin and awaits a matching response line on stdout.
4. The Go process opens Dolt through `github.com/dolthub/driver/v2`, runs SQL via `database/sql`, and returns column names, type names, rows, affected-row counts, or an error.
5. `$disconnect()` disposes the adapter, sends `close`, rolls back any remaining transactions, and exits the helper.

The pipe is private to the child process: the engine never binds a TCP socket. Dolt telemetry is disabled for both setup commands and runtime helpers.

## Protocol and conversions

The adapter supports `ping`, `query`, `execute`, `script`, `begin`, `commit`, `rollback`, and `close`. Requests carry unique IDs and optional transaction IDs. Values needing type-preserving JSON encoding use tagged payloads for dates, bytes, big integers, and decimals. Go decodes them into `database/sql` values and maps result metadata back to Prisma's MySQL `ColumnTypeEnum` values. The helper's line scanner accepts request lines up to 16 MiB; the application body limit is 1,000,000 characters.

Transactions use Dolt's embedded driver's `sql.Tx`; operations carrying the transaction ID execute against that transaction. The adapter advertises the `source_explainer` schema, 65,535 bind values, and no relation-join support. Dolt's driver supports default/serializable transaction isolation; other explicit isolation levels are rejected. The wiki uses Prisma interactive transactions for content plus edit-history atomicity.

## Process, data, and packaging boundaries

One Prisma client owns one helper process. Do not concurrently open a data directory from multiple clients/processes; the embedded driver and Dolt data files are not a server-style shared connection pool. A helper failure rejects outstanding adapter requests; callers should disconnect clients when finished. This is not a remote database adapter and does not accept a MySQL URL.

The helper is built from `embedded/` by `scripts/build-embedded-dolt.sh`. Builds require Go 1.26.5+, `pkg-config`, and ICU development headers/libraries; cgo links ICU shared libraries that must be compatible at runtime. Build on the target Linux/macOS amd64/arm64 host. The generated binary is ignored in `vendor/embedded-dolt/` but included in a package build.

`source-wiki init` runs the helper's `init` and `migrate` modes; normal queries run `serve`. Migration bookkeeping is described in [Schema migrations](../how-tos/schema-migrations.md). For the TypeScript API, see [API reference](../reference/api-reference.md).
