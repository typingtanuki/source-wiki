---

id: "first-steps"
title: "Build and use the project wiki"
revision: 13
trailingNewlines: 0
description: "Install, initialize, and use a project wiki."
quadrant: tutorial
---

# Build and use the project wiki

This guide takes a clean checkout from installation through the first embedded-Dolt query. The project is primarily TypeScript: Prisma provides the ORM and MySQL query dialect, while a small Go helper hosts Dolt's embedded engine. No Dolt server, TCP port, or `DATABASE_URL` is used.

## Prerequisites

- Node.js 24 and pnpm 12.15.0 (the repository pins pnpm in `package.json`).
- Go 1.26.5 or newer, `pkg-config`, and ICU development headers/libraries. The helper uses cgo and links to the host ICU runtime.
- A supported native build host: Linux or macOS on amd64 or arm64. Build on the same platform that will run the package.

On Ubuntu or Debian, install the native build prerequisites with:

```sh
sudo apt-get install libicu-dev pkg-config
```

On macOS, install ICU and pkg-config with Homebrew. If ICU is keg-only, set `PKG_CONFIG_PATH` to its `lib/pkgconfig` directory. The build fails early if Go or ICU cannot be found.

## Build and initialize

From the repository root:

```sh
pnpm install
pnpm build
source-wiki init
source-wiki update
```

`pnpm build` compiles `embedded/main.go` into a host-specific helper under the ignored `vendor/embedded-dolt/` directory, generates the Prisma client, then compiles TypeScript. Setup creates the Dolt database under `.dolt/` and applies the checked-in migrations. A clean checkout has no `.dolt/` data, so import the tracked Markdown once to populate the new database. This seeds current content, not another database's edit history. On an existing database, imports use normal revision-conflict rules and do not overwrite divergent content.

The database path defaults to `.dolt/` in the current working directory. Set `DOLT_DATA_DIR` to use another data directory. The database itself is named `source_explainer` inside that root. Keep the data directory: it contains the wiki and should not be removed for routine builds or tests. Use source-wiki page/section commands to author content instead of editing generated Markdown directly; run `source-wiki generate` after mutations; see [Maintain pages and Markdown](../how-tos/maintain-wiki.md).

## First checks

```sh
source-wiki list
source-wiki read first-steps
source-wiki history first-steps
```

`list` prints active pages; `read` includes active sections; `history` includes prior edits even when an item is soft-deleted. Commands print JSON to stdout and return a non-zero exit status for errors.

## Create content

```sh
source-wiki add '{"id":"my-first-page","title":"My first page","quadrant":"tutorial","body":"Hello, wiki!","description":"A small page for first wiki experiments.","actor":"agent"}'
source-wiki create-section '{"pageId":"my-first-page","id":"setup","title":"Setup","body":"Install the prerequisites."}'
```

Every successful content mutation also records an edit-history row in the same Prisma transaction. Updates and deletes require the current revision; see [Maintain the wiki](../how-tos/maintain-wiki.md) before editing shared pages.

## Export the documentation

The database is canonical; `docs/` is its generated, tracked Markdown projection. Manage page and section content through `source-wiki` commands, then regenerate:

```sh
source-wiki generate
pnpm lint:md
```

See [Markdown synchronization](../explanations/markdown-sync.md) for file layout, preflighted imports, conflicts, and the remaining non-transactional apply boundary. For a complete tour, start at [Project overview](../explanations/project-overview.md).
