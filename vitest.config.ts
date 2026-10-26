import { defineConfig } from "vitest/config";

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

export default defineConfig({ test: { include: ["tests/**/*.test.ts"] } });
