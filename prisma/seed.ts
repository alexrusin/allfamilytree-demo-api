import { prisma } from "../src/db.js";

// Two accounts, load-bearing for the isolation demo.
// Surnames are deliberately distinct per tenant: if a Okonkwo ever shows up in
// a Lindqvist query on screen, the leak is obvious without squinting at UUIDs.
const ACCOUNT_A = "11111111-1111-1111-1111-111111111111";
const ACCOUNT_B = "22222222-2222-2222-2222-222222222222";

type People = { firstName: string; lastName: string; birthYear: number }[];

// Once RLS is forced, writes need a tenant context or WITH CHECK rejects them.
// So the seed sets app.account_id per tenant, in the same transaction as the
// inserts. This is the same set_config trick beat 2 applies to every request —
// and a preview of why jobs and scripts need the context too, not just the API.
async function seedAccount(accountId: string, email: string, people: People) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.account_id', ${accountId}, true)`;
    await tx.account.create({
      data: { id: accountId, email, people: { create: people } },
    });
  });
}

async function main() {
  // Account and Relationship have no policy; only Person is under RLS.
  await prisma.relationship.deleteMany();
  for (const accountId of [ACCOUNT_A, ACCOUNT_B]) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.account_id', ${accountId}, true)`;
      await tx.person.deleteMany({ where: { accountId } });
    });
  }
  await prisma.account.deleteMany();

  await seedAccount(ACCOUNT_A, "alice@lindqvist.example", [
    { firstName: "Astrid", lastName: "Lindqvist", birthYear: 1948 },
    { firstName: "Bo", lastName: "Lindqvist", birthYear: 1951 },
    { firstName: "Elsa", lastName: "Lindqvist", birthYear: 1979 },
    { firstName: "Nils", lastName: "Lindqvist", birthYear: 2006 },
  ]);

  await seedAccount(ACCOUNT_B, "ben@okonkwo.example", [
    { firstName: "Chidi", lastName: "Okonkwo", birthYear: 1955 },
    { firstName: "Ngozi", lastName: "Okonkwo", birthYear: 1958 },
    { firstName: "Amara", lastName: "Okonkwo", birthYear: 1984 },
  ]);

  // A couple of relationships, so the third model isn't dead weight.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.account_id', ${ACCOUNT_A}, true)`;
    const [astrid, bo, elsa] = await tx.person.findMany({
      where: { accountId: ACCOUNT_A },
      orderBy: { firstName: "asc" },
    });
    await tx.relationship.createMany({
      data: [
        { accountId: ACCOUNT_A, fromPersonId: astrid!.id, toPersonId: bo!.id, type: "SPOUSE" },
        { accountId: ACCOUNT_A, fromPersonId: astrid!.id, toPersonId: elsa!.id, type: "PARENT" },
      ],
    });
  });

  console.log("Seeded:");
  console.log(`  Account A: ${ACCOUNT_A} (Lindqvist) -> 4 people`);
  console.log(`  Account B: ${ACCOUNT_B} (Okonkwo)   -> 3 people`);
}

await main();
await prisma.$disconnect();
