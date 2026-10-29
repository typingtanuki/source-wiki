---
id: "cli-reference"
title: "CLI and input reference"
revision: 7
trailingNewlines: 0
quadrant: reference
---

# CLI and input reference

The repository CLI is `pnpm wiki <command>` after `pnpm build`; the package exposes `source-wiki`. Install it locally for testing with `pnpm deploy:global`. Run `source-wiki init` to initialize the current project's local database and add managed agent instructions to `AGENTS.md`. `source-wiki prime` prints all active wiki pages and sections as Markdown or JSON for agent context. `source-wiki generate` exports the database wiki as Markdown; `source-wiki update` imports Markdown edits and then exports the normalized wiki. The database is under `.dolt/` in the project root, or `DOLT_DATA_DIR` when set.

## Commands

| Command | Arguments | Behavior |
| --- | --- | --- |
| `init` | `[project-directory]` | Initialize the project's local Dolt database and apply migrations; safely rerunnable. Adds or updates a managed Source Wiki block in `AGENTS.md`. |
| `prime` | `[--json]` | Requires an initialized database. Print all active pages and sections, including complete Markdown bodies, for agent context. |
| `generate` | `[output-directory]` | Requires an initialized database. Export active pages and sections as Markdown; defaults to `./wiki/`. Does not scan source files or create wiki content. |
| `update` | `[directory]` | Import Markdown then export the normalized projection; defaults to `./wiki` and accepts a project root containing `wiki/`. |
| `setup` | none | Legacy name for database initialization and migration. |
| `list` | `[search text]` | Active pages ordered by quadrant and ID; optional trimmed substring over ID/title/body. |
| `read` | `<page-id>` | Print an active page and its active sections; prints `null` if absent/deleted. `get` is a compatibility alias. |
| `add` | `'<page-json>'` | Create a page at revision 1 and its create-history entry atomically. |
| `delete` | `<page-id>` | Soft-delete the page using its current revision; retains history. |
| `history` | `<page-id>` | All page and section edit rows ordered by timestamp then ID, including soft-deleted content history. |
| `create-page` | `'<json>'` | Compatibility alias for `add`. |
| `update-page` | `'<json>'` | Update title/quadrant/body at an expected revision and append history. |
| `delete-page` | `'<json>'` | Soft-delete the page at an expected revision and retain its history. |
| `create-section` | `'<json>'` | Create a page-scoped section at revision 1; increment the parent page revision. |
| `update-section` | `'<json>'` | Update a section at its expected revision; increment section and page revisions. |
| `delete-section` | `<page-id> <section-id> <expected-revision>` | Soft-delete a section at its expected revision; increment section and page revisions. |
| `sync export` | `<directory>` | Write active pages/sections as Markdown; do not remove obsolete files. |
| `sync import` | `<directory>` | Import new or revision-matching content; return changed page/section IDs. |

Examples:

```sh
pnpm deploy:global
source-wiki init
source-wiki prime
source-wiki prime --json
source-wiki list
source-wiki read first-steps
source-wiki add '{"id":"release-notes","title":"Release notes","quadrant":"reference","body":"Version 1."}'
source-wiki update-page '{"id":"release-notes","expectedRevision":1,"body":"Version 1.1."}'
source-wiki delete release-notes
source-wiki generate
# edit a file under wiki/<quadrant>/
source-wiki update
pnpm wiki history first-steps
pnpm wiki create-section '{"pageId":"first-steps","id":"verify","title":"Verify setup","body":"Run the test suite."}'
pnpm wiki update-section '{"pageId":"first-steps","id":"verify","expectedRevision":1,"body":"Run pnpm test."}'
pnpm wiki delete-section first-steps verify 2
```

`prime` prepends wiki commands and a **normative documentation checklist**. It distinguishes requirements for every project from requirements triggered by an API, CLI, shell scripts, database, build, or CI/CD workflow. This project has a TypeScript API, CLI, shell build script, embedded database, build, and CI workflow, so those conditional references/how-tos apply. It requires a directory-purpose repository map (not a per-file list) and a project-specific Mermaid C4 system-context diagram; its Mermaid syntax template is explicitly illustrative and does not satisfy that requirement. `prime --json` includes the same guide in its `guide` field. Active page and section content follows; deleted content remains available through `history` but is not current context. `generate` exports database state to Markdown without importing files or scanning source. Use `update` to import edited Markdown and refresh revision metadata.

JSON is one shell argument. The examples use POSIX single-quote syntax; in shells with different quoting rules, pass equivalent JSON. `pnpm db:migrate` is an alias for setup/migration application, not a Prisma network migration command. See [Schema migrations](../how_to/schema-migrations.md).

## Input, output, and failures

Mutation payloads are JSON objects. Required and optional fields, limits, returns, and errors are documented in the [API reference](api-reference.md). Updates/deletes require a positive integer `expectedRevision`. The CLI writes pretty JSON to stdout for non-undefined results; `init` reports the database path, `setup` is silent, and errors go to stderr with a nonzero exit status. A duplicate ID is a database constraint error, not `WikiConflictError`.

The implementation validates IDs as 1–191 characters matching `^[A-Za-z0-9][A-Za-z0-9._-]*$`, trims titles to 1–255 non-whitespace characters without CR/LF, limits Markdown bodies to 1,000,000 characters, and caps optional actor/message strings at 191/1,000 characters. See the [quadrant and identifier reference](cli-reference/quadrant-and-ids.md).

## Quality commands

```sh
pnpm exec prisma validate
pnpm lint
pnpm lint:md
pnpm build
pnpm test
```

The integration tests create a temporary embedded Dolt database; they do not need a server or the repository's `.dolt/` data. Build prerequisites are Go, pkg-config, and ICU; see [Contribute and test](../how_to/contribute-and-test.md).
