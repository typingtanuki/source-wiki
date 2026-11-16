import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.js";
export type PageForReview = {
  id: string;
  title: string;
  sourcePaths: string[];
  sourceRevision: string;
  verifiedAt: Date;
};

export const quadrantSchema = z.enum([
  "tutorial",
  "how_to",
  "reference",
  "explanation",
]);
const idSchema = z
  .string()
  .min(1)
  .max(191)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/);
const titleSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine((title) => !/[\r\n]/.test(title), "Title must be a single line");
const bodySchema = z.string().max(1_000_000);
const descriptionSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .nullable()
  .optional();
const revisionSchema = z.number().int().positive();
const sourcePathsSchema = z
  .array(
    z
      .string()
      .min(1)
      .max(500)
      .refine(
        (sourcePath) =>
          !sourcePath.startsWith("/") &&
          !sourcePath.includes("\\") &&
          !sourcePath
            .split("/")
            .some((part) => part === "." || part === "..") &&
          !/[\0\r\n]/.test(sourcePath),
        "Source paths must be project-relative paths",
      ),
  )
  .max(100)
  .refine((paths) => new Set(paths).size === paths.length, {
    message: "Source paths must be unique",
  });
const sourceRevisionSchema = z
  .string()
  .regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i);
const verifiedAtSchema = z.string().datetime();
const provenanceFields = {
  sourcePaths: sourcePathsSchema.nullable().optional(),
  sourceRevision: sourceRevisionSchema.nullable().optional(),
  verifiedAt: verifiedAtSchema.nullable().optional(),
};
const metadataFields = {
  actor: z.string().max(191).optional(),
  message: z.string().max(1000).optional(),
};
function hasCompleteProvenance(value: {
  sourcePaths?: string[] | null | undefined;
  sourceRevision?: string | null | undefined;
  verifiedAt?: string | null | undefined;
}) {
  const fields = [value.sourcePaths, value.sourceRevision, value.verifiedAt];
  const present = fields.filter((field) => field !== undefined);
  return (
    present.length === 0 ||
    (present.length === 3 &&
      (present.every((field) => field === null) ||
        present.every((field) => field !== null)))
  );
}
const encodeSourcePaths = (paths: string[] | null | undefined) =>
  paths == null ? null : JSON.stringify(paths);
const decodeSourcePaths = (paths: string | null) =>
  paths === null ? null : sourcePathsSchema.parse(JSON.parse(paths));
export const createPageSchema = z
  .object({
    id: idSchema,
    title: titleSchema,
    quadrant: quadrantSchema,
    body: bodySchema,
    description: descriptionSchema,
    ...provenanceFields,
    ...metadataFields,
  })
  .refine(hasCompleteProvenance, "Page provenance must be complete");
export const updatePageSchema = z
  .object({
    id: idSchema,
    expectedRevision: revisionSchema,
    title: titleSchema.optional(),
    quadrant: quadrantSchema.optional(),
    body: bodySchema.optional(),
    description: descriptionSchema,
    ...provenanceFields,
    ...metadataFields,
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.quadrant !== undefined ||
      value.body !== undefined ||
      value.description !== undefined ||
      value.sourcePaths !== undefined ||
      value.sourceRevision !== undefined ||
      value.verifiedAt !== undefined,
    "At least one page field must change",
  )
  .refine(hasCompleteProvenance, "Page provenance must be complete");
export const pageIdSchema = z.object({ id: idSchema });
export const createSectionSchema = z.object({
  pageId: idSchema,
  id: idSchema,
  title: titleSchema,
  body: bodySchema,
  ...metadataFields,
});
export const updateSectionSchema = z
  .object({
    pageId: idSchema,
    id: idSchema,
    expectedRevision: revisionSchema,
    title: titleSchema.optional(),
    body: bodySchema.optional(),
    ...metadataFields,
  })
  .refine(
    (value) => value.title !== undefined || value.body !== undefined,
    "At least one section field must change",
  );
export const sectionIdSchema = z.object({ pageId: idSchema, id: idSchema });
export const deletePageSchema = pageIdSchema.extend({
  expectedRevision: revisionSchema,
  ...metadataFields,
});
export const deleteSectionSchema = sectionIdSchema.extend({
  expectedRevision: revisionSchema,
  ...metadataFields,
});

export class WikiNotFoundError extends Error {
  constructor(target: string) {
    super(`Wiki item not found: ${target}`);
  }
}
export class WikiConflictError extends Error {
  constructor(target: string) {
    super(`Wiki item changed since the expected revision: ${target}`);
  }
}

export class Wiki {
  constructor(
    private readonly db: PrismaClient,
    private readonly transactionScoped = false,
  ) {}

  private runTransaction<T>(
    callback: (tx: PrismaClient) => Promise<T>,
  ): Promise<T> {
    if (this.transactionScoped) return callback(this.db);
    return this.db.$transaction((tx) => callback(tx as PrismaClient));
  }

  async transaction<T>(callback: (wiki: Wiki) => Promise<T>) {
    return this.runTransaction((tx) => callback(new Wiki(tx, true)));
  }

  async queryPage(id: string) {
    const { id: pageId } = pageIdSchema.parse({ id });
    const page = await this.db.page.findFirst({
      where: { id: pageId, deletedAt: null },
      include: {
        sections: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } },
      },
    });
    return page
      ? { ...page, sourcePaths: decodeSourcePaths(page.sourcePaths) }
      : null;
  }

  async searchPages(query = "") {
    const term = query.trim();
    const pages = await this.db.page.findMany({
      where: {
        deletedAt: null,
        ...(term
          ? {
              OR: [
                { id: { contains: term } },
                { title: { contains: term } },
                { body: { contains: term } },
              ],
            }
          : {}),
      },
      orderBy: [{ quadrant: "asc" }, { id: "asc" }],
    });
    return pages.map((page) => ({
      ...page,
      sourcePaths: decodeSourcePaths(page.sourcePaths),
    }));
  }
  async searchPagesForReview(): Promise<PageForReview[]> {
    const pages = await this.db.page.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        title: true,
        sourcePaths: true,
        sourceRevision: true,
        verifiedAt: true,
      },
      orderBy: [{ id: "asc" }],
    });
    const reviewablePages: PageForReview[] = [];
    for (const page of pages) {
      if (
        page.sourcePaths === null ||
        page.sourceRevision === null ||
        page.verifiedAt === null
      )
        continue;
      const sourcePaths = decodeSourcePaths(page.sourcePaths);
      if (!sourcePaths?.length) continue;
      reviewablePages.push({
        id: page.id,
        title: page.title,
        sourcePaths,
        sourceRevision: page.sourceRevision,
        verifiedAt: page.verifiedAt,
      });
    }
    return reviewablePages;
  }

  async searchPageSummaries() {
    return this.db.page.findMany({
      where: { deletedAt: null },
      select: { id: true, title: true, quadrant: true, description: true },
      orderBy: [{ quadrant: "asc" }, { id: "asc" }],
    });
  }

  async createPage(input: unknown) {
    const data = createPageSchema.parse(input);
    const { actor, message } = data;
    return this.runTransaction(async (tx) => {
      const page = await tx.page.create({
        data: {
          id: data.id,
          title: data.title,
          quadrant: data.quadrant,
          body: data.body,
          sourcePaths: encodeSourcePaths(data.sourcePaths),
          sourceRevision: data.sourceRevision ?? null,
          verifiedAt: data.verifiedAt ? new Date(data.verifiedAt) : null,
          description: data.description ?? null,
        },
      });
      await tx.edit.create({
        data: {
          id: randomUUID(),
          pageId: page.id,
          targetId: page.id,
          target: "page",
          operation: "create",
          revision: page.revision,
          title: page.title,
          quadrant: page.quadrant,
          body: page.body,
          description: page.description,
          sourcePaths: page.sourcePaths,
          sourceRevision: page.sourceRevision,
          verifiedAt: page.verifiedAt,
          actor: actor ?? null,
          message: message ?? null,
        },
      });
      return { ...page, sourcePaths: decodeSourcePaths(page.sourcePaths) };
    });
  }

  async updatePage(input: unknown) {
    const data = updatePageSchema.parse(input);
    const { actor, message } = data;
    return this.runTransaction(async (tx) => {
      const old = await tx.page.findFirst({
        where: { id: data.id, deletedAt: null },
      });
      if (!old) throw new WikiNotFoundError(data.id);
      const changed = await tx.page.updateMany({
        where: {
          id: data.id,
          revision: data.expectedRevision,
          deletedAt: null,
        },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.quadrant !== undefined ? { quadrant: data.quadrant } : {}),
          ...(data.body !== undefined ? { body: data.body } : {}),
          ...(data.description !== undefined
            ? { description: data.description }
            : {}),
          ...(data.sourcePaths !== undefined
            ? { sourcePaths: encodeSourcePaths(data.sourcePaths) }
            : {}),
          ...(data.sourceRevision !== undefined
            ? { sourceRevision: data.sourceRevision }
            : {}),
          ...(data.verifiedAt !== undefined
            ? {
                verifiedAt: data.verifiedAt ? new Date(data.verifiedAt) : null,
              }
            : {}),
          revision: { increment: 1 },
        },
      });
      if (!changed.count) throw new WikiConflictError(data.id);
      const page = await tx.page.findUniqueOrThrow({ where: { id: data.id } });
      await tx.edit.create({
        data: {
          id: randomUUID(),
          pageId: page.id,
          targetId: page.id,
          target: "page",
          operation: "update",
          revision: page.revision,
          title: page.title,
          quadrant: page.quadrant,
          body: page.body,
          description: page.description,
          sourcePaths: page.sourcePaths,
          sourceRevision: page.sourceRevision,
          verifiedAt: page.verifiedAt,
          actor: actor ?? null,
          message: message ?? null,
        },
      });
      return { ...page, sourcePaths: decodeSourcePaths(page.sourcePaths) };
    });
  }

  async deletePage(input: unknown) {
    const data = deletePageSchema.parse(input);
    return this.runTransaction(async (tx) => {
      const page = await tx.page.findFirst({
        where: { id: data.id, deletedAt: null },
      });
      if (!page) throw new WikiNotFoundError(data.id);
      const changed = await tx.page.updateMany({
        where: {
          id: data.id,
          revision: data.expectedRevision,
          deletedAt: null,
        },
        data: { deletedAt: new Date(), revision: { increment: 1 } },
      });
      if (!changed.count) throw new WikiConflictError(data.id);
      const revision = page.revision + 1;
      await tx.edit.create({
        data: {
          id: randomUUID(),
          pageId: page.id,
          targetId: page.id,
          target: "page",
          operation: "delete",
          revision,
          title: page.title,
          quadrant: page.quadrant,
          body: page.body,
          description: page.description,
          sourcePaths: page.sourcePaths,
          sourceRevision: page.sourceRevision,
          verifiedAt: page.verifiedAt,
          actor: data.actor ?? null,
          message: data.message ?? null,
        },
      });
      return { id: page.id, revision };
    });
  }

  async createSection(input: unknown) {
    const data = createSectionSchema.parse(input);
    return this.runTransaction(async (tx) => {
      const page = await tx.page.findFirst({
        where: { id: data.pageId, deletedAt: null },
      });
      if (!page) throw new WikiNotFoundError(data.pageId);
      const section = await tx.section.create({
        data: {
          id: data.id,
          pageId: data.pageId,
          title: data.title,
          body: data.body,
        },
      });
      await tx.page.update({
        where: { id: data.pageId },
        data: { revision: { increment: 1 } },
      });
      await tx.edit.create({
        data: {
          id: randomUUID(),
          pageId: page.id,
          targetId: section.id,
          target: "section",
          operation: "create",
          revision: section.revision,
          title: page.title,
          quadrant: page.quadrant,
          body: section.body,
          description: page.description,
          sectionTitle: section.title,
          sourcePaths: page.sourcePaths,
          sourceRevision: page.sourceRevision,
          verifiedAt: page.verifiedAt,
          actor: data.actor ?? null,
          message: data.message ?? null,
        },
      });
      return section;
    });
  }

  async updateSection(input: unknown) {
    const data = updateSectionSchema.parse(input);
    return this.runTransaction(async (tx) => {
      const page = await tx.page.findFirst({
        where: { id: data.pageId, deletedAt: null },
      });
      const old = await tx.section.findFirst({
        where: { pageId: data.pageId, id: data.id, deletedAt: null },
      });
      if (!page || !old)
        throw new WikiNotFoundError(`${data.pageId}/${data.id}`);
      const changed = await tx.section.updateMany({
        where: {
          pageId: data.pageId,
          id: data.id,
          revision: data.expectedRevision,
          deletedAt: null,
        },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.body !== undefined ? { body: data.body } : {}),
          revision: { increment: 1 },
        },
      });
      if (!changed.count)
        throw new WikiConflictError(`${data.pageId}/${data.id}`);
      const section = await tx.section.findFirstOrThrow({
        where: { pageId: data.pageId, id: data.id },
      });
      await tx.page.update({
        where: { id: data.pageId },
        data: { revision: { increment: 1 } },
      });
      await tx.edit.create({
        data: {
          id: randomUUID(),
          pageId: page.id,
          targetId: section.id,
          target: "section",
          operation: "update",
          revision: section.revision,
          title: page.title,
          quadrant: page.quadrant,
          body: section.body,
          description: page.description,
          sectionTitle: section.title,
          sourcePaths: page.sourcePaths,
          sourceRevision: page.sourceRevision,
          verifiedAt: page.verifiedAt,
          actor: data.actor ?? null,
          message: data.message ?? null,
        },
      });
      return section;
    });
  }

  async deleteSection(input: unknown) {
    const data = deleteSectionSchema.parse(input);
    return this.runTransaction(async (tx) => {
      const page = await tx.page.findFirst({
        where: { id: data.pageId, deletedAt: null },
      });
      const section = await tx.section.findFirst({
        where: { pageId: data.pageId, id: data.id, deletedAt: null },
      });
      if (!page || !section)
        throw new WikiNotFoundError(`${data.pageId}/${data.id}`);
      const changed = await tx.section.updateMany({
        where: {
          pageId: data.pageId,
          id: data.id,
          revision: data.expectedRevision,
          deletedAt: null,
        },
        data: { deletedAt: new Date(), revision: { increment: 1 } },
      });
      if (!changed.count)
        throw new WikiConflictError(`${data.pageId}/${data.id}`);
      await tx.page.update({
        where: { id: data.pageId },
        data: { revision: { increment: 1 } },
      });
      await tx.edit.create({
        data: {
          id: randomUUID(),
          pageId: page.id,
          targetId: section.id,
          target: "section",
          operation: "delete",
          revision: section.revision + 1,
          title: page.title,
          quadrant: page.quadrant,
          body: section.body,
          description: page.description,
          sectionTitle: section.title,
          sourcePaths: page.sourcePaths,
          sourceRevision: page.sourceRevision,
          verifiedAt: page.verifiedAt,
          actor: data.actor ?? null,
          message: data.message ?? null,
        },
      });
      return { id: section.id, revision: section.revision + 1 };
    });
  }

  async history(pageId: string) {
    const { id } = pageIdSchema.parse({ id: pageId });
    const edits = await this.db.edit.findMany({
      where: { pageId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return edits.map((edit) => ({
      ...edit,
      sourcePaths: decodeSourcePaths(edit.sourcePaths),
    }));
  }
}
