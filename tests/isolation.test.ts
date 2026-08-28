import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { forAccount, disconnect } from "../src/db.js";

const ACCOUNT_A = "11111111-1111-1111-1111-111111111111";
const ACCOUNT_B = "22222222-2222-2222-2222-222222222222";

const app = createApp();
const asA = forAccount(ACCOUNT_A);
const asB = forAccount(ACCOUNT_B);

// A real row belonging to A, captured before the assertions so the wrong-tenant
// lookups below use an id that genuinely exists. "Returns null" only proves
// something if the row is really there.
//
// Per test, not once: tests/setup.ts truncates and re-seeds before each test,
// so Astrid gets a new id every time. An id captured in beforeAll would point
// at a row that no longer exists.
let lindqvistId: string;

beforeEach(async () => {
  const astrid = await asA.person.findFirst({ where: { firstName: "Astrid" } });
  if (!astrid) throw new Error("The seed did not run — see tests/setup.ts.");
  lindqvistId = astrid.id;
});

afterAll(async () => {
  await disconnect();
});

describe("tenant isolation", () => {
  it("findUnique on another tenant's known id returns null", async () => {
    // The id exists and A can read it...
    await expect(asA.person.findUnique({ where: { id: lindqvistId } })).resolves.toMatchObject({
      id: lindqvistId,
      lastName: "Lindqvist",
    });
    // ...and B, asking for that exact id, gets nothing.
    await expect(asB.person.findUnique({ where: { id: lindqvistId } })).resolves.toBeNull();
  });

  it("findMany never returns another tenant's rows", async () => {
    const [aPeople, bPeople] = await Promise.all([
      asA.person.findMany(),
      asB.person.findMany(),
    ]);
    expect(aPeople.every((p) => p.accountId === ACCOUNT_A)).toBe(true);
    expect(bPeople.every((p) => p.accountId === ACCOUNT_B)).toBe(true);
    expect(aPeople.map((p) => p.lastName)).toEqual(Array(aPeople.length).fill("Lindqvist"));
    expect(bPeople.map((p) => p.lastName)).toEqual(Array(bPeople.length).fill("Okonkwo"));
  });

  it("cannot delete another tenant's row", async () => {
    const { count } = await asB.person.deleteMany({ where: { id: lindqvistId } });
    expect(count).toBe(0);
    // Still there, from its owner's point of view.
    await expect(asA.person.findUnique({ where: { id: lindqvistId } })).resolves.not.toBeNull();
  });

  it("cannot update another tenant's row", async () => {
    const { count } = await asB.person.updateMany({
      where: { id: lindqvistId },
      data: { lastName: "Pwned" },
    });
    expect(count).toBe(0);
    await expect(asA.person.findUnique({ where: { id: lindqvistId } })).resolves.toMatchObject({
      lastName: "Lindqvist",
    });
  });

  it("rejects a write that claims a different tenant", async () => {
    // WITH CHECK fails: the row's accountId disagrees with app.account_id.
    await expect(
      asB.person.create({
        data: { accountId: ACCOUNT_A, firstName: "Mallory", lastName: "Lindqvist" },
      }),
    ).rejects.toThrow(/row-level security/i);
  });

  it("aggregates see only the caller's rows", async () => {
    // count() goes through the same policy — no way to probe another tenant's
    // volume, which a hand-written `where` clause would be easy to omit from.
    const [aCount, bCount] = await Promise.all([asA.person.count(), asB.person.count()]);
    expect(aCount).toBeGreaterThan(0);
    expect(bCount).toBeGreaterThan(0);
    await expect(asB.person.count({ where: { lastName: "Lindqvist" } })).resolves.toBe(0);
  });

  it("keeps tenants separate under concurrent interleaved queries", async () => {
    // The single-request case passes even when set_config is scoped wrongly.
    // Interleaving both tenants is what catches a context leaking across
    // pooled connections.
    const runs = Array.from({ length: 20 }, () => [
      asA.person.findMany(),
      asB.person.findMany(),
    ]).flat();
    const results = await Promise.all(runs);
    results.forEach((people, i) => {
      const expected = i % 2 === 0 ? ACCOUNT_A : ACCOUNT_B;
      expect(people.every((p) => p.accountId === expected)).toBe(true);
    });
  });
});

describe("happy paths", () => {
  it("GET /people returns only the caller's people", async () => {
    const res = await request(app).get("/people").set("x-account-id", ACCOUNT_A).expect(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(new Set(res.body.map((p: { lastName: string }) => p.lastName))).toEqual(
      new Set(["Lindqvist"]),
    );
  });

  it("GET /people/:id returns own row, 404s another tenant's", async () => {
    await request(app).get(`/people/${lindqvistId}`).set("x-account-id", ACCOUNT_A).expect(200);
    await request(app).get(`/people/${lindqvistId}`).set("x-account-id", ACCOUNT_B).expect(404);
  });

  it("GET /people/:id/unsafe has no filter and still does not leak", async () => {
    await request(app)
      .get(`/people/${lindqvistId}/unsafe`)
      .set("x-account-id", ACCOUNT_A)
      .expect(200);
    await request(app)
      .get(`/people/${lindqvistId}/unsafe`)
      .set("x-account-id", ACCOUNT_B)
      .expect(404);
  });

  it("POST then DELETE round-trips for the owning tenant", async () => {
    const created = await request(app)
      .post("/people")
      .set("x-account-id", ACCOUNT_B)
      .send({ firstName: "Ada", lastName: "Okonkwo", birthYear: 1999 })
      .expect(201);

    const id = created.body.id as string;
    await request(app).delete(`/people/${id}`).set("x-account-id", ACCOUNT_A).expect(404);
    await request(app).delete(`/people/${id}`).set("x-account-id", ACCOUNT_B).expect(204);
    await request(app).get(`/people/${id}`).set("x-account-id", ACCOUNT_B).expect(404);
  });

  it("POST rejects a missing name", async () => {
    await request(app)
      .post("/people")
      .set("x-account-id", ACCOUNT_A)
      .send({ firstName: "NoLastName" })
      .expect(400);
  });
});
