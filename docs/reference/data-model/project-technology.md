---

id: "project-technology"
title: "Project technology configuration"
revision: 1
trailingNewlines: 0
---

# Project technology configuration

`ProjectTechnology` stores one normalized technology name per row, with the name as its primary key. `source-wiki init [technology ...]` replaces the complete set transactionally; invoking init with no names clears it. `source-wiki prime` reads this set to add technology-specific guidance. The CLI currently has specialized hints for `typescript` and `java`; other names remain stored without adding a hint section.
