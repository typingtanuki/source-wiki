---

id: "data-models"
title: "Data model concepts"
revision: 1
trailingNewlines: 0
description: "Explain relationships and revision semantics across wiki pages, sections, history, and settings."
quadrant: reference
---

# Data model concepts

## Overview

The data model separates durable wiki content from its Markdown projection. Dolt stores pages, page-scoped sections, edit snapshots, technology hints, and migration bookkeeping. The [Dolt schema reference](data-model.md) lists SQL columns and constraints; this page focuses on entity relationships and mutation behavior.

## Content and history

- **Page**: stable ID, title, Diátaxis quadrant, Markdown body, revision, optional description, optional source provenance, and soft-delete marker.
- **Section**: a child of one page, identified by the composite key `(pageId, id)`; it has its own title, body, revision, and soft-delete marker.
- **Edit**: a snapshot of a page or section mutation, including operation, resulting target revision, content snapshot, optional actor/message, and timestamp. Each page/section mutation writes the snapshot with the content change in one SQL transaction.
- **ProjectTechnology**: a set of normalized technology hints used by `source-wiki prime`; it is not attached to individual pages.
- **_WikiMigration**: records which checked-in SQL migration scripts have been applied.

A page has zero or more sections and history entries. A section mutation advances both its own revision and its parent page revision. Updates/deletes require the expected current revision. Deletes are soft: active reads omit deleted items, while history preserves prior content. Deleting a page does not physically remove its sections or history.

## Projection and invariants

`docs/` is rendered from active database content; it is not a second canonical store. An absent Markdown file is not a delete signal. Imports validate all recognized files, preflight revisions, and apply their database mutations in one transaction. A filesystem export occurs after that transaction commits, so an export failure can leave the Markdown projection stale without rolling back the database.

Provenance is an all-or-none tuple of project-relative source paths, a Git commit hash, and a verification timestamp. It supports review prompts, not automatic correctness judgments. The `Edit` table is an application history log, not a tamper-proof security audit trail.
