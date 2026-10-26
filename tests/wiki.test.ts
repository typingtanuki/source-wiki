import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { Wiki, WikiConflictError, WikiNotFoundError } from "../src/wiki.js";

function fixture(page?: Record<string, unknown>) {
  const editCreate = vi.fn();
  const pageCreate = vi.fn(
    async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      revision: 1,
    }),
  );
  const findFirst = vi.fn(async () => page ?? null);
  const updateMany = vi.fn(async () => ({ count: 1 }));
  const tx = {
    page: {
      create: pageCreate,
      findFirst,
      updateMany,
      findUniqueOrThrow: vi.fn(async () => page),
    },
    edit: { create: editCreate },
    $transaction: vi.fn(async (callback: (client: unknown) => unknown) =>
      callback(tx),
    ),
  };
  return {
    wiki: new Wiki(tx as unknown as PrismaClient),
    tx,
    editCreate,
    pageCreate,
    findFirst,
    updateMany,
  };
}

const existingPage = {
  id: "guide",
  title: "Guide",
  quadrant: "tutorial",
  body: "Body",
  revision: 1,
  deletedAt: null,
};

describe("Wiki operations", () => {
  it("creates a page and its initial history entry atomically", async () => {
    const { wiki, pageCreate, editCreate } = fixture();
    const page = await wiki.createPage({
      id: "guide",
      title: " Guide ",
      quadrant: "tutorial",
      body: "Body",
      actor: "agent",
    });
    expect(pageCreate).toHaveBeenCalledOnce();
    expect(editCreate).toHaveBeenCalledOnce();
    expect(editCreate.mock.calls[0]?.[0].data).toMatchObject({
      operation: "create",
      target: "page",
      revision: 1,
      actor: "agent",
    });
    expect(page.title).toBe("Guide");
  });

  it("rejects invalid input before starting a transaction", async () => {
    const { wiki, tx } = fixture();
    await expect(
      wiki.createPage({
        id: "../guide",
        title: "Guide",
        quadrant: "tutorial",
        body: "Body",
      }),
    ).rejects.toThrow();
    expect(tx.$transaction).not.toHaveBeenCalled();
  });

  it("uses optimistic revisions and distinguishes missing pages from stale updates", async () => {
    const stale = fixture(existingPage);
    stale.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      stale.wiki.updatePage({ id: "guide", expectedRevision: 1, body: "New" }),
    ).rejects.toBeInstanceOf(WikiConflictError);
    expect(stale.editCreate).not.toHaveBeenCalled();
    const absent = fixture();
    await expect(
      absent.wiki.deletePage({ id: "missing", expectedRevision: 1 }),
    ).rejects.toBeInstanceOf(WikiNotFoundError);
  });

  it("records soft deletion without removing the page", async () => {
    const { wiki, updateMany, editCreate } = fixture(existingPage);
    const result = await wiki.deletePage({
      id: "guide",
      expectedRevision: 1,
      message: "retired",
    });
    expect(result).toEqual({ id: "guide", revision: 2 });
    expect(updateMany).toHaveBeenCalledOnce();
    expect(editCreate.mock.calls[0]?.[0].data).toMatchObject({
      operation: "delete",
      revision: 2,
      message: "retired",
    });
  });
});
