---

id: "design-and-storage"
title: "Design and storage model"
revision: 10
trailingNewlines: 0
description: "Explain the wiki architecture and storage model."
quadrant: explanation
---

# Design and storage model

The project is a local, queryable, revision-aware knowledge base for agents and developers. TypeScript owns the application API, Zod owns input validation, Prisma owns ORM query generation, and a Go child process embeds Dolt as the storage engine. The data directory is canonical; `docs/` is a reviewable Markdown projection.

## Why these layers

- **TypeScript library and CLI:** public language/API for project consumers; no HTTP service or daemon is needed.
- **Prisma 7 with the MySQL provider:** existing model schema, generated types, relational operations, and transactions remain in TypeScript.
- **Custom adapter and Go helper:** Prisma's network-oriented MySQL adapter cannot call an in-process Go engine directly. The adapter sends SQL and typed parameters to a helper over private stdin/stdout; the helper calls Dolt's embedded `database/sql` driver. This is a local process boundary, not a SQL server or TCP listener.
- **Dolt:** durable relational data with Dolt storage/version-control capabilities. Application edit rows are the per-mutation audit trail; writes do not automatically create Dolt commits.
- **Markdown files:** deterministic, reviewable projection under `docs/`. Source Wiki page content is authored through CLI mutations; external Markdown imports are explicit. The projection is not a second database, and missing files are not deletes.

## Revision and history invariants

A page has its own monotonically increasing revision. Sections have independent revisions scoped by `(pageId, id)`. Every section mutation also increments its parent page revision, so page consumers can notice any section-level change. Every successful create/update/soft-delete and its `Edit` snapshot are in one Prisma transaction. An expected revision is checked in the same transaction as the update; stale updates fail instead of overwriting a concurrent change.

Page/section deletion sets `deletedAt`; it does not erase rows. Reads omit soft-deleted items, while `history(pageId)` retains their edit snapshots. A page delete does not individually soft-delete its section rows. Physical deletion is not the API's delete operation and is constrained by the foreign keys.

## Local runtime and migrations

The data root defaults to `.dolt/`; the Dolt database inside it is `source_explainer`. One Prisma client owns one helper process. Do not open the same data directory from multiple processes concurrently. The helper disables Dolt telemetry. Go's embedded driver uses ICU through cgo, so building requires Go 1.26.5+, pkg-config, and ICU development files; runtime needs compatible ICU shared libraries.

`prisma/schema.prisma` is the model source. SQL migration files are generated with Prisma's schema-diff tooling and applied by the helper, which tracks migration names in `_WikiMigration`. Prisma's normal SQL migration service cannot connect through this private adapter. Existing migration/baseline caveats are documented in [Schema migrations](../how-tos/schema-migrations.md).

## Disk projection

Exports use stable quadrant/page paths, frontmatter IDs/revisions, temporary files, and rename. Imports validate all files and known revision conflicts before applying changes sequentially through normal mutations. The directory is not transactional: database failures or concurrent changes during application can still leave partial changes. Missing files never imply deletion, and export does not prune obsolete projections. See [Markdown sync](markdown-sync.md).

## Further reading

- [Embedded runtime architecture](embedded-runtime.md) explains the adapter/helper protocol and process constraints.
- [Data model](../reference/data-model.md) lists tables, fields, relationships, and indexes.
- [Why keep two history layers?](design-and-storage/why-two-history-layers.md) distinguishes edit history from Dolt commits.
