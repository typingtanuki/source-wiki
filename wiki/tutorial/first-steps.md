---
id: "first-steps"
title: "Build and use the project wiki"
revision: 4
trailingNewlines: 0
quadrant: tutorial
---

# Build and use the project wiki

Welcome to the source-explainer wiki. This walkthrough builds the TypeScript tool with an embedded Dolt Go engine, initializes this repository's local database, creates a page, and exports the wiki as Markdown.

## Build and initialize

Building requires Node.js 24, pnpm, Go 1.26.5+, pkg-config, and ICU development headers/libraries. On Ubuntu or Debian, install ICU and pkg-config with `sudo apt-get install libicu-dev pkg-config`. The runtime host also needs compatible ICU libraries.

```sh
pnpm install
pnpm build
pnpm wiki setup
```

The build compiles a native Go helper for the current host. Setup initializes `.dolt/` and applies the versioned SQL migrations. No Dolt SQL server, TCP listener, or `DATABASE_URL` is required.

## Explore the wiki

List pages and inspect a page with its current revision and sections:

```sh
pnpm wiki list
pnpm wiki get first-steps
```

Create and update content with the CLI. Updates require the current revision, which prevents silent overwrites when multiple agents edit the same page.

```sh
pnpm wiki create-page '{"id":"my-first-page","title":"My first page","quadrant":"tutorial","body":"Hello, wiki!","actor":"agent"}'
pnpm wiki update-page '{"id":"my-first-page","expectedRevision":1,"body":"Hello from revision two.","actor":"agent"}'
```

Every successful mutation is recorded in the edit history. Database files live in ignored `.dolt/`; set `DOLT_DATA_DIR` to change their location. Use one Prisma client per data directory at a time.

## Export the wiki

```sh
pnpm wiki sync export ./wiki
pnpm lint:md
```

The generated Markdown is a readable projection of database state, not the database itself. See the how-to page before importing edits or resolving conflicts.
