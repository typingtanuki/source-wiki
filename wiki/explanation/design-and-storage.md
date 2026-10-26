---
id: "design-and-storage"
title: "Design and storage model"
revision: 4
trailingNewlines: 0
quadrant: explanation
---

# Design and storage model

This project provides agents a local, queryable, revision-aware source of project knowledge. Its architecture deliberately separates canonical content from a readable filesystem view.

## Boundaries

- TypeScript exposes the `Wiki` API and CLI. Zod validates every external mutation payload.
- Prisma ORM 7 uses the MySQL provider through a custom adapter to a Go helper using Dolt's embedded driver. SQL and values travel over the helper's private stdin/stdout pipe; no SQL server or TCP listener is started. The build host needs Go 1.26.5+, pkg-config, and ICU development files; the runtime host needs compatible ICU libraries. `.dolt/source_explainer` is the repository-local database.
- Prisma schema changes use versioned SQL migrations generated from `prisma/schema.prisma` and applied by the embedded helper. Prisma's SQL migration CLI cannot connect to the private embedded transport.
- Markdown files are an explicit import/export projection. They are not the authoritative database, and missing files never imply a delete.

## Revisions and history

Pages and sections have stable IDs and independent revisions. Section mutations also increment their parent page revision. Each successful create/update/delete is committed in the same Prisma transaction as an immutable `Edit` row that captures the target, operation, revision, content snapshot, optional actor/message, and timestamp. Deletes are soft deletes so history remains queryable. Revision checks make concurrent edits fail visibly instead of silently losing content.

Dolt also provides database-level version-control capabilities, but the current tool relies on application edit rows for per-operation history; it does not automatically create a Dolt commit for every wiki mutation. This keeps the feature's audit trail in the same transaction as content writes.

## Disk projection

Export writes stable quadrant/page paths with frontmatter for IDs and revisions, using temporary files and atomic rename. Sections live in a directory named for their page. Import validates Markdown metadata and uses normal CRUD operations, so accepted changes have the same validation, concurrency checks, and history as CLI/API edits. Conflicting revisions require a human/agent to reconcile explicitly.

## Operational boundary

Build the helper on the host platform with Go and ICU installed, then run `pnpm wiki setup` to initialize `.dolt/` and apply migrations. The runtime owns one helper process per Prisma client; use one client per data directory at a time. Integration tests create an isolated temporary Dolt database and need no external service.
