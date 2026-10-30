---

id: "why-two-history-layers"
title: "Why application edit history and Dolt both exist"
revision: 2
trailingNewlines: 0
---

# Why application edit history and Dolt both exist

The `Edit` table answers application questions: who changed a page/section, which operation and revision it produced, what content was captured, and when the change happened. Each content mutation writes that row in the same Prisma transaction as the content itself, so failed mutations do not leave an orphan audit entry.

Dolt is the database storage/version-control layer. It can create database-level commits and support database history operations, but this project does not issue a Dolt commit for each page or section mutation. A successful `Edit` row is therefore not evidence of a corresponding Dolt commit. Keeping the concepts separate avoids promising row-level history from database commits and lets the application provide actor/message metadata directly.

The app audit history is currently append-only through the public `Wiki` API, but administrators can still alter local database files; this is not a tamper-proof security audit system. Back up the Dolt data directory separately if the history must survive machine loss.
