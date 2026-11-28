# Native platform builds and cross-compilation

## Question

Does this repository cross-compile the Rust application for Windows, Linux, and macOS from one host, or does it build and test natively on each platform?

## Evidence

- `.github/workflows/quality.yml` defines a matrix of `ubuntu-latest`, `windows-latest`, and `macos-latest` runners.
- Each runner installs its host's Dolt CLI separately, then runs `cargo fmt`, `cargo clippy`, `cargo test`, and `cargo build --release` against `rust/Cargo.toml`.
- The workflow does not install Rust target triples, invoke a cross-compilation tool, or upload build artifacts.
- `rust/Cargo.toml` declares Rust 1.85 as the minimum version. The Dolt executable is an external runtime dependency, not a Cargo target artifact.

## Finding

The configured support is **native build and test coverage**: each OS runner builds and tests for its own host. This verifies that the code and Dolt integration work on all three operating systems when the hosted jobs pass. It is not one-host cross-compilation and does not distribute ready-made executables.

No hosted Windows/macOS job result is recorded in this investigation; the workflow configuration alone is not evidence that those jobs have passed. Dolt is installed from each platform's package/install channel rather than a pinned version, so the external runtime version can change between CI runs.

## Practical consequences

- To build a usable executable locally, build on the target OS with Rust and Dolt installed.
- To claim a platform release, inspect successful CI results and test the packaged executable with the matching Dolt installation.
- Do not describe the project as a cross-compiler or promise downloadable binaries until a target toolchain, artifact packaging, and distribution workflow exist.

See [the CI workflow](../../.github/workflows/quality.yml), [dependency reference](../reference/dependencies.md), and [project roadmap](../ROADMAP.md).