import { Router } from "express";
import { prisma } from "./db.js";
import { accountIdFrom } from "./account.js";

export const peopleRouter = Router();

// Every handler below repeats `where: { accountId }` by hand.
// This is deliberately the fragile pattern the video replaces with RLS:
// isolation holds only as long as every developer remembers every filter.

peopleRouter.get("/people", async (req, res) => {
  const accountId = accountIdFrom(req);
  const people = await prisma.person.findMany({
    where: { accountId },
    orderBy: { lastName: "asc" },
  });
  res.json(people);
});

peopleRouter.get("/people/:id", async (req, res) => {
  const accountId = accountIdFrom(req);
  const person = await prisma.person.findFirst({
    where: { id: req.params.id, accountId },
  });
  if (!person) return res.status(404).json({ error: "Not found" });
  res.json(person);
});

// INTENTIONAL LEAK — this is the bug the video opens on.
// Same lookup, no accountId filter: any caller can read any tenant's row
// just by knowing an id. Do not "fix" this; it is the demo's cold open.
peopleRouter.get("/people/:id/unsafe", async (req, res) => {
  const person = await prisma.person.findUnique({
    where: { id: req.params.id },
  });
  if (!person) return res.status(404).json({ error: "Not found" });
  res.json(person);
});

peopleRouter.post("/people", async (req, res) => {
  const accountId = accountIdFrom(req);
  const { firstName, lastName, birthYear } = req.body ?? {};
  if (!firstName || !lastName) {
    return res.status(400).json({ error: "firstName and lastName are required" });
  }
  const person = await prisma.person.create({
    data: { accountId, firstName, lastName, birthYear: birthYear ?? null },
  });
  res.status(201).json(person);
});

peopleRouter.delete("/people/:id", async (req, res) => {
  const accountId = accountIdFrom(req);
  const { count } = await prisma.person.deleteMany({
    where: { id: req.params.id, accountId },
  });
  if (count === 0) return res.status(404).json({ error: "Not found" });
  res.status(204).end();
});
