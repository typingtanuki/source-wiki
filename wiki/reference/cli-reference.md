---
id: "cli-reference"
title: "CLI and input reference"
revision: 5
trailingNewlines: 0
quadrant: reference
---

# CLI and input reference

The repository CLI is `pnpm wiki <command>` after `pnpm build`; the package also exposes the `project-wiki` executable. It uses the embedded database at `.dolt/` under the current working directory, or `DOLT_DATA_DIR` when set. No `DATABASE_URL`, database service, or port is read or opened.

## Commands

| Command | Arguments | Behavior |
| --- | --- | --- |
| `setup` | none | Initialize `source_explainer` if absent and apply unapplied migrations. Safe to rerun. |
| `list` | `[search text]` | Active pages ordered by quadrant and ID; optional trimmed substring over ID/title/body. |
| `get` | `<page-id>` | Active page and active sections ordered by section creation time; prints `null` if the page is absent/deleted. |
| `history` | `<page-id>` | All page and section edit rows ordered by timestamp then ID, including soft-deleted content history. |
| `create-page` | `'<json>'` | Create a page at revision 1 and its create-history entry atomically. |
| `update-page` | `'<json>'` | Update title/quadrant/body at an expected revision and append history. |
| `delete-page` | `'<json>'` | Soft-delete the page at an expected revision and retain its history. |
| `create-section` | `'<json>'` | Create a page-scoped section at revision 1; increment the parent page revision. |
| `update-section` | `'<json>'` | Update a section at its expected revision; increment section and page revisions. |
| `delete-section` | `'<json>'` | Soft-delete a section at its expected revision; increment section and page revisions. |
| `sync export` | `<directory>` | Write active pages/sections as Markdown; do not remove obsolete files. |
| `sync import` | `<directory>` | Import new or revision-matching content; return changed page/section IDs. |

Examples:

```sh
pnpm wiki setup
pnpm wiki list "embedded"
pnpm wiki get first-steps
pnpm wiki history first-steps
pnpm wiki create-page '{"id":"release-notes","title":"Release notes","quadrant":"reference","body":"Version 1."}'
pnpm wiki update-page '{"id":"release-notes","expectedRevision":1,"body":"Version 1.1."}'
pnpm wiki delete-page '{"id":"release-notes","expectedRevision":2}'
pnpm wiki create-section '{"pageId":"first-steps","id":"verify","title":"Verify setup","body":"Run the test suite."}'
pnpm wiki update-section '{"pageId":"first-steps","id":"verify","expectedRevision":1,"body":"Run pnpm test."}'
pnpm wiki delete-section '{"pageId":"first-steps","id":"verify","expectedRevision":2}'
pnpm wiki sync export ./wiki
pnpm wiki sync import ./wiki
```

JSON is one shell argument. The examples use POSIX single-quote syntax; in shells with different quoting rules, pass equivalent JSON. `pnpm db:migrate` is an alias for setup/migration application, not a Prisma network migration command. See [Schema migrations](../how_to/schema-migrations.md).

## Input, output, and failures

Mutation payloads are JSON objects. Required and optional fields, limits, returns, and errors are documented in the [API reference](api-reference.md). Updates/deletes require a positive integer `expectedRevision`. The CLI writes pretty JSON to stdout for non-undefined results; setup is silent on success. Errors go to stderr and set a nonzero exit status. A duplicate ID is a database constraint error, not `WikiConflictError`.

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
