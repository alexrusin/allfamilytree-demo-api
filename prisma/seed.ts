import { forAccount, disconnect } from "../src/db.js";

// Two accounts, load-bearing for the isolation demo.
// Surnames are deliberately distinct per tenant: if a Okonkwo ever shows up in
// a Lindqvist query on screen, the leak is obvious without squinting at UUIDs.
const ACCOUNT_A = "11111111-1111-1111-1111-111111111111";
const ACCOUNT_B = "22222222-2222-2222-2222-222222222222";

// The seed is a "job", and jobs are subject to forced RLS exactly like requests
// are. It gets its tenant context the same way the API does — via forAccount().
// See NOTES.md on why a real system usually also wants a BYPASSRLS role for
// cross-tenant maintenance work.
const a = forAccount(ACCOUNT_A);
const b = forAccount(ACCOUNT_B);

async function main() {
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

  console.log("Seeded:");
  console.log(`  Account A: ${ACCOUNT_A} (Lindqvist) -> ${await a.person.count()} people`);
  console.log(`  Account B: ${ACCOUNT_B} (Okonkwo)   -> ${await b.person.count()} people`);
}

await main();
await disconnect();
