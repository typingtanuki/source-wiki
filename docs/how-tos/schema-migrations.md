---

id: "schema-migrations"
title: "Change and apply database schema migrations"
revision: 4
trailingNewlines: 0
description: "Create and apply embedded database schema migrations."
quadrant: how_to
---

# Change and apply database schema migrations

`prisma/schema.prisma` is the model source. Runtime schema updates are SQL migration files applied by the embedded helper; do not use `prisma db push` or `prisma migrate dev`, which expect Prisma's own database connection. The `prisma.config.ts` MySQL URL is only a placeholder for schema-only Prisma CLI operations.

## Generate a migration

1. Update `prisma/schema.prisma`.
2. Validate it: `pnpm exec prisma validate`.
3. Diff the previous committed model against the new model. For example, from a feature branch:

```sh
git show HEAD:prisma/schema.prisma > /tmp/schema-before.prisma
migration="prisma/migrations/$(date +%Y%m%d%H%M%S)_describe_change"
mkdir -p "$migration"
pnpm exec prisma migrate diff \
  --from-schema /tmp/schema-before.prisma \
  --to-schema prisma/schema.prisma \
  --script \
  --output "$migration/migration.sql"
```

Review the generated SQL and ensure its directory name sorts after previously applied migrations. Do not edit a migration that has already been applied in an environment; add a new directory. Then regenerate and rebuild:

```sh
pnpm db:generate
pnpm build
pnpm db:migrate
```

The migration SQL must be compatible with Dolt's MySQL-compatible engine. Add or update integration tests for schema-sensitive behavior.

## What setup does

`source-wiki init`/`pnpm db:migrate` runs two native helper modes:

1. `init` creates `.dolt/` and the `source_explainer` database if absent.
2. `migrate` creates `_WikiMigration`, reads migration directories in lexicographic order, applies each unknown `migration.sql`, then records its directory name.

On the original local database, which predates `_WikiMigration`, the helper recognizes `Page`, `Section`, and `Edit` and marks the initial migration as the baseline instead of replaying its CREATE statements. Before baselining, it verifies the required columns in all three tables. An incomplete legacy schema is not marked as migrated; the initial migration is attempted and setup fails rather than recording an unusable schema. Back up and inspect the data before repairing an incompatible legacy database.

## Failure and recovery

A migration is recorded only after the SQL script succeeds. Dolt/MySQL DDL may apply statement-by-statement; a failed multi-statement migration can therefore leave partial schema changes even though its name is not recorded. Do not blindly rerun it. Back up the data directory, inspect the current schema, repair or restore it, then retry. Migration scripts are local version history; they are not automatically translated into Dolt commits.

The integration test creates a fresh temporary data directory and runs all checked-in migrations twice to verify initial apply and idempotent bookkeeping. The helper's `_WikiMigration` table is not declared in Prisma's model and should not be manually edited during normal operation.
