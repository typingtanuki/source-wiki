# Source Explainer roadmap

## Current product

Source Explainer is a Rust library and `source-wiki` CLI backed by a local Dolt database. The CLI owns a loopback-only Dolt SQL server process for each invocation; the default data root is `.dolt/`. The relational schema is applied from checked-in SQL migrations under `migrations/`. Source Wiki pages are authored through the CLI and rendered to `docs/`.

## Platform support

The quality workflow is configured to build and test on native Windows, Linux, and macOS runners. It installs the Dolt CLI separately on each runner and exercises real database migrations, CRUD/history, Markdown rollback, and CLI commands. It does not currently publish prebuilt binaries or promise cross-compilation from one host to another.

## Ongoing priorities

1. Keep Rust validation, revision checks, and edit-history writes atomic as the wiki contract evolves.
2. Add SQL migrations for schema changes; preserve existing Dolt data and migration history.
3. Keep CLI, Markdown synchronization, operational guidance, and the platform CI matrix aligned with verified behavior.
4. Continue testing failure paths against isolated Dolt data directories; never use a developer's local wiki in tests.

## Out of scope

Remote hosting, an HTTP service, automatic content authoring, and release-binary distribution are not part of the current product contract.
