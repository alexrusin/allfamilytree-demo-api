import { beforeAll, beforeEach, afterAll } from "vitest";
import { Pool } from "pg";
import { DATABASE_URL } from "../src/env.js";
import { seed } from "../prisma/seed.js";

// A connection of our own, not the app's. src/db.ts exports no unscoped
// client — deliberately — and truncation is a table-level operation, not a
// tenant-level one.
const pool = new Pool({ connectionString: DATABASE_URL });

let truncateStatement: string;

beforeAll(async () => {
  // Read the table list from the database instead of hardcoding it: a new
  // model in schema.prisma then needs no edit here, and a stale list would
  // leave rows behind in exactly the table nobody remembered.
  const { rows } = await pool.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
        AND table_name <> '_prisma_migrations'`,
  );

  const tables = rows.map((r) => `public."${r.table_name}"`);
  if (tables.length === 0) throw new Error("No tables found — did migrations run?");

  // One statement for all tables: CASCADE alone would still fight foreign
  // keys table by table, and RESTART IDENTITY keeps sequences from drifting
  // between tests.
  truncateStatement = `TRUNCATE TABLE ${tables.join(", ")} RESTART IDENTITY CASCADE`;
});

beforeEach(async () => {
  // Empty, then refill. Every test starts from the same seven people, whatever
  // the test before it wrote — and no test has to clean up after itself.
  await pool.query(truncateStatement);
  await seed();
});

afterAll(async () => {
  await pool.end();
});
