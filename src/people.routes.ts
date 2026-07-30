import { Router } from "express";
import { forAccount } from "./db.js";
import { accountIdFrom } from "./account.js";

export const peopleRouter = Router();

// Compare these handlers to main. No `where: { accountId }`, and no
// withAccount() wrapper either — just ordinary Prisma calls. The tenant is
// bound once, at forAccount(), and the extension carries it into every query.

peopleRouter.get("/people", async (req, res) => {
  const db = forAccount(accountIdFrom(req));
  const people = await db.person.findMany({ orderBy: { lastName: "asc" } });
  res.json(people);
});

peopleRouter.get("/people/:id", async (req, res) => {
  const db = forAccount(accountIdFrom(req));
  const person = await db.person.findUnique({ where: { id: req.params.id } });
  if (!person) return res.status(404).json({ error: "Not found" });
  res.json(person);
});

// Still the same unfiltered lookup from main, still not a leak.
// There is now no way to write this handler wrongly: forAccount() is the only
// exported entry point, so an unscoped query isn't available to reach for.
peopleRouter.get("/people/:id/unsafe", async (req, res) => {
  const db = forAccount(accountIdFrom(req));
  const person = await db.person.findUnique({ where: { id: req.params.id } });
  if (!person) return res.status(404).json({ error: "Not found" });
  res.json(person);
});

peopleRouter.post("/people", async (req, res) => {
  const accountId = accountIdFrom(req);
  const { firstName, lastName, birthYear } = req.body ?? {};
  if (!firstName || !lastName) {
    return res.status(400).json({ error: "firstName and lastName are required" });
  }
  const person = await forAccount(accountId).person.create({
    data: { accountId, firstName, lastName, birthYear: birthYear ?? null },
  });
  res.status(201).json(person);
});

peopleRouter.delete("/people/:id", async (req, res) => {
  const db = forAccount(accountIdFrom(req));
  const { count } = await db.person.deleteMany({ where: { id: req.params.id } });
  if (count === 0) return res.status(404).json({ error: "Not found" });
  res.status(204).end();
});
