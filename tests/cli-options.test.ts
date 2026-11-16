import { describe, expect, it } from "vitest";
import {
  getHelpText,
  parseAuditArgs,
  parseUpdateArgs,
  validateFlags,
} from "../src/cli-options.js";

describe("CLI command options", () => {
  it("provides command-specific update help and documents the legacy preview", () => {
    const help = getHelpText("update");
    expect(help).toContain("Usage: source-wiki update");
    expect(help).toContain("--legacy");
    expect(help).toContain("--dry-run");
    expect(help).toContain("infers page/section IDs from filenames");
  });

  it("documents technology-list replacement in init help", () => {
    const help = getHelpText("init");
    expect(help).toContain("Usage: source-wiki init [technology ...]");
    expect(help).toContain("replace the Dolt technology hints");
    expect(help).toContain("No technologies clears");
  });

  it("documents migration and concise summaries in prime help", () => {
    const help = getHelpText("prime");
    expect(help).toContain("Migrate the initialized local database if needed");
    expect(help).toContain("optional short description");
    expect(help).toContain("Page and section bodies are omitted");
  });

  it("documents the read-only audit command and its default directory", () => {
    expect(getHelpText()).toContain("audit [project-directory]");
    const help = getHelpText("audit");
    expect(help).toContain("Usage: source-wiki audit [project-directory]");
    expect(help).toContain("without modifying files or accessing the database");
    expect(help).toContain("JSON report");
    expect(help).toContain("Defaults to the current directory");
  });

  it("documents the source provenance review queue", () => {
    expect(getHelpText()).toContain("  review");
    const help = getHelpText("review");
    expect(help).toContain(
      "source files changed since their verification commit",
    );
    expect(help).toContain("not evidence that the page is incorrect");
  });

  it("accepts at most one audit project directory and rejects flags", () => {
    expect(parseAuditArgs([])).toEqual({ directory: undefined });
    expect(parseAuditArgs(["project"])).toEqual({ directory: "project" });
    expect(() => parseAuditArgs(["one", "two"])).toThrow(
      "audit accepts at most one project directory",
    );
    expect(() => validateFlags("audit", ["--json"])).toThrow(
      "Unknown flag for audit: --json",
    );
    expect(() => validateFlags("audit", ["--help"])).not.toThrow();
  });

  it("rejects unknown flags and dry-run without legacy mode", () => {
    expect(() => validateFlags("update", ["--wat"])).toThrow(
      "Unknown flag for update: --wat",
    );
    expect(() => parseUpdateArgs(["--dry-run"])).toThrow(
      "--dry-run is available only with update --legacy",
    );
  });

  it("separates legacy flags from the optional documentation path", () => {
    expect(parseUpdateArgs(["--legacy", "--dry-run", "docs"])).toEqual({
      legacy: true,
      dryRun: true,
      directory: "docs",
    });
  });

  it("rejects unknown commands requested for help", () => {
    expect(() => getHelpText("not-a-command")).toThrow("Unknown command");
  });
});
