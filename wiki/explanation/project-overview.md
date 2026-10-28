---
id: "project-overview"
title: "Source Explainer project overview"
revision: 2
trailingNewlines: 0
quadrant: explanation
---

# Source Explainer project overview

Source Explainer is a TypeScript library and CLI for maintaining a local project wiki. Wiki pages and sections are stored in Dolt, edits are validated with Zod and committed with history through Prisma transactions, and the database can be projected to tracked Markdown files for human review.

## System at a glance

```text
CLI / TypeScript consumer
          │
          ▼
      Wiki API ─── Zod validation
          │
          ▼
   Prisma Client (MySQL provider)
          │ custom adapter, NDJSON over stdin/stdout
          ▼
      Go helper ─── Dolt embedded SQL driver ─── .dolt/source_explainer
          │
          └── versioned SQL migration scripts

  WikiMarkdownSync ⇄ ./wiki/**/*.md
```

The helper is a child process, but it opens Dolt's Go engine directly; it does not start a MySQL-compatible server or listen on a network port. The TypeScript layer still defines and uses the application models through Prisma. See [Embedded runtime architecture](embedded-runtime.md) and [Data model](../reference/data-model.md).

## Documentation map

- [Build and use the wiki](../tutorial/first-steps.md): prerequisites, build, first setup, and first commands.
- [Maintain pages and Markdown](../how_to/maintain-wiki.md): safe edits and synchronization workflow.
- [Contribute and test](../how_to/contribute-and-test.md): source layout, development checks, and CI.
- [Schema migrations](../how_to/schema-migrations.md): change Prisma models and apply SQL migrations.
- [CLI reference](../reference/cli-reference.md) and [API reference](../reference/api-reference.md): command and TypeScript contracts.
- [Repository map](../reference/repository-map.md): module responsibilities, source organization, and naming conventions.
- [Storage design](design-and-storage.md), [embedded runtime](embedded-runtime.md), and [Markdown sync model](markdown-sync.md): architectural decisions and boundaries.

## Core behavior

The Diátaxis quadrants are `tutorial`, `how_to`, `reference`, and `explanation`. Pages have stable path-safe IDs, titles, Markdown bodies, and revisions. Sections are addressed by page ID plus a stable section ID. All mutations create history records; updates/deletes require the caller's expected revision. Deletes are soft deletes.

The ignored `.dolt/` directory is the default durable database location. The tracked `wiki/` directory is a Markdown projection, not the database of record. Import is explicit; a missing projection file never deletes database content.

## Scope and known boundaries

This is a local library/CLI, not an HTTP service. It does not expose `DATABASE_URL`, start a Dolt server, or support concurrent independent processes opening one data directory. The Go helper is built for the current Linux/macOS host and requires Go, pkg-config, and ICU at build time; compatible ICU libraries are required at runtime. Prisma's regular database migration service cannot use the private helper transport; checked-in SQL migrations are applied by the helper instead.
