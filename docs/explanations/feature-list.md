---

id: "feature-list"
title: "Product features and boundaries"
revision: 1
trailingNewlines: 0
description: "Summarize user-visible wiki features and the product boundaries that affect use."
quadrant: explanation
---

# Product features and boundaries

## Overview

Source Explainer is a local Rust library and CLI for maintaining a revision-aware project wiki in Dolt. It combines database-backed authoring and history with generated Markdown that can be reviewed in Git.

## User-visible capabilities

- **Page authoring**: create, read, search, update, soft-delete, and inspect history for tutorial, how-to, reference, and explanation pages.
- **Section authoring**: manage page-scoped sections with independent revisions; each section mutation also advances the parent page revision.
- **Optimistic concurrency**: require current expected revisions on updates/deletes, reject stale writes, and keep each edit snapshot in the same SQL transaction as its content mutation.
- **Markdown projection and import**: generate active pages/sections under `docs/`; explicitly import metadata-bearing Markdown with revision preflight and all-or-nothing database mutations. Legacy imports can be previewed before application.
- **Source provenance**: associate a page with project-relative paths, a source commit, and a verification time; `source-wiki review` reports changed references for human review.
- **Project context**: `source-wiki prime` emits concise page summaries and authoring guidance; `source-wiki audit` checks documentation structure and links.
- **Rust integration**: expose a library API alongside the `source-wiki` command-line interface, sharing the same validation and persistence rules.

## Boundaries

The product is local, not an HTTP service or remote wiki. Dolt is a separate executable prerequisite; the Rust process manages a loopback-only SQL server and local data directory. CI is configured for native Windows, Linux, and macOS builds/tests, but this repository does not cross-compile from one host or publish prebuilt binaries. The generated Markdown is a projection, not an independent source of truth. See [CLI quick reference](../reference/cli.md), [configuration](../reference/configuration.md), and [project overview](project-overview.md).
