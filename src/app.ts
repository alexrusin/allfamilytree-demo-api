import express from "express";
import { peopleRouter } from "./people.routes.js";
import { requestLog } from "./request-log.js";

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use(requestLog);
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use(peopleRouter);
  return app;
}
