import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditDocumentation } from "../src/audit.js";

const roots: string[] = [];

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "wiki-audit-"));
  roots.push(root);
  return root;
}

async function put(root: string, name: string, content: string) {
  const file = path.join(root, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("auditDocumentation", () => {
  it("reports unconditional missing deliverables safely when docs are absent", async () => {
    const root = await fixture();
    const result = await auditDocumentation(root);
    expect(result.findings).toContainEqual({
      code: "missing-directory",
      path: "docs/investigations",
      message: expect.any(String),
    });
    expect(result.findings).toContainEqual({
      code: "missing-file",
      path: "README.md",
      message: expect.any(String),
    });
    expect(result.findings).toContainEqual({
      code: "missing-file",
      path: "docs/reference/cli.md",
      message: expect.any(String),
    });
    expect(
      result.findings.some(
        (finding) => finding.path === "docs/reference/api.md",
      ),
    ).toBe(false);
    expect(result.review.join(" ")).toContain("API");
    expect(result.review.join(" ")).toContain("database");
    expect(await readdir(root)).toEqual([]);
    expect(await auditDocumentation(root)).toEqual(result);
  });

  it("checks local links and images without mistaking anchors, URLs, examples, or fragments for files", async () => {
    const root = await fixture();
    const content = [
      "[existing](../reference/a%20file.md#missing-fragment)",
      "[relative](../reference/a%20file.md?query=1#fragment)",
      "[external](https://example.com/a) [mail](mailto:a@example.com) [anchor](#nothing)",
      "![missing image](../missing.png)",
      "[missing](../no-such.md#section)",
      "[reference][ref] [missing reference][bad]",
      "[ref]: ../reference/a%20file.md#section",
      "[bad]: ../absent.md",
      "`[inline](../inline.md)`",
      "```md",
      "[code](../code.md)",
      "```",
      "~~~",
      "![example](../example.png)",
      "~~~",
    ].join("\n");
    await put(root, "docs/tutorials/links.md", content);
    await put(root, "docs/reference/a file.md", "# Existing\n");
    const result = await auditDocumentation(root);
    expect(
      result.findings.filter((finding) => finding.code === "broken-link"),
    ).toEqual([
      {
        code: "broken-link",
        path: "docs/tutorials/links.md",
        message: "Relative link target does not exist: ../absent.md",
      },
      {
        code: "broken-link",
        path: "docs/tutorials/links.md",
        message: "Relative link target does not exist: ../missing.png",
      },
      {
        code: "broken-link",
        path: "docs/tutorials/links.md",
        message: "Relative link target does not exist: ../no-such.md#section",
      },
    ]);
    expect(
      await readFile(path.join(root, "docs/tutorials/links.md"), "utf8"),
    ).toBe(content);
  });

  it("distinguishes wiki pages from sections and checks explanation structure", async () => {
    const root = await fixture();
    await put(
      root,
      "docs/explanations/good.md",
      '---\nid: "good"\ndescription: "Good page"\nquadrant: explanation\n---\n# Good\n\n## Overview\nText\n',
    );
    await put(
      root,
      "docs/explanations/bad.md",
      '---\nid: "bad"\nquadrant: explanation\n---\n# Bad\n```md\n## Overview\n```\n## Details\n',
    );
    await put(
      root,
      "docs/explanations/good/section.md",
      '---\nid: "section"\n---\n# Section\nNo overview required.\n',
    );
    await put(
      root,
      "docs/reference/missing-description.md",
      '---\nid: "reference"\ndescription: "  "\nquadrant: reference\n---\n# Reference\n',
    );
    const findings = (await auditDocumentation(root)).findings;
    expect(
      findings
        .filter((finding) => finding.code === "missing-description")
        .map((finding) => finding.path),
    ).toEqual([
      "docs/explanations/bad.md",
      "docs/reference/missing-description.md",
    ]);
    expect(
      findings
        .filter((finding) => finding.code === "missing-overview")
        .map((finding) => finding.path),
    ).toEqual(["docs/explanations/bad.md"]);
  });

  it("recognizes README links to all required destinations", async () => {
    const root = await fixture();
    const targets = [
      "docs/tutorials/",
      "docs/how-tos/",
      "docs/reference/",
      "docs/explanations/",
      "docs/investigations/",
      "docs/ROADMAP.md",
      "docs/RELEASE_NOTES.md",
      "docs/reference/adr.md",
      "docs/explanations/feature-list.md",
    ];
    await put(
      root,
      "README.md",
      targets.map((target) => `[link](${target})`).join("\n"),
    );
    const findings = (await auditDocumentation(root)).findings;
    expect(
      findings.filter((finding) => finding.code === "missing-readme-link"),
    ).toEqual([]);
    expect(findings.some((finding) => finding.code === "broken-link")).toBe(
      true,
    );
  });
});
