import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildReviewQueue } from "../src/review.js";
import type { PageForReview, Wiki } from "../src/wiki.js";

let root = "";
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = "";
});

async function git(...args: string[]) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

describe("source provenance review queue", () => {
  it("lists only pages whose referenced paths changed and labels them for review", async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "wiki-review-"));
    await git("init", "--quiet");
    await git("config", "user.name", "Wiki test");
    await git("config", "user.email", "wiki-test@example.invalid");
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(
      path.join(root, "src", "behavior.ts"),
      "export const value = 1;\n",
    );
    await writeFile(path.join(root, "README.md"), "Project\n");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "fixture");
    const sourceRevision = await git("rev-parse", "HEAD");

    await writeFile(
      path.join(root, "src", "behavior.ts"),
      "export const value = 2;\n",
    );
    await git("add", "src/behavior.ts");
    await git("commit", "--quiet", "-m", "change referenced source");
    await writeFile(
      path.join(root, "src", "new-source.ts"),
      "export const value = 3;\n",
    );

    const verifiedAt = new Date("2026-11-16T12:00:00.000Z");
    const pages: PageForReview[] = [
      {
        id: "behavior-guide",
        title: "Behavior guide",
        sourcePaths: ["src/behavior.ts", "src/new-source.ts"],
        sourceRevision,
        verifiedAt,
      },
      {
        id: "overview",
        title: "Overview",
        sourcePaths: ["README.md"],
        sourceRevision,
        verifiedAt,
      },
    ];
    const wiki = {
      searchPagesForReview: async () => pages,
    } as unknown as Wiki;

    const queue = await buildReviewQueue(wiki, root);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      id: "behavior-guide",
      changedPaths: ["src/behavior.ts", "src/new-source.ts"],
      sourceRevision,
      verifiedAt,
    });
    expect(queue[0]?.reviewNote).toContain(
      "does not establish that its content is incorrect",
    );
  });

  it("returns an empty queue without querying Git when no pages have provenance", async () => {
    const wiki = {
      searchPagesForReview: async () => [],
    } as unknown as Wiki;
    expect(await buildReviewQueue(wiki, os.tmpdir())).toEqual([]);
  });
});
