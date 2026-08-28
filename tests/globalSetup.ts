import { execSync } from "node:child_process";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// The demo depends on the app connecting as aft_app, a NON-superuser: FORCE ROW
// LEVEL SECURITY has no effect on superusers. The container's own POSTGRES_USER
// is a superuser, so we reuse the same init script the compose file uses — it
// creates aft_app and the allfamilytree database owned by it.
const APP_USER = "aft_app";
const APP_PASSWORD = "aft_app_password";
const APP_DATABASE = "allfamilytree";

let container: StartedPostgreSqlContainer;

export async function setup(): Promise<void> {
  container = await new PostgreSqlContainer("postgres:18")
    .withCopyDirectoriesToContainer([
      {
        source: "docker-entrypoint-initdb.d",
        target: "/docker-entrypoint-initdb.d",
      },
    ])
    .start();

  const url =
    `postgresql://${APP_USER}:${APP_PASSWORD}@${container.getHost()}:` +
    `${container.getMappedPort(5432)}/${APP_DATABASE}?schema=public`;

  process.env.DATABASE_URL = url;

  // Through a shell: npx is a .cmd on Windows, which Node refuses to spawn
  // directly. The commands are constants, so there is nothing to escape.
  const run = (command: string) =>
    execSync(command, {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: url },
    });

  // prisma.config.ts resolves DATABASE_URL eagerly, so even `generate` needs
  // one. Running it here means CI never has to invent a database URL of its
  // own: the container is the only source of truth.
  run("npx prisma generate");
  // Schema only. The fixture is written per test, in tests/setup.ts.
  run("npx prisma migrate deploy");
}

export async function teardown(): Promise<void> {
  await container?.stop();
}
