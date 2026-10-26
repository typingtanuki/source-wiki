import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { doltExecutable } from "../src/dolt.js";

describe("bundled Dolt runtime", () => {
  it("resolves and runs the version bundled for this platform", () => {
    const executable = doltExecutable();
    expect(executable).toContain("vendor/dolt/");
    expect(
      execFileSync(executable, ["version"], { encoding: "utf8" }),
    ).toContain("2.6.0");
  });
});
