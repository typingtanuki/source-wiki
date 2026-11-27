---

id: "why-two-history-layers"
title: "Why application edit history and Dolt both exist"
revision: 3
trailingNewlines: 0
---

# Why application edit history and Dolt both exist

The `Edit` table answers application questions: who changed a page/section, which operation and revision it produced, what content was captured, and when. Rust writes the row in the same SQL transaction as the content mutation, so a failed operation does not leave a partial application-history entry.

Dolt is the storage and database-versioning layer, but the application does not make a Dolt commit for each page or section mutation. An `Edit` row is not evidence of a corresponding Dolt commit. The application history records actor/message metadata and supports page-level recovery; Dolt commits remain a separate database-level operation.

The app history is append-only through the public `Wiki` API, but administrators can alter local database files. It is not a tamper-proof security audit system. Back up the Dolt data directory separately if the history must survive machine loss.
