---
id: "repository-map"
title: "Repository and module map"
revision: 1
trailingNewlines: 0
quadrant: reference
---

# Repository and module map

The main data path runs from TypeScript callers through Prisma to the Go helper. This map identifies the source of truth for each behavior.

## Documentation ownership

The tracked Markdown under `wiki/` is the canonical home for project documentation. Pages in `docs/` are navigation indexes only; edit the linked wiki pages instead of maintaining duplicate explanations. A fresh local database is seeded from `wiki/` with `pnpm wiki sync import ./wiki` or `source-wiki update ./wiki`.

## Source tree

| Path | Responsibility |
| --- | --- |
| `src/index.ts` | Package exports: client factory, `Wiki`, sync class, schemas, and typed wiki errors. |
| `src/client.ts` | `createPrismaClient(dataDirectory?)`; chooses `.dolt`/`DOLT_DATA_DIR` and injects the adapter. |
| `src/wiki.ts` | Zod input schemas, CRUD/query/history behavior, revisions, soft deletes, and atomic `Edit` writes. |
| `src/embedded.ts` | Custom Prisma SQL adapter; launches the helper, frames stdin/stdout requests, and converts values/types. |
| `src/dolt.ts` | Resolves the platform helper and performs database initialization/migrations. |
| `src/cli.ts` | CLI parsing, page CRUD, init, prime context output, Markdown generation, and database lifecycle. |
| `src/prime.ts` | Active page/section context report and Markdown/JSON renderers. |
| `src/prime-guide.ts` | Built-in page CLI, Markdown workflow, Diataxis, and Mermaid C4 guidance emitted by `prime`. |
| `src/agent-instructions.ts` | Idempotently adds or updates the managed Source Wiki instructions block in `AGENTS.md`. |
| `src/sync.ts` | Markdown export/import, frontmatter, atomic file writes, and optimistic conflict handling. |
| `embedded/main.go` | Go helper modes (`version`, `init`, `migrate`, `serve`), embedded driver, migrations, SQL protocol. |
| `embedded/go.mod`, `embedded/go.sum` | Pin the Dolt embedded Go driver and engine dependencies. |
| `prisma/schema.prisma` | Prisma model and enum source; generated client output is ignored. |
| `prisma/migrations/` | Versioned SQL applied by the Go helper. |
| `scripts/build-embedded-dolt.sh` | Native Go/cgo helper build with host ICU and platform checks. |

## Tests and quality configuration

- `tests/wiki.schema.test.ts`: input limits and allowed quadrants.
- `tests/wiki.test.ts`: mutation behavior using mocked Prisma transactions.
- `tests/wiki.integration.test.ts`: fresh temporary Dolt DB, migrations, rollback, history, persistence across helper restart, and tracked-wiki import/export round trip with local-link checks.
- `tests/sync.test.ts`: Markdown round trip and stale-file conflicts.
- `tests/prime.test.ts`: page/section context and built-in command/documentation guide in Markdown and JSON.
- `tests/agent-instructions.test.ts`: managed instructions preservation, idempotence, and invalid-marker rejection.
- `tests/dolt.test.ts`: host helper resolution/version.
- `biome.json`, `tsconfig.json`, `vitest.config.ts`: lint, strict TS, and test configuration.
- `.github/workflows/quality.yml`: Ubuntu CI installs Go/ICU, validates Prisma, runs linters, builds, and tests.

## Generated and local state

`src/generated/prisma/`, `dist/`, `vendor/embedded-dolt/`, `.dolt/`, and `.env` are ignored local/build state. `pnpm build` creates the native helper, generates Prisma Client, and compiles `dist/`. The package includes compiled JS/declarations, the helper built on that host, Prisma schema, and migration SQL. Do not commit `.dolt/` data or generated helper binaries.

`DOLT_DATA_DIR` optionally changes the data root; the contained database name is fixed to `source_explainer`. `DATABASE_URL` is not used. `prisma.config.ts` has a placeholder MySQL URL for schema-only Prisma CLI tooling, not a live connection. See [Schema migrations](../how_to/schema-migrations.md).
