import { describe, it, expect, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { disconnect } from "../src/db.js";

const ACCOUNT_A = "11111111-1111-1111-1111-111111111111";

const app = createApp();

afterAll(async () => {
  await disconnect();
});

const lindqvists = () =>
  request(app).get("/people").set("x-account-id", ACCOUNT_A).expect(200);

describe("creating people", () => {
  it("starts from the four seeded Lindqvists", async () => {
    const res = await lindqvists();
    expect(res.body).toHaveLength(4);
  });

  it("POST /people adds a person to the caller's tenant", async () => {
    const created = await request(app)
      .post("/people")
      .set("x-account-id", ACCOUNT_A)
      .send({ firstName: "Sigrid", lastName: "Lindqvist", birthYear: 2011 })
      .expect(201);

    expect(created.body).toMatchObject({ accountId: ACCOUNT_A, firstName: "Sigrid" });
    // Note what is missing: nothing deletes Sigrid. The row outlives this test.
  });

  it("still sees the four seeded Lindqvists", async () => {
    // Fails: five. The database is one shared, mutable fixture, and the test
    // above wrote to it. RLS scopes the row to the right tenant; it does not
    // make the row go away.
    const res = await lindqvists();
    expect(res.body).toHaveLength(4);
  });
});
