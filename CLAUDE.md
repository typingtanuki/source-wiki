# Project Instructions for AI Agents

This file provides instructions and context for AI coding agents working on this project.

<!-- BEGIN SOURCE-WIKI MANAGED INSTRUCTIONS -->
## Source Wiki

Run `source-wiki init [technology ...]` to initialize the local Dolt database and replace its technology hints; no names clears the list. Then run `source-wiki prime` before answering project questions. Use `source-wiki list` and `source-wiki read` to inspect pages. Manage page and section content with `source-wiki add`, `update-page`, `delete`, `create-section`, `update-section`, and `delete-section`, always reading first and passing the current revision. Include a concise description when creating or updating a page.

Run `source-wiki generate` to render pages under `docs/`. Never edit generated Markdown or frontmatter directly; import external edits only with an explicit `source-wiki update` request. Organize root README links under the four Diátaxis headings (tutorials, how-to guides, reference, explanations); use the root README only for onboarding and navigation. Keep each page mono-thematic. For any folder `aaa` in `docs/` containing more than one Markdown page in its subtree, create the sibling `aaa.md` as a table of contents with links and short descriptions, and keep topic content on separate pages.
<!-- END SOURCE-WIKI MANAGED INSTRUCTIONS -->

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:1105d646 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->


## Build & Test

Install Rust 1.85+ and the Dolt CLI for the host platform. Build and test from the repository root:

```sh
cargo fmt --manifest-path rust/Cargo.toml -- --check
cargo clippy --locked --manifest-path rust/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path rust/Cargo.toml
cargo build --locked --release --manifest-path rust/Cargo.toml
```

The quality workflow is configured for native Windows, Linux, and macOS hosts. Dolt is a separate runtime prerequisite; `DOLT_DATA_DIR` selects the data root and defaults to `.dolt/`.

## Architecture Overview

The `rust/` crate provides the `source-wiki` CLI and library. `DoltServer` owns a loopback-only Dolt SQL server process, applies the embedded SQL migrations from `migrations/`, and exposes a `Wiki` backed by MySQL protocol connections. The Dolt database is canonical; `docs/` contains the generated Markdown projection.

## Conventions & Patterns

Keep validation, revisions, and edit-history writes together in `Wiki` transactions. Use the current revision for every update or deletion. Treat Markdown imports as explicit operations and preserve the database when files are missing. Author generated Source Wiki documentation through the CLI, never by editing its Markdown projection.
