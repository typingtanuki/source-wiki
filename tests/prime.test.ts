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

  it("labels required documentation separately from illustrative Mermaid syntax", async () => {
    const wiki = {
      searchPageSummaries: async () => [],
    } as unknown as Wiki;
    const report = await buildPrimeReport(wiki);
    const markdown = renderPrimeMarkdown(report);
    const json = renderPrimeJson(report);

    for (const requirement of [
      "This checklist is normative.",
      "Maintain the five lowercase Diataxis directories",
      "REQUIRED documentation deliverables",
      "REQUIRED WHEN THE PROJECT EXPOSES AN API",
      "docs/reference/api.md",
      "REQUIRED WHEN THE PROJECT HAS A CLI",
      "task-specific pages in `docs/how-tos/`",
      "REQUIRED WHEN THE PROJECT HAS SHELL SCRIPTS",
      "docs/reference/scripts.md",
      "docs/reference/data-models.md",
      "docs/reference/repository-map.md",
      "directory responsibilities and boundaries; do not dump a per-file inventory",
      "A project-specific C4 system-context diagram is **REQUIRED**",
      "ILLUSTRATIVE SYNTAX ONLY",
      "flowchart TB",
    ]) {
      expect(markdown).toContain(requirement);
      expect(json).toContain(requirement);
    }
    expect(markdown).toContain("No active wiki pages are available");
  });

  it("includes page workflows, Diataxis conventions, and flowchart C4 guidance", async () => {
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
      "Diataxis",
      "docs/how-tos/",
      "How-to page structure",
      "lowercase hyphenated page/section IDs",
      "Do not use `C4Context`",
      "docs/reference/dependencies.md",
      "docs/reference/configuration.md",
      "docs/reference/cli.md",
      "docs/reference/database-schema.md",
      "docs/reference/adr.md",
      "docs/explanations/feature-list.md",
      "docs/explanations/features/feature-<slug>.md",
      "docs/how-tos/build-and-test.md",
      "docs/reference/ci-cd.md",
      "docs/reference/source-structure-and-conventions.md",
      "docs/reference/commit-conventions.md",
      "Every feature or behavior that is non-standard or unique to this project MUST be explained",
      "Each explanation MUST start with a `## Overview` section",
      "detailed and exhaustive explanation",
      "independent reviewer who has no source-code access",
      "make informed review comments",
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
