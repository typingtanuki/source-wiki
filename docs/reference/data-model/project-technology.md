---

id: "project-technology"
title: "Project technology configuration"
revision: 2
trailingNewlines: 0
---

# Project technology configuration

`ProjectTechnology` stores one normalized technology name per row, with the name as its primary key. `source-wiki init [technology ...]` replaces the complete list transactionally; no names clears it. `source-wiki prime` reads this list. Only `typescript` and `java` currently add specialized hints; other names remain stored without a hint section.
