import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3120";
const sourceUrl = process.env.ATD_TEST_DATABASE_URL;
if (!sourceUrl || !new URL(sourceUrl).pathname.endsWith("team_portal_test"))
  throw Error("Use isolated portal databases");
const source = new Pool({ connectionString: sourceUrl });
const localUrl = process.env.DATABASE_URL;
if (!localUrl || !new URL(localUrl).pathname.endsWith("team_portal_test"))
  throw Error("Use isolated portal databases");
const local = new Pool({ connectionString: localUrl });
let businessId = "",
  owner = "";
async function api(cookie: string, path: string, body?: unknown) {
  const r = await fetch(`${base}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: cookie,
      Origin: base,
      "Content-Type": "application/json",
      ...(businessId ? { "X-BizCore-Business": businessId } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0] ?? "",
  };
}
async function ok(cookie: string, path: string, body?: unknown) {
  const r = await api(cookie, path, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
test("real staff portal bridge and role isolation", async (t) => {
  try {
    const login = await api("", "login", {
      email: "executive@bizcore.local",
      password: process.env.SEED_PASSWORD,
    });
    assert.equal(login.status, 200);
    owner = login.cookie;
    businessId = (await ok(owner, "workspace")).activeBusinessId;
    await ok(owner, "operations/connect-actor", {
      userId: (await ok(owner, "workspace")).user.id,
      tenantId: "bizcore-e2e-tenant",
      remoteBusinessId: "11111111-1111-4111-8111-111111111111",
      token: "E".repeat(43),
    });
    const access = await ok(owner, "operations/access");
    await ok(owner, "operations/settings", {
      version: access.settings.version,
      taxPreview: true,
      financeSync: false,
    });
    await local.query(
      `UPDATE "AtdConnection" SET "protocolVersion"=1 WHERE "businessId"=$1`,
      [businessId],
    );
    const legacyBefore = (
      await local.query(
        `SELECT "protocolVersion",revision,"sealedToken" FROM "AtdConnection" WHERE "businessId"=$1`,
        [businessId],
      )
    ).rows[0];
    const sessions: Record<string, string> = {},
      ids: Record<string, string> = {};
    await t.test(
      "owner provisions verified lead, doctor, aide and unrelated doctor",
      async () => {
        for (const [id, letter, role] of [
          ["lead", "L", "TAX_LEAD"],
          ["doctor", "D", "TAX_DOCTOR"],
          ["aide", "A", "TAX_AIDE"],
          ["outsider", "O", "TAX_DOCTOR"],
        ]) {
          const result = await ok(owner, "operations/portal-access", {
            email: `${id}@portal.example.test`,
            name: `Example ${id}`,
            password: process.env.SEED_PASSWORD,
            tenantId: "bizcore-e2e-tenant",
            remoteBusinessId: "11111111-1111-4111-8111-111111111111",
            token: letter.repeat(43),
          });
          assert.equal(result.role, role);
          ids[id] = result.userId;
          const login = await api("", "login", {
            email: `${id}@portal.example.test`,
            password: process.env.SEED_PASSWORD,
          });
          assert.equal(login.status, 200);
          sessions[id] = login.cookie;
        }
      },
    );
    await t.test(
      "portal provisioning preserves the legacy company connection",
      async () => {
        const after = (
          await local.query(
            `SELECT "protocolVersion",revision,"sealedToken" FROM "AtdConnection" WHERE "businessId"=$1`,
            [businessId],
          )
        ).rows[0];
        assert.deepEqual(after, legacyBefore);
      },
    );
    await t.test(
      "portal accounts cannot read internal workspace or mutate business records",
      async () => {
        for (const cookie of Object.values(sessions)) {
          const workspace = await ok(cookie, "workspace");
          assert.equal(workspace.portalOnly, true);
          assert.equal(workspace.contacts, undefined);
          assert.equal(workspace.users, undefined);
          assert.equal((await api(cookie, "operations/access")).status, 403);
          assert.equal(
            (await api(cookie, "tasks", { title: "forbidden" })).status,
            403,
          );
          assert.equal((await api(cookie, "operations/grant", {})).status, 403);
        }
      },
    );
    await t.test(
      "lead and doctor see assigned clients; unrelated practitioner is excluded",
      async () => {
        for (const id of ["lead", "doctor"]) {
          const home = await ok(sessions[id], "operations/portal");
          assert.equal(
            home.actor.role,
            id === "lead" ? "TAX_LEAD" : "TAX_DOCTOR",
          );
          assert.equal(home.totals.clients, 1);
          const view = await ok(sessions[id], "operations/tax");
          assert.ok(
            view.rows.some(
              (r: { externalId: string }) =>
                r.externalId === "test-return-2026",
            ),
          );
          assert.ok(
            !view.rows.some(
              (r: { externalId: string }) =>
                r.externalId === "portal-outsider-return",
            ),
          );
          assert.equal(
            (
              await api(
                sessions[id],
                "operations/return?returnId=portal-outsider-return",
              )
            ).status,
            404,
          );
        }
        const home = await ok(sessions.lead, "operations/portal");
        assert.ok(
          home.lead.members.some(
            (m: { id: string }) => m.id === "portal-member-doctor",
          ),
        );
        assert.ok(
          !home.lead.members.some(
            (m: { id: string }) => m.id === "portal-member-outsider",
          ),
        );
        assert.equal(
          (
            await api(
              sessions.outsider,
              "operations/return?returnId=test-return-2026",
            )
          ).status,
          404,
        );
      },
    );
    await t.test(
      "lead roster is team scoped and doctor cannot administer source members",
      async () => {
        const roster = await ok(sessions.lead, "operations/source-members");
        assert.ok(
          roster.rows.some(
            (r: { id: string }) => r.id === "portal-member-doctor",
          ),
        );
        assert.ok(
          !roster.rows.some(
            (r: { id: string }) => r.id === "portal-member-outsider",
          ),
        );
        assert.equal(
          (await api(sessions.doctor, "operations/source-members")).status,
          403,
        );
      },
    );
    await t.test(
      "return action is acknowledged once and persists at the real source",
      async () => {
        const detail = await ok(
          sessions.lead,
          "operations/return?returnId=test-return-2026",
        );
        const values = {
          documentManagementFeeCents: 0,
          serviceBureauFeeCents: 0,
          prepareFeeCents: 32100,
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
        const body = {
          commandId: randomUUID(),
          operation: "return.fees",
          targetId: "test-return-2026",
          expectedRevision: detail.detail.revision,
          input: { confirm: false, values },
        };
        const result = await ok(
          sessions.lead,
          "operations/remote-command",
          body,
        );
        assert.equal(result.status, "Confirmed", JSON.stringify(result));
        assert.equal(
          (await ok(sessions.lead, "operations/remote-command", body)).id,
          result.id,
        );
        assert.equal(
          (
            await source.query(
              `SELECT "prepareFeeCents" FROM "ReturnFee" WHERE "returnProfileId"='test-return-2026'`,
            )
          ).rows[0].prepareFeeCents,
          32100,
        );
        const denied = await ok(sessions.lead, "operations/remote-command", {
          ...body,
          targetId: "portal-outsider-return",
          commandId: randomUUID(),
        });
        assert.equal(denied.status, "Rejected");
      },
    );
    await t.test(
      "practitioner updates progress with revision protection",
      async () => {
        const detail = await ok(
          sessions.doctor,
          "operations/return?returnId=test-return-2026",
        );
        const input = {
          operation: "return.progress",
          targetId: "test-return-2026",
          expectedRevision: detail.detail.revision,
          input: {
            status: "IN_PREP",
            comment: "Synthetic progress recorded from BizCore.",
          },
        };
        const result = await ok(
          sessions.doctor,
          "operations/remote-command",
          input,
        );
        assert.equal(result.status, "Confirmed", JSON.stringify(result));
        const stale = await ok(sessions.doctor, "operations/remote-command", {
          ...input,
          commandId: randomUUID(),
        });
        assert.equal(stale.status, "Rejected");
      },
    );
    await t.test(
      "referral invitation uses the native scoped service without storing its access link",
      async () => {
        const commandId = randomUUID();
        const result = await ok(sessions.doctor, "operations/remote-command", {
          commandId,
          operation: "portal.action",
          targetId: "staff-portal",
          input: {
            action: "referral.invite",
            name: "Synthetic Partner",
            email: `partner-${randomUUID()}@example.test`,
          },
        });
        assert.equal(result.status, "Confirmed", JSON.stringify(result));
        assert.ok(result.portalUrl?.includes("/connect/join?token="));
        const journal = await source.query(
          `SELECT result FROM "BizCoreCommand" WHERE "commandId"=$1`,
          [commandId],
        );
        assert.ok(!JSON.stringify(journal.rows).includes("token="));
        await ok(sessions.lead, "operations/portal?section=referrals");
      },
    );
    await t.test(
      "resources and training use source publication authorization",
      async () => {
        const materials = await ok(
          sessions.doctor,
          "operations/portal?section=resources",
        );
        assert.ok(
          materials.rows.some((r: { id: string }) => r.id === "portal-guide"),
        );
        assert.ok(
          materials.rows.some(
            (r: { id: string }) => r.id === "portal-training",
          ),
        );
        const link = await ok(
          sessions.doctor,
          "operations/portal?section=resource&id=portal-guide",
        );
        assert.equal(link.url, "https://www.irs.gov/filing");
      },
    );
    await t.test(
      "support question persists, aide replies and unrelated doctor cannot open it",
      async () => {
        const commandId = randomUUID();
        const result = await ok(sessions.doctor, "operations/remote-command", {
          commandId,
          operation: "portal.action",
          targetId: "staff-portal",
          input: {
            action: "support.create",
            values: {
              requestId: randomUUID(),
              subject: "Portal integration example",
              question: "Please review the synthetic preparation checklist.",
            },
          },
        });
        assert.equal(result.status, "Confirmed", JSON.stringify(result));
        const list = await ok(
          sessions.doctor,
          "operations/portal?section=support",
        );
        const ticket = list.items.find(
          (r: { subject: string }) =>
            r.subject === "Portal integration example",
        );
        assert.ok(ticket);
        assert.equal(
          (
            await api(
              sessions.outsider,
              `operations/portal?section=ticket&id=${ticket.id}`,
            )
          ).status,
          404,
        );
        const detail = await ok(
          sessions.aide,
          `operations/portal?section=ticket&id=${ticket.id}`,
        );
        const claim = await ok(sessions.aide, "operations/remote-command", {
          operation: "portal.action",
          targetId: ticket.id,
          input: {
            action: "support.update",
            id: ticket.id,
            values: { action: "claim", revision: detail.revision },
          },
        });
        assert.equal(claim.status, "Confirmed");
        const claimed = await ok(
          sessions.aide,
          `operations/portal?section=ticket&id=${ticket.id}`,
        );
        const reply = await ok(sessions.aide, "operations/remote-command", {
          operation: "portal.action",
          targetId: ticket.id,
          input: {
            action: "support.update",
            id: ticket.id,
            values: {
              action: "reply",
              revision: claimed.revision,
              requestId: randomUUID(),
              body: "Example reviewed from the BizCore aide portal.",
            },
          },
        });
        assert.equal(reply.status, "Confirmed");
        assert.ok(
          (
            await ok(
              sessions.doctor,
              `operations/portal?section=ticket&id=${ticket.id}`,
            )
          ).messages.some((m: { body: string }) =>
            m.body.includes("BizCore aide portal"),
          ),
        );
      },
    );
    await t.test(
      "practitioner creates a real marketing draft without sending mail",
      async () => {
        const result = await ok(sessions.doctor, "operations/remote-command", {
          operation: "portal.action",
          targetId: "staff-portal",
          input: {
            action: "marketing.save",
            values: {
              name: "Portal example draft",
              subject: "Document checklist",
              audience: "CLIENTS",
              document: {
                year: 2026,
                previewText: "",
                title: "Checklist",
                tone: "blue",
                headerUrl: "",
                blocks: [
                  {
                    id: "intro",
                    type: "text",
                    text: "Synthetic example. No mail sent.",
                    url: "",
                  },
                ],
              },
            },
          },
        });
        assert.equal(result.status, "Confirmed", JSON.stringify(result));
        const list = await ok(
          sessions.doctor,
          "operations/portal?section=marketing",
        );
        assert.ok(
          list.rows.some(
            (r: { name: string; status: string }) =>
              r.name === "Portal example draft" && r.status === "DRAFT",
          ),
        );
        const outsider = await ok(
          sessions.outsider,
          "operations/portal?section=marketing",
        );
        assert.ok(
          !outsider.rows.some(
            (r: { name: string }) => r.name === "Portal example draft",
          ),
        );
      },
    );
    await t.test(
      "source revocation and local disable stop existing sessions",
      async () => {
        await ok(owner, "operations/portal-access", {
          userId: ids.doctor,
          disable: true,
        });
        assert.equal(
          (await api(sessions.doctor, "operations/tax")).status,
          403,
        );
        await ok(owner, "operations/portal-access", {
          userId: ids.doctor,
          disable: false,
        });
        await source.query(
          `UPDATE "Membership" SET status='SUSPENDED' WHERE id='portal-member-doctor'`,
        );
        assert.equal(
          (await api(sessions.doctor, "operations/portal")).status,
          403,
        );
        await source.query(
          `UPDATE "Membership" SET status='ACTIVE' WHERE id='portal-member-doctor'`,
        );
      },
    );
  } finally {
    await source.end();
    await local.end();
  }
});
