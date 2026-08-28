import { pathToFileURL } from "node:url";
import { forAccount, disconnect } from "../src/db.js";

// Two accounts, load-bearing for the isolation demo.
// Surnames are deliberately distinct per tenant: if a Okonkwo ever shows up in
// a Lindqvist query on screen, the leak is obvious without squinting at UUIDs.
export const ACCOUNT_A = "11111111-1111-1111-1111-111111111111";
export const ACCOUNT_B = "22222222-2222-2222-2222-222222222222";

/**
 * Writes the demo fixture.
 *
 * Exported because the tests call it too — once per test, after the tables are
 * truncated — so the fixture lives in one place and the tests read the same
 * rows the API demo does.
 *
 * The seed is a "job", and jobs are subject to forced RLS exactly like requests
 * are. It gets its tenant context the same way the API does — via forAccount().
 */
export async function seed() {
  const a = forAccount(ACCOUNT_A);
  const b = forAccount(ACCOUNT_B);

  // Idempotent for `npm run seed` against a live database. Under the test
  // setup the tables are already empty, and these are no-ops.
  await a.relationship.deleteMany();
  await a.person.deleteMany();
  await b.person.deleteMany();
  await a.account.deleteMany(); // Account has no policy; this clears both.

  await a.account.create({
    data: {
      id: ACCOUNT_A,
      email: "alice@lindqvist.example",
      people: {
        create: [
          { firstName: "Astrid", lastName: "Lindqvist", birthYear: 1948 },
          { firstName: "Bo", lastName: "Lindqvist", birthYear: 1951 },
          { firstName: "Elsa", lastName: "Lindqvist", birthYear: 1979 },
          { firstName: "Nils", lastName: "Lindqvist", birthYear: 2006 },
        ],
      },
    },
  });

  await b.account.create({
    data: {
      id: ACCOUNT_B,
      email: "ben@okonkwo.example",
      people: {
        create: [
          { firstName: "Chidi", lastName: "Okonkwo", birthYear: 1955 },
          { firstName: "Ngozi", lastName: "Okonkwo", birthYear: 1958 },
          { firstName: "Amara", lastName: "Okonkwo", birthYear: 1984 },
        ],
      },
    },
  });

  // A couple of relationships, so the third model isn't dead weight.
  const [astrid, bo, elsa] = await a.person.findMany({ orderBy: { firstName: "asc" } });
  await a.relationship.createMany({
    data: [
      { accountId: ACCOUNT_A, fromPersonId: astrid!.id, toPersonId: bo!.id, type: "SPOUSE" },
      { accountId: ACCOUNT_A, fromPersonId: astrid!.id, toPersonId: elsa!.id, type: "PARENT" },
    ],
  });
}

// Only when run as a script (`npm run seed`) — importing this file from the
// tests must not start a seed of its own or close the connection pool.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await seed();
  const a = forAccount(ACCOUNT_A);
  const b = forAccount(ACCOUNT_B);
  console.log("Seeded:");
  console.log(`  Account A: ${ACCOUNT_A} (Lindqvist) -> ${await a.person.count()} people`);
  console.log(`  Account B: ${ACCOUNT_B} (Okonkwo)   -> ${await b.person.count()} people`);
  await disconnect();
}
