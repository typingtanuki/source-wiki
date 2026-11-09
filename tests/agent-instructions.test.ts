import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { updateAgentInstructions } from "../src/agent-instructions.js";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = "";
});

describe("managed Source Wiki agent instructions", () => {
  it("preserves user instructions and updates one managed block idempotently", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "source-wiki-agent-"));
    const agentsPath = path.join(root, "AGENTS.md");
    await writeFile(agentsPath, "# Project guidance\n\nKeep local rules.\n");

    expect(await updateAgentInstructions(root)).toBe(agentsPath);
    const first = await readFile(agentsPath, "utf8");
    expect(first).toContain("Keep local rules.");
    expect(first).toContain("source-wiki prime");
    expect(first).toContain("render all Source Wiki pages under `docs/`");
    expect(first).toContain("Never directly create, edit, rename, or delete");
    expect(first).toContain("source-wiki update --legacy --dry-run");
    expect(first).toContain("source-wiki init [technology ...]");
    expect(first).toContain("technology-hint list stored in Dolt");
    expect(first).toContain("no names to clear the list");
    expect(first).toContain(
      "Include a short description when creating or updating a page",
    );
    await updateAgentInstructions(root);
    const second = await readFile(agentsPath, "utf8");
    expect(second).toBe(first);
    expect(
      second.match(/BEGIN SOURCE-WIKI MANAGED INSTRUCTIONS/g),
    ).toHaveLength(1);
  });

  it("rejects incomplete managed markers instead of appending duplicate guidance", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "source-wiki-agent-"));
    await writeFile(
      path.join(root, "AGENTS.md"),
      "<!-- BEGIN SOURCE-WIKI MANAGED INSTRUCTIONS -->\npartial\n",
    );

    await expect(updateAgentInstructions(root)).rejects.toThrow(
      "Source Wiki instruction markers are incomplete",
    );
  });
});
