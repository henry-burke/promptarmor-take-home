// One-time bootstrap for an isolated Supabase project with the two seeded profiles.
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, chmodSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import assert from "node:assert/strict";

const { DIRECT_URL, DATABASE_URL } = parseEnv(
  readFileSync(".env.supabase", "utf8"),
);
const local = parseEnv(readFileSync(".env.local", "utf8"));
const ref = new URL(local.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
assert.equal(new URL(DIRECT_URL).username, "postgres." + ref);
assert.equal(new URL(DATABASE_URL).username, "clearpath_app." + ref);
assert(!local.DEMO_ENABLED && !local.DATABASE_URL);
const db = new pg.Client({ connectionString: DIRECT_URL });
await db.connect();
try {
  await db.query("BEGIN");
  const settings = { DEMO_ENABLED: "true", DATABASE_URL };
  for (const [role, email] of [
    ["SUBMITTER", "affiliate@example.com"],
    ["REVIEWER", "reviewer@example.com"],
  ]) {
    const id = randomUUID(),
      password = randomBytes(24).toString("hex");
    const result = await db.query(
      "UPDATE public.users SET id=$1 WHERE email=$2 AND role=$3 AND NOT EXISTS(SELECT 1 FROM auth.users WHERE id=public.users.id)",
      [id, email, role],
    );
    assert.equal(result.rowCount, 1);
    await db.query(
      `INSERT INTO auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
VALUES ('00000000-0000-0000-0000-000000000000',$1,'authenticated','authenticated',$2,extensions.crypt($3,extensions.gen_salt('bf',10)),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','','','','','')`,
      [id, email, password],
    );
    await db.query(
      `INSERT INTO auth.identities(id,user_id,provider_id,identity_data,provider,created_at,updated_at)
VALUES(gen_random_uuid(),$1::uuid,$1::uuid::text,jsonb_build_object('sub',$1::uuid::text,'email',$2::text,'email_verified',true),'email',now(),now())`,
      [id, email],
    );
    settings["DEMO_" + role + "_EMAIL"] = email;
    settings["DEMO_" + role + "_PASSWORD"] = password;
    settings["DEMO_" + role + "_ID"] = id;
  }
  chmodSync(".env.local", 0o600);
  appendFileSync(
    ".env.local",
    "\n" +
      Object.entries(settings)
        .map(([name, value]) => name + "=" + value)
        .join("\n") +
      "\n",
  );
  await db.query("COMMIT");
  console.log("Linked two demo accounts");
} catch (e) {
  await db.query("ROLLBACK");
  console.error(e.code, e.message.split("postgresql:")[0]);
  process.exitCode = 1;
} finally {
  await db.end();
}
