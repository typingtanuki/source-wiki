---

id: "contribute-and-test"
title: "Develop, test, and build the project"
revision: 8
trailingNewlines: 0
description: "Build and verify the Rust CLI and library on supported host platforms."
quadrant: how_to
---

# Develop, test, and build the project

## Prerequisites

Install Rust 1.85 or newer and the Dolt CLI for your host operating system. Dolt is available for [Linux](https://docs.dolthub.com/introduction/installation/linux), [Windows](https://docs.dolthub.com/introduction/installation/windows), and [macOS](https://docs.dolthub.com/introduction/installation/mac). The Rust crate uses the MySQL protocol to connect to the local Dolt SQL server; Go, ICU, Prisma, and Node.js are not build requirements.

## Build and test

From the repository root:

```sh
cargo fmt --manifest-path rust/Cargo.toml -- --check
cargo clippy --locked --manifest-path rust/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path rust/Cargo.toml
cargo build --locked --release --manifest-path rust/Cargo.toml
```

Install the CLI from a checkout with cargo install --path rust. The executable is source-wiki. SQL migrations are included at compile time from migrations/; there is no generated ORM client or native helper build.

## Source-change loop

1. Read the [repository map](../reference/repository-map.md) and trace the behavior through rust/src/. Keep schema changes in a new, ordered SQL migration and register it in rust/src/server.rs.
2. Add focused unit tests for deterministic parsing/validation and Dolt integration tests for persistence, revision conflicts, migration behavior, and transaction rollback. Integration tests use temporary data roots and skip only when Dolt is unavailable.
3. Run formatting, Clippy, and the Rust test suite above. The test suite exercises a real local Dolt SQL server when the Dolt CLI is installed.
4. For Source Wiki documentation, update pages through the source-wiki CLI and run source-wiki generate; do not edit generated docs/ Markdown directly.

## Cross-platform checks

.github/workflows/quality.yml configures native Windows, Linux, and macOS runners. Each installs Dolt separately, then runs formatting, Clippy, tests, and a release build. This verifies native builds on those runners; it does not publish release artifacts or guarantee cross-compilation between operating systems.

## Local data and runtime

The default data root is .source-wiki/; set DOLT_DATA_DIR to use another location. The database is named source_wiki. First startup migrates the old `.dolt/` root and `source_explainer` database directory when the new destination is absent. The CLI starts a loopback-only Dolt SQL server on an ephemeral port for each command. Do not delete the data root during ordinary builds/tests or run independent processes against the same data directory concurrently.
