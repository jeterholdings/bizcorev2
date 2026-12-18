import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100";
const atd = process.env.TEST_ATD_URL ?? "http://127.0.0.1:3101";
const url = process.env.ATD_TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes("test"))
  throw new Error("Requires isolated ATD test database");
const sourceDb = new Pool({ connectionString: url });
const localUrl = process.env.DATABASE_URL;
if (!localUrl || !new URL(localUrl).pathname.includes("test"))
  throw new Error("Requires isolated BizCore test database");
const localDb = new Pool({ connectionString: localUrl });
let cookie = "",
  businessId = "";
async function api(path: string, body?: unknown) {
  const r = await fetch(`${base}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: cookie,
      "Content-Type": "application/json",
      Origin: base,
      ...(businessId ? { "X-BizCore-Business": businessId } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  return { status: r.status, data, cookie: r.headers.get("set-cookie") };
}
async function ok(path: string, body?: unknown) {
  const r = await api(path, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
const mapping = {
  tenantId: "bizcore-e2e-tenant",
  remoteBusinessId: "11111111-1111-4111-8111-111111111111",
};
test("Connected BizCore and real ATD bridge", async (t) => {
  try {
    const login = await api("login", {
      email: "executive@bizcore.local",
      password: process.env.SEED_PASSWORD,
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    cookie = login.cookie!.split(";")[0];
    const workspace = await ok("workspace");
    businessId = workspace.activeBusinessId;
    await t.test(
      "verify each mapped source actor without legacy fallback",
      async () => {
        await ok("operations/connect-actor", {
          ...mapping,
          userId: workspace.user.id,
          token: "E".repeat(43),
        });
        const access = await ok("operations/access");
        assert.equal(
          access.actorGrants[0].sourceMembershipId,
          "test-member-ceo",
        );
        assert.ok(!JSON.stringify(access).includes("sealedToken"));
        await ok("operations/settings", {
          version: access.settings.version,
          taxPreview: true,
          financeSync: true,
        });
      },
    );
    await t.test(
      "live source feed preserves separate tax years and metadata",
      async () => {
        const view = await ok("operations/tax");
        assert.equal(view.source.limited, false);
        assert.equal(
          view.rows.filter(
            (r: { intakeId: string }) => r.intakeId === "test-intake",
          ).length,
          3,
        );
        const detail = await ok("operations/return?returnId=test-return-2026");
        assert.equal(detail.detail.intake.firstName, "Morgan");
        assert.ok(!JSON.stringify(detail).includes("encryptedPayload"));
        assert.equal(
          (await api("operations/return?returnId=unknown-return")).status,
          404,
        );
      },
    );
    let revision = 0;
    const id = randomUUID();
    const values = {
      documentManagementFeeCents: 0,
      serviceBureauFeeCents: 0,
      prepareFeeCents: 30000,
      eFileFeeCents: 0,
      profitLossFeeCents: 0,
      auditSupportFeeCents: 0,
      processingFeeCents: 0,
      bankFeeCents: 0,
      paymentProcessingFeeCents: 0,
      otherFeeCents: 0,
      bankProduct: false,
      paymentProcessingPaidByDoctor: false,
    };
    await t.test(
      "fee mutation persists in ATD and exact retry executes once",
      async () => {
        revision = (await ok("operations/return?returnId=test-return-2026"))
          .detail.revision;
        const command = {
          commandId: id,
          operation: "return.fees",
          targetId: "test-return-2026",
          expectedRevision: revision,
          input: { confirm: false, values },
        };
        const first = await ok("operations/remote-command", command);
        assert.equal(first.status, "Confirmed", JSON.stringify(first));
        const replay = await ok("operations/remote-command", command);
        assert.equal(replay.id, first.id);
        const detail = await ok("operations/return?returnId=test-return-2026");
        assert.equal(detail.detail.fee.prepareFeeCents, 30000);
        assert.equal(detail.detail.revision, revision + 1);
        const count = await sourceDb.query(
          `SELECT COUNT(*)::int AS n FROM "BizCoreCommand" WHERE "commandId"=$1`,
          [id],
        );
        assert.equal(count.rows[0].n, 1);
        await localDb.query(
          `UPDATE "IntegrationCommand" SET status='Needs review' WHERE id=$1 AND "businessId"=$2`,
          [first.id, businessId],
        );
        const reconciled = await ok("operations/reconcile-remote", {
          id: first.id,
        });
        assert.equal(reconciled.status, "Confirmed");
        assert.equal(
          (
            await sourceDb.query(
              `SELECT COUNT(*)::int AS n FROM "BizCoreCommand" WHERE "commandId"=$1`,
              [id],
            )
          ).rows[0].n,
          1,
        );
      },
    );
    await t.test(
      "stale revisions, historical records, and source filing prerequisites reject changes",
      async () => {
        for (const [targetId, expectedRevision] of [
          ["test-return-2026", revision],
          ["test-return-historical", 0],
        ] as const) {
          const result = await ok("operations/remote-command", {
            commandId: randomUUID(),
            operation: "return.fees",
            targetId,
            expectedRevision,
            input: {
              confirm: false,
              values: {
                ...values,
                prepareFeeCents: 30001 + Math.floor(Math.random() * 1000),
              },
            },
          });
          assert.equal(result.status, "Rejected");
        }
        const detail = await ok("operations/return?returnId=test-return-2026");
        const result = await ok("operations/remote-command", {
          commandId: randomUUID(),
          operation: "return.transmit",
          targetId: "test-return-2026",
          expectedRevision: detail.detail.revision,
          input: {
            mode: "record-transmission",
            comment: "Synthetic prerequisite rejection check",
          },
        });
        assert.equal(result.status, "Rejected");
        assert.notEqual(
          (await ok("operations/return?returnId=test-return-2026")).detail
            .status,
          "TRANSMITTED",
        );
      },
    );
    await t.test(
      "source roster and transactional visibility use actual source metadata",
      async () => {
        assert.ok(
          (await ok("operations/source-members?after=&limit=30")).rows.some(
            (m: { id: string }) => m.id === "test-member-admin",
          ),
        );
        const feed = await ok("operations/source-deliveries?after=&limit=30");
        assert.ok(
          feed.rows.some((n: { id: string }) => n.id === "test-notice-pending"),
        );
        const pause = await ok("operations/remote-command", {
          operation: "notification.pause",
          targetId: mapping.tenantId,
          input: { paused: true },
        });
        assert.equal(pause.status, "Confirmed");
        assert.equal(
          (await ok("operations/source-deliveries?after=&limit=30")).paused,
          true,
        );
        await ok("operations/remote-command", {
          operation: "notification.pause",
          targetId: mapping.tenantId,
          input: { paused: false },
        });
      },
    );
    await t.test(
      "finance v2 synchronization imports one invoice per accepted return",
      async () => {
        const first = await ok("operations/sync-finance", {});
        assert.ok(first);
        await ok("operations/sync-finance", {});
        const finance = await ok("operations/finance");
        assert.equal(
          finance.rows.filter(
            (r: { returnId: string }) => r.returnId === "test-return-2025",
          ).length,
          1,
        );
        assert.equal(
          finance.rows.find(
            (r: { returnId: string }) => r.returnId === "test-return-2025",
          ).totalCents,
          25000,
        );
      },
    );
    await t.test(
      "finance deposit confirmation reaches ATD without creating bank reconciliation",
      async () => {
        const trace = `synthetic-${randomUUID()}`,
          requestId = randomUUID();
        const queued = await ok("operations/command", {
          type: "refund.deposit",
          idempotencyKey: requestId,
          payload: {
            returnId: "test-return-2025",
            deposit: {
              jurisdiction: "FEDERAL",
              depositDate: new Date().toISOString().slice(0, 10),
              grossAmountCents: 100000,
              clientAmountCents: 75000,
              traceNumber: trace,
              description: "Synthetic integration verification",
              accuracyConfirmed: true,
            },
          },
        });
        assert.equal(queued.status, "Pending");
        await ok("operations/dispatch", {});
        const finance = await ok("operations/finance");
        assert.equal(
          finance.commands.find((c: { id: string }) => c.id === queued.id)
            .status,
          "Confirmed",
        );
        const deposits = await sourceDb.query(
          `SELECT "clientAmountCents" FROM "ReturnFundingConfirmation" WHERE "traceNumber"=$1`,
          [trace],
        );
        assert.equal(deposits.rows[0].clientAmountCents, 75000);
        const reconciliations = await sourceDb.query(
          `SELECT COUNT(*)::int AS n FROM "FundingReconciliation" WHERE "returnProfileId"='test-return-2025'`,
        );
        assert.equal(reconciliations.rows[0].n, 0);
      },
    );
    await t.test(
      "source tenant isolation rejects an existing return in another tenant",
      async () => {
        assert.equal(
          (await api("operations/return?returnId=other-tenant-return")).status,
          404,
        );
      },
    );
    await t.test(
      "company communication history includes each source pipeline and tenant-scoped provider evidence",
      async () => {
        const attempt = randomUUID(),
          foreign = randomUUID(),
          provider = `test-provider-${randomUUID()}`;
        await sourceDb.query(
          `INSERT INTO "EmailDeliveryAttempt" (id,"deliveryKey","tenantId","recipientHash",source,status,"providerId","updatedAt") VALUES ($1,$1,$2,'synthetic','notification','SENT',$3,NOW()),($4,$4,'other-tenant','synthetic','notification','SENT','other-provider',NOW())`,
          [attempt, mapping.tenantId, provider, foreign],
        );
        await sourceDb.query(
          `INSERT INTO "EmailSentMessage" ("attemptId","tenantId","recipientEmail",template) VALUES ($1,$2,'fixture@example.test','fixture-template')`,
          [attempt, mapping.tenantId],
        );
        await sourceDb.query(
          `INSERT INTO "EmailDeliveryEvent" (id,"providerId","attemptId",type,"occurredAt") VALUES ($1,$2,$3,'email.delivered',NOW())`,
          [randomUUID(), provider, attempt],
        );
        for (const pipeline of [
          "notifications",
          "invitations",
          "marketing",
          "onboarding",
          "provider",
        ]) {
          const result = await ok(
            `operations/source-deliveries?pipeline=${pipeline}`,
          );
          assert.equal(result.pipeline, pipeline);
          assert.ok(Array.isArray(result.rows));
          if (pipeline === "provider") {
            const row = result.rows.find(
              (r: { id: string }) => r.id === attempt,
            );
            assert.equal(row.recipient, "fixture@example.test");
            assert.equal(row.events[0].type, "email.delivered");
            assert.ok(
              !result.rows.some((r: { id: string }) => r.id === foreign),
            );
          }
        }
      },
    );
    await t.test(
      "company pause and resume persist through the real source safety control",
      async () => {
        for (const paused of [true, false]) {
          const receipt = await ok("operations/remote-command", {
            operation: "communication.pause",
            targetId: mapping.tenantId,
            commandId: randomUUID(),
            input: { paused },
          });
          assert.equal(receipt.status, "Confirmed");
          const source = await sourceDb.query(
            `SELECT "pausedAt" FROM "EmailDeliveryControl" WHERE scope=$1`,
            [`tenant:${mapping.tenantId}`],
          );
          assert.equal(!!source.rows[0].pausedAt, paused);
        }
      },
    );
    await t.test(
      "submitted intake assignment is source-confirmed, deduplicated, and preserves one intake",
      async () => {
        await sourceDb.query(
          `INSERT INTO "User" (id,name,email,"updatedAt") VALUES ('test-user-doctor','Assigned Professional','doctor@example.test',NOW()) ON CONFLICT DO NOTHING`,
        );
        await sourceDb.query(
          `INSERT INTO "Membership" (id,"tenantId","userId",role,"updatedAt") VALUES ('test-member-doctor',$1,'test-user-doctor','TAX_DOCTOR',NOW()) ON CONFLICT DO NOTHING`,
          [mapping.tenantId],
        );
        await ok("operations/portal-member", {
          externalMemberId: "test-member-doctor",
          name: "Assigned Professional",
          active: true,
          teamId: "",
          leaderMemberId: "",
          version: 0,
        });
        await localDb.query(
          `INSERT INTO "IntegrationInbox" (id,"businessId","tenantId","eventId","payloadHash","intakeId") VALUES ('test-routing-inbox',$1,$2,'test-routing-event','fixture','test-intake')`,
          [businessId, mapping.tenantId],
        );
        const commandId = randomUUID();
        const body = {
          id: "test-routing-inbox",
          version: 1,
          returnId: "test-return-2026",
          memberId: "test-member-doctor",
          commandId,
        };
        const receipt = await ok("operations/route-intake", body);
        assert.equal(receipt.status, "Confirmed");
        assert.equal(
          (await ok("operations/route-intake", body)).id,
          receipt.id,
        );
        const source = await sourceDb.query(
          `SELECT "assignedDoctorMembershipId" FROM "TaxIntake" WHERE id='test-intake'`,
        );
        assert.equal(
          source.rows[0].assignedDoctorMembershipId,
          "test-member-doctor",
        );
        const inbox = await localDb.query(
          `SELECT status,"sourceCommandId" FROM "IntegrationInbox" WHERE id='test-routing-inbox'`,
        );
        assert.equal(inbox.rows[0].status, "Assigned");
        assert.equal(inbox.rows[0].sourceCommandId, commandId);
        const count = await sourceDb.query(
          `SELECT count(*)::int AS count FROM "TaxIntake" WHERE id='test-intake'`,
        );
        assert.equal(count.rows[0].count, 1);
        await localDb.query(
          `UPDATE "IntegrationInbox" SET status='Needs review' WHERE id='test-routing-inbox'`,
        );
        await localDb.query(
          `UPDATE "IntegrationCommand" SET status='Needs review' WHERE id=$1`,
          [receipt.id],
        );
        assert.equal(
          (await ok("operations/reconcile-remote", { id: receipt.id })).status,
          "Confirmed",
        );
        const reconciled = await localDb.query(
          `SELECT status FROM "IntegrationInbox" WHERE id='test-routing-inbox'`,
        );
        assert.equal(reconciled.rows[0].status, "Assigned");
      },
    );
    await t.test(
      "read-only mapped members cannot use a local capability to expand source permissions",
      async () => {
        const ops = workspace.users.find(
          (u: { email: string }) => u.email === "operations@bizcore.local",
        );
        await ok("operations/connect-actor", {
          ...mapping,
          userId: ops.id,
          token: "R".repeat(43),
        });
        const access = await ok("operations/access");
        const prior = access.grants.find(
          (g: { userId: string }) => g.userId === ops.id,
        );
        await ok("operations/grant", {
          userId: ops.id,
          version: prior?.version ?? 0,
          capabilities: ["tax.read", "tax.fees.write"],
        });
        const ownerCookie = cookie;
        const login = await api("login", {
          email: "operations@bizcore.local",
          password: process.env.SEED_PASSWORD,
        });
        cookie = login.cookie!.split(";")[0];
        assert.equal(
          (await api("operations/return?returnId=test-return-2026")).status,
          200,
        );
        assert.equal(
          (
            await api("operations/remote-command", {
              operation: "return.fees",
              targetId: "test-return-2026",
              expectedRevision: 0,
              input: { confirm: false, values },
            })
          ).status,
          403,
        );
        cookie = ownerCookie;
        await ok("operations/revoke-actor", { userId: ops.id });
        cookie = login.cookie!.split(";")[0];
        assert.equal(
          (await api("operations/return?returnId=test-return-2026")).status,
          403,
        );
        cookie = ownerCookie;
      },
    );
    await t.test(
      "mapped tokens cannot escape to legacy CEO bridge",
      async () => {
        const r = await fetch(`${atd}/api/integrations/bizcore`, {
          headers: {
            Authorization: `Bearer ${"R".repeat(43)}`,
            "x-bizcore-business": mapping.remoteBusinessId,
          },
        });
        assert.equal(r.status, 403);
      },
    );
    await t.test("revoked source membership stops new reads", async () => {
      await sourceDb.query(
        `UPDATE "Membership" SET status='SUSPENDED' WHERE id='test-member-ceo'`,
      );
      try {
        assert.equal(
          (await api("operations/return?returnId=test-return-2026")).status,
          403,
        );
      } finally {
        await sourceDb.query(
          `UPDATE "Membership" SET status='ACTIVE' WHERE id='test-member-ceo'`,
        );
      }
    });
    await t.test(
      "local members never inherit the owner’s mapped source token",
      async () => {
        const original = cookie;
        const other = await api("login", {
          email: "marketing@bizcore.local",
          password: process.env.SEED_PASSWORD,
        });
        cookie = other.cookie!.split(";")[0];
        assert.equal(
          (await api("operations/return?returnId=test-return-2026")).status,
          403,
        );
        cookie = original;
      },
    );
  } finally {
    await sourceDb.end();
    await localDb.end();
  }
});
