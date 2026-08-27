-- The half that actually enforces it.
--
-- ENABLE exempts the table owner; FORCE removes that exemption. Since Prisma
-- migrations run as aft_app, aft_app IS the owner — so without this line the
-- policy from the previous migration never evaluates for the app's own
-- connections.
--
-- Superusers and roles with BYPASSRLS are still exempt even after FORCE. That
-- is why the app must not connect as `postgres`.

ALTER TABLE "Person" FORCE ROW LEVEL SECURITY;
