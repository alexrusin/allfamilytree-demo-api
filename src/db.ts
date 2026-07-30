import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";
import { DATABASE_URL } from "./env.js";

// Prisma 7 has no adapterless instantiation — the driver adapter is required.
const pool = new Pool({ connectionString: DATABASE_URL });
const adapter = new PrismaPg(pool);

// NOT EXPORTED. This is the point of the module.
//
// If callers can reach the base client they can query without a tenant
// context, and forced RLS turns that into a silent empty result rather than a
// loud error — the most annoying possible bug. Keeping it private means
// forAccount() is the only door to the database, so "did this query set the
// context?" stops being a question anyone has to ask.
const client = new PrismaClient({ adapter });

/**
 * A Prisma client scoped to one tenant.
 *
 * Every operation on the returned client is wrapped in a transaction that
 * first sets app.account_id, so the tenant_isolation policy has something to
 * evaluate. Replaces the hand-rolled withAccount() callback from beat 2:
 * callers write ordinary Prisma queries and the scoping is not theirs to
 * forget.
 */
export function forAccount(accountId: string) {
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          // A sequential transaction, so set_config and the real query share
          // one connection. is_local = true reverts it on commit, leaving the
          // pooled connection clean for whoever gets it next.
          const [, result] = await client.$transaction([
            client.$executeRaw`SELECT set_config('app.account_id', ${accountId}, true)`,
            query(args),
          ]);
          return result;
        },
      },
    },
  });
}

/** Tenant-scoped client type, for helpers that take one as an argument. */
export type ScopedClient = ReturnType<typeof forAccount>;

export function disconnect() {
  return client.$disconnect();
}
