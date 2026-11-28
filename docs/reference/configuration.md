---

id: "configuration"
title: "Configuration and local runtime"
revision: 5
trailingNewlines: 0
description: "Reference global CLI installation, Dolt discovery, data-root settings, and local server behavior."
quadrant: reference
---

# Configuration and local runtime

## Overview

The Rust library and CLI manage a local Dolt database. Dolt is a separate executable prerequisite; the CLI starts a SQL server on loopback for each command. These settings select the data root and Dolt executable. The library API takes its data root explicitly through `DoltServer::start(data_root)`.

## Install or upgrade the CLI

From the repository root, install the `source-wiki` executable globally with the locked Rust dependencies:

```sh
cargo install --path rust --locked
```

To replace an existing Cargo installation from a newer checkout:

```sh
cargo install --path rust --locked --force
```

Cargo places the executable in `$CARGO_HOME/bin` (default `~/.cargo/bin` on Linux/macOS and `%USERPROFILE%\.cargo\bin` on Windows). Add that directory to `PATH`. Install Dolt separately for the host OS and keep its executable on `PATH`, unless selecting it with an override below.

## Environment variables

| Variable | Default | Behavior |
| --- | --- | --- |
| `DOLT_DATA_DIR` | `.source-wiki/` under the current working directory | CLI data root. Relative values resolve from the current working directory; absolute paths are used as given. |
| `SOURCE_WIKI_DOLT_BIN` | unset | First-choice path to the Dolt executable. |
| `DOLT_BIN` | unset | Second-choice path to the Dolt executable. If neither override is set, the runtime searches `PATH` for `dolt` (or `dolt.exe` on Windows). |

An executable override is used as given; an invalid configured path fails startup rather than falling back to another executable. The Rust library caller supplies `data_root` directly and does not use the CLI's `DOLT_DATA_DIR` defaulting logic.

## Data and process lifecycle

The CLI's data root contains `source_wiki/.dolt/` (the database) and `.source-wiki-root-password` (generated local SQL credentials). Keep both when moving or backing up the wiki; do not delete the data root to upgrade the CLI. On Unix, the password file is created with mode `0600`; on Windows it inherits the containing directory's access controls. First startup moves the legacy `.dolt/` root and renames `source_explainer` to `source_wiki` when the new destination is absent; it refuses to merge or overwrite conflicting roots.

The server binds only to `127.0.0.1` on an ephemeral port and shuts down when the CLI command exits. No port or remote database URL is configurable. Avoid running independent processes against the same data root concurrently. The runtime disables Dolt metrics for its spawned commands. See [Dolt server lifecycle](../explanations/embedded-runtime.md) and [schema migrations](../how-tos/schema-migrations.md).
