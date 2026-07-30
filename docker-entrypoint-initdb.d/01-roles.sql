-- Runs once, on first cluster init.
--
-- The app must NOT be a superuser. FORCE ROW LEVEL SECURITY has no effect on
-- superusers, and this demo depends on RLS actually engaging.
--
-- `postgres` stays the superuser, for admin only.
-- `aft_app` is a plain LOGIN role that owns the database.

-- CREATEDB is needed only so `prisma migrate dev` can build its shadow
-- database. It is a plain role attribute, NOT superuser — RLS still applies.
CREATE ROLE aft_app WITH LOGIN CREATEDB PASSWORD 'aft_app_password';

CREATE DATABASE allfamilytree OWNER aft_app;

-- Prisma migrations run as aft_app, so aft_app ends up owning the tables.
-- That is exactly the condition the video needs: a table OWNER bypasses its
-- own RLS policies until FORCE ROW LEVEL SECURITY is applied.
\connect allfamilytree

GRANT ALL ON SCHEMA public TO aft_app;
ALTER SCHEMA public OWNER TO aft_app;
