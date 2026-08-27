-- Turn on RLS for the tenant table and add the isolation policy.
--
-- This migration alone is NOT enough, and that is the point. aft_app owns
-- "Person", and a table owner bypasses its own policies. Stop here and the API
-- still leaks across tenants exactly as before — the policy is defined, listed
-- in \d "Person", and completely inert.

ALTER TABLE "Person" ENABLE ROW LEVEL SECURITY;

-- current_setting(..., true) is the missing_ok form: it returns NULL rather
-- than erroring when app.account_id was never set. NULL = <uuid> is NULL, not
-- true, so an unset context yields zero rows — it fails closed.
CREATE POLICY tenant_isolation ON "Person"
  USING ("accountId" = current_setting('app.account_id', true)::uuid);
