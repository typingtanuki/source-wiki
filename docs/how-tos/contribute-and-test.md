---

id: "contribute-and-test"
title: "Develop, test, and package the project"
revision: 6
trailingNewlines: 0
description: "Build, test, and package Source Explainer."
quadrant: how_to
---

# Develop, test, and package the project

## Prerequisites and build

Use Node.js 24, pnpm 12.15.0, Go 1.26.5+, pkg-config, and ICU development libraries. On Debian/Ubuntu, install `libicu-dev pkg-config`. On macOS, install ICU/pkg-config with Homebrew and expose ICU's pkg-config directory if necessary. Runtime also needs compatible ICU shared libraries because the native helper links ICU.

```sh
pnpm install
pnpm build
```

The build compiles the Go helper for the current host, generates Prisma Client from `prisma/schema.prisma`, then compiles the TypeScript project. The helper is placed in ignored `vendor/embedded-dolt/<goos>-<goarch>/`; package output includes the helper generated on the package build host. Build separately on each target platform; cgo+ICU is not cross-compiled by this script.

Initialize or update your local schema after build:

```sh
source-wiki init
# or
pnpm db:migrate
```

Setup uses `.dolt/` by default, or `DOLT_DATA_DIR`. Never delete `.dolt/` as a cleanup step unless you intentionally want to discard the local wiki.

## Source-change loop

1. Read the layer you are changing in [Repository map](../reference/repository-map.md); keep application rules in `src/wiki.ts`, transport conversions in `src/embedded.ts`, Go SQL protocol behavior in `embedded/main.go`, and model changes in Prisma schema/migrations.
2. Add/update tests with the behavior. Unit tests mock Prisma; integration tests create their own temporary Dolt database and remove it after use.
3. Run the relevant checks:

```sh
pnpm exec prisma validate
pnpm lint
pnpm lint:md
pnpm build
pnpm test
(cd embedded && go test ./... && go vet ./...)
```

1. If schema changed, add a versioned migration before applying setup; see [Schema migrations](schema-migrations.md).
2. For wiki documentation changes, use `source-wiki` page/section mutations and run `source-wiki generate`. Do not edit generated Markdown directly; use `source-wiki update` only for an explicitly requested external Markdown import.

## What CI exercises

`.github/workflows/quality.yml` runs on Ubuntu, installs Go and ICU development files, validates Prisma, runs Biome and Markdown lint, builds the native helper/client, and runs Vitest. Integration coverage includes fresh database setup, migration re-entry, transaction rollback, page/section history, persistence after a helper restart, and importing the tracked `docs/` tree into a fresh database before exporting and comparing the Markdown projection. The test also checks that local wiki links resolve. It does not use the developer's `.dolt/` or an external database server.

## Package contents

`pnpm pack --dry-run` runs the build and should include `dist/src/`, the host-specific helper, `prisma/schema.prisma`, and `prisma/migrations/`. Generated files and the helper are ignored in Git but included in the built package. A package built on one OS/architecture is not a universal binary; build the package on its target host.
