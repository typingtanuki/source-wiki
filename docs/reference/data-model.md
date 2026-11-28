---

id: "data-model"
title: "Dolt schema reference"
revision: 12
trailingNewlines: 0
description: "Describe the Dolt tables, revisions, history, provenance, and SQL migrations."
quadrant: reference
---

# Dolt schema reference

The Rust runtime applies checked-in SQL migrations from `migrations/` to the Dolt database using the MySQL protocol. There is no Prisma schema or generated ORM client. `rust/src/wiki.rs` owns row mapping, validation, and the data operations; `rust/src/server.rs` embeds and applies the migrations. For entity relationships and lifecycle, see [Data model concepts](data-models.md).

## Enumerations

- `quadrant`: `tutorial`, `how_to`, `reference`, or `explanation`.
- `Edit.operation`: `create`, `update`, or `delete`.
- `Edit.target`: `page` or `section`.

## `Page`

| Field | SQL type/constraint | Meaning |
| --- | --- | --- |
| `id` | `VARCHAR(191)`, primary key | Stable path-safe page ID. |
| `title` | `VARCHAR(255)` | Display title, trimmed by Rust validation. |
| `quadrant` | enum | Diátaxis category. |
| `body` | `LONGTEXT` | Markdown body. |
| `revision` | integer, default 1 | Optimistic token; page and section mutations increment it. |
| `createdAt`, `updatedAt` | `DATETIME(3)` | Creation/update times. |
| `deletedAt` | nullable `DATETIME(3)` | Soft-delete marker. |
| `description` | nullable `VARCHAR(500)` | Concise summary displayed by prime. |
| `sourcePaths` | nullable `LONGTEXT` | JSON array of project-relative source paths. |
| `sourceRevision` | nullable `VARCHAR(64)` | Full Git commit hash for source verification. |
| `verifiedAt` | nullable `DATETIME(3)` | Source verification time. |

The `Page(quadrant, deletedAt)` index supports category/active filtering. A page has many sections and edit-history rows.

## `Section`

| Field | SQL type/constraint | Meaning |
| --- | --- | --- |
| `pageId`, `id` | composite primary key | Section IDs are unique within a page. |
| `pageId` | foreign key to `Page(id)` | Parent page. |
| `title` | `VARCHAR(255)` | Display title. |
| `body` | `LONGTEXT` | Markdown body. |
| `revision` | integer, default 1 | Section optimistic token. |
| `createdAt`, `updatedAt` | `DATETIME(3)` | Creation/update times. |
| `deletedAt` | nullable `DATETIME(3)` | Soft-delete marker. |

The `Section(pageId, deletedAt)` index supports active-section reads. The foreign key restricts physical page deletion and cascades key updates. Section mutations also increment the parent page revision.

## `Edit`

Each successful page or section mutation writes an edit snapshot in the same SQL transaction. Rows record a UUID, page and target IDs, target kind, operation, resulting target revision, parent page title/quadrant, optional page/section body and section title, description and provenance snapshots, actor/message, and creation time. Indexes support page history and target history. Deletes retain snapshots while setting `deletedAt`; they do not physically remove rows. The application edit log is not a tamper-proof security audit system.

## Technology hints and migration bookkeeping

`ProjectTechnology` stores one normalized name per row. `source-wiki init [technology ...]` replaces the complete list; no names clears it. Only `typescript` and `java` currently have specialized prime guidance.

`_WikiMigration` stores applied migration directory names and timestamps. On a new database, the Rust server applies the embedded SQL scripts in order. For a pre-migration local database, startup checks required legacy columns before marking the initial migration as its baseline; it does not replay the initial table-creation statements. See [Schema migrations](../how-tos/schema-migrations.md).
