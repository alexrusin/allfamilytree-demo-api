import type { Request, Response, NextFunction } from "express";
import { resolveAccountId } from "./db.js";

/**
 * Logs the tenant context Postgres actually resolved for each request.
 *
 * Once isolation lives in the database, "why did this return nothing?" is no
 * longer answerable from the handler — the filter isn't in the code you're
 * reading. Logging the resolved app.account_id puts it back in reach:
 *
 *   GET /people  account=11111111-…  resolved=11111111-…  200  14ms
 *   GET /people  account=99999999-…  resolved=99999999-…  200  12ms   <- []
 *   GET /people  account=-           resolved=-           500   3ms
 *
 * The middle line is the one worth watching for: a well-formed uuid that owns
 * nothing returns [], and so does a context that never got set. The response
 * bodies are identical; these two log lines are not. See NOTES.md.
 */
export async function requestLog(req: Request, res: Response, next: NextFunction) {
  const started = Date.now();
  const claimed = req.header("x-account-id") ?? null;

  // Read back what the database resolves, not what the header claimed.
  let resolved: string | null = null;
  if (claimed) {
    try {
      resolved = await resolveAccountId(claimed);
    } catch {
      // A malformed uuid fails here rather than in the handler. Don't let
      // logging be the thing that breaks the request.
      resolved = "<error>";
    }
  }

  res.on("finish", () => {
    const ms = Date.now() - started;
    console.log(
      `${req.method} ${req.originalUrl}  account=${claimed ?? "-"}  ` +
        `resolved=${resolved ?? "-"}  ${res.statusCode}  ${ms}ms`,
    );
  });

  next();
}
