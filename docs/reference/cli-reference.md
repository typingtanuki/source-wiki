---

id: "cli-reference"
title: "CLI and input reference"
revision: 18
trailingNewlines: 0
description: "Document CLI commands, inputs, outputs, and failures."
quadrant: reference
---

# CLI and input reference

The repository CLI is `pnpm wiki <command>` after `pnpm build`; the package exposes `source-wiki`. Install it locally for testing with `pnpm deploy:global`. Run `source-wiki init [technology ...]` to initialize the current project's local database, update managed agent instructions in `AGENTS.md`, and replace the complete technology-hint list stored in Dolt. For example, `source-wiki init typescript java` enables both supported technology-specific hint sets; rerunning with no names clears the list. Other technology names are retained but add no specialized prime hints unless the tool supports them. `source-wiki prime` migrates the local database if needed and prints only each active page's ID, quadrant, title, and optional short description; page and section content is omitted in Markdown and JSON. Page and section content is authored through CLI mutation commands; `source-wiki generate` renders it under `docs/`, mapping `tutorial` → `tutorials/`, `how_to` → `how-tos/`, `reference` → `reference/`, and `explanation` → `explanations/`. Do not edit generated Markdown directly. `source-wiki update` imports Markdown carrying Source Wiki metadata. For legacy documents without Source Wiki frontmatter, use `source-wiki update --legacy --dry-run [docs-directory]` to preview inferred pages and sections before applying them with `source-wiki update --legacy [docs-directory]`. Neither mode is normal page authoring. The database is under `.dolt/` in the project root, or `DOLT_DATA_DIR` when set.

## Commands

| Command | Arguments | Behavior |
| --- | --- | --- |
| `init` | `[technology ...]` | Initialize the current project's local Dolt database, apply migrations, and replace the configured technology list in Dolt. No names clears the list. Adds or updates a managed Source Wiki block in `AGENTS.md`. |
| `prime` | `[--json]` | Migrates the initialized database if needed. Print only each active page's ID, quadrant, title, and optional short description; omit page and section bodies. |
| `audit` | `[project-directory]` | Read-only check of documentation structure and local links; prints JSON findings and review questions. Defaults to the current project. |
| `generate` | `[output-directory]` | Requires an initialized database. Export active pages and sections as Markdown; defaults to `./docs/`. Does not scan source files or create wiki content. |
| `update` | `[--legacy] [--dry-run] [docs-directory]` | Import Markdown then export the normalized projection; defaults to `./docs` and accepts a project root containing `docs/`. `--legacy` infers IDs from filenames and titles from H1 headings (or filenames) for metadata-free docs. `--dry-run` previews the create/update plan without database or filesystem writes and requires `--legacy`. |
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

Examples:

```sh
pnpm deploy:global
source-wiki init
source-wiki prime
source-wiki prime --json
source-wiki list
source-wiki read first-steps
source-wiki add '{"id":"release-notes","title":"Release notes","quadrant":"reference","body":"Version 1.","description":"A concise record of project releases."}'
source-wiki update-page '{"id":"release-notes","expectedRevision":1,"body":"Version 1.1.","description":"Tracks published release changes."}'
source-wiki delete release-notes
source-wiki generate
# preview metadata-free legacy Markdown without applying changes
source-wiki update --legacy --dry-run docs
# apply the reviewed legacy migration
source-wiki update --legacy docs
# explicit import of externally edited Markdown with Source Wiki metadata
source-wiki update
pnpm wiki history first-steps
pnpm wiki create-section '{"pageId":"first-steps","id":"verify","title":"Verify setup","body":"Run the test suite."}'
pnpm wiki update-section '{"pageId":"first-steps","id":"verify","expectedRevision":1,"body":"Run pnpm test."}'
pnpm wiki delete-section first-steps verify 2
```

Use `source-wiki help <command>` or `<command> --help` for command-specific usage; `--help` and `-h` are recognized command flags. Unknown flags fail instead of becoming path/argument values. `prime` prepends Source Wiki commands and a **normative documentation checklist**. It requires every non-standard or project-unique feature and behavior to have an explanation that starts with an overview and is detailed and exhaustive enough for independent review without source-code access. It distinguishes requirements for every project from requirements triggered by an API, CLI, shell scripts, database, build, or CI/CD workflow. This project has a TypeScript API, CLI, shell build script, embedded database, build, and CI workflow, so those conditional references/how-tos apply. It requires a directory-purpose repository map (not a per-file list) and a project-specific Mermaid C4 system-context diagram; its Mermaid syntax template is explicitly illustrative and does not satisfy that requirement. `prime --json` includes the same guide in its `guide` field. The page list contains only quadrant, title, and optional description; read a page for full content.  deleted content remains available through `history` but is not current context. `generate` exports database state to Markdown without importing files or scanning source. Prime includes active pages from the current project's local wiki, not static project facts from the Source Wiki tool's own repository. The guide requires verifying claims against this repository and its manifests, lockfiles, toolchain pins, workflows, code, and history before reusing or adding them. Use `update` only for explicit imports; normal page authoring uses CLI mutations.

JSON is one shell argument. The examples use POSIX single-quote syntax; in shells with different quoting rules, pass equivalent JSON. `pnpm db:migrate` is an alias for setup/migration application, not a Prisma network migration command. See [Schema migrations](../how-tos/schema-migrations.md).

## Input, output, and failures

Mutation payloads are JSON objects. Required and optional fields, limits, returns, and errors are documented in the [API reference](api-reference.md). Updates/deletes require a positive integer `expectedRevision`. The CLI writes pretty JSON to stdout for non-undefined results; `init` reports the database path, `setup` is silent, and errors go to stderr with a nonzero exit status. A duplicate ID is a database constraint error, not `WikiConflictError`.

The implementation validates IDs as 1–191 characters matching `^[A-Za-z0-9][A-Za-z0-9._-]*$`, trims titles to 1–255 non-whitespace characters without CR/LF, limits Markdown bodies to 1,000,000 characters, and caps optional actor/message strings at 191/1,000 characters. See the [quadrant and identifier reference](cli-reference/quadrant-and-ids.md).

## Evidence gathering

The `prime` guide directs authors to inventory entry points and integrations, trace important operations and failures, record evidence and uncertainty, and check examples against the real interface before publishing.

## Documentation audit

Run `source-wiki audit [project-directory]` to inspect the project without modifying its database or files. The JSON report separates deterministic `findings` from `review` questions; it does not certify semantic accuracy or completeness. Resolve applicable findings and review capability-dependent requirements against the project.

## Quality commands

```sh
pnpm exec prisma validate
pnpm lint
pnpm lint:md
pnpm build
pnpm test
```

`@biomejs/biome` is a runtime dependency because `generate` and successful `update` exports validate all rendered Markdown before writing. Formatter failures or changes to Source Wiki frontmatter abort the export.

The integration tests create a temporary embedded Dolt database; they do not need a server or the repository's `.dolt/` data. Build prerequisites are Go, pkg-config, and ICU; see [Contribute and test](../how-tos/contribute-and-test.md).
