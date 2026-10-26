import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // Prisma CLI schema tools need a provider URL, but runtime connections use the embedded adapter.
    url: "mysql://root@localhost:3306/source_explainer",
  },
});
