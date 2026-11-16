import { buildPrimeGuide } from "./prime-guide.js";
import type { Wiki } from "./wiki.js";

export type PrimePage = {
  id: string;
  title: string;
  quadrant: string;
  description?: string;
};

export type PrimeReport = {
  version: 2;
  guide: string;
  pages: PrimePage[];
};

export async function buildPrimeReport(
  wiki: Wiki,
  technologies: readonly string[] = [],
): Promise<PrimeReport> {
  const summaries = await wiki.searchPageSummaries();
  const pages = summaries.map(({ id, title, quadrant, description }) => ({
    id,
    title,
    quadrant,
    ...(description ? { description } : {}),
  }));
  return { version: 2, guide: buildPrimeGuide(technologies), pages };
}

export function renderPrimeMarkdown(report: PrimeReport): string {
  const lines = [
    "# Source Wiki Context",
    "",
    report.guide,
    "",
    "## Active wiki pages",
    "",
  ];
  if (!report.pages.length) {
    lines.push(
      "No active wiki pages are available. Add pages through `source-wiki add`; use `source-wiki update` only for initial seeding or explicit imports.",
    );
    return lines.join("\n").trimEnd();
  }

  lines.push(
    `Summary of ${report.pages.length} active wiki page(s); read a page for its complete content.`,
    "",
  );
  for (const page of report.pages) {
    lines.push(
      `- **${inline(page.quadrant)}** — ${inline(page.title)} (\`${inline(page.id)}\`)${page.description ? `: ${inline(page.description)}` : ""}`,
    );
  }
  return lines.join("\n").trimEnd();
}

export function renderPrimeJson(report: PrimeReport): string {
  return JSON.stringify(report, null, 2);
}

function inline(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("`", "\\`")
    .replace(/[\r\n]/gu, " ");
}
