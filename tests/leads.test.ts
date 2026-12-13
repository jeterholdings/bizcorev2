import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { followUpBucket } from "../lib/lead-policy.ts";
import { industryKey } from "../lib/industries.ts";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";
const cookies: Record<string, string> = {};
let businessId = "",
  otherId = "";
async function api(
  role: string,
  action: string,
  body?: unknown,
  business = businessId,
) {
  const response = await fetch(`${base}/api/${action}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookies[role] ?? "",
      ...(business ? { "X-BizCore-Business": business } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie"),
  };
}
async function ok(
  role: string,
  action: string,
  body?: unknown,
  business?: string,
) {
  const r = await api(role, action, body, business);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
test("Lead qualification, isolation, concurrent conversion, and immutable handoff", async () => {
  try {
    for (const role of ["executive", "operations", "marketing", "technology"]) {
      const r = await api(role, "login", {
        email: `${role}@bizcore.local`,
        password: process.env.SEED_PASSWORD,
      });
      assert.equal(r.status, 200);
      cookies[role] = r.cookie!.split(";")[0];
    }
    const account = await ok("executive", "account");
    const business = await ok("executive", "businesses", {
      name: `Pipeline ${Date.now()}`,
      industry: "Tax services",
    });
    businessId = business.id;
    assert.equal(business.industryKey, "tax");
    otherId = (
      await ok("executive", "businesses", {
        name: `Other pipeline ${Date.now()}`,
        industry: "General",
      })
    ).id;
    const snapshot = await ok("operations", "account");
    const ops = snapshot.user;
    const marketing = (await ok("marketing", "account")).user;
    for (const user of [ops, marketing])
      await ok("executive", "memberships", {
        userId: user.id,
        role: user.role,
        center: user.center,
      });
    const contact = await ok("operations", "contacts", {
      name: "Pipeline fixture",
      email: `pipeline-${Date.now()}@example.test`,
      ownerId: ops.id,
      businessId,
      stage: "Lead",
      followUpAt: "2026-01-01T10:00:00Z",
    });
    let saved = (await ok("operations", "workspace")).contacts.find(
      (c: { id: string }) => c.id === contact.id,
    );
    assert.equal(saved.lead.stage, "New");
    assert.equal(
      (
        await api(
          "executive",
          "lead-update",
          { contactId: contact.id, version: 1, stage: "Qualified" },
          otherId,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await api("technology", "lead-update", {
          contactId: contact.id,
          version: 1,
          stage: "Qualified",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await api("marketing", "lead-convert", {
          contactId: contact.id,
          version: 1,
          ownerId: ops.id,
        })
      ).status,
      403,
    );
    assert.equal(
      (await api("marketing", "contacts", { ...contact, stage: "Client" }))
        .status,
      403,
    );
    assert.equal(
      (
        await api("operations", "lead-update", {
          contactId: contact.id,
          version: 1,
          stage: "Lost",
        })
      ).status,
      400,
    );
    const qualified = await ok("marketing", "lead-update", {
      contactId: contact.id,
      version: 1,
      stage: "Qualified",
    });
    assert.equal(
      (
        await api("operations", "lead-update", {
          contactId: contact.id,
          version: 1,
          stage: "New",
        })
      ).status,
      409,
    );
    const workflow = await ok("operations", "workflow-templates", {
      businessId,
      title: "Pipeline service",
      steps: [{ title: "Review submission", requiresEvidence: false }],
    });
    const payload = {
      contactId: contact.id,
      version: qualified.version,
      ownerId: ops.id,
      templateId: workflow.id,
      title: "Client service",
    };
    const results = await Promise.all([
      api("operations", "lead-convert", payload),
      api("operations", "lead-convert", payload),
    ]);
    assert.ok(results.every((r) => [200, 409].includes(r.status)));
    assert.ok(results.some((r) => r.status === 200));
    const repeated = await ok("operations", "lead-convert", payload);
    assert.equal(repeated.stage, "Converted");
    assert.ok(repeated.serviceCaseId);
    assert.equal(
      await db.serviceCase.count({ where: { contactId: contact.id } }),
      1,
    );
    saved = (await ok("operations", "workspace")).contacts.find(
      (c: { id: string }) => c.id === contact.id,
    );
    assert.equal(saved.stage, "Client");
    assert.equal(saved.followUpAt, null);
    assert.equal(
      (await api("operations", "contacts", { ...saved, stage: "Lead" })).status,
      409,
    );
    assert.equal(
      await db.audit.count({ where: { businessId, action: "Lead converted" } }),
      1,
    );
    // Failed conversion must leave both the pipeline and contact unchanged.
    const second = await ok("operations", "contacts", {
      name: "Rollback fixture",
      email: `rollback-${Date.now()}@example.test`,
      ownerId: ops.id,
      businessId,
      stage: "Lead",
    });
    assert.equal(
      (
        await api("operations", "lead-convert", {
          ...payload,
          contactId: second.id,
          version: 1,
          templateId: "missing",
        })
      ).status,
      400,
    );
    assert.equal(
      (await db.contact.findUniqueOrThrow({ where: { id: second.id } })).stage,
      "Lead",
    );
    assert.equal(
      await db.serviceCase.count({ where: { contactId: second.id } }),
      0,
    );
    const racing = await Promise.all([
      api("operations", "contacts", {
        ...second,
        name: "Updated rollback fixture",
      }),
      api("operations", "lead-update", {
        contactId: second.id,
        version: 1,
        stage: "Qualified",
      }),
    ]);
    assert.ok(
      racing.every((r) => [200, 409].includes(r.status)),
      "Concurrent profile and pipeline edits must resolve without deadlocks",
    );
    assert.equal(account.user.role, "EXECUTIVE");
  } finally {
    for (const id of [businessId, otherId].filter(Boolean)) {
      await db.audit.deleteMany({ where: { businessId: id } });
      await db.notification.deleteMany({ where: { businessId: id } });
      await db.serviceCase.deleteMany({
        where: { contact: { businessId: id } },
      });
      await db.contact.deleteMany({ where: { businessId: id } });
      await db.workflowTemplate.deleteMany({ where: { businessId: id } });
      await db.business.delete({ where: { id } });
    }
    await db.$disconnect();
  }
});
test("Follow-up boundaries and industry normalization", () => {
  const now = new Date(2026, 11, 13, 10);
  assert.equal(followUpBucket(null, now), "Unscheduled");
  assert.equal(followUpBucket("invalid", now), "Unscheduled");
  assert.equal(
    followUpBucket(new Date(2026, 11, 13, 9).toISOString(), now),
    "Overdue",
  );
  assert.equal(
    followUpBucket(new Date(2026, 11, 13, 12).toISOString(), now),
    "Today",
  );
  assert.equal(
    followUpBucket(new Date(2026, 11, 14, 9).toISOString(), now),
    "Upcoming",
  );
  assert.equal(industryKey(" TAX SERVICES "), "tax");
  assert.equal(industryKey("Taxidermy"), "general");
});

test("Migration preserves existing client lifecycle and backfills only known lead history", async () => {
  const { Pool } = await import("pg");
  const { readFile } = await import("node:fs/promises");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE SCHEMA pipeline_migration_fixture");
    await client.query("SET LOCAL search_path TO pipeline_migration_fixture");
    await client.query(`CREATE TABLE "Business" ("id" TEXT PRIMARY KEY, "industry" TEXT NOT NULL);
      CREATE TABLE "Contact" ("id" TEXT PRIMARY KEY, "stage" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL);
      INSERT INTO "Business" VALUES ('tax','Tax services'),('general','Taxidermy');
      INSERT INTO "Contact" VALUES ('lead','Lead','2026-01-01','2026-02-01'),('lost','Closed','2026-01-02','2026-02-02'),('client','Client','2026-01-03','2026-02-03');`);
    await client.query(
      await readFile(
        new URL(
          "../prisma/migrations/20261213170000_industry_lead_pipeline/migration.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const leads = await client.query(
      'SELECT "contactId", "stage", "convertedAt", "serviceCaseId" FROM "Lead" ORDER BY "contactId"',
    );
    assert.deepEqual(leads.rows, [
      {
        contactId: "lead",
        stage: "New",
        convertedAt: null,
        serviceCaseId: null,
      },
      {
        contactId: "lost",
        stage: "Lost",
        convertedAt: null,
        serviceCaseId: null,
      },
    ]);
    assert.equal(
      (
        await client.query('SELECT "stage" FROM "Contact" WHERE "id" = $1', [
          "client",
        ])
      ).rows[0].stage,
      "Client",
    );
    assert.equal(
      (
        await client.query(
          'SELECT "industryKey" FROM "Business" WHERE "id" = $1',
          ["tax"],
        )
      ).rows[0].industryKey,
      "tax",
    );
    assert.equal(
      (
        await client.query(
          'SELECT "industryKey" FROM "Business" WHERE "id" = $1',
          ["general"],
        )
      ).rows[0].industryKey,
      "general",
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
