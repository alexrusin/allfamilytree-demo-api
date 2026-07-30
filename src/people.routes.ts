import { Router } from "express";
import { withAccount } from "./tenant.js";
import { accountIdFrom } from "./account.js";

export const peopleRouter = Router();

// The `where: { accountId }` filters are GONE from the reads below.
// Isolation is now the database's job: every query runs inside withAccount(),
// which sets app.account_id for the transaction, and the tenant_isolation
// policy filters rows whether or not the handler remembered to.

peopleRouter.get("/people", async (req, res) => {
  const accountId = accountIdFrom(req);
  const people = await withAccount(accountId, (tx) =>
    tx.person.findMany({ orderBy: { lastName: "asc" } }),
  );
  res.json(people);
});

peopleRouter.get("/people/:id", async (req, res) => {
  const accountId = accountIdFrom(req);
  const person = await withAccount(accountId, (tx) =>
    tx.person.findUnique({ where: { id: req.params.id } }),
  );
  if (!person) return res.status(404).json({ error: "Not found" });
  res.json(person);
});

// Still no accountId filter — and no longer a leak.
// This handler is unchanged from main; the policy is what closed it. Reading
// another tenant's id here now returns null, which is the whole argument for
// putting isolation in the database instead of in every handler.
peopleRouter.get("/people/:id/unsafe", async (req, res) => {
  const accountId = accountIdFrom(req);
  const person = await withAccount(accountId, (tx) =>
    tx.person.findUnique({ where: { id: req.params.id } }),
  );
  if (!person) return res.status(404).json({ error: "Not found" });
  res.json(person);
});

peopleRouter.post("/people", async (req, res) => {
  const accountId = accountIdFrom(req);
  const { firstName, lastName, birthYear } = req.body ?? {};
  if (!firstName || !lastName) {
    return res.status(400).json({ error: "firstName and lastName are required" });
  }
  // accountId is still supplied here — it's a column value, not a filter.
  // The policy's WITH CHECK rejects the row if it disagrees with the context.
  const person = await withAccount(accountId, (tx) =>
    tx.person.create({
      data: { accountId, firstName, lastName, birthYear: birthYear ?? null },
    }),
  );
  res.status(201).json(person);
});

peopleRouter.delete("/people/:id", async (req, res) => {
  const accountId = accountIdFrom(req);
  const { count } = await withAccount(accountId, (tx) =>
    tx.person.deleteMany({ where: { id: req.params.id } }),
  );
  if (count === 0) return res.status(404).json({ error: "Not found" });
  res.status(204).end();
});
