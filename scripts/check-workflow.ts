import { allowed } from "../src/lib/server/limits";
import { resubmit } from "../src/lib/server/revision";
import { throughput, mondayUTC } from "../src/lib/server/metrics";
import { issue, resolveDemo, revoke } from "../src/lib/server/demo-session";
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

      if (args[0] === "migrate")
        assert.deepEqual(await throughput(db, new Date()), {
          total: 0,
          open: 0,
          flagged: null,
          average: null,
          approved: 0,
        });
    }
    const now = new Date();
    const approvalEvent = await db.auditLog.findFirstOrThrow({
      where: { metadata: { path: ["to"], equals: "APPROVED" } },
    });
    assert.deepEqual(await throughput(db, now), {
      total: 9,
      open: 6,
      flagged: 56,
      average: 1800000,
      approved: Number(approvalEvent.createdAt >= mondayUTC(now)),
    });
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
    Object.assign(process.env, {
      DEMO_ENABLED: "true",
      DEMO_REVIEWER_ID: actor.id,
      DEMO_REVIEWER_EMAIL: actor.email,
      DEMO_SUBMITTER_ID: author.id,
      DEMO_SUBMITTER_EMAIL: author.email,
    });
    assert.equal(await issue(db, "ADMIN"), null);
    const a = await issue(db, "SUBMITTER");
    assert.ok(a);
    const b = await issue(db, "SUBMITTER");
    assert.ok(b);
    const person = await resolveDemo(db, a);
    assert.equal(person?.id, author.id);
    assert.notEqual(person?.draft, (await resolveDemo(db, b))?.draft);
    const r = await issue(db, "REVIEWER", a);
    assert.ok(r);
    assert.equal(await resolveDemo(db, a), null);
    assert.equal((await resolveDemo(db, r))?.id, actor.id);
    await owner.query("UPDATE users SET active=false WHERE id=$1", [actor.id]);
    assert.equal(await resolveDemo(db, r), null);
    assert.equal(await issue(db, "REVIEWER"), null);
    await owner.query("UPDATE users SET active=true WHERE id=$1", [actor.id]);
    await revoke(db, r);
    assert.equal(await resolveDemo(db, r), null);
    await owner.query(
      "UPDATE demo_sessions SET expires=now()-interval '1 second'",
    );
    assert.equal(await resolveDemo(db, b), null);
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
    const foreignOrg = crypto.randomUUID(),
      foreignId = crypto.randomUUID(),
      adminId = crypto.randomUUID();
    await owner.query(
      "INSERT INTO organizations VALUES ($1,'Separate workspace')",
      [foreignOrg],
    );
    await owner.query(
      `INSERT INTO users (id,email,name,role,"organizationId") VALUES ($1,'foreign@example.com','Foreign','REVIEWER',$2),($3,'admin@example.com','Admin','ADMIN',$4)`,
      [foreignId, foreignOrg, adminId, actor.organizationId],
    );
    const foreign = await db.user.findUniqueOrThrow({
      where: { id: foreignId },
    });
    const manager = await db.user.findUniqueOrThrow({ where: { id: adminId } });
    assert.equal(await send(foreign, pending, "claim"), "forbidden");
    assert.equal((await throughput(db, now, foreignOrg)).total, 0);
    assert.equal(
      await send(manager, pending, "assign", {
        reviewer: foreignId,
        reason: "Cover",
      }),
      "invalid",
    );
    assert.equal(
      await send(manager, pending, "assign", {
        reviewer: actor.id,
        reason: "Cover",
      }),
      "ok",
    );
    assert.equal(
      await send(other, await snapshot(), "release", { reason: "Cover" }),
      "forbidden",
    );
    assert.equal(
      await send(manager, await snapshot(), "release", { reason: "Cover" }),
      "ok",
    );
    assert.deepEqual(await snapshot(), pending);
    assert.equal(
      (
        await Promise.all(
          Array.from({ length: 10 }, () => allowed(db, "test", adminId, 3)),
        )
      ).filter(Boolean).length,
      3,
    );
    console.log("Workspace isolation, admin override and atomic limits passed");
    const eventCount = await db.auditLog.count();
    await owner.query('UPDATE submissions SET "archivedAt"=now() WHERE id=$1', [
      pending.id,
    ]);
    assert.equal(await send(actor, pending, "claim"), "forbidden");
    const visible = await throughput(db, now);
    assert.equal(visible.total, 8);
    assert.equal(visible.open, 5);
    assert.equal(visible.flagged, 50);
    assert.equal(await db.auditLog.count(), eventCount);
    await owner.query('UPDATE submissions SET "archivedAt"=NULL WHERE id=$1', [
      pending.id,
    ]);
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

    const title = "Spring Rewards Email";
    const before = await snapshot(title);
    const payload = {
      submissionId: before.id,
      previousVersionId: before.versionId,
      copyText: "Apply for rewards. 19% APR. Subject to credit approval.",
      source: "link" as const,
      assetUrl: "https://example.com/new",
      targetUrl: "",
    };
    assert.equal(await resubmit(db, outsider.id, payload, null), null);
    await owner.query("REVOKE INSERT ON audit_logs FROM clearpath_app");
    await assert.rejects(
      resubmit(db, author.id, payload, null),
      /permission denied|audit_logs|not allowed/i,
    );
    await owner.query("GRANT INSERT ON audit_logs TO clearpath_app");
    assert.deepEqual(await snapshot(title), before);
    const attempts = await Promise.all([
      resubmit(db, author.id, payload, null),
      resubmit(db, author.id, payload, null),
    ]);
    assert.equal(attempts.filter(Boolean).length, 1);
    const after = await snapshot(title);
    assert.equal(after.assigneeId, actor.id);
    assert.equal(after.status, "PENDING");
    assert.equal(
      await send(author, before, "comment", { body: "Stale note" }),
      "stale",
    );
    assert.equal(await resubmit(db, author.id, payload, null), null);
    const versions = await db.submissionVersion.findMany({
      where: { submissionId: before.id },
      include: { comments: true, events: true },
      orderBy: { versionNumber: "asc" },
    });
    assert.equal(versions.length, 2);
    assert.equal(versions[0].comments[0].quote, "Guaranteed approval");
    assert.deepEqual(versions[1].precheckFlags, []);
    assert.equal(versions[1].comments.length, 0);
    assert.equal(versions[1].events[0].action, "VERSION_UPLOADED");
    assert.equal(await send(actor, after, "claim"), "ok");
    const resumed = await snapshot(title);
    assert.equal(await send(actor, resumed, "APPROVED"), "checklist");
    assert.equal(
      await send(
        actor,
        resumed,
        "APPROVED",
        Object.fromEntries(
          Object.keys(checklist("CREDIT_CARD")).map((id) => [
            "check-" + id,
            "yes",
          ]),
        ),
      ),
      "ok",
    );
    assert.equal((await snapshot(title)).status, "APPROVED");

    const riskyTitle = "Moving day checklist";
    assert.equal(await send(actor, await snapshot(riskyTitle), "claim"), "ok");
    const risky = await snapshot(riskyTitle);
    const beforeCount = await db.auditLog.count();
    for (const fields of [
      approval,
      { ...approval, reason: "  \n  ", severity: "warning" },
    ]) {
      assert.equal(await send(actor, risky, "APPROVED", fields), "rationale");
    }
    assert.deepEqual(await snapshot(riskyTitle), risky);
    assert.equal(await db.auditLog.count(), beforeCount);
    const reason =
      "Reviewed the specific claim against the documented offer terms.";
    assert.equal(
      await send(actor, risky, "APPROVED", {
        ...approval,
        reason: "  " + reason + "  ",
      }),
      "ok",
    );
    const event = await db.auditLog.findFirstOrThrow({
      where: {
        versionId: risky.versionId,
        actorId: actor.id,
        metadata: { path: ["to"], equals: "APPROVED" },
      },
    });
    const record = event.metadata as Record<string, unknown>;
    assert.equal(record.reason, reason);
    assert.deepEqual(record.highSeverityRuleIds, ["risky-risk-free"]);
    assert.equal(record.acknowledged, true);
    console.log("High-severity approval guard and rationale audit passed");
    console.log(
      "Throughput, revision races, rollback, v1 history and fresh v2 approval passed",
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
