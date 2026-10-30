import { buildPrimeGuide } from "./prime-guide.js";
import type { Wiki } from "./wiki.js";

export type PrimeSection = {
  id: string;
  title: string;
  revision: number;
  body: string;
};

export type PrimePage = {
  id: string;
  title: string;
  quadrant: string;
  revision: number;
  body: string;
  sections: PrimeSection[];
};

export type PrimeReport = {
  version: 1;
  guide: string;
  pages: PrimePage[];
};

export async function buildPrimeReport(
  wiki: Wiki,
  technologies: readonly string[] = [],
): Promise<PrimeReport> {
  const summaries = await wiki.searchPages();
  const pages: PrimePage[] = [];
  for (const summary of summaries) {
    const page = await wiki.queryPage(summary.id);
    if (!page) continue;
    pages.push({
      id: page.id,
      title: page.title,
      quadrant: page.quadrant,
      revision: page.revision,
      body: page.body,
      sections: page.sections.map((section) => ({
        id: section.id,
        title: section.title,
        revision: section.revision,
        body: section.body,
      })),
    });
  }
  return { version: 1, guide: buildPrimeGuide(technologies), pages };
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
    `Complete snapshot of ${report.pages.length} active wiki page(s), including all active section content.`,
    "",
  );
  for (const page of report.pages) {
    lines.push(
      `## ${inline(page.title)} (${inline(page.id)})`,
      "",
      `Quadrant: ${page.quadrant} | Revision: ${page.revision}`,
      "",
      page.body,
      "",
    );
    for (const section of page.sections) {
      lines.push(
        `### ${inline(section.title)} (${inline(section.id)})`,
        "",
        `Revision: ${section.revision}`,
        "",
        section.body,
        "",
      );
    }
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
