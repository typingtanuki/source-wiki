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

  it("reports an empty wiki clearly", () => {
    expect(renderPrimeMarkdown({ version: 1, pages: [] })).toContain(
      "No active wiki pages are available",
    );
  });
});
