import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.js";

function hasDisallowedCharacter(value: string) {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (
      character === "/" ||
      character === "\\" ||
      (codePoint !== undefined && (codePoint < 32 || codePoint === 127))
    )
      return true;
  }
  return false;
}

const technologyNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(191)
  .refine(
    (name) => !hasDisallowedCharacter(name),
    "Technology names cannot contain path separators or control characters",
  )
  .transform((name) => name.toLowerCase())
  .pipe(z.string().min(1).max(191));

export function normalizeTechnologies(technologies: string[]) {
  return [
    ...new Set(technologies.map((name) => technologyNameSchema.parse(name))),
  ].sort();
}

export async function replaceProjectTechnologies(
  db: PrismaClient,
  technologies: string[],
) {
  const names = normalizeTechnologies(technologies);
  await db.$transaction(async (tx) => {
    await tx.projectTechnology.deleteMany({});
    for (const name of names)
      await tx.projectTechnology.create({ data: { name } });
  });
}

export async function getProjectTechnologies(db: PrismaClient) {
  const rows = await db.projectTechnology.findMany({
    orderBy: { name: "asc" },
  });
  return rows.map((row) => row.name);
}
