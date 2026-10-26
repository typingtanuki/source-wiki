import { resolve } from "node:path";
import { embeddedAdapter } from "./embedded.js";
import { PrismaClient } from "./generated/prisma/client.js";

export function createPrismaClient(
  dataDirectory = process.env.DOLT_DATA_DIR ?? resolve(process.cwd(), ".dolt"),
) {
  return new PrismaClient({ adapter: embeddedAdapter(resolve(dataDirectory)) });
}
