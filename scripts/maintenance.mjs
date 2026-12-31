// Run privately using the restricted application role. Never needs a service key.
import "dotenv/config";
import pg from "pg";
import { readFileSync } from "node:fs";
const url = new URL(process.env.DATABASE_URL);
const local = ["127.0.0.1", "localhost"].includes(url.hostname);
url.searchParams.delete("sslmode");
const client = new pg.Client({
  connectionString: url.href,
  ssl: local
    ? false
    : {
        ca:
          process.env.SUPABASE_DB_CA ||
          readFileSync(".local/supabase.crt", "utf8"),
        rejectUnauthorized: true,
      },
});
await client.connect();
try {
  for (const query of [
    "DELETE FROM drafts WHERE updated < now()-interval '7 days'",
    "DELETE FROM rate_windows WHERE started < now()-interval '1 day'",
  ]) {
    console.log(
      "Expired records removed",
      (await client.query(query)).rowCount,
    );
  }
} finally {
  await client.end();
}
