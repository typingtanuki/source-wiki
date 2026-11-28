---

id: "cli"
title: "CLI quick reference"
revision: 1
trailingNewlines: 0
description: "Quick-start commands and safe workflows for the source-wiki executable."
quadrant: reference
---

# CLI quick reference

## Overview

`source-wiki` is the globally installable Rust CLI for creating and maintaining the local Source Wiki. Dolt is a separate runtime prerequisite. This page is a task-oriented quick reference; the [CLI and input reference](cli-reference.md) documents every command and validation rule.

## Install and initialize

From the repository root:

    cargo install --path rust --locked
    source-wiki init
    source-wiki prime

To update an existing Cargo installation from a checkout, add `--force` to `cargo install`. Ensure Cargo's bin directory is on `PATH`. Set Dolt's executable path with `SOURCE_WIKI_DOLT_BIN` or `DOLT_BIN`; set the project data root with `DOLT_DATA_DIR`. See [Configuration and local runtime](configuration.md).

## Common authoring workflow

Read the item first and use its current revision for updates and deletes:

    source-wiki list
    source-wiki read <page-id>
    source-wiki add '{"id":"setup","title":"Setup","quadrant":"tutorial","body":"...","description":"Set up the tool."}'
    source-wiki update-page '{"id":"setup","expectedRevision":1,"body":"Revised content."}'
    source-wiki history setup

Page and section deletion is soft; history remains available. Section IDs are scoped to their parent page, and each section mutation increments the parent page revision as well as the section revision. See [revision-safe maintenance](../how-tos/maintain-wiki.md).

## Markdown and audit workflows

    source-wiki generate
    source-wiki audit .
    source-wiki update --legacy --dry-run docs

`generate` renders active database pages to `docs/` without pruning old files. `update` is an explicit import operation; legacy dry-run previews metadata-free imports without writes. `audit` checks documentation links and applicable structure without changing the database. The detailed [Markdown synchronization guide](../explanations/markdown-sync.md) describes conflicts and recovery.

CLI mutations take one JSON argument; successful structured responses use pretty JSON on stdout, while errors go to stderr and return a nonzero exit status. Use `source-wiki help [command]` for command-specific usage. See the [Rust library API](api-reference.md) when embedding wiki operations in another program.
