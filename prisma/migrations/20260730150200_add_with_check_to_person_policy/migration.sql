-- Close the write path.
--
-- USING filters the rows a statement can SEE. It says nothing about the rows a
-- statement may WRITE, so up to now an INSERT could store a Person under any
-- accountId at all — the caller just could not read it back afterwards. That is
-- a real hole: a poisoned row lands in another tenant's table and shows up in
-- THEIR queries.
--
-- WITH CHECK is the write-side half. Postgres evaluates it against the new row
-- for INSERT and UPDATE, and raises 42501 ("new row violates row-level security
-- policy") if it fails. Same expression as USING, so a tenant can only write
-- rows it would also be allowed to read.

ALTER POLICY tenant_isolation ON "Person"
  USING ("accountId" = current_setting('app.account_id', true)::uuid)
  WITH CHECK ("accountId" = current_setting('app.account_id', true)::uuid);
