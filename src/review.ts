import { execFileSync } from "node:child_process";
import type { Wiki } from "./wiki.js";

function gitPaths(args: string[], projectRoot: string) {
  return execFileSync("git", args, {
    cwd: projectRoot,
    encoding: "utf8",
    maxBuffer: 10_000_000,
  })
    .split("\0")
    .filter(Boolean);
}

export type ReviewQueueItem = {
  id: string;
  title: string;
  sourcePaths: string[];
  sourceRevision: string;
  verifiedAt: Date;
  changedPaths: string[];
  reviewNote: string;
};

export async function buildReviewQueue(
  wiki: Pick<Wiki, "searchPagesForReview">,
  projectRoot: string,
): Promise<ReviewQueueItem[]> {
  const pages = await wiki.searchPagesForReview();
  if (!pages.some((page) => page.sourcePaths.length > 0)) return [];

  const changesByRevision = new Map<string, Set<string>>();
  for (const page of pages) {
    const revision = page.sourceRevision;
    if (changesByRevision.has(revision)) continue;
    try {
      const changed = gitPaths(
        [
          "diff",
          "--no-relative",
          "--name-only",
          "--no-renames",
          "-z",
          revision,
        ],
        projectRoot,
      );
      changesByRevision.set(revision, new Set(changed));
    } catch (error) {
      throw new Error(
        `Cannot compare verified source revision ${revision} with this working tree: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }

  try {
    const untracked = gitPaths(
      ["ls-files", "--others", "--exclude-standard", "--full-name", "-z"],
      projectRoot,
    );
    for (const paths of changesByRevision.values())
      for (const sourcePath of untracked) paths.add(sourcePath);
  } catch (error) {
    throw new Error(
      `Cannot inspect untracked source files in ${projectRoot}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const reviewItems: ReviewQueueItem[] = [];
  for (const page of pages) {
    const changed = changesByRevision.get(page.sourceRevision);
    if (!changed) continue;
    const changedPaths = page.sourcePaths.filter((sourcePath) =>
      changed.has(sourcePath),
    );
    if (changedPaths.length === 0) continue;
    reviewItems.push({
      id: page.id,
      title: page.title,
      sourcePaths: page.sourcePaths,
      sourceRevision: page.sourceRevision,
      verifiedAt: page.verifiedAt,
      changedPaths,
      reviewNote:
        "Referenced sources changed since verification; review the page, as this does not establish that its content is incorrect.",
    });
  }
  return reviewItems;
}
