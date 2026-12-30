import "dotenv/config";
import pg from "pg";
import assert from "node:assert/strict";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query(`SELECT
    (SELECT count(*)::int FROM users) AS users,
    (SELECT count(*)::int FROM submissions) AS submissions,
    (SELECT count(*)::int FROM submission_versions) AS versions,
    (SELECT count(*)::int FROM comments) AS comments,
    (SELECT count(*)::int FROM audit_logs) AS events,
    (SELECT count(*)::int FROM submissions s JOIN submission_versions v ON v.id=s."currentVersionId" AND v."submissionId"=s.id) AS linked`);
  console.table(rows);
  assert.ok(rows[0].submissions >= 3);
  assert.equal(rows[0].submissions, rows[0].linked);
  for (const table of ["audit_logs", "submission_versions", "comments"]) {
    await assert.rejects(
      client.query("UPDATE " + table + " SET id=id WHERE false"),
      { code: "42501" },
    );
    await assert.rejects(
      client.query("DELETE FROM " + table + " WHERE false"),
      { code: "42501" },
    );
  }
  console.log("Current versions valid and history edits denied.");
} finally {
  await client.end();
}
