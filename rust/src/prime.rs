use crate::wiki::{Wiki, WikiError};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrimePage {
    pub id: String,
    pub title: String,
    pub quadrant: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrimeReport {
    pub version: u8,
    pub guide: String,
    pub pages: Vec<PrimePage>,
}

const BASE_GUIDE: &str = r##"## Requirement labels

Treat project-specific documentation requirements as conditional guidance, not a fixed deliverable checklist. `REQUIRED WHEN PRESENT` applies only when the verified project has that capability. `ILLUSTRATIVE ONLY` blocks show syntax or a pattern and never require that artifact.

## Source Wiki page management

Use the `source-wiki` CLI as the only authoring interface for Source Wiki pages and sections rendered under `docs/`. **Never create, edit, rename, or delete those generated Markdown files or their frontmatter directly.** Read current content/revisions with `source-wiki read` before mutations; use the returned revision as the concurrency token.

- List pages: `source-wiki list [search-text]`; omit search text to list all active pages.
- Read a page and its sections: `source-wiki read <page-id>`.
- Add a page: `source-wiki add '<json>'`, with `id`, `title`, `quadrant`, `body`, and a concise `description`.
- Update a page: `source-wiki update-page '<json>'`, with `id`, `expectedRevision`, at least one changed field, and a concise `description`.
- Delete a page: `source-wiki delete <page-id>`; deletion is soft and preserves edit history.
- Add/update/delete sections with `source-wiki create-section`, `source-wiki update-section`, and `source-wiki delete-section`; read the page first for the current section revision.
For every page creation or update, include a concise, non-empty description of the page's purpose and scope. Derive it from the page content when clear; if it is not clear, ask the user for a short description before writing. Preserve or refresh the description when updating a page.
Optionally record page provenance with `sourcePaths` (project-relative file paths), `sourceRevision` (full Git commit hash), and `verifiedAt` (ISO-8601 timestamp); set all three together or clear them together. `source-wiki review` lists pages whose referenced files changed since verification. A listing requests review; it does not establish that the page is incorrect.
`source-wiki init [technology ...]` stores the complete technology list in Dolt. Rerun it with the desired complete list to replace the configuration; no names clears it. Only technologies with a matching hint section add specialized guidance to this prime output.

## Generating documentation in `docs/`

1. Make content changes through the page/section commands above.
2. Run `source-wiki generate` (default output: `docs/`) to render the database into Markdown.
3. Run `source-wiki prime` to verify the active database content and load it into agent context.

`source-wiki update [docs-directory]` imports Markdown with Source Wiki metadata and then regenerates the projection. For metadata-free legacy documents, first run `source-wiki update --legacy --dry-run [docs-directory]` to review inferred creates/updates, then apply with `source-wiki update --legacy [docs-directory]` only when migration is requested. Update is not normal authoring; agents must never edit generated Markdown and import it instead of using page/section mutations.

Page files are `docs/<category>/<page-id>.md`; section files are `docs/<category>/<page-id>/<section-id>.md`. Categories are `tutorials/`, `how-tos/`, `reference/`, and `explanations/`; the database quadrants `tutorial`, `how_to`, `reference`, and `explanation` map to those folders respectively. Investigations remain outside the wiki quadrants. Missing files do not delete pages; use `source-wiki delete`.

Never edit revision frontmatter to bypass a conflict. Read current content/history and resolve the change through `source-wiki update-page` or `source-wiki update-section` with the current revision.

## Documentation requirements

Use a small, evidence-backed baseline for every project. Document the project’s purpose and main user entry points, the configuration and data model when present (or state when absent), and consequential behavior needed to use, review, or maintain it safely. Explain security-, data-loss-, compatibility-, and operationally significant behavior with enough detail for the project’s size and risk; do not omit important edge cases merely to minimize page count.

Scale the documentation set to the project. Create pages when they materially help the intended audience; do not require a fixed file, directory, feature inventory, ADR register, roadmap, or release history for every project. Keep relevant existing records accurate and preserve established release history.

Make requirements conditional on verified capabilities and audience needs. For example, document public APIs, CLIs, scripts, databases, builds, CI/CD, and architecture only when the project actually exposes or uses them. A conditional deliverable that does not apply may be omitted; when its absence could be ambiguous, state briefly why it is not applicable. Do not invent capabilities, policies, or artifacts to satisfy a checklist.

When explanations are warranted, describe purpose and observable behavior, then cover the design, interactions, data/control flow, lifecycle, inputs and outputs, invariants, failure and boundary cases, and relevant security, performance, compatibility, and operational trade-offs. Depth should match complexity and risk. Write clearly enough that a reviewer can understand consequential claims; use source references and diagrams as supporting evidence, not as substitutes for explanation.

Organize documentation using the four Diátaxis quadrants: tutorials for learning, how-to guides for tasks, references for precise facts, and explanations for understanding. Group links in the root README under those four headings. The root README is the sole onboarding and navigation page; keep substantive topics on dedicated pages.

Keep every page mono-thematic: one page, one coherent subject. If a folder `aaa` under `docs/` contains more than one Markdown page anywhere in its subtree, create the sibling `aaa.md` as a table of contents with links and short descriptions for those pages. Put the actual topic content in separate pages; do not turn a table of contents or the root README into a collection of full topics.

## Applying the guidance

Decide what to document from verified project capabilities, intended audiences, and risk; the following topics are prompts, not a fixed deliverable list. For an API, CLI, scripts, database, build, CI/CD, source repository, commit history, or documented architecture, include the relevant contracts, workflows, schema, conventions, or diagrams when they help readers understand and safely use or maintain the project. State when a commonly expected capability is absent if that absence would otherwise be unclear.

Use tutorials for learning, how-tos for task completion, references for precise facts, and explanations for why and how behavior works. A how-to should give actionable steps and verification; an explanation should introduce purpose and observable behavior before relevant technical detail. Neither format requires exhaustive coverage of irrelevant aspects.

Use project-specific diagrams only when they improve understanding. If documenting system context, show verified people, the project system, relevant external systems, and labeled relationships; limit detail to what evidence supports. The Mermaid example below illustrates syntax only.

## Evidence-gathering workflow

1. Inventory public entry points, configuration, persistence, external integrations, and relevant tests. Read existing wiki pages before deciding what to add.
2. Prioritize important user operations and trace each from its entry point through main branches, side effects, and failure paths. Avoid a file-by-file inventory.
3. Record the source evidence for inputs, outputs, defaults, invariants, and failures; distinguish observed behavior from inference. Mark missing or conflicting evidence as unverified rather than filling gaps with assumptions.
4. Check commands and examples against the actual CLI or API using safe, isolated inputs where practical. Explain prerequisites, expected results, and recovery for consequential operations.

## Project-context validation

Prime includes active pages from the current project's local wiki; it does not infer or copy facts from the Source Wiki tool's own repository. Before adding or repeating project-specific claims, verify them against the current repository. Cross-check language, runtime, compiler, toolchain, and dependency versions across manifests, lockfiles, toolchain pins, and checked-in workflows; when evidence conflicts, report the conflict and omit an unsupported single version. Verify dependency usage from imports/call sites, CI behavior from workflow steps, source conventions from code and lint/compiler configuration, and commit conventions from local history. State when evidence is absent instead of guessing.
Prime page listings contain each page's ID, quadrant, title, and optional description; they omit page bodies, sections, and revisions. Read a page by ID before updating it; add concise descriptions to existing pages when missing.


## Illustrative system-context diagram

Use this Mermaid flowchart as an illustrative syntax pattern only. Replace nodes and relationships with verified project architecture when a diagram is useful; it is not a required deliverable.

```mermaid
flowchart TB
    classDef person fill:#08427B,stroke:#073B6E,color:#FFFFFF;
    classDef internalSystem fill:#1168BD,stroke:#0F5DAA,color:#FFFFFF;
    classDef externalSystem fill:#999999,stroke:#888888,color:#FFFFFF;
    classDef boundary fill:none,stroke:#444444,stroke-dasharray: 5 5,color:#444444;

    User["User<br/>Person"]:::person
    subgraph Project_Boundary["Project boundary"]
        direction TB
        Product["Project name<br/>Software System"]:::internalSystem
    end
    External["Relevant external system<br/>Software System"]:::externalSystem
    User -->|Uses| Product
    Product -->|Uses| External
    class Project_Boundary boundary;
```

This template illustrates C4 element labels and relationships; adapt or omit it based on the project's verified architecture and documentation needs."##;

fn technology_hint(technology: &str) -> Option<&'static str> {
    match technology {
        "typescript" => Some(
            "### TypeScript-specific hints\n\n- Verify TypeScript and Node.js versions independently against package metadata, toolchain pins, and CI; report conflicts instead of inferring one from the other.\n- Explain runtime versus development dependencies using actual imports and scripts. Do not infer a framework from TypeScript usage.\n- Derive compiler behavior from `tsconfig` inheritance/options, lint and formatting rules from their configs, and naming conventions from source plus enforcement rules.\n- Document package APIs from actual public exports and types; distinguish established conventions from compiler- or lint-enforced rules.",
        ),
        "java" => Some(
            "### Java-specific hints\n\n- Verify JDK and language-release versions from Maven/Gradle toolchains, compiler configuration, and CI; do not infer the runtime from a source target.\n- Explain dependencies from both build manifests and import/call sites, distinguishing runtime libraries from build plugins.\n- Derive package layout, class/interface/record naming, visibility, and module conventions from source and build/static-analysis configuration.\n- Document public APIs and build/test commands only when repository code and configuration confirm them.",
        ),
        _ => None,
    }
}

pub fn build_prime_guide(technologies: &[String]) -> String {
    let mut technologies: Vec<_> = technologies
        .iter()
        .map(|value| value.trim().to_lowercase())
        .collect();
    technologies.sort();
    technologies.dedup();
    let hints: Vec<_> = technologies
        .iter()
        .filter_map(|value| technology_hint(value))
        .collect();
    if hints.is_empty() {
        BASE_GUIDE.to_owned()
    } else {
        format!(
            "{BASE_GUIDE}\n\n## Technology-specific hints\n\n{}",
            hints.join("\n\n")
        )
    }
}

pub fn build_prime_report(wiki: &Wiki, technologies: &[String]) -> Result<PrimeReport, WikiError> {
    let pages = wiki
        .search_page_summaries()?
        .into_iter()
        .map(|page| PrimePage {
            id: page.id,
            title: page.title,
            quadrant: page.quadrant.to_string(),
            description: page
                .description
                .filter(|description| !description.is_empty()),
        })
        .collect();
    Ok(PrimeReport {
        version: 2,
        guide: build_prime_guide(technologies),
        pages,
    })
}

pub fn render_prime_markdown(report: &PrimeReport) -> String {
    let mut output = format!(
        "# Source Wiki Context\n\n{}\n\n## Active wiki pages",
        report.guide
    );
    if report.pages.is_empty() {
        output.push_str("\n\nNo active wiki pages are available. Add pages through `source-wiki add`; use `source-wiki update` only for initial seeding or explicit imports.");
        return output;
    }
    output.push_str(&format!(
        "\n\nSummary of {} active wiki page(s); read a page for its complete content.\n",
        report.pages.len()
    ));
    for page in &report.pages {
        output.push_str(&format!(
            "\n- **{}** — {} (`{}`)",
            inline(&page.quadrant),
            inline(&page.title),
            inline(&page.id)
        ));
        if let Some(description) = page
            .description
            .as_deref()
            .filter(|value| !value.is_empty())
        {
            output.push_str(&format!(": {}", inline(description)));
        }
    }
    output
}

pub fn render_prime_json(report: &PrimeReport) -> Result<String, serde_json::Error> {
    serde_json::to_string_pretty(report)
}

fn inline(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('`', "\\`")
        .replace('\r', " ")
        .replace('\n', " ")
}
