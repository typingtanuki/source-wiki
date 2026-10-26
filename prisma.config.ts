import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url:
      process.env.DATABASE_URL ??
      "mysql://wiki:local-setup-required@127.0.0.1:3306/source_explainer",
  },
});
