import { describe, expect, it } from "vitest";
import { normalizeTechnologies } from "../src/project-technologies.js";

describe("repository technologies", () => {
  it("normalizes and deduplicates the configured technology set", () => {
    expect(
      normalizeTechnologies([" TypeScript ", "java", "TYPESCRIPT"]),
    ).toEqual(["java", "typescript"]);
  });

  it("allows clearing the list and rejects path-like names", () => {
    expect(normalizeTechnologies([])).toEqual([]);
    expect(() => normalizeTechnologies(["../project"])).toThrow(
      "Technology names cannot contain path separators",
    );
  });
});
