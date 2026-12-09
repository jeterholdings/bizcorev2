import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../lib/password.ts";
import { unlink } from "node:fs/promises";
import path from "node:path";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
  prefix = `Business isolation ${Date.now()}`,
  cookies: Record<string, string> = {};
const businesses: string[] = [],
  users: string[] = [],
  files: string[] = [];
async function api(
  who: string,
  endpoint: string,
  scope?: string,
  body?: unknown,
) {
  const response = await fetch(`${base}/api/${endpoint}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookies[who] ?? "",
      ...(scope ? { "X-BizCore-Business": scope } : {}),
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
  who: string,
  endpoint: string,
  scope?: string,
  body?: unknown,
) {
  const r = await api(who, endpoint, scope, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
async function signIn(key: string, email: string) {
  const r = await api(key, "login", undefined, {
    email,
    password: process.env.SEED_PASSWORD,
  });
  assert.equal(r.status, 200);
  cookies[key] = r.cookie!.split(";")[0];
}
test("Executive portfolios and per-business memberships enforce isolation across every workflow", async (t) => {
  try {
    await signIn("owner", "executive@bizcore.local");
    const owner = (await ok("owner", "account")).user;
    const second = await db.user.create({
      data: {
        name: `${prefix} second executive`,
        email: `owner-${Date.now()}@example.com`,
        role: "EXECUTIVE",
        center: "Executive",
        passwordHash: hashPassword(process.env.SEED_PASSWORD!),
      },
    });
    users.push(second.id);
    await signIn("other", second.email);
    const a = await ok("owner", "businesses", undefined, {
      name: `${prefix} A`,
      industry: "Internal acceptance",
    });
    businesses.push(a.id);
    const b = await ok("owner", "businesses", undefined, {
      name: `${prefix} B`,
      industry: "Internal acceptance",
    });
    businesses.push(b.id);
    const c = await ok("other", "businesses", undefined, {
      name: `${prefix} C`,
      industry: "Internal acceptance",
    });
    businesses.push(c.id);
    const member = await ok("owner", "users", a.id, {
      name: `${prefix} member A`,
      email: `a-${Date.now()}@example.com`,
      role: "TEAM_MEMBER",
      center: "Operations",
      password: process.env.SEED_PASSWORD,
      active: true,
    });
    users.push(member.id);
    await signIn("a", member.email);
    const colleague = await ok("owner", "users", b.id, {
      name: `${prefix} member B`,
      email: `b-${Date.now()}@example.com`,
      role: "MARKETING_LEAD",
      center: "Marketing",
      password: process.env.SEED_PASSWORD,
      active: true,
    });
    users.push(colleague.id);
    await signIn("b", colleague.email);
    const shared = await ok("owner", "users", a.id, {
      name: `${prefix} shared member`,
      email: `shared-${Date.now()}@example.com`,
      role: "TECHNOLOGY_LEAD",
      center: "Technology",
      password: process.env.SEED_PASSWORD,
      active: true,
    });
    users.push(shared.id);
    await signIn("shared", shared.email);
    const outsider = await ok("other", "users", c.id, {
      name: `${prefix} outsider`,
      email: `c-${Date.now()}@example.com`,
      role: "TEAM_MEMBER",
      center: "Operations",
      password: process.env.SEED_PASSWORD,
      active: true,
    });
    users.push(outsider.id);
    const task = await ok("owner", "tasks", a.id, {
      title: `${prefix} private A task`,
      description: "Workspace A only",
      center: "Operations",
      assigneeId: member.id,
      status: "To do",
      priority: "Normal",
      estimatedHours: 1,
    });
    const record = await ok("owner", "records", a.id, {
      title: `${prefix} private A record`,
      description: "Workspace A record",
      center: "Executive",
      module: "Business Strategy",
      ownerId: owner.id,
      status: "Draft",
      fields: { kind: "Objective" },
    });
    const contact = await ok("owner", "contacts", a.id, {
      name: `${prefix} private A contact`,
      email: "private-a@example.com",
      ownerId: owner.id,
      stage: "Client",
    });
    const template = await ok("owner", "workflow-templates", a.id, {
      title: `${prefix} generic workflow`,
      steps: [{ title: "Deliver proof", requiresEvidence: true }],
    });
    const service = await ok("owner", "service-cases", a.id, {
      title: `${prefix} private case`,
      contactId: contact.id,
      templateId: template.id,
      ownerId: member.id,
    });
    const invoice = await ok("owner", "invoices", a.id, {
      externalReference: `${prefix} invoice`,
      clientName: "Private account A",
      paymentMethod: "Refund",
      items: [
        { label: "Agreed fee", amountCents: 10000, allocation: "Company" },
      ],
    });
    const approval = await ok("a", "approvals", a.id, {
      title: `${prefix} private approval`,
      description: "Workspace A request",
      approverId: owner.id,
    });
    const message = await ok("owner", "messages", a.id, {
      recipientId: member.id,
      subject: `${prefix} private message`,
      body: "Workspace A message",
    });
    await t.test(
      "each executive can open their portfolio but cannot open another executive business",
      async () => {
        assert.ok(
          (await ok("owner", "workspace", a.id)).businesses.some(
            (x: { id: string }) => x.id === b.id,
          ),
        );
        assert.ok(
          !(await ok("owner", "workspace", a.id)).businesses.some(
            (x: { id: string }) => x.id === c.id,
          ),
        );
        assert.equal((await api("owner", "workspace", c.id)).status, 403);
        assert.equal((await api("other", "workspace", a.id)).status, 403);
      },
    );
    await t.test(
      "team members see only granted businesses and their business team",
      async () => {
        const s = await ok("a", "workspace", a.id);
        assert.deepEqual(
          s.businesses.map((x: { id: string }) => x.id),
          [a.id],
        );
        assert.ok(
          !s.users.some((x: { id: string }) =>
            [colleague.id, outsider.id].includes(x.id),
          ),
        );
        assert.ok(s.tasks.some((x: { id: string }) => x.id === task.id));
        assert.equal((await api("a", "workspace", b.id)).status, 403);
      },
    );
    await t.test(
      "overlapping membership can carry a different role and center grant",
      async () => {
        await ok("owner", "memberships", b.id, {
          email: shared.email,
          role: "MARKETING_LEAD",
          center: "Marketing",
          centerAccess: ["Finance"],
          active: true,
        });
        const sa = await ok("shared", "workspace", a.id),
          sb = await ok("shared", "workspace", b.id);
        assert.equal(sa.user.role, "TECHNOLOGY_LEAD");
        assert.equal(sb.user.role, "MARKETING_LEAD");
        assert.ok(!sa.user.centerAccess.includes("Finance"));
        assert.ok(sb.user.centerAccess.includes("Finance"));
        assert.equal(sb.businesses.length, 2);
        assert.ok(!sb.tasks.some((x: { id: string }) => x.id === task.id));
      },
    );
    await t.test(
      "even an owner in business B receives no private data from business A",
      async () => {
        const s = await ok("owner", "workspace", b.id);
        for (const key of [
          "tasks",
          "records",
          "contacts",
          "serviceCases",
          "invoices",
          "approvals",
          "messages",
          "notifications",
          "activity",
          "attendance",
          "weeklyReports",
          "outbox",
        ])
          assert.ok(
            !JSON.stringify(s[key]).includes(prefix + " private"),
            `${key} must not include business A data`,
          );
      },
    );
    await t.test(
      "record IDs cannot bypass the selected business for updates, discussions, or timers",
      async () => {
        for (const [endpoint, body] of [
          ["tasks", { ...task, status: "In progress" }],
          ["comments", { taskId: task.id, body: "Unauthorized" }],
          ["time", { taskId: task.id }],
          ["records", { ...record, title: "Unauthorized" }],
          ["contacts", { ...contact, name: "Unauthorized" }],
          ["reconcile-invoice", { id: invoice.id, version: invoice.version }],
          [
            "decisions",
            {
              id: approval.id,
              status: "Approved",
              decisionNote: "Unauthorized",
            },
          ],
          ["read", { messageId: message.id }],
          [
            "service-progress",
            {
              id: service.id,
              version: service.version,
              stepId: "step-1",
              done: true,
            },
          ],
        ] as [string, unknown][]) {
          assert.equal(
            (await api("owner", endpoint, b.id, body)).status,
            403,
            endpoint,
          );
        }
      },
    );
    await t.test(
      "cross-business assignments, owners, recipients, and reviewers are rejected",
      async () => {
        assert.equal(
          (
            await api("owner", "tasks", a.id, {
              ...task,
              id: undefined,
              assigneeId: colleague.id,
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await api("owner", "messages", a.id, {
              recipientId: colleague.id,
              subject: "Unauthorized",
              body: "No cross business send",
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await api("a", "approvals", a.id, {
              title: "Unauthorized",
              description: "Wrong executive",
              approverId: second.id,
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await api("owner", "contacts", a.id, {
              name: "Unauthorized",
              email: "wrong@example.com",
              ownerId: outsider.id,
              stage: "Lead",
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "a forged business ID in the payload is rejected rather than silently moving data",
      async () => {
        assert.equal(
          (await api("owner", "tasks", a.id, { ...task, businessId: b.id }))
            .status,
          403,
        );
        assert.equal(
          (
            await api("owner", "invoices", a.id, {
              businessId: c.id,
              externalReference: "Unauthorized",
              clientName: "Other",
              paymentMethod: "Refund",
              items: [
                { label: "Fee", amountCents: 100, allocation: "Company" },
              ],
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "invoice references and business names are namespaced, not global",
      async () => {
        const repeat = await ok("owner", "invoices", b.id, {
          externalReference: invoice.externalReference,
          clientName: "Private account B",
          paymentMethod: "Refund",
          items: [
            { label: "Agreed fee", amountCents: 10000, allocation: "Company" },
          ],
        });
        assert.notEqual(repeat.id, invoice.id);
        const sameName = await ok("other", "businesses", undefined, {
          name: a.name,
          industry: "Different owner",
        });
        businesses.push(sameName.id);
        assert.notEqual(sameName.id, a.id);
      },
    );
    await t.test(
      "private evidence requires both case permission and correct business membership",
      async () => {
        const form = new FormData();
        form.set("caseId", service.id);
        form.set("stepId", "step-1");
        form.set(
          "file",
          new Blob(["Business A proof"], { type: "text/plain" }),
          "private-proof.txt",
        );
        const response = await fetch(`${base}/api/files`, {
          method: "POST",
          headers: { Cookie: cookies.a, "X-BizCore-Business": a.id },
          body: form,
        });
        assert.equal(response.status, 200);
        const file = await response.json();
        files.push(file.id);
        assert.equal(
          (
            await fetch(`${base}/api/files/${file.id}`, {
              headers: { Cookie: cookies.owner, "X-BizCore-Business": b.id },
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await fetch(`${base}/api/files/${file.id}`, {
              headers: { Cookie: cookies.b, "X-BizCore-Business": a.id },
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await fetch(`${base}/api/files/${file.id}?businessId=${a.id}`, {
              headers: { Cookie: cookies.a },
            })
          ).status,
          200,
        );
      },
    );
    await t.test(
      "staff cannot grant themselves access, and one executive cannot administer another portfolio",
      async () => {
        assert.equal(
          (
            await api("a", "memberships", a.id, {
              userId: member.id,
              role: "EXECUTIVE",
              center: "Executive",
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await api("owner", "memberships", c.id, {
              userId: member.id,
              role: "TEAM_MEMBER",
              center: "Operations",
            })
          ).status,
          403,
        );
        assert.equal(
          (
            await api("owner", "users", a.id, {
              ...outsider,
              name: "Unauthorized edit",
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "attendance, reports, and notification reads stay in their business",
      async () => {
        const clock = await ok("a", "attendance", a.id, {});
        assert.ok(
          !(await ok("owner", "workspace", b.id)).attendance.some(
            (x: { id: string }) => x.id === clock.id,
          ),
        );
        assert.equal(
          (await api("a", "attendance", b.id, { stop: true, id: clock.id }))
            .status,
          403,
        );
        await ok("a", "attendance", a.id, { stop: true, id: clock.id });
        const report = await ok("owner", "weekly-reports", a.id, {
          weekStart: "2026-12-07",
          summary: `${prefix} weekly snapshot`,
        });
        assert.ok(
          !(await ok("owner", "workspace", b.id)).weeklyReports.some(
            (x: { id: string }) => x.id === report.id,
          ),
        );
        await ok("a", "read", a.id, {});
        assert.ok(
          !(await ok("owner", "workspace", b.id)).notifications.some(
            (x: { title: string }) => x.title.includes("private A"),
          ),
        );
      },
    );
    await t.test(
      "revocation is effective for an existing session and closes active business clocks",
      async () => {
        const clock = await ok("a", "attendance", a.id, {});
        await ok("owner", "memberships", a.id, {
          userId: member.id,
          role: "TEAM_MEMBER",
          center: "Operations",
          active: false,
        });
        assert.equal((await api("a", "workspace", a.id)).status, 403);
        assert.equal((await ok("a", "account")).businesses.length, 0);
        assert.ok(
          (await db.attendance.findUniqueOrThrow({ where: { id: clock.id } }))
            .endedAt,
        );
        const r = await fetch(
          `${base}/api/files/${files[0]}?businessId=${a.id}`,
          { headers: { Cookie: cookies.a } },
        );
        assert.equal(r.status, 403);
      },
    );
    await t.test(
      "revoking one overlapping membership preserves the other business and its role",
      async () => {
        await ok("owner", "memberships", a.id, {
          userId: shared.id,
          role: "TECHNOLOGY_LEAD",
          center: "Technology",
          active: false,
        });
        assert.equal((await api("shared", "workspace", a.id)).status, 403);
        const s = await ok("shared", "workspace", b.id);
        assert.equal(s.user.role, "MARKETING_LEAD");
        assert.deepEqual(
          s.businesses.map((x: { id: string }) => x.id),
          [b.id],
        );
      },
    );
    await t.test(
      "profile access deactivation also stops attendance and task timers in that business",
      async () => {
        await ok("owner", "memberships", a.id, {
          userId: member.id,
          role: "TEAM_MEMBER",
          center: "Operations",
          active: true,
        });
        await signIn("a", member.email);
        const clock = await ok("a", "attendance", a.id, {}),
          timer = await ok("a", "time", a.id, { taskId: task.id });
        await ok("owner", "users", a.id, { ...member, active: false });
        assert.ok(
          (await db.attendance.findUniqueOrThrow({ where: { id: clock.id } }))
            .endedAt,
        );
        assert.ok(
          (await db.timeEntry.findUniqueOrThrow({ where: { id: timer.id } }))
            .endedAt,
        );
      },
    );
  } finally {
    for (const id of files)
      await unlink(path.join(process.cwd(), ".local", "uploads", id)).catch(
        () => {},
      );
    await db.timeEntry.deleteMany({
      where: { task: { businessId: { in: businesses } } },
    });
    await db.serviceCase.deleteMany({
      where: { contact: { businessId: { in: businesses } } },
    });
    await db.workflowTemplate.deleteMany({
      where: { businessId: { in: businesses } },
    });
    await db.contact.deleteMany({ where: { businessId: { in: businesses } } });
    await db.approval.deleteMany({ where: { businessId: { in: businesses } } });
    await db.task.deleteMany({ where: { businessId: { in: businesses } } });
    await db.record.deleteMany({ where: { businessId: { in: businesses } } });
    await db.invoice.deleteMany({ where: { businessId: { in: businesses } } });
    await Promise.all([
      db.message.deleteMany({ where: { businessId: { in: businesses } } }),
      db.notification.deleteMany({ where: { businessId: { in: businesses } } }),
      db.audit.deleteMany({ where: { businessId: { in: businesses } } }),
      db.integrationOutbox.deleteMany({
        where: { businessId: { in: businesses } },
      }),
      db.attendance.deleteMany({ where: { businessId: { in: businesses } } }),
      db.weeklyReport.deleteMany({ where: { businessId: { in: businesses } } }),
    ]);
    await db.business.deleteMany({ where: { id: { in: businesses } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
