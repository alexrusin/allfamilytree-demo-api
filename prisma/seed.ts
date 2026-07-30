import { prisma } from "../src/db.js";

// Two accounts, load-bearing for the isolation demo.
// Surnames are deliberately distinct per tenant: if a Okonkwo ever shows up in
// a Lindqvist query on screen, the leak is obvious without squinting at UUIDs.
const ACCOUNT_A = "11111111-1111-1111-1111-111111111111";
const ACCOUNT_B = "22222222-2222-2222-2222-222222222222";

async function main() {
  await prisma.relationship.deleteMany();
  await prisma.person.deleteMany();
  await prisma.account.deleteMany();

  await prisma.account.create({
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

  await prisma.account.create({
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
  const [astrid, bo, elsa] = await prisma.person.findMany({
    where: { accountId: ACCOUNT_A },
    orderBy: { firstName: "asc" },
  });
  await prisma.relationship.createMany({
    data: [
      { accountId: ACCOUNT_A, fromPersonId: astrid!.id, toPersonId: bo!.id, type: "SPOUSE" },
      { accountId: ACCOUNT_A, fromPersonId: astrid!.id, toPersonId: elsa!.id, type: "PARENT" },
    ],
  });

  const counts = await prisma.person.groupBy({
    by: ["accountId"],
    _count: { _all: true },
  });
  console.log("Seeded:");
  for (const c of counts) {
    console.log(`  account ${c.accountId} -> ${c._count._all} people`);
  }
  console.log(`\nAccount A: ${ACCOUNT_A} (Lindqvist)`);
  console.log(`Account B: ${ACCOUNT_B} (Okonkwo)`);
}

await main();
await prisma.$disconnect();
