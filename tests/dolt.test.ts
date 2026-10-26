import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { embeddedDoltExecutable } from "../src/dolt.js";

describe("embedded Dolt runtime", () => {
  it("resolves the bundled helper for this platform", () => {
    const executable = embeddedDoltExecutable();
    expect(executable).toContain("vendor/embedded-dolt/");
    expect(
      execFileSync(executable, ["version"], { encoding: "utf8" }),
    ).toContain("driver v2.4.1");
  });
});
