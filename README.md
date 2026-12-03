# Source Wiki

Source Wiki is a Rust library and `source-wiki` CLI for maintaining a revision-aware project wiki in Dolt. It is designed to give AI coding agents project-specific knowledge and evidence-first guidance so they can produce more accurate, useful documentation. People can review and maintain the same wiki through the CLI. Wiki pages and sections have optimistic revisions and edit history; `docs/` is a generated Markdown projection. The Rust package is `source-wiki`; import its library as `source_wiki`.

## How Source Wiki improves project documentation

Source Wiki is designed for AI coding agents to turn evidence in a project—source code, configuration, tests, and build workflows—into useful, maintainable documentation. Its guidance prompts agents to verify facts against those sources, capture important behavior and relationships as focused wiki pages, and generate a Markdown projection that people can review. This produces more than a list of files: it makes the project's purpose, workflows, interfaces, constraints, and design decisions easier to find and understand.

The four Diátaxis quadrants keep pages useful for different reader needs:

- **Tutorials** teach through a guided path to a first successful result.
- **How-to guides** provide steps for completing a specific task.
- **Reference** pages provide precise facts about interfaces, configuration, and behavior.
- **Explanations** describe why the project works as it does, including architecture and trade-offs.

Keep each page focused on one subject. Use the root README to orient new readers and direct them to the right quadrant, rather than duplicating the detailed content.

## Prerequisites

- Rust 1.85 or newer. Install with [rustup](https://rustup.rs/).
- For source builds, the Dolt command-line executable on `PATH`. Install for [Linux](https://docs.dolthub.com/introduction/installation/linux), [Windows](https://docs.dolthub.com/introduction/installation/windows), or [macOS](https://docs.dolthub.com/introduction/installation/mac).
  
Manually run the **Package release** GitHub Actions workflow to create platform archives containing both `source-wiki` and Dolt. The packaged CLI finds the adjacent Dolt executable automatically; otherwise Dolt remains a runtime prerequisite.

Dolt is a separate runtime prerequisite. Source Wiki starts a local SQL server bound to loopback, uses a randomly selected port, applies embedded SQL migrations, authenticates with a generated root password stored under the data directory, and stops the server when the command or `DoltServer` owner exits. The `DOLT_DATA_DIR` environment variable selects the data root; it defaults to `.source-wiki/`. The Dolt database identifier is `source_wiki`. On first startup, the legacy `.dolt/source_explainer` data is moved and renamed when the new destination is absent; conflicting roots are not merged or overwritten. Keep this directory: it contains the wiki and credentials.

Set `SOURCE_WIKI_DOLT_BIN` or `DOLT_BIN` to the Dolt executable path when it is not discoverable on `PATH`.

## Install and use

Install the `source-wiki` executable globally from the repository root:

```sh
cargo install --path rust --locked
```

Ensure `$CARGO_HOME/bin` (by default `~/.cargo/bin`) is on `PATH`. To upgrade an existing install from a checkout, use `cargo install --path rust --locked --force`.

```sh
source-wiki init
source-wiki prime
```

Create and read a page:

```sh
source-wiki add '{"id":"first-steps","title":"First steps","quadrant":"tutorial","body":"Install Dolt and initialize the wiki.","description":"Set up and verify a local project wiki."}'
source-wiki read first-steps
```

Use `source-wiki update-page`, `update-section`, and deletion commands with the current revision returned by `read`. Updates and deletes are optimistic; stale revisions fail rather than overwrite newer data. `source-wiki generate` renders active pages and sections under `docs/`. Do not edit generated Source Wiki Markdown or frontmatter directly; author through the CLI and regenerate.

## Develop and verify

```sh
cargo fmt --manifest-path rust/Cargo.toml -- --check
cargo clippy --locked --manifest-path rust/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path rust/Cargo.toml
cargo build --locked --release --manifest-path rust/Cargo.toml
```

The quality workflow is configured to build, test, and run Clippy on native Windows, Linux, and macOS runners. Migration SQL lives under `migrations/` and is embedded in the Rust binary; see [configuration](docs/reference/configuration.md), [schema migration guidance](docs/how-tos/schema-migrations.md), the [CLI reference](docs/reference/cli-reference.md), and the [project overview](docs/explanations/project-overview.md).

## Documentation

### Tutorial

- [Tutorials](docs/tutorials/).

### How-to

- [Add Source Wiki to a project for AI-agent documentation](docs/how-tos/add-source-wiki-to-project.md).
- [How-to guides](docs/how-tos/).

### Reference

- [Reference pages](docs/reference/).

### Explanation

- [Explanations](docs/explanations/).

### Other project records

- [Investigations](docs/investigations/), [roadmap](docs/ROADMAP.md), and [release notes](docs/RELEASE_NOTES.md).
