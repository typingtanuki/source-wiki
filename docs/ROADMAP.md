# Source Explainer roadmap

## Current product

Source Explainer is a Rust library and `source-wiki` CLI backed by local Dolt storage. The CLI manages a loopback-only Dolt SQL server for each invocation; the default data root is `.dolt/`. Ordered SQL migrations live under `migrations/` and are embedded in the binary. The Dolt database is canonical; Source Wiki pages are rendered as Markdown under `docs/`.

## Platform status

The quality workflow is configured for native Windows, Linux, and macOS build/test jobs. Each runner installs Dolt for its host and runs formatting, Clippy, tests, and a release build. The matrix does not cross-compile from one host, run downloadable-artifact packaging, or publish binaries. See the [platform build investigation](investigations/native-platform-builds.md).

## Priorities

1. Preserve revision checks and edit-history writes as atomic parts of page/section mutations.
2. Use new SQL migrations for schema changes; preserve existing Dolt data and migration history.
3. Keep CLI/API contracts, Markdown synchronization, installation instructions, and native CI aligned with verified behavior.
4. Exercise failure paths against isolated Dolt data roots rather than a developer's local wiki.

These are maintenance priorities, not dated delivery commitments.

## Out of scope

Remote hosting, an HTTP service, automatic content authoring, one-host cross-compilation, and release-binary distribution are not part of the current product contract. See [release notes](RELEASE_NOTES.md) for the repository's current release status.
