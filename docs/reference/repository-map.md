---

id: "repository-map"
title: "Rust repository and module map"
revision: 8
trailingNewlines: 0
description: "Explain Rust modules, migration ownership, CI, and generated documentation."
quadrant: reference
---

# Rust repository and module map

The Rust crate is organized by behavior rather than as a file-by-file catalog.

## Documentation ownership

The Dolt database is the source of truth for Source Wiki pages; `docs/` is the generated, tracked Markdown projection. Author pages and sections through `source-wiki` commands and render them with `source-wiki generate`. Never edit generated Markdown or frontmatter directly. Use `source-wiki update` only for an explicit Markdown import.

## Source structure

- `rust/src/wiki.rs`: models, validation, SQL queries, optimistic revisions, mutations, and edit history.
- `rust/src/server.rs`: Dolt executable discovery, local SQL server lifecycle, credentials, and embedded migration registry.
- `rust/src/cli.rs` and `rust/src/main.rs`: command parsing, workflow dispatch, and the `source-wiki` binary.
- `rust/src/sync.rs`: frontmatter serialization, Markdown export/import, legacy preview, and safe paths.
- `rust/src/prime.rs`, `review.rs`, and `audit.rs`: prime context, Git provenance review, and read-only documentation audit.
- `rust/src/agent_instructions.rs`: managed Source Wiki instructions in `AGENTS.md`.
- `migrations/`: ordered SQL migrations embedded in the Rust binary.
- `rust/tests/dolt_integration.rs`: tests using isolated temporary Dolt data directories, including CLI and rollback scenarios.
- `.github/workflows/quality.yml`: native Windows/Linux/macOS build and test matrix.
- `docs/`: generated Source Wiki pages under the Diátaxis folders, plus repository-maintained `docs/ROADMAP.md`, `docs/RELEASE_NOTES.md`, and `docs/investigations/`; root `README.md` is repository-maintained.

## Rust conventions and local state

Rust modules and functions use `snake_case`; types and traits use `PascalCase`; constants use `SCREAMING_SNAKE_CASE`. `Cargo.toml` and the tracked `Cargo.lock` define the crate and reproducible dependency resolution. CI uses stable Rust with formatting and Clippy components.

The ignored `rust/target/` contains build products. The ignored `.source-wiki/` is local database state; `DOLT_DATA_DIR` selects another data root and the database name is fixed to `source_wiki`. Dolt is an external CLI prerequisite. The runtime does not use TypeScript, Prisma, Go, ICU, or `DATABASE_URL`.
