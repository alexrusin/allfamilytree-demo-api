/**
 * Fires interleaved requests as both accounts and checks that neither ever
 * sees the other's rows.
 *
 * Why concurrency specifically: a tenant context that is set on the connection
 * rather than scoped to the transaction looks perfectly correct one request at
 * a time. It only breaks when two tenants are served by the same pooled
 * connection in quick succession — which is every production day and no manual
 * test. Run with the server up:
 *
 *   npm run dev
 *   npx tsx scripts/hammer.ts
 *
 * Expected: fails on beat-1 (RLS forced, no context set -> 0 rows for
 * everyone), passes from beat-2 on.
 */

export {}; // makes this file a module, so top-level await is allowed

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ROUNDS = Number(process.env.ROUNDS ?? 50);

const TENANTS = [
  { id: "11111111-1111-1111-1111-111111111111", surname: "Lindqvist", expected: 4 },
  { id: "22222222-2222-2222-2222-222222222222", surname: "Okonkwo", expected: 3 },
];

type Person = { id: string; accountId: string; lastName: string };

async function fetchPeople(accountId: string): Promise<Person[]> {
  const res = await fetch(`${BASE}/people`, { headers: { "x-account-id": accountId } });
  if (!res.ok) throw new Error(`GET /people -> ${res.status}`);
  return res.json() as Promise<Person[]>;
}

const problems: string[] = [];

// Interleave both tenants in the same batch so they compete for pool connections.
const batch = Array.from({ length: ROUNDS }, (_, i) => i).flatMap((round) =>
  TENANTS.map(async (tenant) => {
    const people = await fetchPeople(tenant.id);

    const foreign = people.filter((p) => p.accountId !== tenant.id);
    if (foreign.length > 0) {
      problems.push(
        `round ${round}: ${tenant.surname} saw ${foreign.length} foreign row(s), ` +
          `e.g. ${foreign[0]!.lastName} (account ${foreign[0]!.accountId})`,
      );
    }
    if (people.length !== tenant.expected) {
      problems.push(
        `round ${round}: ${tenant.surname} saw ${people.length} rows, expected ${tenant.expected}`,
      );
    }
  }),
);

await Promise.all(batch);

const requests = ROUNDS * TENANTS.length;
if (problems.length === 0) {
  console.log(`PASS  ${requests} concurrent requests, no cross-tenant contamination.`);
  process.exit(0);
}

console.error(`FAIL  ${problems.length} problem(s) across ${requests} requests:\n`);
for (const p of problems.slice(0, 10)) console.error(`  - ${p}`);
if (problems.length > 10) console.error(`  ... and ${problems.length - 10} more`);
process.exit(1);
