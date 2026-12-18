import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { db } from "../lib/db.ts";
import { withBusiness } from "../lib/business-context.ts";
import {
  atdConnect,
  atdDisconnect,
  atdFinanceRequest,
} from "../lib/atd-connection.ts";
import {
  operationsRead,
  operationsMutation,
  receiveLifeIntake,
  operationsJob,
} from "../lib/operations.ts";
import { parseFinancePage, financeCommand } from "../lib/finance-contract.ts";
const status = (code: number) => (e: unknown) =>
  (e as { status: number }).status === code;
const stamp = new Date().toISOString();
const fees = {
  prepareFeeCents: 10000,
  eFileFeeCents: 0,
  profitLossFeeCents: 0,
  auditSupportFeeCents: 0,
  processingFeeCents: 0,
  bankFeeCents: 0,
  paymentProcessingFeeCents: 250,
  otherFeeCents: 0,
  documentManagementFeeCents: 0,
  serviceBureauFeeCents: 0,
  paymentProcessingPaidByDoctor: true,
  confirmedAt: stamp,
};
function sourceRow(id: string, extra = 0) {
  return {
    returnId: id,
    clientId: `client-${id}`,
    taxYear: "2026",
    acceptedAt: stamp,
    invoice: {
      items: { ...fees, prepareFeeCents: 10000 + extra },
      totalCents: 10000 + extra,
    },
    commission: {
      taxDoctorMembershipId: "doctor-1",
      commissionCents: 3000,
      netCommissionCents: 2800,
      status: "PENDING",
      payoutItems: [{ payoutId: `payout-${id}`, amountCents: 2800 }],
    },
    referrals: [{ id: `referral-${id}`, amountCents: 500, payment: null }],
    ssn: "NEVER_COPY",
  };
}

test("Operational platform: scoped projections, finance, delegation, dashboard policy, inbox and source boundaries", async (t) => {
  const marker = Date.now(),
    tenant = `operations-${marker}`,
    remote = randomUUID(),
    token = "B".repeat(43);
  let financeCount = 201,
    extra = 0,
    postMode = "ok",
    badCursor = false,
    posts = 0,
    gets = 0;
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, `Bearer ${token}`);
    assert.equal(req.headers["x-bizcore-business"], remote);
    const url = new URL(req.url!, "http://127.0.0.1");
    if (url.searchParams.get("resource") !== "finance") {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          tenantId: tenant,
          businessId: remote,
          clients: [
            {
              id: "intake-1",
              firstName: "Test",
              lastName: "Client",
              email: "do-not-copy@example.test",
              status: "SUBMITTED",
              updatedAt: stamp,
              returnProfiles: [
                {
                  id: "r000",
                  taxYear: "2026",
                  status: "IRS_ACCEPTED",
                  updatedAt: stamp,
                },
                {
                  id: "historical-1",
                  taxYear: "2025",
                  status: "IN_PREP",
                  updatedAt: stamp,
                },
              ],
            },
          ],
          operations: {
            version: 1,
            totals: {
              clients: 1,
              onboarding: 0,
              onboardingComplete: 0,
              applications: 0,
            },
            clientMetrics: { inProgress: 1, registeredClients: 1 },
            clients: [],
            onboarding: [],
            applications: [],
          },
        }),
      );
      return;
    }
    if (req.method === "GET") {
      gets++;
      const after = url.searchParams.get("after"),
        start = after ? Number(after.slice(1)) + 1 : 0;
      const rows = Array.from(
        { length: Math.min(100, Math.max(0, financeCount - start)) },
        (_, i) =>
          sourceRow(
            `r${String(start + i).padStart(3, "0")}`,
            start + i === 0 ? extra : 0,
          ),
      );
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          returns: rows,
          nextCursor: badCursor
            ? (after ?? "r099")
            : start + 100 < financeCount
              ? rows.at(-1)!.returnId
              : null,
        }),
      );
      return;
    }
    posts++;
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    assert.ok(
      [
        "refund.deposit",
        "refund.reconciliation",
        "commission.paid",
        "referral.paid",
      ].includes(body.type),
    );
    if (postMode === "offline") {
      res.writeHead(503);
      res.end("Private provider response");
      return;
    }
    if (postMode === "denied") {
      res.writeHead(401);
      res.end("Private credentials");
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true, id: `confirmed-${posts}` }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const old = Object.fromEntries(
    [
      "TAXCORE_ORIGIN",
      "ATD_ENCRYPTION_KEY",
      "ATD_TENANT_ID",
      "ATD_REMOTE_BUSINESS_ID",
      "ATD_BUSINESS_ID",
      "BIZCORE_LIFE_INTAKE_SECRET",
      "BIZCORE_LIFE_INTAKE_BUSINESS_ID",
      "OPERATIONS_JOB_SECRET",
    ].map((key) => [key, process.env[key]]),
  );
  process.env.TAXCORE_ORIGIN = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.ATD_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  process.env.ATD_TENANT_ID = tenant;
  process.env.ATD_REMOTE_BUSINESS_ID = remote;
  delete process.env.ATD_BUSINESS_ID;
  const owner = await db.user.findUniqueOrThrow({
      where: { email: "executive@bizcore.local" },
    }),
    ops = await db.user.findUniqueOrThrow({
      where: { email: "operations@bizcore.local" },
    }),
    finance = await db.user.findUniqueOrThrow({
      where: { email: "finance@bizcore.local" },
    }),
    marketing = await db.user.findUniqueOrThrow({
      where: { email: "marketing@bizcore.local" },
    });
  const business = await db.business.create({
      data: {
        ownerId: owner.id,
        name: `Operations fixture ${marker}`,
        industry: "Tax services",
        industryKey: "tax",
      },
    }),
    other = await db.business.create({
      data: {
        ownerId: owner.id,
        name: `Operations other ${marker}`,
        industry: "General",
      },
    });
  for (const u of [ops, finance, marketing])
    await db.businessMembership.create({
      data: {
        businessId: business.id,
        userId: u.id,
        role: u.role,
        center: u.center,
      },
    });
  const run = <T>(
    fn: Parameters<typeof withBusiness<T>>[2],
    user = owner,
    selected = business.id,
  ) => withBusiness(user, selected, fn);
  const mutate = (
    action: string,
    body: Record<string, unknown>,
    user = owner,
    selected = business.id,
  ) => run((u) => operationsMutation(u, action, body), user, selected);
  const read = (
    resource: string,
    user = owner,
    selected = business.id,
    query = "",
  ) =>
    run(
      (u) => operationsRead(u, resource, new URLSearchParams(query)),
      user,
      selected,
    );
  try {
    await t.test(
      "capability grants default to none, respect center scope, and use optimistic versions",
      async () => {
        await assert.rejects(() => read("tax", ops), status(403));
        await assert.rejects(
          () =>
            mutate("grant", {
              userId: marketing.id,
              version: 0,
              capabilities: ["tax.transmit"],
            }),
          status(400),
        );
        await mutate("grant", {
          userId: ops.id,
          version: 0,
          capabilities: ["tax.read", "tax.assign", "tax.team.manage"],
        });
        await assert.rejects(
          () =>
            mutate("grant", { userId: ops.id, version: 0, capabilities: [] }),
          status(409),
        );
        await assert.rejects(
          () =>
            mutate(
              "settings",
              { version: 0, taxPreview: true, financeSync: true },
              ops,
            ),
          status(403),
        );
        const staffSetup = (await read("tax", ops)) as {
          setup: { required: boolean; canManage: boolean };
          rows: unknown[];
        };
        assert.deepEqual(staffSetup.setup, {
          required: true,
          canManage: false,
        });
        assert.deepEqual(staffSetup.rows, []);
        const ownerSetup = (await read("tax")) as {
          setup: { required: boolean; canManage: boolean };
        };
        assert.deepEqual(ownerSetup.setup, { required: true, canManage: true });
        await mutate("settings", {
          version: 0,
          taxPreview: true,
          financeSync: true,
        });
        await assert.rejects(
          () =>
            mutate("settings", {
              version: 0,
              taxPreview: false,
              financeSync: false,
            }),
          status(409),
        );
      },
    );
    await run((u) =>
      atdConnect(u, { tenantId: tenant, remoteBusinessId: remote, token }),
    );
    await t.test(
      "tax projection preserves year identity, pagination and privacy; explicit contact links stay scoped",
      async () => {
        await mutate("project-tax", {}, ops);
        const view = (await read("tax", ops)) as {
          rows: { externalId: string; taxYear: string }[];
          total: number;
          source: { limited: boolean };
        };
        assert.equal(view.total, 2);
        assert.equal(view.source.limited, true);
        assert.deepEqual(view.rows.map((r) => r.taxYear).sort(), [
          "2025",
          "2026",
        ]);
        assert.ok(!JSON.stringify(view).includes("do-not-copy"));
        const contact = await db.contact.create({
          data: {
            businessId: business.id,
            ownerId: ops.id,
            name: "Reviewed identity",
            email: `identity-${marker}@example.test`,
            stage: "Client",
          },
        });
        await mutate("link-contact", {
          intakeId: "intake-1",
          contactId: contact.id,
        });
        await assert.rejects(
          () =>
            mutate(
              "link-contact",
              { intakeId: "intake-1", contactId: contact.id },
              owner,
              other.id,
            ),
          status(409),
        );
        const filtered = (await read(
          "tax",
          ops,
          business.id,
          "status=IN_PREP",
        )) as { total: number };
        assert.equal(filtered.total, 1);
      },
    );
    await t.test(
      "unsupported commands never make a remote request or modify return state",
      async () => {
        const before = posts;
        await assert.rejects(
          () =>
            mutate("command", {
              type: "return.transmit",
              expectedRevision: 1,
              payload: { returnId: "r000" },
            }),
          status(501),
        );
        assert.equal(posts, before);
        const sourceConnection = await db.atdConnection.findUniqueOrThrow({
          where: { businessId: business.id },
        });
        await assert.rejects(
          () =>
            run(() =>
              atdFinanceRequest("POST", {}, undefined, {
                tenantId: tenant,
                revision: sourceConnection.revision - 1,
              }),
            ),
          status(409),
        );
        assert.equal(posts, before);
      },
    );
    await t.test(
      "finance pages upsert one invoice per source return and exclude unrelated data",
      async () => {
        const result = (await mutate("sync-finance", {})) as {
          count: number;
          remaining: boolean;
        };
        assert.equal(result.count, 201);
        assert.equal(result.remaining, false);
        assert.equal(gets, 3);
        assert.equal(
          await db.invoice.count({ where: { businessId: business.id } }),
          201,
        );
        const data = await db.taxFinanceImport.findFirstOrThrow({
          where: { businessId: business.id, returnId: "r000" },
        });
        assert.equal(data.totalCents, 10000);
        assert.ok(!JSON.stringify(data.payload).includes("NEVER_COPY"));
        await mutate("sync-finance", {});
        assert.equal(
          await db.invoice.count({ where: { businessId: business.id } }),
          201,
        );
        assert.equal(
          await db.taxFinanceImport.count({ where: { businessId: other.id } }),
          0,
        );
      },
    );
    await t.test(
      "source corrections refresh outstanding invoices but flag reconciled history",
      async () => {
        extra = 100;
        financeCount = 1;
        await mutate("sync-finance", {});
        let imported = await db.taxFinanceImport.findFirstOrThrow({
          where: { businessId: business.id, returnId: "r000" },
        });
        assert.equal(
          (
            await db.invoice.findUniqueOrThrow({
              where: { id: imported.invoiceId },
            })
          ).expectedCents,
          10100,
        );
        await db.invoice.update({
          where: { id: imported.invoiceId },
          data: { status: "Funded", receivedCents: 10100 },
        });
        extra = 200;
        await mutate("sync-finance", {});
        imported = await db.taxFinanceImport.findUniqueOrThrow({
          where: { id: imported.id },
        });
        assert.equal(imported.reviewRequired, true);
        assert.equal(
          (
            await db.invoice.findUniqueOrThrow({
              where: { id: imported.invoiceId },
            })
          ).expectedCents,
          10100,
        );
      },
    );
    await t.test(
      "confirmation queue enforces identities, exact target mapping, and remote acknowledgment",
      async () => {
        const payload = {
          returnId: "r000",
          deposit: {
            jurisdiction: "FEDERAL",
            depositDate: "2026-01-01",
            grossAmountCents: 10000,
            clientAmountCents: 9000,
            traceNumber: "trace-1",
            description: "Verified fixture only",
            accuracyConfirmed: true,
          },
        };
        await assert.rejects(
          () =>
            mutate("command", {
              type: "refund.deposit",
              idempotencyKey: "bad",
              payload: { ...payload, returnId: "unknown" },
            }),
          status(400),
        );
        const queued = (await mutate("command", {
          type: "refund.deposit",
          idempotencyKey: "deposit-1",
          payload,
        })) as { id: string };
        const duplicate = (await mutate("command", {
          type: "refund.deposit",
          idempotencyKey: "another-browser",
          payload,
        })) as { id: string };
        assert.equal(duplicate.id, queued.id);
        await assert.rejects(
          () =>
            mutate("command", {
              type: "refund.deposit",
              idempotencyKey: "deposit-1",
              payload: {
                ...payload,
                deposit: { ...payload.deposit, traceNumber: "changed" },
              },
            }),
          status(409),
        );
        await mutate("dispatch", {});
        assert.equal(
          (
            await db.integrationCommand.findUniqueOrThrow({
              where: { id: queued.id },
            })
          ).status,
          "Confirmed",
        );
        assert.equal(
          (
            await db.invoice.findFirstOrThrow({
              where: { businessId: business.id },
            })
          ).status !== "Paid",
          true,
        );
        const commission = (await mutate("command", {
          type: "commission.paid",
          idempotencyKey: "commission-1",
          payload: {
            payoutId: "payout-r000",
            paymentReference: "outside-payment",
          },
        })) as { id: string };
        postMode = "offline";
        await mutate("dispatch", {});
        assert.equal(
          (
            await db.integrationCommand.findUniqueOrThrow({
              where: { id: commission.id },
            })
          ).status,
          "Needs review",
        );
        const before = posts;
        postMode = "ok";
        await mutate("dispatch", {});
        assert.equal(
          posts,
          before,
          "Ambiguous confirmations must not replay automatically",
        );
        await mutate("resolve-command", {
          id: commission.id,
          reference: "Verified in source transaction log",
        });
      },
    );
    await t.test(
      "revoked delegated capability blocks queued work before remote dispatch",
      async () => {
        await mutate("grant", {
          userId: finance.id,
          version: 0,
          capabilities: ["tax.finance.confirm"],
        });
        const queued = (await mutate(
          "command",
          {
            type: "referral.paid",
            idempotencyKey: "revoked-1",
            payload: {
              payment: {
                entryId: "referral-r000",
                reference: "reference",
                evidence: "Existing source payment evidence",
                paidAt: "2026-01-01",
              },
            },
          },
          finance,
        )) as { id: string };
        await mutate("grant", {
          userId: finance.id,
          version: 1,
          capabilities: [],
        });
        const before = posts;
        await mutate("dispatch", {});
        assert.equal(posts, before);
        assert.equal(
          (
            await db.integrationCommand.findUniqueOrThrow({
              where: { id: queued.id },
            })
          ).status,
          "Blocked",
        );
      },
    );
    await t.test(
      "pagination loops fail without declaring a complete run",
      async () => {
        badCursor = true;
        await assert.rejects(() => mutate("sync-finance", {}), status(502));
        badCursor = false;
        await db.integrationSyncState.updateMany({
          where: { businessId: business.id },
          data: { cursor: null },
        });
      },
    );
    await t.test(
      "portal mappings prevent cycles and only record pending source handoffs",
      async () => {
        await mutate(
          "portal-member",
          { externalMemberId: "leader", name: "Leader" },
          ops,
        );
        await mutate(
          "portal-member",
          {
            externalMemberId: "doctor",
            name: "Doctor",
            leaderMemberId: "leader",
          },
          ops,
        );
        await assert.rejects(
          () =>
            mutate(
              "portal-member",
              {
                externalMemberId: "leader",
                name: "Leader",
                version: 1,
                leaderMemberId: "doctor",
              },
              ops,
            ),
          status(400),
        );
        const request = (await mutate(
          "portal-request",
          { type: "assignment", targetId: "r000", memberId: "doctor" },
          ops,
        )) as { leaderMemberId: string; status: string };
        await assert.rejects(
          () =>
            mutate(
              "portal-member",
              {
                externalMemberId: "leader",
                name: "Leader",
                version: 1,
                active: false,
              },
              ops,
            ),
          status(409),
        );
        assert.equal(request.leaderMemberId, "leader");
        assert.equal(request.status, "Awaiting source integration");
        assert.equal(await db.user.count({ where: { name: "Doctor" } }), 0);
      },
    );
    await t.test(
      "dashboard layouts are scoped, versioned, and re-filtered when access is removed",
      async () => {
        await mutate(
          "dashboard",
          {
            version: 0,
            widgets: ["tax-queue", "delivery"],
            layout: { delivery: "half" },
            filters: { taskView: "open" },
          },
          ops,
        );
        await assert.rejects(
          () =>
            mutate(
              "dashboard",
              {
                version: 1,
                widgets: ["delivery"],
                layout: { delivery: "unsupported" },
              },
              ops,
            ),
          status(400),
        );
        await assert.rejects(
          () => mutate("dashboard", { version: 1, widgets: ["finance"] }, ops),
          status(400),
        );
        await mutate("grant", { userId: ops.id, version: 1, capabilities: [] });
        const dashboard = (await read("dashboard", ops)) as {
          widgets: string[];
        };
        assert.deepEqual(dashboard.widgets, ["delivery"]);
        await assert.rejects(() => read("tax", ops), status(403));
        await assert.rejects(
          () => read("communications", marketing),
          status(403),
        );
        await assert.rejects(
          () => mutate("dashboard", { version: 0, widgets: ["delivery"] }, ops),
          status(409),
        );
      },
    );
    await t.test(
      "reference-only Life inbox authenticates, deduplicates, and never converts clients automatically",
      async () => {
        process.env.BIZCORE_LIFE_INTAKE_SECRET =
          "intake-fixture-secret-at-least-32-characters";
        process.env.BIZCORE_LIFE_INTAKE_BUSINESS_ID = business.id;
        const event = {
          eventId: "event-1",
          intakeId: "intake-1",
          preferredMemberId: "doctor",
        };
        const req = (
          body: unknown,
          secret = process.env.BIZCORE_LIFE_INTAKE_SECRET,
        ) =>
          new Request("http://127.0.0.1/api/integrations/life-intake", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${secret}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          });
        await assert.rejects(
          () => receiveLifeIntake(req(event, "wrong")),
          status(401),
        );
        const a = await receiveLifeIntake(req(event)),
          b = await receiveLifeIntake(req(event));
        assert.equal(a.id, b.id);
        assert.equal(a.status, "Pending review");
        const concurrent = await Promise.all(
          Array.from({ length: 6 }, () =>
            receiveLifeIntake(req({ ...event, eventId: "concurrent-event" })),
          ),
        );
        assert.equal(new Set(concurrent.map((item) => item.id)).size, 1);
        await assert.rejects(
          () => receiveLifeIntake(req({ ...event, intakeId: "different" })),
          status(409),
        );
        await assert.rejects(
          () =>
            receiveLifeIntake(
              req({ ...event, eventId: "private", ssn: "NEVER_IMPORT" }),
            ),
          status(400),
        );
        assert.equal(
          await db.serviceCase.count({
            where: { contact: { businessId: business.id } },
          }),
          0,
        );
      },
    );
    await t.test(
      "scheduled processing requires authentication and an explicit business",
      async () => {
        process.env.OPERATIONS_JOB_SECRET =
          "operations-job-fixture-secret-32-characters";
        await assert.rejects(
          () =>
            operationsJob(
              new Request("http://127.0.0.1/api/operations-jobs", {
                method: "POST",
                headers: { Authorization: "Bearer wrong" },
                body: JSON.stringify({ businessId: business.id }),
              }),
            ),
          status(401),
        );
        await assert.rejects(
          () =>
            operationsJob(
              new Request("http://127.0.0.1/api/operations-jobs", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${process.env.OPERATIONS_JOB_SECRET}`,
                },
                body: "{}",
              }),
            ),
          status(400),
        );
      },
    );
    await t.test(
      "disconnection hides external projections without destroying financial history",
      async () => {
        await run((u) => atdDisconnect(u));
        await assert.rejects(() => read("tax"), status(409));
        assert.equal(
          await db.invoice.count({ where: { businessId: business.id } }),
          201,
        );
      },
    );
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await db.audit.deleteMany({
      where: { businessId: { in: [business.id, other.id] } },
    });
    await db.contact.deleteMany({ where: { businessId: business.id } });
    await db.invoice.deleteMany({ where: { businessId: business.id } });
    await db.business.deleteMany({
      where: { id: { in: [business.id, other.id] } },
    });
    await db.$disconnect();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Finance contract rejects invalid dates and amounts and preserves payment-processing allocation", () => {
  const page = parseFinancePage({
    returns: [sourceRow("r000")],
    nextCursor: null,
  });
  assert.equal(page.rows[0].totalCents, 10000);
  assert.equal(
    page.rows[0].items.find((i) => i.label === "payment Processing Fee")
      ?.amountCents,
    0,
  );
  assert.throws(() =>
    parseFinancePage({
      returns: [
        { ...sourceRow("r000"), invoice: { items: fees, totalCents: 1 } },
      ],
      nextCursor: null,
    }),
  );
  assert.throws(() =>
    financeCommand("refund.reconciliation", {
      returnId: "r",
      actualAmountCents: 1.5,
      date: "2026-01-01",
      bankReference: "test",
    }),
  );
  assert.throws(() =>
    financeCommand("refund.reconciliation", {
      returnId: "r",
      actualAmountCents: 100,
      date: "2026-02-30",
      bankReference: "test",
    }),
  );
  assert.throws(() =>
    financeCommand("refund.deposit", {
      returnId: "r",
      deposit: {
        jurisdiction: "FEDERAL",
        accuracyConfirmed: true,
        depositDate: "2026-01-01",
        grossAmountCents: 100,
        clientAmountCents: 101,
        traceNumber: "test",
        description: "test",
      },
    }),
  );
});
