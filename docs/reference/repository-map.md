---

id: "repository-map"
title: "Repository and module map"
revision: 5
trailingNewlines: 0
description: "Explain repository directories and module responsibilities."
quadrant: reference
---

# Repository and module map

The main data path runs from TypeScript callers through Prisma to the Go helper. This map identifies the source of truth for each behavior.

## Documentation ownership

The Dolt database is the content source of truth for Source Wiki pages; `docs/` is the generated, tracked Markdown tree. Agents must author page and section content with `source-wiki` commands and render it with `source-wiki generate`; do not edit generated Markdown directly. Use `source-wiki update` only for an explicit request to import externally edited Markdown.

## Source structure

The code is grouped by responsibility rather than documented as a per-file inventory:

- `src/` contains the TypeScript package API, CLI, wiki operations, database adapter, Markdown sync, and prime context.
- `embedded/` contains the Go helper that hosts embedded Dolt and its Go tests.
- `prisma/` contains the data model and versioned SQL migrations.
- `scripts/` builds the host-specific embedded helper; `tests/` contains Vitest coverage.
- `docs/` contains the canonical generated documentation, organized into tutorials, how-tos, reference, and explanations. `.github/workflows/` contains the quality workflow.

## Naming and lint conventions

TypeScript module names are lowercase kebab-case where they contain multiple words; Vitest files use the `*.test.ts` suffix. Exported classes, types, and interfaces use PascalCase; functions, methods, fields, and local names use camelCase. Go follows its visibility convention: exported identifiers begin uppercase, while the helper's package-private structs and functions use lowercase/camelCase. Prisma models and enums are PascalCase; fields are camelCase.

Biome uses its recommended rules with unused imports/variables and explicit `any` treated as errors; no naming-specific Biome rule is configured. TypeScript compilation is strict, including unchecked-index and exact-optional-property checks. The checked-in CI workflow does not configure a separate Go naming linter.

## Generated and local state

Generated Prisma Client code, build output, native helper binaries, and local Dolt/environment data are ignored. `pnpm build` creates the host helper, generates Prisma Client, and compiles the package. Do not commit generated binaries or local database data.

`DOLT_DATA_DIR` optionally changes the data root; the contained database name is fixed to `source_explainer`. `DATABASE_URL` is not used. `prisma.config.ts` has a placeholder MySQL URL for schema-only Prisma CLI tooling, not a live connection. See [Schema migrations](../how-tos/schema-migrations.md).
