import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // These tests hit a real Postgres — RLS is the thing under test, and it
    // does not exist in a mock. globalSetup starts a throwaway container and
    // points DATABASE_URL at it, so no `docker compose up` is needed.
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/globalSetup.ts"],
    // Runs in every worker: empties the tables before each test, so no test
    // inherits another one's rows.
    setupFiles: ["tests/setup.ts"],
    // One file at a time: the tests share seeded rows in one database.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
