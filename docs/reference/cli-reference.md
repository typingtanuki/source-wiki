---

id: "cli-reference"
title: "Rust CLI and input reference"
revision: 27
trailingNewlines: 0
description: "Document the source-wiki CLI, its inputs, and revision-safe behavior."
quadrant: reference
---

# Rust CLI and input reference

Install globally from a checkout with `cargo install --path rust --locked`; add `--force` to upgrade an existing install. Ensure Cargo's bin directory (default `~/.cargo/bin` on Unix) is on `PATH`. For development, run `cargo run --manifest-path rust/Cargo.toml -- <command>`. The executable is named `source-wiki`. Dolt must be installed separately and available on `PATH`; set `SOURCE_WIKI_DOLT_BIN` or `DOLT_BIN` to select another executable. `DOLT_DATA_DIR` chooses the local data root and defaults to `.source-wiki/`. See [Configuration and local runtime](configuration.md) for path resolution and environment details. For the common user workflow, see the [CLI quick reference](cli.md).

`source-wiki init [technology ...]` initializes the local database, applies embedded SQL migrations, replaces the full technology-hint list, and updates the managed Source Wiki block in `AGENTS.md`. No technology names clears the list. Only `typescript` and `java` currently add specialized prime guidance; other names are stored without a hint section. The Dolt SQL server binds to loopback on an ephemeral port and is stopped when the command exits.

## Commands

| Command | Arguments | Behavior |
| --- | --- | --- |
| `init` | `[technology ...]` | Initialize the project database, apply migrations, replace the technology list, and update managed agent instructions. |
| `setup` | none | Silent legacy alias for initialization. |
| `prime` | `[--json]` | Requires an initialized database. Print active page IDs, quadrants, titles, optional descriptions, and authoring guidance; omit page and section bodies. |
| `review` | none | Requires an initialized database and Git. Compare recorded source paths with the working tree and print JSON review items; a result requests review but does not prove the page is wrong. |
| `audit` | `[project-directory]` | Read-only documentation audit that prints JSON findings and review questions. Does not access Dolt. |
| `list` | `[search text]` | Print active pages in quadrant/ID order; a term searches IDs, titles, and bodies. |
| `read`, `get` | `<page-id>` | Print an active page and its sections; prints `null` if absent or deleted. `get` aliases `read`. |
| `add`, `create-page` | `'<page-json>'` | Create a page at revision 1 and record its edit history. `create-page` aliases `add`. |
| `update-page` | `'<page-json>'` | Update fields using the current positive `expectedRevision`; supports optional description and complete provenance. |
| `delete` | `<page-id>` | Soft-delete an active page using its current revision. |
| `delete-page` | `'<page-json>'` | Soft-delete using `id` and `expectedRevision`. |
| `create-section` | `'<section-json>'` | Create a page-scoped section at revision 1; increments the parent page revision. |
| `update-section` | `'<section-json>'` | Update a section using its current revision; increments both revisions. |
| `delete-section` | `<page-id> <section-id> <expected-revision>` | Soft-delete a section using its current revision; increments both revisions. |
| `history` | `<page-id>` | Print all page and section edit snapshots, including soft-deleted content. |
| `generate` | `[output-directory]` | Requires an initialized database. Render active pages and sections as Markdown; defaults to `./docs`. Does not delete obsolete files. |
| `update` | `[--legacy] [--dry-run] [docs-directory]` | Explicitly import Markdown then regenerate the projection. `--legacy` infers IDs/titles from metadata-free files; `--dry-run` previews legacy changes without writes and requires `--legacy`. |

Examples (quote JSON according to your shell):

```sh
source-wiki init
source-wiki prime
source-wiki prime --json
source-wiki list
source-wiki read first-steps
source-wiki add '{"id":"release-notes","title":"Release notes","quadrant":"reference","body":"Version 1.","description":"A concise record of project releases."}'
source-wiki update-page '{"id":"release-notes","expectedRevision":1,"body":"Version 1.1."}'
source-wiki history release-notes
source-wiki generate
source-wiki update --legacy --dry-run docs
source-wiki update --legacy docs
source-wiki update
source-wiki help update
```

Mutation inputs are JSON objects; one shell argument must contain the complete JSON. See the [Rust API reference](api-reference.md) for input types and validation rules. The CLI writes pretty JSON to stdout for structured results, initialization status to stdout, and errors to stderr with a nonzero exit code. `setup` is silent. Unknown flags are rejected; use `source-wiki help [command]` or `<command> --help`.

## Input rules and failures

IDs are 1–191 ASCII characters matching `^[A-Za-z0-9][A-Za-z0-9._-]*$`. Titles are trimmed, contain 1–255 UTF-16 code units, and cannot contain CR/LF. Bodies are limited to 1,000,000 UTF-16 code units; empty bodies are allowed. Descriptions are optional, trimmed, non-empty when set, and at most 500 characters. Revisions must be positive integers. Actor/message limits are 191/1,000 characters. Quadrants are `tutorial`, `how_to`, `reference`, and `explanation`.

Page provenance is an all-or-none tuple: up to 100 unique project-relative `sourcePaths`, a 40- or 64-character hexadecimal Git hash in `sourceRevision`, and an ISO-8601 `verifiedAt`. On updates, omit all three to preserve them or pass all three as `null` to clear them. See [optional provenance and review](cli-reference/page-provenance.md).

`WikiError::NotFound` represents a missing/soft-deleted item; `WikiError::Conflict` represents a stale expected revision. Other validation and database errors remain distinguishable. Markdown imports parse every recognized input and preflight revisions before applying mutations in one SQL transaction; an import error rolls back its page and section writes. `update` exports after the database transaction commits, so if filesystem export fails, rerun `source-wiki generate` to repair the projection.

## Documentation audit

Run `source-wiki audit [project-directory]` without modifying files or database state. The report separates deterministic findings from review questions; it does not certify semantic accuracy or completeness.

## Quality commands

```sh
cargo fmt --manifest-path rust/Cargo.toml -- --check
cargo clippy --locked --manifest-path rust/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path rust/Cargo.toml
cargo build --locked --release --manifest-path rust/Cargo.toml
```

The CI workflow is configured to run these checks on native Windows, Linux, and macOS runners with Dolt installed. It does not publish binaries. See [Contribute and test](../how-tos/contribute-and-test.md) for setup and the [schema migration guide](../how-tos/schema-migrations.md) for SQL changes.
