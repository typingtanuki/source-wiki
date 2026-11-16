---

id: "api-reference"
title: "TypeScript API reference"
revision: 13
trailingNewlines: 0
description: "Document public APIs, mutation contracts, and input validation."
quadrant: reference
---

# TypeScript API reference

The package root (`source-explainer`) exports `createPrismaClient`, `Wiki`, `WikiMarkdownSync`, all input schemas, the `PageForReview` type, and the `WikiConflictError`/`WikiNotFoundError` classes. Generated Prisma model types are available from the generated client but are not re-exported by the package root.

## Client lifecycle

```ts
import { createPrismaClient, Wiki } from "source-explainer";

const db = createPrismaClient(); // DOLT_DATA_DIR or <cwd>/.dolt
try {
  const wiki = new Wiki(db);
  console.log(await wiki.searchPages());
} finally {
  await db.$disconnect();
}
```

`createPrismaClient(dataDirectory?)` takes a filesystem directory, not a connection string. It defaults to `process.env.DOLT_DATA_DIR` or `.dolt` under the current working directory. Run `source-wiki init`/`pnpm db:migrate` before the first query. The Dolt database within the directory is fixed as `source_explainer`. Each client owns one helper process; do not have separate clients/processes concurrently open the same data directory.

## `Wiki` reads

- `queryPage(id)` validates the ID and returns an active page with active sections ordered by creation time, or `null`. Deleted pages and sections are omitted.
- `searchPages(query = "")` trims the query and returns active pages ordered by quadrant and then ID. A nonempty query is a substring search over ID, title, or body. Sections are not included.
- `searchPageSummaries()` returns only each active page's title, quadrant, and optional description; prime uses this projection without loading page bodies.
- `history(pageId)` validates the page ID and returns all associated `Edit` rows ordered by creation time, then edit ID. The ID tie-break is deterministic but does not imply chronological order for edits with equal timestamps. It works for soft-deleted pages.

## `Wiki` mutations

| Method | Required fields | Result |
| --- | --- | --- |
| `createPage(input)` | `id`, `title`, `quadrant`, `body`; optional `description` | Created Prisma `Page`, revision 1. |
| `updatePage(input)` | `id`, `expectedRevision`, and at least one of `title`, `quadrant`, `body`, `description`, or the complete provenance tuple | Updated `Page`, revision incremented. |
| `deletePage(input)` | `id`, `expectedRevision` | `{ id, revision }`; soft delete and revision increment. |
| `createSection(input)` | `pageId`, `id`, `title`, `body` | Created Prisma `Section`, revision 1; parent page revision increments. |
| `updateSection(input)` | `pageId`, `id`, `expectedRevision`, at least one of `title`, `body` | Updated `Section`; section and parent revisions increment. |
| `deleteSection(input)` | `pageId`, `id`, `expectedRevision` | `{ id, revision }`; section soft-deleted and both revisions increment. |

All mutation payloads may include `actor` and `message`. The resulting `Edit` row captures the operation and a content snapshot in the same Prisma transaction. For section edits, the parent page title/quadrant/description and section title/body are recorded. Page edits snapshot description and provenance with other page fields. Page and section deletes preserve content in the edit snapshot.

## Validation and errors

The exported Zod schemas are also usable directly with `.parse` or `.safeParse`:

- IDs: 1–191 ASCII characters; start with a letter/digit, then letters, digits, `.`, `_`, or `-`.
- Titles: trimmed, 1–255 characters with no CR or LF line breaks.
- Bodies: up to 1,000,000 characters; an empty body is allowed. Descriptions: optional, trimmed, non-empty when supplied, up to 500 characters; `null` clears a description on update.
- Revisions: positive integer. `expectedRevision` is mandatory on updates and deletes.
- Actor: optional, maximum 191 characters. Message: optional, maximum 1,000.
- Quadrant: `tutorial`, `how_to`, `reference`, or `explanation`.

Invalid input raises a Zod validation error before starting a write transaction. `WikiNotFoundError` means the page/section is absent or soft-deleted. `WikiConflictError` means an expected revision no longer matches. Duplicate IDs and other database failures remain Prisma/adapter errors; they are not rewritten as wiki conflicts.

## `WikiMarkdownSync`

Construct `new WikiMarkdownSync(wiki, rootDirectory)`. `render()` returns all active destination paths and serialized Markdown strings without writing. `export()` validates the complete rendered batch with Biome and verifies frontmatter before writing the original database Markdown to stable paths; it does not rewrite page bodies. `import()` validates all files and known revision conflicts before applying changes in one database transaction, then returns changed page/section IDs on success. Export does not prune files. See [Markdown sync](../explanations/markdown-sync.md) for the wire format and conflict details.
