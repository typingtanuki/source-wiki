---

id: "add-source-wiki-to-project"
title: "Add Source Wiki to a project for AI-agent documentation"
revision: 1
trailingNewlines: 0
description: "Install Source Wiki in a project, initialize its wiki and agent guidance, and use prime to guide evidence-based documentation work."
quadrant: how_to
---

# Add Source Wiki to a project for AI-agent documentation

Source Wiki is intended to be used by AI coding agents working with a project. It gives agents a durable, project-specific knowledge base and clear evidence-first documentation guidance, helping them produce more accurate and useful documentation instead of relying on a single prompt or guesswork. A person can review and edit the same wiki through the CLI.

## Install the CLI and Dolt

Build and install the CLI from a Source Wiki checkout with Rust 1.85 or newer:

```sh
cargo install --path rust --locked
```

The CLI also needs the Dolt executable at runtime. Install Dolt for your platform and make it available on `PATH`, or use a release package that includes Dolt. Verify that both commands are available:

```sh
source-wiki --help
dolt version
```

## Initialize the target project

Run initialization from the root of the project that the AI agent will document. Pass the complete set of technology names that should have specialized prime guidance; for example:

```sh
cd /path/to/your-project
source-wiki init typescript
source-wiki prime
```

`init` creates or upgrades the local Dolt wiki database and updates the managed Source Wiki instructions in the project's `AGENTS.md` (or the recognized agent instruction file). The technology arguments replace the complete saved list; repeat the full desired list when changing it. `typescript` and `java` have specialized guidance; unsupported names are retained as configuration but do not add specialized guidance. Running `source-wiki init` with no names clears the list. Initialization does not generate documentation pages for the project.

The wiki database and credentials live under `.source-wiki/` by default. Keep that local project data safe; do not check credentials or private wiki data into source control. `DOLT_DATA_DIR` can select a different data root.

## Use it in an AI-agent workflow

After initialization, the agent should read the managed instructions and run `source-wiki prime` before making project-specific claims. Prime exposes the active project wiki pages and the evidence-first authoring rules; it does not replace inspecting current source code. Agents should verify claims against the project's manifests, code, tests, and workflows, then manage wiki pages with `source-wiki add`, `update-page`, and section commands. Use `source-wiki generate` to render the database-backed pages into `docs/`. Do not directly edit generated wiki Markdown or its frontmatter.

To change the technology hints later, rerun initialization with the full desired list, for example `source-wiki init typescript java`. To remove all technology hints, run `source-wiki init`.
