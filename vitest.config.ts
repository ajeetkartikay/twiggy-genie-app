import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // Each test file gets its own in-memory Postgres, so tests never touch ./.data
  test: { include: ["tests/**/*.test.ts"], env: { PGLITE_DIR: "memory://", DATABASE_URL: "" }, testTimeout: 20_000 },
});
