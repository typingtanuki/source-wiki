# Wiki architecture decisions

## Storage and runtime

- Keep the library, CLI, validation, and application API in TypeScript; Prisma ORM 7 remains the query engine and MySQL provider.
- Replace the Dolt SQL server with a small Go helper using `github.com/dolthub/driver/v2`. The TypeScript custom Prisma adapter sends SQL and typed values over the helper's private stdin/stdout pipe; there is no TCP listener or network database service.
- Build and package the helper for the build host. The host needs Go 1.26.5+, pkg-config, and ICU development headers/libraries to build; the runtime host must have compatible ICU shared libraries. The helper uses cgo and cannot be cross-compiled without a matching toolchain and ICU.
- Each Prisma client owns one helper process and one embedded Dolt engine. Use one client per data directory at a time; separate processes cannot safely open the same Dolt directory concurrently.
- Store the local database under `.dolt/` by default; set `DOLT_DATA_DIR` (or pass a directory to `createPrismaClient`) to use another location. Disable Dolt telemetry in the helper.
- Keep `prisma/schema.prisma` as the model source. Generate versioned MySQL migration scripts with Prisma and apply them through the embedded driver; Prisma CLI migration commands cannot connect to this private embedded transport. The helper tracks applied migration names locally.
- Dolt is the application database and version-control substrate. App-level edit records provide attributable, queryable history; Dolt commits/versioning remain useful for database snapshots but do not replace those records.
- Keep the first interface as a library and CLI, not an HTTP service. Validate all external input at the boundary with Zod.

## Content model

- A page has a stable slug ID, title, one Diátaxis quadrant (`tutorial`, `how_to`, `reference`, `explanation`), Markdown body, timestamps, and a monotonically increasing revision.
- A section is addressed by its page ID and stable section ID, not by heading text. This allows titles to change without changing callers. Section content is Markdown; section mutations update the parent page revision.
- Every successful create/update/delete is atomic with an immutable edit record containing operation, target, resulting revision/content snapshot, timestamp, and optional actor/message. Deletes are soft deletes so history and restoration remain possible.
- Updates support an expected revision. A stale revision fails with a conflict instead of silently overwriting another agent's edit.

## Disk synchronization

- The configured wiki directory is a managed projection, not the database of record. Use stable paths by quadrant and page slug, with a small metadata frontmatter block for IDs/revision.
- Export is deterministic and writes via temporary files followed by rename. Do not erase untracked files.
- Import is explicit and processes files sequentially through normal mutations. It rejects divergent stale edits rather than silently choosing a winner, but is not atomic across the whole directory: earlier files may already be applied when a later file fails. Missing files never imply deletion; use the explicit delete operation. Imported changes use the same edit-history path.
- Initial milestone supports export and explicit import; continuous watch mode and automatic conflict merging are out of scope.

## Verification / risk

Prisma's MySQL provider is used through a custom adapter over the embedded Dolt Go driver. Integration tests exercise real SQL operations, transactions, schema setup, and persistence across helper restarts. Keep the generated schema migration aligned with `prisma/schema.prisma`; apply future schema changes by adding a versioned migration rather than using `prisma db push`.

## References

- [Dolt embedded SQL driver](https://github.com/dolthub/driver)
- [Dolt with Prisma example](https://github.com/dolthub/dolt-prisma-example)
- [Prisma ORM supported databases](https://www.prisma.io/docs/orm/supported-databases)
