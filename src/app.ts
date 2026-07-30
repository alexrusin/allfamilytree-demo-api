import express from "express";
import { peopleRouter } from "./people.routes.js";

export function createApp() {
  const app = express();
  app.use(express.json());
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use(peopleRouter);
  return app;
}
