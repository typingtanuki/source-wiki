import { describe, expect, it } from "vitest";
import {
  buildPrimeReport,
  renderPrimeJson,
  renderPrimeMarkdown,
} from "../src/prime.js";
import type { Wiki } from "../src/wiki.js";

describe("wiki prime context", () => {
  it("lists page IDs, quadrants, names, and available descriptions", async () => {
    const summaries = [
      {
        id: "getting-started",
        title: "Getting started",
        quadrant: "tutorial",
        description: "Install and initialize the tool.",
      },
      {
        id: "api-reference",
        title: "API reference",
        quadrant: "reference",
        description: null,
      },
    ];
    const wiki = {
      searchPageSummaries: async () => summaries,
    } as unknown as Wiki;

    const report = await buildPrimeReport(wiki);
    const markdown = renderPrimeMarkdown(report);
    const json = renderPrimeJson(report);

    expect(report.pages).toEqual([
      {
        id: "getting-started",
        title: "Getting started",
        quadrant: "tutorial",
        description: "Install and initialize the tool.",
      },
      { id: "api-reference", title: "API reference", quadrant: "reference" },
    ]);
    expect(markdown).toContain(
      "- **tutorial** — Getting started (`getting-started`): Install and initialize the tool.",
    );
    expect(markdown).toContain(
      "- **reference** — API reference (`api-reference`)",
    );
    expect(markdown).not.toContain(
      "Install the tool and initialize the database.",
    );
    expect(markdown).not.toContain("Run the test suite.");
    expect(JSON.parse(json).pages).toEqual(report.pages);
    expect(json).not.toContain('"body"');
    expect(json).not.toContain('"sections"');
    expect(json).not.toContain('"revision"');
  });

  it("includes only hints for configured technologies", async () => {
    const wiki = {
      searchPageSummaries: async () => [],
    } as unknown as Wiki;

    const typescript = await buildPrimeReport(wiki, ["typescript"]);
    expect(typescript.guide).toContain("TypeScript-specific hints");
    expect(typescript.guide).not.toContain("Java-specific hints");

    const java = await buildPrimeReport(wiki, ["java"]);
    expect(java.guide).toContain("Java-specific hints");
    expect(java.guide).not.toContain("TypeScript-specific hints");

    const both = await buildPrimeReport(wiki, ["typescript", "java"]);
    expect(both.guide).toContain("TypeScript-specific hints");
    expect(both.guide).toContain("Java-specific hints");
    expect(renderPrimeJson(both)).toContain("Java-specific hints");
    const unsupported = await buildPrimeReport(wiki, ["rust"]);
    expect(unsupported.guide).toBe((await buildPrimeReport(wiki)).guide);
  });

  it("communicates proportionate documentation requirements", async () => {
    const wiki = {
      searchPageSummaries: async () => [],
    } as unknown as Wiki;
    const report = await buildPrimeReport(wiki);
    const markdown = renderPrimeMarkdown(report);
    const json = renderPrimeJson(report);

    for (const requirement of [
      "Treat project-specific documentation requirements as conditional guidance",
      "Documentation requirements",
      "small, evidence-backed baseline for every project",
      "Scale the documentation set to the project",
      "do not require a fixed file, directory, feature inventory",
      "Make requirements conditional on verified capabilities",
      "may be omitted; when its absence could be ambiguous, state briefly why it is not applicable",
      "security-, data-loss-, compatibility-, and operationally significant behavior",
      "illustrative syntax pattern only",
      "flowchart TB",
    ]) {
      expect(markdown).toContain(requirement);
      expect(json).toContain(requirement);
    }
    expect(markdown).not.toContain(
      "These items apply to every project documentation set",
    );
    expect(json).not.toContain(
      "These items apply to every project documentation set",
    );
    expect(markdown).toContain("No active wiki pages are available");
  });

  it("includes page workflows, audience guidance, and illustrative flowchart C4 guidance", async () => {
    const wiki = {
      searchPageSummaries: async () => [],
    } as unknown as Wiki;
    const report = await buildPrimeReport(wiki);
    const markdown = renderPrimeMarkdown(report);
    const json = renderPrimeJson(report);

    for (const guidance of [
      "source-wiki list [search-text]",
      "source-wiki read <page-id>",
      "source-wiki add '<json>'",
      "source-wiki update-page '<json>'",
      "concise, non-empty description",
      "ask the user for a short description before writing",
      "Prime page listings contain each page's ID, quadrant, title, and optional description",
      "source-wiki review",
      "set all three together or clear them together",
      "does not establish that the page is incorrect",
      "source-wiki delete <page-id>",
      "source-wiki create-section",
      "source-wiki update-section",
      "source-wiki delete-section",
      "source-wiki generate",
      "source-wiki update",
      "only authoring interface for Source Wiki pages and sections rendered under `docs/`",
      "Never create, edit, rename, or delete those generated Markdown files",
      "metadata-free legacy documents",
      "source-wiki update --legacy --dry-run",
      "default output",
      "docs/<category>/<page-id>.md",
      "`tutorial`, `how_to`, `reference`, and `explanation` map to those folders",
      "Use tutorials for learning",
      "Use lowercase folders and hyphenated IDs",
      "API, CLI, scripts, database, build, CI/CD",
      "not a fixed deliverable list",
      "State when a commonly expected capability is absent",
      "A how-to should give actionable steps and verification",
      "Depth should match complexity and risk",
      "Use project-specific diagrams only when they improve understanding",
      "it is not a required deliverable",
      "Project-context validation",
      "does not infer or copy facts from the Source Wiki tool's own repository",
      "Cross-check package/runtime versions",
      "when evidence conflicts, report the conflict",
      "State when evidence is absent instead of guessing",
    ]) {
      expect(markdown).toContain(guidance);
      expect(json).toContain(guidance);
    }
    expect(markdown).not.toContain("wiki/<quadrant>");
    expect(markdown).not.toContain("Current verified project facts");
    expect(markdown).not.toContain("@prisma/client");
    expect(markdown).not.toContain("Go helper child process");
    expect(markdown).not.toContain("Node.js 24");
    expect(markdown).not.toContain("pnpm 12.15.0");
    expect(markdown).toContain("No active wiki pages are available");
  });

  it("reports an empty wiki clearly", () => {
    expect(renderPrimeMarkdown({ version: 2, guide: "", pages: [] })).toContain(
      "No active wiki pages are available",
    );
  });
});
