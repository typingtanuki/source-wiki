# Release notes

This document records repository-level changes; it does not by itself establish that a version has been published. The current crate manifest declares `2.0.0`, while this checkout has no Git release tags. Publication status is therefore unverified.

## Unreleased changes

- Replaced the TypeScript CLI/library and Go helper with the Rust `source-explainer` crate and `source-wiki` executable.
- Retained Dolt as the data store and added a Rust-managed, loopback-only Dolt SQL server. Existing local data remains in the Dolt data root; back it up before upgrading the runtime or schema.
- Added optimistic page/section revisions, transactional edit snapshots, provenance review, Markdown generation/import, legacy import preview, and documentation audit workflows.
- Added a native Windows, Linux, and macOS CI matrix. The workflow builds and tests on each host; it does not cross-compile from one OS or publish binary artifacts.
- Removed the pnpm/TypeScript/Prisma/Go application toolchain. Install the CLI from a checkout with `cargo install --path rust --locked`; install Dolt separately.

Before publishing a release, verify the crate version, migration behavior against a backup, platform CI results, and any release artifacts. See [the roadmap](ROADMAP.md), [platform build investigation](investigations/native-platform-builds.md), and [configuration reference](reference/configuration.md).