// Disposable local Postgres only. Model the Supabase functions that the policies use.
import "dotenv/config";
import pg from "pg";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const url = new URL(process.env.DIRECT_URL);
assert.equal(url.hostname, "127.0.0.1");
const client = new pg.Client({ connectionString: url.href });
await client.connect();
const query = (...args) => client.query(...args);
try {
  await query("BEGIN");
  await query(`
 CREATE ROLE authenticated;
 CREATE SCHEMA storage;
 CREATE SCHEMA auth;
 CREATE TABLE storage.buckets(id text,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
 CREATE TABLE storage.objects(bucket_id text,name text,created_at timestamptz default now());
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 GRANT USAGE ON SCHEMA storage,auth TO authenticated;
 GRANT SELECT,INSERT ON storage.objects TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('qa.subject')::uuid $$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('aal',current_setting('qa.assurance')) $$;
 CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1,'/') $$;
 `);
  for (const folder of [
    "20261230000200_campaign_assets",
    "20261231060000_workspace",
  ]) {
    const sql = readFileSync(
      "prisma/migrations/" + folder + "/migration.sql",
      "utf8",
    );
    await query(sql.slice(sql.indexOf("DO $migration$")));
  }
  const org = crypto.randomUUID(),
    owner = crypto.randomUUID(),
    reviewer = crypto.randomUUID(),
    foreign = crypto.randomUUID();
  await query("INSERT INTO organizations VALUES ($1,'Test')", [org]);
  await query(
    `INSERT INTO users(id,email,name,role,"organizationId") VALUES ($1,'owner@qa.invalid','Owner','SUBMITTER',$4),($2,'reviewer@qa.invalid','Reviewer','REVIEWER',$4),($3,'other@qa.invalid','Other','REVIEWER','00000000-0000-4000-8000-000000000000')`,
    [owner, reviewer, foreign, org],
  );
  const {
    rows: [{ id }],
  } = await query(
    `INSERT INTO submissions(id,"requestId",title,"productLine",channel,"launchDate","submitterId","updatedAt")
 VALUES(gen_random_uuid(),gen_random_uuid(),'Fixture','MORTGAGE','EMAIL',now(),$1,now()) RETURNING id`,
    [owner],
  );
  for (const n of [1, 2])
    await query(
      `INSERT INTO submission_versions(id,"submissionId","authorId","versionNumber","copyText","assetKey","rulesetId","scanStatus") VALUES(gen_random_uuid(),$1,$2,$3,'test',$4,'test',$5)`,
      [id, owner, n, owner + "/" + n, n === 1 ? "clean" : "unscanned"],
    );
  await query("SET LOCAL ROLE authenticated");
  async function visible(user, level) {
    await query(
      "SELECT set_config('qa.subject',$1,true),set_config('qa.assurance',$2,true)",
      [user, level],
    );
    return (
      await query("SELECT name FROM storage.objects ORDER BY name")
    ).rows.map((r) => r.name);
  }
  await visible(owner, "aal2");
  await query(
    "INSERT INTO storage.objects(bucket_id,name) VALUES ('campaign-assets',$1),('campaign-assets',$2),('campaign-assets',$3)",
    [owner + "/1", owner + "/2", owner + "/orphan"],
  );
  assert.equal((await visible(owner, "aal2")).length, 3);
  assert.deepEqual(await visible(reviewer, "aal1"), []);
  assert.deepEqual(await visible(reviewer, "aal2"), [owner + "/1"]);
  assert.deepEqual(await visible(foreign, "aal2"), []);
  await query("RESET ROLE");
  await query('UPDATE submissions SET "archivedAt"=now() WHERE id=$1', [id]);
  await query("SET LOCAL ROLE authenticated");
  assert.deepEqual(await visible(reviewer, "aal2"), []);
  console.log(
    "Storage policies passed for organization, MFA, owner, quarantine and archive",
  );
} finally {
  await query("ROLLBACK");
  await client.end();
}
