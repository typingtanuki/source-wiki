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

  it("accepts complete source provenance and rejects partial or unsafe data", () => {
    const provenance = {
      sourcePaths: ["src/wiki.ts", "prisma/schema.prisma"],
      sourceRevision: "a".repeat(40),
      verifiedAt: "2026-11-16T12:00:00.000Z",
    };
    expect(
      createPageSchema.parse({
        id: "guide",
        title: "Guide",
        quadrant: "tutorial",
        body: "Content",
        ...provenance,
      }).sourcePaths,
    ).toEqual(provenance.sourcePaths);
    expect(
      createPageSchema.safeParse({
        id: "guide",
        title: "Guide",
        quadrant: "tutorial",
        body: "Content",
        sourcePaths: ["../secret"],
        sourceRevision: "a".repeat(40),
        verifiedAt: provenance.verifiedAt,
      }).success,
    ).toBe(false);
    expect(
      createPageSchema.safeParse({
        id: "guide",
        title: "Guide",
        quadrant: "tutorial",
        body: "Content",
        sourcePaths: provenance.sourcePaths,
      }).success,
    ).toBe(false);
    expect(
      updatePageSchema.safeParse({
        id: "guide",
        expectedRevision: 1,
        ...provenance,
      }).success,
    ).toBe(true);
    expect(
      updatePageSchema.safeParse({
        id: "guide",
        expectedRevision: 1,
        sourcePaths: null,
      }).success,
    ).toBe(false);
    expect(
      updatePageSchema.safeParse({
        id: "guide",
        expectedRevision: 1,
        sourcePaths: null,
        sourceRevision: null,
        verifiedAt: null,
      }).success,
    ).toBe(true);
  });
});
