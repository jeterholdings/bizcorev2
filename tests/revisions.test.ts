import type {
  Contact,
  WorkflowTemplate,
  ServiceCase,
  Invoice,
} from "../lib/revision-types.ts";
import type { WorkRecord } from "../lib/types.ts";
import "dotenv/config";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { unlink } from "node:fs/promises";
import path from "node:path";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
  prefix = `Revision ${Date.now()}`,
  cookies: Record<string, string> = {};
async function api(role: string, action: string, body?: unknown) {
  const r = await fetch(`${base}/api/${action}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookies[role] ?? "",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie"),
  };
}
async function ok(role: string, action: string, body?: unknown) {
  const r = await api(role, action, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
const contactIds: string[] = [],
  caseIds: string[] = [],
  templateIds: string[] = [],
  invoiceIds: string[] = [],
  recordIds: string[] = [],
  approvalIds: string[] = [],
  attendanceIds: string[] = [],
  reportIds: string[] = [],
  attachmentIds: string[] = [];
let temporaryUserId = "";
test("Meeting revisions: shared CRM, workflows, marketing governance, finance, attendance, and reporting", async (t) => {
  try {
    for (const role of [
      "executive",
      "operations",
      "marketing",
      "finance",
      "technology",
      "member",
      "hr",
    ]) {
      const r = await api(role, "login", {
        email: `${role}@bizcore.local`,
        password: process.env.SEED_PASSWORD,
      });
      assert.equal(r.status, 200);
      cookies[role] = r.cookie!.split(";")[0];
    }
    const ex = await ok("executive", "workspace"),
      ops = await ok("operations", "workspace"),
      marketing = await ok("marketing", "workspace"),
      finance = await ok("finance", "workspace"),
      member = await ok("member", "workspace");
    const businessId = ex.businesses.find(
      (b: { industry: string }) => b.industry === "Tax services",
    ).id;
    let contact: Contact,
      workflow: WorkflowTemplate,
      serviceCase: ServiceCase,
      invoice: Invoice,
      content: WorkRecord;
    await t.test(
      "marketing has explicitly granted Finance access while operations does not",
      async () => {
        assert.ok(marketing.user.centerAccess.includes("Finance"));
        const i = await ok("marketing", "invoices", {
          businessId,
          externalReference: `${prefix} dual-access`,
          clientName: "Acceptance account",
          paymentMethod: "Refund",
          items: [
            { label: "Agreed fee", amountCents: 10000, allocation: "Company" },
          ],
        });
        invoiceIds.push(i.id);
        assert.ok(
          (await ok("marketing", "workspace")).invoices.some(
            (r: { id: string }) => r.id === i.id,
          ),
        );
        assert.ok(
          !(await ok("operations", "workspace")).invoices.some(
            (r: { id: string }) => r.id === i.id,
          ),
        );
        assert.equal(
          (await api("operations", "reconcile-invoice", { id: i.id })).status,
          403,
        );
      },
    );
    await t.test(
      "marketing creates a shared lead with operations follow-up owner",
      async () => {
        contact = await ok("marketing", "contacts", {
          businessId,
          name: `${prefix} contact`,
          email: `revision-${Date.now()}@example.com`,
          phone: "",
          stage: "Lead",
          source: "Checklist download",
          ownerId: ops.user.id,
          followUpAt: "2026-12-15T12:00",
          notes: "",
        });
        contactIds.push(contact.id);
        assert.ok(
          (await ok("operations", "workspace")).contacts.some(
            (c: { id: string }) => c.id === contact.id,
          ),
        );
        assert.equal(contact.stage, "Lead");
      },
    );
    await t.test(
      "CRM prevents duplicate business emails and disallows unrelated roles",
      async () => {
        assert.equal(
          (await api("marketing", "contacts", { ...contact, id: undefined }))
            .status,
          409,
        );
        assert.equal(
          (
            await api("technology", "contacts", {
              ...contact,
              id: undefined,
              email: "other@example.com",
            })
          ).status,
          403,
        );
        assert.ok(!(await ok("technology", "workspace")).contacts.length);
      },
    );
    await t.test(
      "lifecycle conversion is explicit and edits are versioned",
      async () => {
        contact = await ok("operations", "contacts", {
          ...contact,
          stage: "Client",
          notes: "Operations-only service notes",
        });
        assert.equal(
          (await api("marketing", "contacts", { ...contact, version: 1 }))
            .status,
          409,
        );
        const view = (await ok("marketing", "workspace")).contacts.find(
          (c: { id: string }) => c.id === contact.id,
        );
        assert.equal(view.notes, "");
        assert.equal(view.stage, "Client");
      },
    );
    await t.test(
      "external communication log captures actual recipient, time, and provider reference",
      async () => {
        await ok("marketing", "communications", {
          contactId: contact.id,
          channel: "Email",
          direction: "Outbound",
          subject: `${prefix} follow-up`,
          body: "Acceptance-only logged communication.",
          occurredAt: "2026-12-01T12:00:00Z",
          providerReference: "external-message-acceptance",
        });
        const c = (await ok("operations", "workspace")).contacts.find(
          (c: { id: string }) => c.id === contact.id,
        );
        assert.equal(
          c.communications[0].providerReference,
          "external-message-acceptance",
        );
      },
    );
    await t.test(
      "generic workflow builder snapshots required evidence per service case",
      async () => {
        workflow = await ok("operations", "workflow-templates", {
          businessId,
          title: `${prefix} service checklist`,
          steps: [
            { title: "Review request", requiresEvidence: false },
            { title: "Deliver agreed result", requiresEvidence: true },
          ],
        });
        templateIds.push(workflow.id);
        serviceCase = await ok("operations", "service-cases", {
          contactId: contact.id,
          templateId: workflow.id,
          title: `${prefix} service case`,
          ownerId: ops.user.id,
        });
        caseIds.push(serviceCase.id);
        assert.equal(serviceCase.steps.length, 2);
      },
    );
    await t.test(
      "workflow rejects skipped steps and missing completion proof",
      async () => {
        assert.equal(
          (
            await api("operations", "service-progress", {
              id: serviceCase.id,
              version: serviceCase.version,
              stepId: "step-2",
              done: true,
            })
          ).status,
          400,
        );
        await ok("operations", "service-progress", {
          id: serviceCase.id,
          version: serviceCase.version,
          stepId: "step-1",
          done: true,
          notes: "Reviewed",
        });
        serviceCase = (await ok("operations", "workspace")).serviceCases.find(
          (c: { id: string }) => c.id === serviceCase.id,
        );
        assert.equal(
          (
            await api("operations", "service-progress", {
              id: serviceCase.id,
              version: serviceCase.version,
              stepId: "step-2",
              done: true,
            })
          ).status,
          400,
        );
      },
    );
    await t.test(
      "evidence uploads are private and inaccessible to marketing or anonymous users",
      async () => {
        const form = new FormData();
        form.set("caseId", serviceCase.id);
        form.set("stepId", "step-2");
        form.set(
          "file",
          new Blob(["Acceptance evidence only"], { type: "text/plain" }),
          "acceptance-proof.txt",
        );
        const response = await fetch(`${base}/api/files`, {
          method: "POST",
          headers: { Cookie: cookies.operations },
          body: form,
        });
        assert.equal(response.status, 200);
        const file = await response.json();
        attachmentIds.push(file.id);
        const stored = await db.evidenceContent.findUniqueOrThrow({
          where: { attachmentId: file.id },
        });
        assert.equal(
          Buffer.from(stored.bytes).toString(),
          "Acceptance evidence only",
        );
        assert.equal(
          (
            await fetch(`${base}/api/files/${file.id}`, {
              headers: { Cookie: cookies.marketing },
            })
          ).status,
          403,
        );
        assert.equal((await fetch(`${base}/api/files/${file.id}`)).status, 401);
        const permitted = await fetch(`${base}/api/files/${file.id}`, {
          headers: { Cookie: cookies.executive },
        });
        assert.equal(await permitted.text(), "Acceptance evidence only");
      },
    );
    await t.test(
      "case completion queues status and proof without claiming external delivery",
      async () => {
        await ok("operations", "service-progress", {
          id: serviceCase.id,
          version: serviceCase.version,
          stepId: "step-2",
          done: true,
          notes: "Verified output",
        });
        const s = await ok("operations", "workspace");
        assert.equal(
          s.serviceCases.find((c: { id: string }) => c.id === serviceCase.id)
            .status,
          "Completed",
        );
        const event = s.outbox.find(
          (e: { entityId: string }) => e.entityId === serviceCase.id,
        );
        assert.equal(event.status, "Pending connection");
        assert.deepEqual(event.payload.proofIds, attachmentIds);
      },
    );
    await t.test(
      "incoming invoices are itemized and repeated external references are idempotent",
      async () => {
        const b = {
          businessId,
          externalReference: `${prefix} taxcore-invoice`,
          clientName: "Acceptance account",
          paymentMethod: "Refund",
          items: [
            {
              label: "Actual preparation fee",
              amountCents: 40000,
              allocation: "Company",
            },
            {
              label: "Actual commission",
              amountCents: 60000,
              allocation: "Commission",
            },
          ],
        };
        invoice = await ok("finance", "invoices", b);
        invoiceIds.push(invoice.id);
        assert.equal(invoice.expectedCents, 100000);
        assert.equal((await ok("finance", "invoices", b)).id, invoice.id);
        assert.equal(
          (
            await api("finance", "invoices", {
              ...b,
              clientName: "Different account",
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "commission cannot be recorded before reconciliation",
      async () => {
        assert.equal(
          (
            await api("finance", "commission-paid", {
              id: invoice.id,
              version: invoice.version,
              commissionReference: "not-yet-paid",
              paidAt: "2026-12-01",
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "funding requires deposit date, amount, tracking, and balanced offsets",
      async () => {
        assert.equal(
          (
            await api("finance", "reconcile-invoice", {
              id: invoice.id,
              version: invoice.version,
              receivedCents: 90000,
              depositDate: "2026-12-01",
              trackingReference: "bank-reference",
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await api("finance", "reconcile-invoice", {
              id: invoice.id,
              version: invoice.version,
              receivedCents: 100000,
              depositDate: "2026-12-01",
            })
          ).status,
          400,
        );
        await ok("finance", "reconcile-invoice", {
          id: invoice.id,
          version: invoice.version,
          receivedCents: 100000,
          depositDate: "2026-12-01",
          trackingReference: "bank-reference",
        });
        invoice = (await ok("finance", "workspace")).invoices.find(
          (i: { id: string }) => i.id === invoice.id,
        );
        assert.equal(invoice.status, "Funded");
      },
    );
    await t.test(
      "actual commission reference produces exactly one durable status event",
      async () => {
        await ok("finance", "commission-paid", {
          id: invoice.id,
          version: invoice.version,
          commissionReference: "actual-transfer-reference",
          paidAt: "2026-12-01",
        });
        assert.equal(
          (
            await api("finance", "commission-paid", {
              id: invoice.id,
              version: invoice.version,
              commissionReference: "duplicate",
              paidAt: "2026-12-01",
            })
          ).status,
          409,
        );
        const s = await ok("finance", "workspace");
        assert.equal(
          s.outbox.filter(
            (e: { entityId: string; topic: string }) =>
              e.entityId === invoice.id && e.topic === "commission.paid",
          ).length,
          1,
        );
      },
    );
    await t.test(
      "marketing content can request revisions and approval from operations",
      async () => {
        content = await ok("marketing", "records", {
          center: "Marketing",
          module: "Content Studio",
          title: `${prefix} creative`,
          description: "Creative acceptance",
          ownerId: marketing.user.id,
          businessId,
          status: "Draft",
          fields: {
            channel: "Instagram",
            copy: "Reviewed caption",
            assetType: "Image",
            reviewStage: "Finished creative",
            hashtags: "#acceptance",
            cta: "Review the checklist",
            leadMagnet: "https://example.com/checklist",
          },
        });
        recordIds.push(content.id);
        const a = await ok("marketing", "approvals", {
          recordId: content.id,
          title: `${prefix} creative review`,
          description: "Review this caption and asset.",
          approverId: ops.user.id,
        });
        approvalIds.push(a.id);
        assert.ok(
          (await ok("operations", "workspace")).records.some(
            (r: { id: string }) => r.id === content.id,
          ),
        );
        assert.equal(
          (
            await api("operations", "records", {
              ...content,
              title: "Unauthorized edit",
            })
          ).status,
          403,
        );
        await ok("operations", "decisions", {
          id: a.id,
          status: "Rejected",
          decisionNote: "Revise the CTA",
        });
        content = (await ok("marketing", "workspace")).records.find(
          (r: { id: string }) => r.id === content.id,
        );
        assert.equal(content.status, "Rejected");
        assert.equal(
          (
            await api("marketing", "content-publication", {
              id: content.id,
              version: content.version,
              publishedUrl: "https://example.com/post",
              publishedAt: "2026-12-01T12:00:00Z",
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "revised creative can be reapproved, scheduled, and recorded as posted",
      async () => {
        content = await ok("marketing", "records", {
          ...content,
          status: "Draft",
          fields: { ...content.fields, cta: "Download the checklist" },
        });
        const a = await ok("marketing", "approvals", {
          recordId: content.id,
          title: `${prefix} final review`,
          description: "CTA revised.",
          approverId: ops.user.id,
        });
        approvalIds.push(a.id);
        await ok("operations", "decisions", {
          id: a.id,
          status: "Approved",
          decisionNote: "Creative approved",
          ctaVerified: true,
        });
        content = (await ok("marketing", "workspace")).records.find(
          (r: { id: string }) => r.id === content.id,
        );
        await ok("marketing", "content-schedule", {
          id: content.id,
          version: content.version,
          scheduledAt: "2026-12-01T12:00:00Z",
          providerReference: "meta-schedule-reference",
        });
        content = (await ok("marketing", "workspace")).records.find(
          (r: { id: string }) => r.id === content.id,
        );
        assert.equal(content.fields.publicationStatus, "Scheduled");
        await ok("marketing", "content-publication", {
          id: content.id,
          version: content.version,
          publishedUrl: "https://example.com/post",
          publishedAt: "2026-12-01T12:00:00Z",
        });
        content = (await ok("marketing", "workspace")).records.find(
          (r: { id: string }) => r.id === content.id,
        );
        assert.equal(content.fields.publicationStatus, "Posted");
      },
    );
    await t.test(
      "attendance is independent of tasks and cannot clock out another user",
      async () => {
        const entry = await ok("member", "attendance", {});
        attendanceIds.push(entry.id);
        assert.equal((await api("member", "attendance", {})).status, 409);
        assert.equal(
          (await api("technology", "attendance", { stop: true, id: entry.id }))
            .status,
          409,
        );
        await ok("member", "attendance", { stop: true, id: entry.id });
        assert.ok(
          (await ok("hr", "workspace")).attendance.some(
            (a: { id: string; endedAt: string }) =>
              a.id === entry.id && a.endedAt,
          ),
        );
      },
    );
    await t.test("only executive grants access to another center", async () => {
      const user = await ok("executive", "users", {
        name: `${prefix} grants tester`,
        email: `revision-access-${Date.now()}@bizcore.local`,
        role: "TEAM_MEMBER",
        center: "Technology",
        centerAccess: ["Marketing"],
        password: "RevisionTestingPassword!2026",
        active: true,
      });
      temporaryUserId = user.id;
      const r = await api("none", "login", {
        email: user.email,
        password: "RevisionTestingPassword!2026",
      });
      cookies.temporary = r.cookie!.split(";")[0];
      assert.ok(
        (await ok("temporary", "workspace")).user.centerAccess.includes(
          "Marketing",
        ),
      );
      assert.equal(
        (await api("hr", "users", { ...user, centerAccess: ["Finance"] }))
          .status,
        403,
      );
    });
    await t.test(
      "HR cannot bypass Finance grants by changing a member home center",
      async () => {
        const target = await db.user.findUniqueOrThrow({
          where: { id: temporaryUserId },
        });
        assert.equal(
          (
            await api("hr", "users", {
              ...target,
              passwordHash: undefined,
              center: "Finance",
              centerAccess: target.centerAccess,
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "weekly report freezes current data and rejects arbitrary non-Monday start dates",
      async () => {
        assert.equal(
          (
            await api("operations", "weekly-reports", {
              weekStart: "2026-12-08",
              summary: "Invalid start",
            })
          ).status,
          400,
        );
        const r = await ok("operations", "weekly-reports", {
          weekStart: "2026-12-07",
          summary: `${prefix} delivery report`,
        });
        reportIds.push(r.id);
        assert.ok(Array.isArray(r.snapshot));
        assert.ok(
          (await ok("executive", "workspace")).weeklyReports.some(
            (r: { id: string }) => r.id === reportIds[0],
          ),
        );
      },
    );
    await t.test(
      "configured invoice webhook authenticates the Finance service identity and deduplicates retries",
      async () => {
        const { taxcoreWebhook } = await import("../lib/integration.ts");
        const previousSecret = process.env.TAXCORE_WEBHOOK_SECRET,
          previousUser = process.env.TAXCORE_INTEGRATION_USER_ID;
        process.env.TAXCORE_WEBHOOK_SECRET =
          "acceptance-only-secret-at-least-32-characters";
        process.env.TAXCORE_INTEGRATION_USER_ID = finance.user.id;
        const payload = {
          type: "invoice.created",
          invoice: {
            businessId,
            externalReference: `${prefix} webhook`,
            clientName: "Acceptance webhook account",
            paymentMethod: "Up front",
            items: [
              {
                label: "Agreed service fee",
                amountCents: 5000,
                allocation: "Company",
              },
            ],
          },
        };
        const req = (secret: string) =>
          new Request("http://127.0.0.1/api/integrations/taxcore", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${secret}`,
            },
            body: JSON.stringify(payload),
          });
        try {
          await assert.rejects(
            () => taxcoreWebhook(req("wrong")),
            (e: unknown) => (e as { status: number }).status === 401,
          );
          const received = (await taxcoreWebhook(
            req(process.env.TAXCORE_WEBHOOK_SECRET),
          )) as Invoice;
          invoiceIds.push(received.id);
          const repeated = (await taxcoreWebhook(
            req(process.env.TAXCORE_WEBHOOK_SECRET),
          )) as Invoice;
          assert.equal(received.id, repeated.id);
          process.env.TAXCORE_INTEGRATION_USER_ID = member.user.id;
          await assert.rejects(
            () => taxcoreWebhook(req(process.env.TAXCORE_WEBHOOK_SECRET!)),
            (e: unknown) => (e as { status: number }).status === 503,
          );
        } finally {
          if (previousSecret === undefined)
            delete process.env.TAXCORE_WEBHOOK_SECRET;
          else process.env.TAXCORE_WEBHOOK_SECRET = previousSecret;
          if (previousUser === undefined)
            delete process.env.TAXCORE_INTEGRATION_USER_ID;
          else process.env.TAXCORE_INTEGRATION_USER_ID = previousUser;
          const { db: integrationDb } = await import("../lib/db.ts");
          await integrationDb.$disconnect();
        }
      },
    );
    await t.test(
      "outbox worker retries local delivery with the same idempotency key and requires receiver success",
      async () => {
        const event = await db.integrationOutbox.findFirstOrThrow({
          where: { entityId: invoice.id, topic: "commission.paid" },
        });
        let calls = 0;
        const keys: string[] = [];
        const server = createServer(async (req, res) => {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          const b = JSON.parse(raw);
          assert.equal(b.type, "commission.paid");
          assert.equal(
            req.headers.authorization,
            "Bearer acceptance-callback-secret",
          );
          keys.push(String(req.headers["idempotency-key"]));
          calls++;
          res.writeHead(calls === 1 ? 500 : 200);
          res.end();
        });
        await new Promise<void>((resolve) =>
          server.listen(0, "127.0.0.1", resolve),
        );
        const address = server.address() as { port: number };
        const run = () =>
          new Promise<number | null>((resolve, reject) => {
            const child = spawn(
              process.execPath,
              [
                "--import",
                "tsx",
                "scripts/sync-integrations.ts",
                `--event=${event.id}`,
              ],
              {
                cwd: process.cwd(),
                env: {
                  ...process.env,
                  INTEGRATION_BUSINESS_ID: businessId,
                  TAXCORE_CALLBACK_URL: `http://127.0.0.1:${address.port}/status`,
                  TAXCORE_CALLBACK_SECRET: "acceptance-callback-secret",
                },
                stdio: "ignore",
              },
            );
            child.on("error", reject);
            child.on("exit", resolve);
          });
        try {
          assert.equal(await run(), 1);
          assert.equal(
            (
              await db.integrationOutbox.findUniqueOrThrow({
                where: { id: event.id },
              })
            ).status,
            "Retry pending",
          );
          assert.equal(await run(), 0);
          const delivered = await db.integrationOutbox.findUniqueOrThrow({
            where: { id: event.id },
          });
          assert.equal(delivered.status, "Delivered");
          assert.ok(delivered.deliveredAt);
          assert.deepEqual(keys, [event.id, event.id]);
        } finally {
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
      },
    );
    await t.test(
      "unconfigured TaxCore webhook fails explicitly instead of pretending to sync",
      async () => {
        assert.equal(
          (
            await api("none", "integrations/taxcore", {
              type: "invoice.created",
              invoice: {},
            })
          ).status,
          503,
        );
      },
    );
  } finally {
    for (const id of attachmentIds)
      await unlink(path.join(process.cwd(), ".local", "uploads", id)).catch(
        () => {},
      );
    await db.serviceCase.deleteMany({ where: { id: { in: caseIds } } });
    await db.workflowTemplate.deleteMany({
      where: { id: { in: templateIds } },
    });
    await db.contact.deleteMany({ where: { id: { in: contactIds } } });
    await db.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    await db.approval.deleteMany({ where: { id: { in: approvalIds } } });
    await db.record.deleteMany({ where: { id: { in: recordIds } } });
    await db.integrationOutbox.deleteMany({
      where: { entityId: { in: [...caseIds, ...invoiceIds] } },
    });
    await db.attendance.deleteMany({ where: { id: { in: attendanceIds } } });
    await db.weeklyReport.deleteMany({ where: { id: { in: reportIds } } });
    await db.audit.deleteMany({
      where: {
        OR: [
          { details: { contains: prefix } },
          {
            entityId: {
              in: [
                ...contactIds,
                ...caseIds,
                ...templateIds,
                ...invoiceIds,
                ...recordIds,
                ...approvalIds,
                ...reportIds,
                temporaryUserId,
              ],
            },
          },
        ],
      },
    });
    await db.notification.deleteMany({
      where: { title: { contains: prefix } },
    });
    if (temporaryUserId)
      await db.user.delete({ where: { id: temporaryUserId } });
    await db.$disconnect();
  }
});
