import EmbeddedPostgres from "embedded-postgres";
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import pg from "pg";
const password = () => randomBytes(24).toString("hex");
if (!existsSync(".env")) {
  const url = (role) =>
    "postgresql://" + role + ":" + password() + "@127.0.0.1:55432/postgres";
  writeFileSync(
    ".env",
    "DIRECT_URL=" +
      url("postgres") +
      "\nDATABASE_URL=" +
      url("clearpath_app") +
      "\n",
    { mode: 0o600, flag: "wx" },
  );
}
const env = parseEnv(readFileSync(".env", "utf8"));
const admin = new URL(env.DIRECT_URL);
const app = new URL(env.DATABASE_URL);
if (
  [admin, app].some(
    (u) => u.host !== "127.0.0.1:55432" || u.pathname !== "/postgres",
  ) ||
  app.username !== "clearpath_app" ||
  !/^[a-f0-9]{48}$/.test(app.password)
)
  throw Error("Use the generated local .env for this script");
const server = new EmbeddedPostgres({
  databaseDir: ".local/data",
  port: 55432,
  user: "postgres",
  password: admin.password,
  authMethod: "scram-sha-256",
  persistent: true,
  autoRehydrateSymlinks: true,
  postgresFlags: ["-h", "127.0.0.1", "-k", "/tmp"],
});
if (!existsSync(".local/data/PG_VERSION")) await server.initialise();
await server.start();
const client = new pg.Client({ connectionString: admin.href });
try {
  await client.connect();
  if (
    !(
      await client.query("SELECT 1 FROM pg_roles WHERE rolname='clearpath_app'")
    ).rowCount
  )
    await client.query(
      "CREATE ROLE clearpath_app LOGIN PASSWORD '" + app.password + "'",
    );
  console.log("Local Postgres ready on port 55432");
} finally {
  await client.end();
}
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, async () => {
    await server.stop();
    process.exit(0);
  });
