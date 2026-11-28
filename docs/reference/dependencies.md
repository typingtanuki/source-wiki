---

id: "dependencies"
title: "Runtime and build dependencies"
revision: 1
trailingNewlines: 0
description: "Distinguish Cargo-managed Rust crates from external runtime requirements and CI tooling."
quadrant: reference
---

# Runtime and build dependencies

## Overview

The crate is `source-explainer` (Rust library `source_explainer`) with the `source-wiki` executable. `rust/Cargo.toml` declares Rust 2024 edition and a minimum Rust version of 1.85; `rust/Cargo.lock` records the resolved dependency graph. Cargo dependencies do not include Dolt itself.

## Direct Rust dependencies

| Dependency | Role in this crate |
| --- | --- |
| `chrono` | UTC timestamps and serialized date/time fields. |
| `mysql` | SQL connection pool, queries, transactions, and migrations over Dolt's MySQL-compatible server protocol. Default features are disabled; the crate enables `minimal-rust`, `chrono`, and `derive`. |
| `serde`, `serde_json` | Model serialization and JSON CLI/frontmatter values. |
| `thiserror` | Typed server, wiki, and sync errors. |
| `uuid` | Random unique IDs for edits, temporary files, and generated local credentials. |
| `tempfile` (development only) | Isolated temporary project/data roots in tests. |

Version requirements are in `rust/Cargo.toml`; use `--locked` for reproducible Cargo installs/builds.

## External tools and platform scope

The Dolt CLI is required at runtime and for integration tests. The Rust program starts `dolt sql-server` locally; it does not link to the Dolt storage engine. `.github/workflows/quality.yml` installs Dolt separately on Linux, macOS, and Windows, then runs format, Clippy, tests, and a release build on each native runner. Dolt is installed from platform package/install channels rather than pinned by Cargo, so its version can change independently of `Cargo.lock`.

Node.js, pnpm, TypeScript, Prisma, Go, and ICU are not build dependencies for the Rust application. Git is needed by provenance review, not by ordinary page CRUD. See [Configuration](configuration.md), [Contribute and test](../how-tos/contribute-and-test.md), and the [platform build investigation](../investigations/native-platform-builds.md).
