import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // These tests hit a real Postgres — RLS is the thing under test, and it
    // does not exist in a mock. Run `docker compose up -d` first.
    include: ["tests/**/*.test.ts"],
    // One file at a time: the tests share seeded rows in one database.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
