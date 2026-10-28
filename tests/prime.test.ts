import { describe, expect, it } from "vitest";
import {
  buildPrimeReport,
  renderPrimeJson,
  renderPrimeMarkdown,
} from "../src/prime.js";
import type { Wiki } from "../src/wiki.js";

const page = {
  id: "getting-started",
  title: "Getting started",
  quadrant: "tutorial",
  revision: 3,
  body: "Install the tool and initialize the database.",
  sections: [
    {
      id: "verify",
      title: "Verify setup",
      revision: 2,
      body: "Run the test suite.",
    },
  ],
};

describe("wiki prime context", () => {
  it("renders every active page and section with metadata and complete content", async () => {
    const wiki = {
      searchPages: async () => [{ id: page.id }],
      queryPage: async () => page,
    } as unknown as Wiki;

    const report = await buildPrimeReport(wiki);
    const markdown = renderPrimeMarkdown(report);
    const json = renderPrimeJson(report);

    expect(report.pages).toHaveLength(1);
    expect(markdown).toContain("Getting started (getting-started)");
    expect(markdown).toContain("Install the tool and initialize the database.");
    expect(markdown).toContain("Verify setup (verify)");
    expect(markdown).toContain("Run the test suite.");
    expect(json).toContain('"revision": 2');
    expect(json).toContain("Run the test suite.");
  });

  it("includes page workflows, Diataxis conventions, and flowchart C4 guidance", async () => {
    const wiki = {
      searchPages: async () => [],
      queryPage: async () => null,
    } as unknown as Wiki;
    const report = await buildPrimeReport(wiki);
    const markdown = renderPrimeMarkdown(report);
    const json = renderPrimeJson(report);

    for (const guidance of [
      "source-wiki list [search-text]",
      "source-wiki read <page-id>",
      "source-wiki add '<json>'",
      "source-wiki update-page '<json>'",
      "source-wiki delete <page-id>",
      "source-wiki generate",
      "source-wiki update",
      "Diataxis",
      "docs/how-tos/",
      "How-to structure",
      "lowercase, hyphen-separated page IDs",
      "flowchart LR",
      "Do not use Mermaid's `C4Context`",
      "docs/reference/dependencies.md",
      "docs/reference/configuration.md",
      "docs/reference/data-models.md",
      "docs/reference/cli.md",
      "docs/reference/database-schema.md",
      "docs/reference/adr.md",
      "docs/explanations/feature-list.md",
      "docs/how-tos/build-and-test.md",
      "docs/reference/ci-cd.md",
      "docs/reference/source-structure-and-conventions.md",
      "docs/reference/commit-conventions.md",
      "@prisma/client",
      "@prisma/driver-adapter-utils",
      "No `DATABASE_URL`",
      "pnpm wiki",
      "There is no separate developer CLI program",
      "quality.yml",
      "Recent history mixes unprefixed imperative subjects",
    ]) {
      expect(markdown).toContain(guidance);
      expect(json).toContain(guidance);
    }
    expect(markdown).toContain("No active wiki pages are available");
  });

  it("reports an empty wiki clearly", () => {
    expect(renderPrimeMarkdown({ version: 1, guide: "", pages: [] })).toContain(
      "No active wiki pages are available",
    );
  });
});
