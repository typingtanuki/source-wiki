---

id: "project-overview"
title: "Source Wiki project overview"
revision: 12
trailingNewlines: 0
description: "Introduce the Rust CLI/library, Dolt runtime, data flow, and supported platform checks."
quadrant: explanation
---

# Source Wiki project overview

## Overview

Source Wiki is a Rust library and `source-wiki` CLI for maintaining a local project wiki. Wiki pages, sections, revisions, and edit history live in Dolt. The Rust runtime manages a loopback-only Dolt SQL server process, and `docs/` is a generated Markdown projection.

## System at a glance

```mermaid
flowchart TB
    maintainer["Project maintainer<br/>Person"]
    subgraph source_wiki["Source Wiki boundary"]
        direction TB
        cli["source-wiki CLI<br/>Entry point"]
        api["Rust library API<br/>Entry point"]
        wiki["Wiki operations, validation, and Markdown sync<br/>Rust component"]
        mysql["MySQL protocol client<br/>Rust component"]
        server["Dolt SQL server subprocess<br/>External executable"]
        database[("source_wiki<br/>Dolt database")]
        cli --> wiki
        api --> wiki
        wiki --> mysql
        mysql -->|loopback TCP| server
        server -->|SQL reads and writes| database
    end
    markdown["Project docs/ Markdown<br/>Generated projection"]
    maintainer -->|uses| cli
    maintainer -->|uses| api
    wiki -->|imports and exports| markdown
```

`DoltServer` starts the external Dolt process on `127.0.0.1` and an ephemeral port, applies embedded SQL migrations, and owns the process lifetime. The CLI creates and drops this server for each command; library callers keep it alive while using the returned `Wiki`. See [Dolt runtime lifecycle](embedded-runtime.md) and the [Dolt schema](../reference/data-model.md).

## Documentation map

- [Build and use the wiki](../tutorials/first-steps.md): install Rust/Dolt, initialize a local database, and create content.
- [Maintain pages and Markdown](../how-tos/maintain-wiki.md): revision-safe authoring, synchronization, and conflict recovery.
- [Contribute and test](../how-tos/contribute-and-test.md): Rust commands, integration tests, and native CI matrix.
- [Schema migrations](../how-tos/schema-migrations.md): add ordered SQL migrations.
- [CLI quick reference](../reference/cli.md), [full CLI reference](../reference/cli-reference.md), and [API reference](../reference/api-reference.md): command and Rust library contracts.
- [Feature list](../explanations/feature-list.md) and [architecture decision](../reference/adr.md): current capabilities and accepted design.
- [Data model concepts](../reference/data-models.md) and [runtime dependencies](../reference/dependencies.md): entities, crate dependencies, and Dolt prerequisite.
- [Configuration and local runtime](../reference/configuration.md): install/upgrade commands, environment variables, and local data/security boundaries.
- [Repository map](../reference/repository-map.md): Rust modules, migrations, and CI.
- [Storage design](design-and-storage.md), [Dolt runtime](embedded-runtime.md), and [Markdown sync](markdown-sync.md): architecture and failure boundaries.

## Core behavior

Quadrants are `tutorial`, `how_to`, `reference`, and `explanation`. Pages have stable path-safe IDs, titles, Markdown bodies, and revisions; sections use IDs scoped to a page. Mutations require expected revisions and append edit-history snapshots in the same SQL transaction. Deletes are soft deletes.

The default ignored data root is `.source-wiki/`; `DOLT_DATA_DIR` selects another root. The database name is `source_wiki`. An existing `.dolt/` root and `source_explainer` database directory are moved/renamed on first startup when the destination is absent; conflicting roots are not merged. Source Wiki documentation in `docs/` is derived from the database; missing Markdown files never delete database content.

## Boundaries

This is a local library/CLI, not an HTTP service. Dolt is a separate executable prerequisite; its managed SQL server binds only to loopback. Protect the data directory and avoid concurrent independent processes using the same root. The CI workflow is configured to build and test on native Windows, Linux, and macOS runners; it does not produce prebuilt release binaries.
