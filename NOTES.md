# Tradeoffs

RLS moved tenant isolation from something every developer has to remember into
something the database enforces. That is a real win, and it is not free. Three
things to know before putting this in production.

## 1. The policy is evaluated per row, on every query

`USING ("accountId" = current_setting('app.account_id', true)::uuid)` is not a
one-time check. It becomes a filter on every access to the table, evaluated per
candidate row, in addition to whatever your query already does.

What that costs in practice:

- **Keep the index.** `@@index([accountId])` is doing real work now. Without it
  the policy degrades into a sequential scan on every query.
- **The cast runs per row.** `current_setting(...)::uuid` is stable within a
  statement, so Postgres can hoist it — but a more elaborate policy (a
  subquery against a memberships table, say) may not be hoisted, and then you
  are paying for it once per row. Check `EXPLAIN (ANALYZE, BUFFERS)` on your
  hottest query before and after enabling the policy rather than assuming.
- **It composes with everything.** Joins, aggregates, and nested Prisma
  `include`s each pick up the filter on each table involved. A three-table
  include means three policy evaluations, not one.

Cheap policies keyed on an indexed column are usually fine. Expensive policies
are a performance problem that hides in the query planner, where nobody is
looking.

## 2. Jobs and migrations need a way around it

Forced RLS applies to every connection that isn't a superuser or `BYPASSRLS`.
That includes things with no tenant to speak of:

- migrations that backfill a column across all tenants
- nightly aggregates, billing runs, analytics exports
- support tooling that legitimately looks at another account
- the seed script in this repo — which is why it goes through `forAccount()`

Two options, and the choice matters:

- **A dedicated `BYPASSRLS` role** used only by jobs. Clean, but it is a role
  that can see everything, so it needs the same care as a superuser: separate
  credentials, not reachable from the API's connection string, audited.
- **Loop the job over tenants**, setting the context per tenant. Slower and
  more code, but a bug leaks one tenant instead of all of them.

Prefer the loop where you can afford it. Reach for `BYPASSRLS` deliberately,
not because a job failed and it made the error go away — that instinct is how
the application role quietly ends up with it.

Note that RLS is not the same as column permissions. A bypass role still needs
`GRANT`s, and RLS does nothing about a tenant reading columns it shouldn't.

## 3. A missing context looks exactly like no data

This is the sharp edge. `current_setting('app.account_id', true)` returns NULL
when unset, `"accountId" = NULL` is NULL rather than true, and the policy
filters everything out. So:

```
forgot to set the context   ->  []
set it to the wrong uuid    ->  []
tenant genuinely has no one ->  []
```

Three very different situations, one indistinguishable response. It fails
closed, which is the right default — but it fails *silently*, and a silent
empty list is the hardest kind of bug to notice, because the API returns 200
and the UI just looks empty.

Mitigations, roughly in order of how much they buy you:

- **Log the resolved context per request** — `src/request-log.ts`. It reads the
  value back from Postgres rather than echoing the header, so "the context was
  never set" is visible in the log instead of inferred.
- **Make unscoped access unavailable.** `src/db.ts` doesn't export the base
  client; `forAccount()` is the only door. You cannot forget a filter that you
  were never able to write.
- **Consider the strict form of the GUC.** Dropping the `true` makes
  `current_setting` raise instead of returning NULL, converting a silent empty
  result into a loud error. Louder and easier to debug, at the cost of a 500
  wherever any code path legitimately runs without a tenant.
- **Test it.** `tests/isolation.test.ts` asserts the wrong-tenant lookup
  returns null *after* asserting the right-tenant lookup finds the row. An
  isolation test that only checks for null passes just as happily when the
  context is broken and nothing is visible to anyone.

## Where RLS is still worth it

It gives you a floor. The application can have a SQL injection, a forgotten
`where`, a bad `include`, an ORM upgrade that changes query shape — and the
database still will not hand tenant A's rows to tenant B. Defence in depth: keep
the application-level checks too. RLS is the backstop, not a reason to stop
thinking about isolation in the code.
