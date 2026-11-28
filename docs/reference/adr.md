---

id: "adr"
title: "Architecture decision record"
revision: 2
trailingNewlines: 0
description: "Record the accepted local Dolt server architecture and its trade-offs."
quadrant: reference
---

# Architecture decision record

## ADR 001: Keep Dolt as the local store behind a Rust-managed SQL server

**Status:** Accepted

### Context

The storage rename changes the default layout to `.source-wiki/source_wiki` while preserving existing `.dolt/source_explainer` data through a one-time move and directory rename when the destination is absent. The migration must refuse to merge conflicting roots. The wiki's relational schema still needs one implementation for the CLI and library across Windows, Linux, and macOS. The Markdown tree is version controlled, but its revisions/history and import concurrency rules require a durable database.

### Decision

Keep Dolt as the storage engine and run its external SQL server as a child process managed by Rust. Bind only to IPv4 loopback on an ephemeral port, connect through the MySQL-compatible protocol, and apply checked-in SQL migrations from the Rust binary. Use the Dolt database as canonical content and generate the Markdown tree as a projection. Keep the server owner alive for all library queries; the CLI stops its server at command exit.

### Consequences

- Dolt remains a separate runtime prerequisite; Cargo alone does not install it.
- Local operations require a generated credential file and a writable data directory. Protect both as private local state.
- Independent processes must not concurrently use the same Dolt data root.
- Page/section writes and edit snapshots share a SQL transaction; Markdown export happens afterward and may need rerunning if filesystem writes fail.
- CI builds/tests on native OS runners. This is not one-host cross-compilation and does not publish binary artifacts.

### Alternatives considered

- **Replace the Dolt directory with a different database:** rejected because it would not preserve the existing Dolt data contract and migration history.
- **Expose a remote SQL service:** rejected because the product is a local CLI/library and remote hosting is outside its current scope.
- **Keep TypeScript and the Go helper as separate application layers:** rejected in favor of one Rust application implementation; Dolt itself remains an external executable.

See [Storage design](../explanations/design-and-storage.md), [Dolt runtime security](../explanations/embedded-runtime.md), and [platform build evidence](../investigations/native-platform-builds.md).
