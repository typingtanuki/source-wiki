---
id: "first-steps"
title: "Build and use the project wiki"
revision: 3
trailingNewlines: 0
quadrant: tutorial
---

# Build and use the project wiki

Welcome to the source-explainer wiki. This walkthrough gets the TypeScript tool running against this repository's local Dolt database, creates a page, and exports the wiki as Markdown.

## Start Dolt

Build the project to fetch the checksum-verified, platform-specific Dolt binary, then initialize the local database and private connection settings:

```sh
pnpm install
pnpm build
pnpm dolt:setup
```

In a separate terminal, keep the local SQL server running:

```sh
pnpm dolt:start
```

Apply the Prisma schema:

```sh
pnpm db:push
```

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

Every successful mutation is recorded in the edit history. The local `.env` holds the DB URL and is ignored by git; never copy its credential into wiki content.

## Export the wiki

```sh
pnpm wiki sync export ./wiki
pnpm lint:md
```

The generated Markdown is a readable projection of database state, not the database itself. See the how-to page before importing edits or resolving conflicts.
