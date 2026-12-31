import "dotenv/config";
import pg from "pg";
import assert from "node:assert/strict";
const url = new URL(process.env.DIRECT_URL);
assert.equal(url.hostname, "127.0.0.1");
const client = new pg.Client({ connectionString: url.href });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query(`INSERT INTO submissions (id,"requestId",title,"productLine",channel,"launchDate","submitterId","updatedAt")
 SELECT gen_random_uuid(),gen_random_uuid(),'QA '||n,'CREDIT_CARD','EMAIL',now()+interval '1 minute'*n,
 (SELECT id FROM users WHERE role='SUBMITTER' LIMIT 1),now() FROM generate_series(1,10000) n`);
  await client.query("ANALYZE users, submissions");
  const { rows } =
    await client.query(`EXPLAIN (ANALYZE, BUFFERS) SELECT s.id,s.title FROM submissions s JOIN users u ON u.id=s."submitterId"
 WHERE u."organizationId"='00000000-0000-4000-8000-000000000000' AND s."archivedAt" IS NULL AND s.status IN ('PENDING','IN_REVIEW')
 ORDER BY s."launchDate",s.id LIMIT 26`);
  console.log(rows.map((r) => r["QUERY PLAN"]).join("\n"));
} finally {
  await client.query("ROLLBACK");
  await client.end();
}
