# Wiki architecture decisions

## Storage and runtime

- Use TypeScript with Prisma ORM 7's MySQL connector against Dolt's MySQL-compatible SQL server. Pin Prisma 7 while Prisma 8's MySQL support is unavailable.
- Bundle Dolt 2.6.0's platform-native release binary in each build, verifying the upstream SHA-256. The Prisma path uses it as a managed sidecar SQL server; unlike Beads' Go binary, this tool does not embed Dolt in-process.
- Dolt is the application database and version-control substrate. App-level edit records provide attributable, queryable history; Dolt commits/versioning remain useful for database snapshots but do not replace those records.
- Keep the first interface as a library and CLI, not an HTTP service. Validate all external input at the boundary with Zod.

## Content model

- A page has a stable slug ID, title, one Diátaxis quadrant (`tutorial`, `how-to`, `reference`, `explanation`), Markdown body, timestamps, and a monotonically increasing revision.
- A section is addressed by its page ID and stable section ID, not by heading text. This allows titles to change without changing callers. Section content is Markdown; section mutations update the parent page revision.
- Every successful create/update/delete is atomic with an immutable edit record containing operation, target, resulting revision/content snapshot, timestamp, and optional actor/message. Deletes are soft deletes so history and restoration remain possible.
- Updates support an expected revision. A stale revision fails with a conflict instead of silently overwriting another agent's edit.

## Disk synchronization

- The configured wiki directory is a managed projection, not the database of record. Use stable paths by quadrant and page slug, with a small metadata frontmatter block for IDs/revision.
- Export is deterministic and writes via temporary files followed by rename. Do not erase untracked files.
- Import is explicit. Parse and validate all candidate files before applying; reject stale/ambiguous edits rather than silently choosing a winner. Deletion is represented explicitly (tombstone/manifest), never inferred merely from a missing file. Record imported changes through the same edit-history path.
- Initial milestone supports export and explicit import; continuous watch mode and automatic conflict merging are out of scope.

## Verification / risk

Prisma's MySQL provider is used with Dolt's MySQL protocol. Dolt lists Prisma among tested ORMs and publishes a sample. Exact versions, migrations, transactions, constraints, and generated client behavior still need an integration smoke test against the chosen Dolt release; do not claim compatibility based only on protocol similarity. Use Prisma 7, which supports MySQL, rather than Prisma 8's evolving database package set.

## References

- [Dolt-tested applications](https://www.dolthub.com/docs/guides/dolt-tested-apps/)
- [Dolt with Prisma example](https://github.com/dolthub/dolt-prisma-example)
- [Prisma ORM supported databases](https://www.prisma.io/docs/orm/supported-databases)
