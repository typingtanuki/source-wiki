---

id: "project-overview"
title: "Source Explainer project overview"
revision: 6
trailingNewlines: 0
description: "Introduce Source Explainer, its architecture, and boundaries."
quadrant: explanation
---

# Source Explainer project overview

Source Explainer is a TypeScript library and CLI for maintaining a local project wiki. Wiki pages and sections are stored in Dolt, edits are validated with Zod and committed with history through Prisma transactions, and the database can be projected to tracked Markdown files for human review.

## System at a glance

```mermaid
flowchart TB
    classDef person fill:#08427B,stroke:#073B6E,color:#FFFFFF;
    classDef system fill:#1168BD,stroke:#0F5DAA,color:#FFFFFF;
    classDef component fill:#438DD5,stroke:#2E75B5,color:#FFFFFF;
    classDef dataStore fill:#1168BD,stroke:#0F5DAA,color:#FFFFFF;
    classDef external fill:#999999,stroke:#888888,color:#FFFFFF;
    classDef boundary fill:none,stroke:#444444,stroke-dasharray: 5 5,color:#444444;

    maintainer["Project maintainer<br/>Person"]:::person
    subgraph source_explainer["Source Explainer system boundary"]
        direction TB
        cli["source-wiki CLI<br/>Entry point"]:::system
        api["TypeScript Wiki API<br/>Library entry point"]:::system
        wiki["Wiki domain, validation, and Markdown sync<br/>Component"]:::component
        prisma["Prisma Client and custom SQL adapter<br/>Component"]:::component
        helper["Go helper child process with Dolt driver<br/>Container"]:::component
        database["Embedded Dolt database<br/>Data store"]:::dataStore
        cli -->|invokes| wiki
        api -->|invokes| wiki
        wiki -->|queries and mutations| prisma
        prisma -->|NDJSON over local stdin and stdout| helper
        helper -->|reads and writes embedded SQL| database
    end
    markdown["Host project's tracked documentation Markdown<br/>External data store"]:::external
    maintainer -->|uses CLI or package API| cli
    maintainer -->|uses library| api
    wiki -->|imports and exports pages and sections| markdown
    class source_explainer boundary;
```

The helper is a child process, but it opens Dolt's Go engine directly; it does not start a MySQL-compatible server or listen on a network port. The TypeScript layer still defines and uses the application models through Prisma. See [Embedded runtime architecture](embedded-runtime.md) and [Data model](../reference/data-model.md).

## Documentation map

- [Build and use the wiki](../tutorials/first-steps.md): prerequisites, build, first setup, and first commands.
- [Maintain pages and Markdown](../how-tos/maintain-wiki.md): safe edits and synchronization workflow.
- [Contribute and test](../how-tos/contribute-and-test.md): source layout, development checks, and CI.
- [Schema migrations](../how-tos/schema-migrations.md): change Prisma models and apply SQL migrations.
- [CLI reference](../reference/cli-reference.md) and [API reference](../reference/api-reference.md): command and TypeScript contracts.
- [Repository map](../reference/repository-map.md): module responsibilities, source organization, and naming conventions.
- [Storage design](design-and-storage.md), [embedded runtime](embedded-runtime.md), and [Markdown sync model](markdown-sync.md): architectural decisions and boundaries.

## Core behavior

The Diátaxis quadrants are `tutorial`, `how_to`, `reference`, and `explanation`. Pages have stable path-safe IDs, titles, Markdown bodies, and revisions. Sections are addressed by page ID plus a stable section ID. All mutations create history records; updates/deletes require the caller's expected revision. Deletes are soft deletes.

The ignored `.dolt/` directory is the default durable database location. The tracked `docs/` directory is a Markdown projection, not the database of record. Import is explicit; a missing projection file never deletes database content.

## Scope and known boundaries

This is a local library/CLI, not an HTTP service. It does not expose `DATABASE_URL`, start a Dolt server, or support concurrent independent processes opening one data directory. The Go helper is built for the current Linux/macOS host and requires Go, pkg-config, and ICU at build time; compatible ICU libraries are required at runtime. Prisma's regular database migration service cannot use the private helper transport; checked-in SQL migrations are applied by the helper instead.
