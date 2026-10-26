---
id: "cli-reference"
title: "CLI and input reference"
revision: 4
trailingNewlines: 0
quadrant: reference
---

# CLI and input reference

The CLI is exposed as `pnpm wiki <command>` after `pnpm build`. Results are JSON on stdout; validation, conflict, and database failures go to stderr and return a non-zero status. The default database is `.dolt/` under the current project directory; set `DOLT_DATA_DIR` to use another location.

## Commands

| Command | Input | Result |
| --- | --- | --- |
| `setup` | Current Git repository | Initializes embedded Dolt and applies SQL migrations |
| `list [text]` | Optional substring query | Active pages, ordered by quadrant and ID |
| `get <page-id>` | Stable page ID | Active page with active sections |
| `history <page-id>` | Stable page ID | Page and section edit records in time order |
| `create-page '<json>'` | `id`, `title`, `quadrant`, `body` | New page at revision 1 |
| `update-page '<json>'` | `id`, `expectedRevision`, changed page fields | Updated page and incremented revision |
| `delete-page '<json>'` | `id`, `expectedRevision` | Soft-deleted page; history retained |
| `create-section '<json>'` | `pageId`, `id`, `title`, `body` | New section at revision 1 |
| `update-section '<json>'` | `pageId`, `id`, `expectedRevision`, changed fields | Updated section and incremented revisions |
| `delete-section '<json>'` | `pageId`, `id`, `expectedRevision` | Soft-deleted section; history retained |
| `sync export <dir>` | Wiki directory | Deterministic Markdown projection |
| `sync import <dir>` | Wiki directory | Imports non-conflicting files, returns changed IDs |

## Validation and metadata

Quadrants: `tutorial`, `how_to`, `reference`, `explanation`. IDs are 1–191 characters: start with an alphanumeric, followed by alphanumerics, `.`, `_`, or `-`. Titles are trimmed, non-empty, and at most 255 characters. Markdown bodies are limited to 1,000,000 characters.

`actor` (≤191 characters) and `message` (≤1,000 characters) are optional on mutations. Page and section updates/deletes require a positive integer `expectedRevision`. Invalid input fails before a write. `WikiConflictError` denotes stale revisions; `WikiNotFoundError` denotes absent or deleted targets. See `src/wiki.ts` for the Zod schemas and the package's exported API.

## Quality commands

Build on the target host with Go, pkg-config, and ICU installed, then run `pnpm wiki setup`, `pnpm lint`, `pnpm lint:md`, and `pnpm test`. Integration tests use an isolated temporary embedded Dolt database and do not require a running SQL server or `DATABASE_URL`.
