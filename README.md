# allfamilytree-rls-demo

Demo codebase for a video on enforcing tenant isolation with Postgres Row-Level Security.

A small family-tree API where `accountId` is the tenant discriminator. `main` isolates
tenants the fragile way — a hand-written `where: { accountId }` in every handler — and the
branches replace that with RLS the database enforces on its own.

## Setup

```bash
docker compose up -d      # Postgres 18, nothing else
npm install
npm run migrate           # prisma migrate dev
npm run seed              # two accounts: Lindqvist + Okonkwo
npm run dev               # http://localhost:3000
```

`cp .env.example .env` first if you don't have a `.env`. Tear down with `docker compose down`
(add `-v` to drop the volume and start clean).

### Switching branches

Going **forwards** just needs the new migrations:

```bash
git checkout beat-1-enable-rls && npm run migrate && npm run generate
```

Going **backwards** does not, and the failure is confusing: the RLS objects stay in the
database, so `main`'s handlers — which never set `app.account_id` — return `[]` for
everything. Reset to the branch's own migration state:

```bash
git checkout main
docker compose down -v && docker compose up -d    # cleanest
npm run migrate && npm run seed
```

## Try it

Open [`api-test.http`](./api-test.http) and click "Send Request" — it carries the calls for
every beat, annotated with the response each one should give. Needs the
[REST Client](https://marketplace.visualstudio.com/items?itemName=humao.rest-client) extension
(`humao.rest-client`). Each branch adds its own section to that file.

Or with curl:

```bash
A=11111111-1111-1111-1111-111111111111
B=22222222-2222-2222-2222-222222222222

curl -s localhost:3000/people -H "x-account-id: $A"   # Lindqvists
curl -s localhost:3000/people -H "x-account-id: $B"   # Okonkwos

# grab a Lindqvist id, then read it as the wrong tenant:
curl -s localhost:3000/people/<id>        -H "x-account-id: $B"   # 404, correct
curl -s localhost:3000/people/<id>/unsafe -H "x-account-id: $B"   # leaks. this is the point.
```

There is **no auth**. The tenant is whatever `x-account-id` claims. Real apps derive it from
a verified session — never a client-supplied header.

## Two setup details that bite

**Postgres 18 moved the data directory.** The volume mounts at `/var/lib/postgresql`, not
`/var/lib/postgresql/data`. The old path fails silently: the container starts and your data
just doesn't persist.

**The app is not a superuser.** `FORCE ROW LEVEL SECURITY` doesn't apply to superusers, so
`docker-entrypoint-initdb.d/01-roles.sql` creates a plain role `aft_app` that owns the
database. Migrations run as `aft_app`, making it the table owner — which is exactly the
condition beat 1 needs, because owners bypass their own RLS policies until `FORCE` is applied.

## Branches

Each branch is stacked on the previous and holds the **completed** state of that step.

| Branch | Demonstrates |
| --- | --- |
| `main` | The fragile baseline: isolation by manual `where` clause, plus the `/unsafe` leak. |
| `beat-1-enable-rls` | A policy alone isn't enough — the table owner bypasses RLS until a second migration adds `FORCE`. |
| `beat-2-set-local` | Request-scoped identity via `set_config(..., true)` inside a transaction; `scripts/hammer.ts` proves it holds under concurrency. |
| `beat-3-client-extension` | `forAccount(accountId)` makes the scoped transaction the only way to reach the database. |
| `beat-4-isolation-test` | Vitest asserts a wrong-tenant `findUnique` returns null, so a regression fails CI. |
| `beat-5-observability` | Per-request logging of the resolved `app.account_id`, and `NOTES.md` on the tradeoffs. |

```bash
git checkout beat-1-enable-rls && npm run migrate
```

`npm run hammer` (beat 2 on, server running) checks for cross-tenant contamination
under concurrency. `npm test` (beat 4 on, seeded) runs the isolation suite.
[`NOTES.md`](./NOTES.md) on beat 5 covers the tradeoffs.

## Stack

Node 24 · TypeScript (strict, ESM) · Express 5 · Prisma 7 (`prisma-client` generator +
`@prisma/adapter-pg`) · PostgreSQL 18 · Vitest · tsx
