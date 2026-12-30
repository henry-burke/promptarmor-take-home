import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { runWorkflow, type Snapshot } from "../src/lib/server/workflow";
import { checklist } from "../src/lib/review/rules";

async function test() {
  const admin = new URL(process.env.DIRECT_URL!),
    app = new URL(process.env.DATABASE_URL!);
  for (const url of [admin, app]) assert.equal(url.host, "127.0.0.1:55432");
  const control = new pg.Client({ connectionString: admin.href });
  await control.connect();
  const name = "workflow_" + crypto.randomUUID().replaceAll("-", "");
  await control.query("CREATE DATABASE " + name);
  admin.pathname = app.pathname = "/" + name;
  const owner = new pg.Client({ connectionString: admin.href });
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: app.href }),
  });
  try {
    await owner.connect();
    const env = {
      ...process.env,
      DIRECT_URL: admin.href,
      DATABASE_URL: app.href,
    };
    for (const args of [
      ["migrate", "deploy"],
      ["db", "seed"],
      ["db", "seed"],
    ]) {
      execFileSync(
        process.execPath,
        ["node_modules/prisma/build/index.js", ...args],
        { env, stdio: "inherit" },
      );
    }
    assert.equal(await db.submission.count(), 9);
    assert.equal(await db.submissionVersion.count(), 10);
    assert.equal(
      (await db.submission.findMany({ distinct: ["status"] })).length,
      5,
    );
    const second = crypto.randomUUID();
    await owner.query(
      "INSERT INTO users (id,email,name,role) VALUES ($1,'other@example.com','Test reviewer','REVIEWER')",
      [second],
    );
    const actor = await db.user.findUniqueOrThrow({
      where: { email: "reviewer@example.com" },
    });
    const other = await db.user.findUniqueOrThrow({ where: { id: second } });
    const author = await db.user.findUniqueOrThrow({
      where: { email: "affiliate@example.com" },
    });
    const outsider = await db.user.findUniqueOrThrow({
      where: { email: "sam@example.com" },
    });
    async function snapshot(
      title = "First home prequalification",
    ): Promise<Snapshot> {
      const row = await db.submission.findFirstOrThrow({ where: { title } });
      return {
        id: row.id,
        status: row.status,
        assigneeId: row.assigneeId,
        versionId: row.currentVersionId!,
      };
    }
    function send(
      who: typeof actor,
      s: Snapshot,
      intent: string,
      values: Record<string, string> = {},
    ) {
      const data = new FormData();
      data.set("intent", intent);
      for (const [k, v] of Object.entries(values)) data.set(k, v);
      return runWorkflow(db, who, s, data);
    }
    const pending = await snapshot();
    assert.equal(await send(author, pending, "claim"), "forbidden");
    const race = await Promise.all([
      send(actor, pending, "claim"),
      send(other, pending, "claim"),
    ]);
    assert.deepEqual(race.sort(), ["ok", "stale"]);
    assert.equal(
      await db.auditLog.count({
        where: { submissionId: pending.id, action: "STATUS_CHANGED" },
      }),
      1,
    );
    const claimed = await snapshot();
    const [first, last] =
      claimed.assigneeId === actor.id ? [actor, other] : [other, actor];
    assert.equal(
      await send(first, claimed, "assign", { reviewer: author.id }),
      "invalid",
    );
    assert.equal(
      await send(first, claimed, "assign", { reviewer: last.id }),
      "ok",
    );
    assert.equal(
      await send(first, claimed, "REJECTED", { reason: "Stale" }),
      "stale",
    );
    const active = await snapshot();
    assert.equal(
      await send(first, active, "REJECTED", { reason: "Wrong reviewer" }),
      "forbidden",
    );
    assert.equal(await send(last, active, "APPROVED"), "checklist");
    const checked = Object.fromEntries(
      Object.keys(checklist("MORTGAGE")).map((key) => ["check-" + key, "yes"]),
    );
    assert.equal(await send(last, active, "APPROVED", checked), "flags");
    assert.equal(await send(last, active, "CHANGES_REQUESTED"), "reason");
    assert.equal(
      await send(last, active, "REJECTED", { reason: " " }),
      "reason",
    );
    assert.equal(
      await send(outsider, active, "comment", { body: "Denied" }),
      "forbidden",
    );
    const note = {
      body: "Clarify the offer",
      start: "0",
      end: "7",
      quote: "Explore",
    };
    assert.equal(
      await send(last, active, "comment", { ...note, quote: "forged" }),
      "invalid",
    );
    assert.equal(await send(last, active, "comment", note), "ok");
    const parent = await db.comment.findFirstOrThrow({
      where: { versionId: active.versionId },
    });
    assert.equal(
      await send(author, active, "comment", {
        body: "Understood",
        parentId: parent.id,
      }),
      "ok",
    );
    const revised = await snapshot("Everyday cashback");
    const original = await db.submissionVersion.findFirstOrThrow({
      where: { submissionId: revised.id, versionNumber: 1 },
    });
    assert.equal(
      await send(actor, { ...revised, versionId: original.id }, "claim"),
      "stale",
    );
    assert.equal(
      await send(author, revised, "comment", {
        body: "Wrong version",
        parentId: parent.id,
      }),
      "invalid",
    );
    assert.equal(await send(other, revised, "claim"), "forbidden");
    assert.equal(await send(actor, revised, "claim"), "ok");
    const approval = { ...checked, ack: "yes" };
    await owner.query("REVOKE INSERT ON audit_logs FROM clearpath_app");
    await assert.rejects(
      send(last, active, "APPROVED", approval),
      /permission denied|audit_logs|not allowed/i,
    );
    assert.deepEqual(await snapshot(), active);
    await owner.query("GRANT INSERT ON audit_logs TO clearpath_app");
    assert.equal(await send(last, active, "APPROVED", approval), "ok");
    assert.equal(
      await send(last, await snapshot(), "comment", { body: "Late" }),
      "stale",
    );
    assert.equal(
      await send(actor, await snapshot("Welcome home guide"), "REJECTED", {
        reason: "Incorrect lender",
      }),
      "ok",
    );
    assert.equal(
      await send(
        actor,
        await snapshot("Renovation financing guide"),
        "CHANGES_REQUESTED",
        { reason: "Update APR" },
      ),
      "ok",
    );
    console.log(
      "Nine fixtures, assignment race, stale versions, comments, rollback and decisions passed",
    );
  } finally {
    await db.$disconnect();
    await owner.end();
    await control.query("DROP DATABASE " + name);
    await control.end();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
