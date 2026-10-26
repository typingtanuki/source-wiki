---
id: "why-two-history-layers"
title: "Why application edit history and Dolt both exist"
revision: 1
trailingNewlines: 0
---

# Why application edit history and Dolt both exist

The `Edit` table gives the API a transactionally coupled audit trail with target/revision and content snapshots. Dolt adds database-level version control, but the application currently does not issue a Dolt commit for each mutation. Keeping those roles distinct avoids implying that a row-level edit necessarily corresponds to a Dolt commit.
