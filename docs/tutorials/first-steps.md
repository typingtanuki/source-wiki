---

id: "first-steps"
title: "Build and use the project wiki"
revision: 18
trailingNewlines: 0
description: "Install, initialize, and use a project wiki with Rust and Dolt."
quadrant: tutorial
---

# Build and use the project wiki

This guide takes a clean checkout from installation through a first local wiki query. The Rust CLI and library use Dolt through its MySQL-compatible SQL server; Dolt is a separate executable, not a Rust library dependency.

## Prerequisites

- Rust 1.85 or newer.
- The Dolt CLI installed and available on PATH. Follow the official [Linux](https://docs.dolthub.com/introduction/installation/linux), [Windows](https://docs.dolthub.com/introduction/installation/windows), or [macOS](https://docs.dolthub.com/introduction/installation/mac) instructions.
- Git is required only for the source-wiki review command.

Set SOURCE_WIKI_DOLT_BIN or DOLT_BIN if Dolt is not discoverable on PATH. DOLT_DATA_DIR selects the database data root; it defaults to .source-wiki/ in the project directory. Keep this directory: it contains the database and generated connection credentials. On first startup, an existing `.dolt/` root and `source_explainer` database directory are moved/renamed if the new destination is absent; conflicting roots are not merged.

## Install, initialize, and upgrade

From the repository root, install the CLI globally using the versions in `Cargo.lock`:

```sh
cargo install --path rust --locked
```

Ensure `$CARGO_HOME/bin` (by default `~/.cargo/bin` on Linux/macOS or `%USERPROFILE%\.cargo\bin` on Windows) is on `PATH`. To upgrade an existing install from a checkout, use `cargo install --path rust --locked --force`.

Initialize the current project's local wiki and load its guidance:

```sh
source-wiki init
source-wiki prime
```

Initialization creates the source_wiki Dolt database, applies the embedded SQL migrations, stores the complete technology-hint list, and updates managed agent instructions. With no technology names the list is cleared. The CLI starts a Dolt SQL server bound to loopback on an ephemeral port and stops it when the command exits; do not run separate processes against the same data root concurrently.

The database remains canonical. Page and section mutations append edit history in the same SQL transaction. Use the returned revision for later updates and deletions.

## Create content

```sh
source-wiki add '{"id":"my-first-page","title":"My first page","quadrant":"tutorial","body":"Hello, wiki!","description":"A small page for first wiki experiments."}'
source-wiki read my-first-page
source-wiki history my-first-page
```

Sections use stable IDs scoped to a page. Read first so you can pass the current section revision:

```sh
source-wiki create-section '{"pageId":"my-first-page","id":"setup","title":"Setup","body":"Install Rust and Dolt."}'
```

## Generate and verify documentation

Use the CLI to author pages and sections, then render the Markdown projection. Do not edit generated files or frontmatter directly.

```sh
source-wiki generate
source-wiki audit .
cargo test --manifest-path rust/Cargo.toml
```

See [Configuration and local runtime](../reference/configuration.md) for global installation and settings, [Markdown synchronization](../explanations/markdown-sync.md) for import/conflict recovery, and the [project overview](../explanations/project-overview.md) for runtime architecture.
