# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A teaching codebase for a video on enforcing tenant isolation with Postgres Row-Level Security.
It is **not** a product. Each git branch holds the *completed* state of one step ("beat") of the
video, stacked on the previous one:

| Branch | State |
| --- | --- |
| `main` | Fragile baseline: manual `where: { accountId }` in every handler, plus a deliberate `/unsafe` leak |
| `beat-1-enable-rls` | Policy alone is inert for the table owner until a second migration adds `FORCE` |
| `beat-2-set-local` | `set_config('app.account_id', …, true)` inside a transaction; `scripts/hammer.ts` proves it under concurrency |
| `beat-3-client-extension` | `forAccount(accountId)` Prisma extension; base client no longer exported |
| `beat-4-isolation-test` | `tests/isolation.test.ts` asserts a wrong-tenant read returns null |
| `beat-5-observability` | Per-request logging of resolved `app.account_id`, plus `NOTES.md` |

Because of this, **do not "fix" code that looks broken on an earlier branch** — the flaws are the
pedagogy. On `main`, `GET /people/:id/unsafe` (`src/people.routes.ts`) leaks across tenants on
purpose; it is the demo's cold open. Changes should generally land on the branch whose beat they
belong to, and later branches must be rebased if an earlier one changes.

## Commands

```bash
docker compose up -d        # Postgres 18 only
npm install
npm run migrate             # prisma migrate dev
npm run generate            # prisma generate (src/generated/ is gitignored)
npm run seed                # two accounts: Lindqvist + Okonkwo
npm run dev                 # tsx watch, http://localhost:3000
npm run typecheck           # tsc --noEmit
npm test                    # vitest run (exists from beat-4 onward)
npx vitest run tests/isolation.test.ts -t "name"   # single test
```

Requires Node 24 (`.nvmrc`). Copy `.env.example` to `.env` if missing.

**Switching branches forwards** needs `npm run migrate && npm run generate`. **Switching backwards
does not work by itself** — RLS objects persist in the database, so `main`'s handlers (which never
set `app.account_id`) silently return `[]` for everything. Reset with
`docker compose down -v && docker compose up -d && npm run migrate && npm run seed`.

Exercise the API via `api-test.http` (VS Code REST Client, `humao.rest-client`); each branch appends
its own annotated section. Seeded tenant ids are `1111…-1111` and `2222…-2222`.

## Architecture

Express 5 + Prisma 7 (ESM, strict TS). `src/server.ts` → `src/app.ts` (`createApp()`) →
`src/people.routes.ts`. `src/db.ts` is the file the whole demo turns on.

Two setup details the demo depends on, both easy to break:

- **The app connects as `aft_app`, a non-superuser.** `FORCE ROW LEVEL SECURITY` has no effect on
  superusers, so connecting as `postgres` silently defeats everything. `docker-entrypoint-initdb.d/01-roles.sql`
  creates that role and gives it ownership; Prisma migrations run as `aft_app`, making it the table
  owner — the precondition for beat 1, since owners bypass their own policies until `FORCE`.
  `ADMIN_DATABASE_URL` in `.env` is for manual psql poking only.
- **Postgres 18 moved the data directory.** The volume mounts at `/var/lib/postgresql`, not
  `/var/lib/postgresql/data`. The old path fails silently — container starts, data doesn't persist.

Prisma 7 specifics: the `prisma-client` generator (not `prisma-client-js`) outputs to
`src/generated/prisma`, which is gitignored — run `npm run generate` after a fresh clone or branch
switch. There is no adapterless instantiation; `@prisma/adapter-pg` over a `pg` `Pool` is required.
Prisma does not auto-load `.env`, hence the explicit `import "dotenv/config"` in `src/env.ts` and
`prisma.config.ts`.

From beat 3, the base `PrismaClient` in `src/db.ts` is intentionally **not exported** — `forAccount()`
returns a `$extends` client that wraps every operation in a sequential transaction issuing
`set_config('app.account_id', …, true)` first, so `set_config` and the query share one pooled
connection and the setting reverts on commit. Keep that door closed: an unscoped query under forced
RLS returns an empty result rather than an error, which is the worst failure mode to debug.

`accountId` is the tenant discriminator on `Person` and `Relationship`. There is no auth anywhere —
the tenant is whatever `x-account-id` claims (`src/account.ts`), which the README calls out as
something a real app must never do.
