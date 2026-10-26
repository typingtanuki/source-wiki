import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "./generated/prisma/client.js";

export function createPrismaClient(connectionString?: string) {
  if (connectionString === undefined) {
    if (!process.env.DATABASE_URL) {
      try {
        process.loadEnvFile();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    connectionString = process.env.DATABASE_URL;
  }
  if (!connectionString) throw new Error("DATABASE_URL must be set");
  const url = new URL(connectionString);
  if (url.protocol !== "mysql:")
    throw new Error("DATABASE_URL must use the mysql: protocol");
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!database) throw new Error("DATABASE_URL must include a database name");
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
  });
  return new PrismaClient({ adapter });
}
