import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { moduleFields, modules } from "../lib/config.ts";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const prefix = `Acceptance ${Date.now()}`;
const clients: Record<string, string> = {};
async function api(role: string, path: string, body?: unknown) {
  const r = await fetch(`${base}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Cookie: clients[role] ?? "",
      ...(body ? { Origin: new URL(base).origin } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie"),
  };
}
async function ok(role: string, path: string, body?: unknown) {
  const r = await api(role, path, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
let taskId = "",
  recordId = "",
  approvalId = "",
  tempUserId = "";
test("Connected role workflows and server-side authorization", async (t) => {
  try {
    await t.test("unauthenticated data is rejected", async () => {
      assert.equal((await api("none", "workspace")).status, 401);
    });
    await t.test("demo sign-in only accepts test account IDs", async () => {
      const r = await api("none", "demo-login", {
        account: "executive@bizcore.local",
        email: "executive@bizcore.local",
        password: process.env.SEED_PASSWORD,
      });
      assert.equal(r.status, 404);
      assert.equal(r.cookie, null);
    });
    await t.test("all seven local role accounts can sign in", async () => {
      for (const role of [
        "executive",
        "operations",
        "technology",
        "marketing",
        "hr",
        "member",
        "finance",
      ]) {
        const r = await api(role, "login", {
          email: `${role}@bizcore.local`,
          password: process.env.SEED_PASSWORD,
        });
        assert.equal(r.status, 200);
        assert.ok(r.cookie?.includes("HttpOnly"));
        assert.ok(r.cookie?.includes("SameSite=lax"));
        clients[role] = r.cookie!.split(";")[0];
      }
    });
    const ex = await ok("executive", "workspace"),
      tech = await ok("technology", "workspace"),
      member = await ok("member", "workspace"),
      hr = await ok("hr", "workspace");
    const memberId = member.user.id,
      techId = tech.user.id;
    await t.test("executive assigns task across centers", async () => {
      const r = await ok("executive", "tasks", {
        title: `${prefix} delivery`,
        requiresReview: true,
        description: "Implement acceptance-tested delivery.",
        center: "Technology",
        assigneeId: memberId,
        businessId: ex.businesses[0].id,
        status: "To do",
        priority: "High",
        estimatedHours: 6,
        dueDate: "2026-12-15",
      });
      taskId = r.id;
    });
    let current = (await ok("member", "workspace")).tasks.find(
      (x: { id: string }) => x.id === taskId,
    );
    await t.test(
      "assignment reaches employee and technology lead with notification",
      async () => {
        assert.ok(current);
        assert.ok(
          (await ok("technology", "workspace")).tasks.some(
            (x: { id: string }) => x.id === taskId,
          ),
        );
        assert.ok(
          (await ok("member", "workspace")).notifications.some(
            (x: { taskId: string }) => x.taskId === taskId,
          ),
        );
      },
    );
    await t.test(
      "shared tasks are readable across centers without granting edit access",
      async () => {
        const m = await ok("marketing", "workspace");
        assert.ok(m.tasks.some((x: { id: string }) => x.id === taskId));
        assert.equal(
          (
            await api("marketing", "tasks", {
              ...current,
              status: "In progress",
            })
          ).status,
          403,
        );
      },
    );
    await t.test("employee cannot reassign the task", async () => {
      assert.equal(
        (await api("member", "tasks", { ...current, assigneeId: techId }))
          .status,
        403,
      );
    });
    await t.test(
      "employee can update status and share delivery evidence",
      async () => {
        current = await ok("member", "tasks", {
          ...current,
          status: "In progress",
          evidence: "https://example.com/acceptance-delivery",
        });
      },
    );
    await t.test("stale updates are rejected", async () => {
      assert.equal(
        (
          await api("member", "tasks", {
            ...current,
            version: 1,
            status: "Blocked",
          })
        ).status,
        409,
      );
    });
    await t.test(
      "employee can complete directly without CEO acceptance",
      async () => {
        current = await ok("member", "tasks", { ...current, status: "Done" });
        assert.equal(current.status, "Done");
        assert.equal(current.reviewOutcome, "Completed");
      },
    );
    await t.test("task discussion reaches manager", async () => {
      await ok("member", "comments", {
        taskId,
        body: `${prefix} implementation ready`,
      });
      const s = await ok("executive", "workspace");
      assert.ok(
        s.tasks.find((x: { id: string }) => x.id === taskId).comments.length,
      );
    });
    await t.test("employee tracks actual time", async () => {
      const timer = await ok("member", "time", { taskId });
      assert.equal((await api("member", "time", { taskId })).status, 409);
      const ended = await ok("member", "time", {
        id: timer.id,
        stop: true,
        note: "Acceptance work",
      });
      assert.ok(ended.endedAt);
      assert.ok(ended.minutes >= 1);
    });
    await t.test(
      "review submission reaches executive and delivery can be accepted",
      async () => {
        current = await ok("member", "tasks", {
          ...current,
          status: "In review",
        });
        current = await ok("executive", "tasks", {
          ...current,
          status: "Done",
        });
        assert.equal(current.status, "Done");
      },
    );
    await t.test(
      "HR record is inaccessible to technology and operations",
      async () => {
        const r = await ok("hr", "records", {
          center: "HR",
          module: "Payroll & Compensation",
          title: `${prefix} payroll`,
          description: "Calculation acceptance test",
          ownerId: hr.user.id,
          status: "Draft",
          fields: {
            employeeId: memberId,
            kind: "Payroll calculation",
            period: "2026-12-01",
            rate: 25,
            hours: 40,
          },
        });
        recordId = r.id;
        assert.equal(r.fields.grossPay, 1000);
        assert.ok(
          !(await ok("technology", "workspace")).records.some(
            (x: { id: string }) => x.id === r.id,
          ),
        );
        assert.equal(
          (await api("operations", "records", { ...r, title: "Unauthorized" }))
            .status,
          403,
        );
      },
    );
    await t.test("HR cannot grant executive access", async () => {
      assert.equal(
        (
          await api("hr", "users", {
            name: "Unauthorized",
            email: "unauthorized@bizcore.local",
            role: "EXECUTIVE",
            center: "Executive",
            password: "SomeStrongPassword!",
          })
        ).status,
        403,
      );
    });
    await t.test(
      "record approval reaches executive and locks edits",
      async () => {
        const a = await ok("hr", "approvals", {
          title: `${prefix} approval`,
          description: "Please approve verified payroll calculation.",
          recordId,
          approverId: ex.user.id,
        });
        approvalId = a.id;
        const r = (await ok("hr", "workspace")).records.find(
          (x: { id: string }) => x.id === recordId,
        );
        assert.equal(r.status, "In review");
        assert.equal(
          (await api("hr", "records", { ...r, status: "Draft" })).status,
          409,
        );
      },
    );
    await t.test("requester cannot approve own request", async () => {
      assert.equal(
        (
          await api("hr", "decisions", {
            id: approvalId,
            status: "Approved",
            decisionNote: "Self approval",
          })
        ).status,
        403,
      );
    });
    await t.test(
      "decision updates source record and notifies requester",
      async () => {
        await ok("executive", "decisions", {
          id: approvalId,
          status: "Approved",
          decisionNote: "Calculation reviewed and accepted.",
        });
        const s = await ok("hr", "workspace");
        assert.equal(
          s.records.find((x: { id: string }) => x.id === recordId).status,
          "Approved",
        );
        assert.ok(
          s.notifications.some((x: { title: string }) =>
            x.title.includes("Approved"),
          ),
        );
        assert.equal(
          (
            await api("executive", "decisions", {
              id: approvalId,
              status: "Rejected",
              decisionNote: "Duplicate",
            })
          ).status,
          409,
        );
      },
    );
    await t.test(
      "messages deliver across roles and support read receipts",
      async () => {
        const m = await ok("technology", "messages", {
          recipientId: hr.user.id,
          subject: `${prefix} message`,
          body: "The technology workflow is connected.",
        });
        let inbox = (await ok("hr", "workspace")).messages;
        assert.ok(inbox.some((x: { id: string }) => x.id === m.id));
        await ok("hr", "read", { messageId: m.id });
        inbox = (await ok("technology", "workspace")).messages;
        assert.ok(inbox.find((x: { id: string }) => x.id === m.id).readAt);
        assert.ok(
          !(await ok("marketing", "workspace")).messages.some(
            (x: { id: string }) => x.id === m.id,
          ),
        );
      },
    );
    await t.test(
      "executive can create, update, and disable a user",
      async () => {
        const p = await ok("executive", "users", {
          name: `${prefix} user`,
          email: `acceptance-${Date.now()}@bizcore.local`,
          role: "TEAM_MEMBER",
          center: "Marketing",
          weeklyHours: 30,
          password: "AcceptancePassword!2026",
          active: true,
        });
        tempUserId = p.id;
        assert.ok(!p.passwordHash);
        const login = await api("none", "login", {
          email: p.email,
          password: "AcceptancePassword!2026",
        });
        assert.equal(login.status, 200);
        clients.temporary = login.cookie!.split(";")[0];
        await ok("executive", "users", { ...p, active: false });
        assert.equal((await api("temporary", "workspace")).status, 401);
      },
    );
    await t.test(
      "every center module validates and persists structured fields",
      async () => {
        const accountByCenter: Record<string, string> = {
          Executive: "executive",
          Operations: "operations",
          Technology: "technology",
          Marketing: "marketing",
          HR: "hr",
          Finance: "finance",
        };
        for (const [center, sections] of Object.entries(modules)) {
          const role = accountByCenter[center],
            s = await ok(role, "workspace");
          const recordIdsByModule = new Map<string, string>();
          for (const module of sections) {
            const fields: Record<string, unknown> = {};
            for (const f of moduleFields[module] ?? []) {
              if (
                [
                  "worker",
                  "milestones",
                  "contact",
                  "task-links",
                  "initiative-links",
                  "record-link",
                  "task-link",
                ].includes(f.type ?? "")
              )
                continue;
              if (f.type === "platforms") {
                fields[f.key] = ["Instagram", "Facebook"];
                continue;
              }
              if (f.linkedModule) {
                const linkedId = recordIdsByModule.get(f.linkedModule);
                if (linkedId) fields[f.key] = linkedId;
                continue;
              }
              fields[f.key] =
                f.options?.[0] ??
                (f.type === "user"
                  ? s.user.id
                  : f.type === "number"
                    ? f.key === "rating"
                      ? 4
                      : 10
                    : f.type === "date"
                      ? "2026-12-15"
                      : f.type === "month"
                        ? "2026-12"
                        : f.type === "datetime-local"
                          ? "2026-12-15T12:00"
                          : f.type === "url"
                            ? "https://example.com/evidence"
                            : f.type === "email"
                              ? "candidate@example.com"
                              : "Acceptance verified value");
            }
            const r = await ok(role, "records", {
              center,
              module,
              title: `${prefix} ${module}`,
              description: "Structured center record test",
              ownerId: s.user.id,
              dueDate: "2026-12-31",
              status: "Draft",
              fields,
            });
            recordIdsByModule.set(module, r.id);
            assert.equal(r.module, module);
            assert.ok(r.id);
          }
        }
      },
    );
    await t.test(
      "server validates malformed dates, negative amounts, and incomplete records",
      async () => {
        assert.equal(
          (
            await api("executive", "tasks", {
              ...current,
              dueDate: "not-a-date",
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await api("hr", "records", {
              center: "HR",
              module: "Payroll & Compensation",
              title: "Invalid",
              ownerId: hr.user.id,
              fields: { rate: -10, hours: 1, period: "2026-12-01" },
            })
          ).status,
          400,
        );
        assert.equal(
          (
            await api("technology", "records", {
              center: "Technology",
              module: "Bugs & Incidents",
              title: "Invalid",
              ownerId: techId,
              fields: {},
            })
          ).status,
          400,
        );
      },
    );
    await t.test("cross-origin mutations are rejected", async () => {
      const r = await fetch(`${base}/api/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: clients.executive,
          Origin: "https://untrusted.example",
        },
        body: JSON.stringify({}),
      });
      assert.equal(r.status, 403);
    });
    await t.test(
      "audit records real assignments and decisions without password hashes",
      async () => {
        const s = await ok("executive", "workspace");
        assert.ok(
          s.activity.some((a: { entityId: string }) => a.entityId === taskId),
        );
        assert.ok(
          s.activity.some(
            (a: { entityId: string }) => a.entityId === approvalId,
          ),
        );
        assert.ok(!JSON.stringify(s).includes("passwordHash"));
      },
    );
  } finally {
    const taskIds = (
      await db.task.findMany({
        where: { title: { startsWith: prefix } },
        select: { id: true },
      })
    ).map((t) => t.id);
    const recordIds = (
      await db.record.findMany({
        where: { title: { startsWith: prefix } },
        select: { id: true },
      })
    ).map((r) => r.id);
    await db.timeEntry.deleteMany({ where: { taskId: { in: taskIds } } });
    await db.task.deleteMany({ where: { id: { in: taskIds } } });
    await db.approval.deleteMany({
      where: {
        OR: [
          { title: { startsWith: prefix } },
          { recordId: { in: recordIds } },
        ],
      },
    });
    await db.record.deleteMany({ where: { id: { in: recordIds } } });
    await db.message.deleteMany({ where: { subject: { startsWith: prefix } } });
    await db.notification.deleteMany({
      where: { title: { contains: prefix } },
    });
    await db.audit.deleteMany({
      where: {
        OR: [
          {
            entityId: {
              in: [...taskIds, ...recordIds, approvalId, tempUserId],
            },
          },
          { details: { contains: prefix } },
        ],
      },
    });
    if (tempUserId) await db.user.delete({ where: { id: tempUserId } });
    await db.$disconnect();
  }
});
