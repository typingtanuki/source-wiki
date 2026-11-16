---

id: "data-model"
title: "Database schema reference"
revision: 6
trailingNewlines: 0
description: "Describe the database models and relationships."
quadrant: reference
---

# Database schema reference

`prisma/schema.prisma` defines the relational models. The provider is MySQL because Prisma generates MySQL SQL; at runtime, the custom adapter executes that SQL in the embedded Dolt Go engine. The initial SQL is checked in at `prisma/migrations/20261027120000_init/migration.sql`.

## Enumerations

- `Quadrant`: `tutorial`, `how_to`, `reference`, `explanation`.
- `EditOperation`: `create`, `update`, `delete`.
- `EditTarget`: `page`, `section`.

## `Page`

| Field | Type/constraint | Meaning |
| --- | --- | --- |
| `id` | `VARCHAR(191)`, primary key | Stable path-safe page ID. |
| `title` | `VARCHAR(255)` | Display title; Zod trims on mutation. |
| `quadrant` | `Quadrant` enum | Diátaxis category. |
| `body` | `LONGTEXT` | Markdown content. |
| `revision` | `INT`, default 1 | Optimistic concurrency token; incremented by page and section mutations. |
| `createdAt` | `DATETIME`, default now | Creation timestamp. |
| `updatedAt` | `DATETIME`, Prisma-managed | Updated on page writes, including section writes that increment the page. |
| `deletedAt` | nullable `DATETIME` | Soft-delete marker; null means active. |

Index: `(quadrant, deletedAt)` supports category/active filtering. Relationships: a page has many sections and edit rows.

## `Section`

| Field | Type/constraint | Meaning |
| --- | --- | --- |
| `pageId` | `VARCHAR(191)`, foreign key | Parent page. |
| `id` | `VARCHAR(191)` | Stable ID scoped to the parent. |
| `(pageId, id)` | composite primary key | A section ID can be reused on another page, not within one page. |
| `title` | `VARCHAR(255)` | Section title. |
| `body` | `LONGTEXT` | Markdown section body. |
| `revision` | `INT`, default 1 | Section optimistic concurrency token. |
| `createdAt`, `updatedAt` | `DATETIME` | Creation and Prisma-managed update times. |
| `deletedAt` | nullable `DATETIME` | Soft-delete marker. |

The schema indexes `(pageId, deletedAt)`. The FK references `Page(id)`; Prisma's migration uses restrictive delete semantics and cascading key updates. A section mutation also increments the parent's page revision.

## `Edit`

Each successful mutation stores an immutable-by-API snapshot. Fields include a UUID `id`; page ID; target ID; target kind; operation; resulting target revision; parent page title/quadrant; optional body and section title; optional actor/message; and creation timestamp. The relation to `Page` is restrictive. Indexes are `(pageId, createdAt)` for history and `(target, targetId, createdAt)` for target history.

Page edits store the page body. Section edits store the section body/title plus the parent's page title/quadrant. Deletion entries snapshot the content before it becomes hidden. The database does not automatically write one Dolt commit per edit; see [history layers](../explanations/design-and-storage/why-two-history-layers.md).

## Migration bookkeeping

The Go helper owns `_WikiMigration`, a small table of applied migration directory names and timestamps; it is not a Prisma model. On a new database, setup applies migration SQL in lexicographic directory order. On the original pre-migration local database, setup checks all required columns in the legacy `Page`, `Section`, and `Edit` tables before baselining the initial migration instead of recreating them. See [Schema migrations](../how-tos/schema-migrations.md) for failure and recovery guidance.
