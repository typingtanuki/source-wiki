# Agent-maintained project wiki roadmap

## Goal

Build a TypeScript tool that lets agents query and maintain a project wiki stored in Dolt through Prisma. Pages follow the Diátaxis learning-oriented quadrants (tutorials, how-to guides, reference, and explanation). Agents can create, update, and delete pages or sections; edits retain history. A sync command renders/reconciles wiki content as human-friendly Markdown on disk.

## Delivery plan

1. **Architecture and conventions** — settle page/section identifiers, taxonomy metadata, CRUD semantics, history model, disk ownership, conflict/deletion behavior, and supported Prisma/Dolt setup. This is the key design gate: verify Prisma's compatibility with the selected Dolt deployment before locking the schema.
2. **Project foundation** — configure TypeScript, Zod, Prisma schema/client and migrations, strict Biome rules, and development scripts. Establish the supported local Dolt test environment.
3. **Core wiki** — implement Zod-validated query and mutation operations for pages and sections, with Prisma transactions and immutable edit records for every content change, including deletes. Define not-found and stale-update behavior.
4. **Markdown sync** — render stable, readable Markdown paths and metadata; reconcile disk changes with database state. Protect user data with explicit conflict/deletion rules and safe writes. Test repeatability and round trips.
5. **Verification and quality gates** — thorough unit, integration (real Dolt), and end-to-end tests for CRUD, validation, history, sections, sync, conflicts, and failures. Lint code with strict Biome; lint generated and maintained Markdown with a Markdown linter; enforce checks in CI.
6. **Agent and operator documentation** — document installation, taxonomy, tool/API contracts, history, sync, recovery, and examples. Verify generated documentation passes Markdown lint.

## Beads

The durable implementation work is tracked in Beads under epic **`source-explainer-qby`**. Child issues:

| Step | Bead | Work |
| --- | --- | --- |
| 1 | `source-explainer-qby.1` | Define wiki architecture and repository conventions |
| 2 | `source-explainer-qby.2` | Set up TypeScript, Zod, Prisma/Dolt, and strict Biome |
| 3 | `source-explainer-qby.3` | Implement wiki schema, page operations, and edit history |
| 4 | `source-explainer-qby.4` | Implement Markdown filesystem sync |
| 5 | `source-explainer-qby.5` | Add comprehensive tests and quality gates |
| 6 | `source-explainer-qby.6` | Document agent-facing wiki workflows |

Dependencies are recorded in Beads: architecture → foundation → core; core → sync and tests; sync → tests → docs. The epic itself remains the parent tracking item and is completed after its children.

## Acceptance criteria

- Public input is validated with Zod; invalid data fails clearly without partial writes.
- Prisma-backed Dolt persistence supports page/section query and mutations, with durable edit history.
- Disk synchronization has documented, tested conflict and deletion behavior and is repeatable.
- Automated tests exercise core behavior and meaningful failure paths against the supported DB setup.
- Strict Biome checks and Markdown lint (including generated docs) are runnable quality gates.
- Agent-facing documentation describes how to use and safely maintain the wiki.

**Scope note:** authentication, remote hosting, a web UI, and automatic AI-authored content are not included unless a later requirement calls for them.
