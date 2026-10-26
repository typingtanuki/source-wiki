---
id: "design-and-storage"
title: "Design and storage model"
revision: 3
trailingNewlines: 0
quadrant: explanation
---

# Design and storage model

This project provides agents a local, queryable, revision-aware source of project knowledge. Its architecture deliberately separates canonical content from a readable filesystem view.

## Boundaries

- TypeScript exposes the `Wiki` API and CLI. Zod validates every external mutation payload.
- Prisma ORM 7 uses its MariaDB driver adapter to connect through Dolt's MySQL-compatible SQL protocol. Builds bundle Dolt 2.6.0 with a verified upstream SHA-256 for the target OS/architecture; the CLI starts it as a local SQL-server child process. `prisma/schema.prisma` defines the persisted schema; `.dolt/source_explainer` is the repository-local database.
- Markdown files are an explicit import/export projection. They are not the authoritative database, and missing files never imply a delete.

## Revisions and history

Pages and sections have stable IDs and independent revisions. Section mutations also increment their parent page revision. Each successful create/update/delete is committed in the same Prisma transaction as an immutable `Edit` row that captures the target, operation, revision, content snapshot, optional actor/message, and timestamp. Deletes are soft deletes so history remains queryable. Revision checks make concurrent edits fail visibly instead of silently losing content.

Dolt also provides database-level version-control capabilities, but the current tool relies on application edit rows for per-operation history; it does not automatically create a Dolt commit for every wiki mutation. This keeps the feature's audit trail in the same transaction as content writes.

## Disk projection

Export writes stable quadrant/page paths with frontmatter for IDs and revisions, using temporary files and atomic rename. Sections live in a directory named for their page. Import validates Markdown metadata and uses normal CRUD operations, so accepted changes have the same validation, concurrency checks, and history as CLI/API edits. Conflicting revisions require a human/agent to reconcile explicitly.

## Known operational boundary

The default local setup binds Dolt to `127.0.0.1:3306` and creates a local wiki account with access only to `source_explainer`. For deployed environments, configure a secured Dolt service and a private `DATABASE_URL`; do not reuse local credentials. The real-Dolt integration suite runs when a database URL is present.
