---
id: "maintain-wiki"
title: "Maintain pages, sections, and Markdown"
revision: 2
trailingNewlines: 0
quadrant: how_to
---

# Maintain pages, sections, and Markdown

Use the `project-wiki` CLI (`pnpm wiki ...`) or the TypeScript `Wiki` API to maintain content. All input is checked with Zod.

## Update a page safely

First retrieve the current revision with `pnpm wiki get <page-id>`. Include that value as `expectedRevision` in every update or delete. If another agent has changed the page, the operation raises a conflict; retrieve the latest page and reconcile rather than retrying blindly.

```sh
pnpm wiki update-page '{"id":"first-steps","expectedRevision":1,"body":"Revised Markdown body.","actor":"agent","message":"Clarify setup"}'
```

## Edit sections

Sections have stable IDs independent of their titles. Create, update, or delete them with JSON input; section update/delete also requires its section revision. Section mutations increment the containing page revision.

```sh
pnpm wiki create-section '{"pageId":"first-steps","id":"next-steps","title":"Next steps","body":"Read the reference page."}'
pnpm wiki update-section '{"pageId":"first-steps","id":"next-steps","expectedRevision":1,"body":"Run the quality checks."}'
```

## Sync with files

Export writes pages to `<wiki-dir>/<quadrant>/<page-id>.md` and section files below the matching page-ID directory. Import is explicit and records changes through normal history operations. The importer validates paths and frontmatter, and rejects divergent stale revisions.

```sh
pnpm wiki sync export ./wiki
# edit the Markdown file
pnpm wiki sync import ./wiki
pnpm wiki sync export ./wiki
pnpm lint:md
```

Missing files do not mean deletion and export does not remove untracked or obsolete files. Delete pages/sections through the CLI/API. To resolve a sync conflict, compare the file with `pnpm wiki get` and `pnpm wiki history`, choose the intended content, export the current revision, then reapply the chosen edit.
