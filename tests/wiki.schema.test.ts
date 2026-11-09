import { describe, expect, it } from "vitest";
import {
  createPageSchema,
  createSectionSchema,
  quadrantSchema,
  updatePageSchema,
} from "../src/wiki.js";

describe("wiki input validation", () => {
  it("accepts the four Diataxis quadrants", () => {
    for (const quadrant of [
      "tutorial",
      "how_to",
      "reference",
      "explanation",
    ] as const) {
      expect(quadrantSchema.parse(quadrant)).toBe(quadrant);
    }
  });

  it("rejects unsafe identifiers and invalid content", () => {
    expect(
      createPageSchema.safeParse({
        id: "../secret",
        title: "title",
        quadrant: "tutorial",
        body: "body",
      }).success,
    ).toBe(false);
    expect(
      createPageSchema.safeParse({
        id: "ok",
        title: " ",
        quadrant: "tutorial",
        body: "body",
      }).success,
    ).toBe(false);
    expect(
      createSectionSchema.safeParse({
        pageId: "p",
        id: "s",
        title: "Section",
        body: "x".repeat(1_000_001),
      }).success,
    ).toBe(false);
  });

  it("rejects multiline page and section titles", () => {
    for (const title of ["line one\nline two", "line one\rline two"]) {
      expect(
        createPageSchema.safeParse({
          id: "guide",
          title,
          quadrant: "tutorial",
          body: "body",
        }).success,
      ).toBe(false);
      expect(
        createSectionSchema.safeParse({
          pageId: "guide",
          id: "intro",
          title,
          body: "body",
        }).success,
      ).toBe(false);
    }
  });

  it("requires an expected revision and at least one update field", () => {
    expect(
      updatePageSchema.safeParse({ id: "guide", expectedRevision: 1 }).success,
    ).toBe(false);
    expect(
      updatePageSchema.safeParse({
        id: "guide",
        expectedRevision: 1,
        body: "revised",
      }).success,
    ).toBe(true);
  });

  it("accepts optional descriptions and supports clearing one", () => {
    expect(
      createPageSchema.parse({
        id: "guide",
        title: "Guide",
        quadrant: "tutorial",
        body: "Content",
        description: "  Short summary.  ",
      }).description,
    ).toBe("Short summary.");
    expect(
      createPageSchema.safeParse({
        id: "guide",
        title: "Guide",
        quadrant: "tutorial",
        body: "Content",
        description: " ",
      }).success,
    ).toBe(false);
    expect(
      updatePageSchema.safeParse({
        id: "guide",
        expectedRevision: 1,
        description: null,
      }).success,
    ).toBe(true);
  });
});
