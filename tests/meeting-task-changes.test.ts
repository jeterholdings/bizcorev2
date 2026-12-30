import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import {
  materializeRecurringTasks,
  nextOccurrence,
} from "../lib/task-recurrence";
import { popupTask } from "../lib/task-popup-service";
import { initialWorkspaceConfig } from "../lib/workspace-capabilities";
import type { Task, User } from "@prisma/client";

test("monthly recurrence keeps a month-end anchor, and defaults do not disable capabilities", () => {
  const feb = nextOccurrence(new Date("2027-01-31"), "Monthly");
  assert.equal(feb.toISOString().slice(0, 10), "2027-02-28");
  assert.equal(
    nextOccurrence(feb, "Monthly", 31).toISOString().slice(0, 10),
    "2027-03-31",
  );
  assert.deepEqual(
    initialWorkspaceConfig({ teamSize: "Solo", operatingModel: "Online" })
      .disabled,
    [],
  );
});

test("recurrence, shared history and owner-approved restrictions persist without cross-business access", async () => {
  const prefix = `meeting-${Date.now()}`;
  const users: User[] = [];
  let businessId = "";
  const call = (u: User, action: string, body: Record<string, unknown>) =>
    withBusiness(u, businessId, (actor) => mutate(actor, action, body));
  const reject = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === status,
    );
  try {
    for (let i = 0; i < 4; i++)
      users.push(
        await db.user.create({
          data: {
            name: `${prefix}-${i}`,
            email: `${prefix}-${i}@test.example`,
            passwordHash: "test-only",
            role: i === 0 ? "EXECUTIVE" : "TEAM_MEMBER",
            center: i === 0 ? "Executive" : "Marketing",
          },
        }),
      );
    const [owner, worker, joiner, outsider] = users;
    businessId = (
      await db.business.create({
        data: { name: prefix, industry: "General", ownerId: owner.id },
      })
    ).id;
    await db.businessMembership.create({
      data: {
        businessId,
        userId: worker.id,
        role: worker.role,
        center: worker.center,
      },
    });
    let task = (await call(owner, "tasks", {
      title: "Monday content",
      center: "Marketing",
      assigneeId: worker.id,
      status: "To do",
      startDate: "2027-01-04",
      dueDate: "2027-01-05",
      recurrence: "Weekly",
    })) as Task;
    await reject(
      call(owner, "tasks", {
        title: "Missing schedule",
        center: "Marketing",
        assigneeId: worker.id,
        recurrence: "Weekly",
      }),
      400,
    );
    await reject(
      call(worker, "tasks", {
        id: task.id,
        version: task.version,
        patch: { recurrence: "Daily" },
      }),
      403,
    );
    await reject(
      call(worker, "tasks", {
        id: task.id,
        version: task.version,
        patch: { startDate: "2027-01-03" },
      }),
      403,
    );
    const content = await db.record.create({
      data: {
        businessId,
        center: "Marketing",
        module: "Content Studio",
        title: "Older content",
        ownerId: worker.id,
        creatorId: owner.id,
      },
    });
    await db.businessMembership.create({
      data: {
        businessId,
        userId: joiner.id,
        role: joiner.role,
        center: joiner.center,
      },
    });
    const shared = await withBusiness(joiner, businessId, (actor) =>
      snapshot(actor),
    );
    assert.ok(
      shared.tasks.some((item) => item.id === task.id && item.reviewAccessOnly),
    );
    assert.ok(shared.records.some((item) => item.id === content.id));
    await withBusiness(joiner, businessId, (actor) =>
      popupTask(actor, task.id),
    );
    await reject(
      call(joiner, "tasks", {
        id: task.id,
        version: task.version,
        patch: { title: "Not an editor" },
      }),
      403,
    );
    await reject(
      withBusiness(outsider, businessId, (actor) => snapshot(actor)),
      403,
    );
    task = (await call(worker, "tasks", {
      id: task.id,
      version: task.version,
      patch: { status: "Done" },
    })) as Task;
    await Promise.all([
      materializeRecurringTasks(businessId),
      materializeRecurringTasks(businessId),
    ]);
    let next = await db.task.findUniqueOrThrow({
      where: { recurrenceSourceId: task.id },
    });
    assert.equal(
      await db.task.count({ where: { recurrenceSourceId: task.id } }),
      1,
    );
    assert.equal(next.status, "To do");
    assert.equal(next.startDate?.toISOString().slice(0, 10), "2027-01-11");
    assert.equal(next.dueDate?.toISOString().slice(0, 10), "2027-01-12");
    assert.equal(
      (await db.task.findUniqueOrThrow({ where: { id: task.id } })).status,
      "Done",
    );
    await reject(
      call(worker, "task-summary", {
        id: next.id,
        version: next.version,
        patch: {
          dependencyIds: [task.id],
          dependencyReason: "Wait for delivery",
        },
      }),
      403,
    );
    await reject(
      call(owner, "task-summary", {
        id: next.id,
        version: next.version,
        patch: { dependencyIds: [task.id] },
      }),
      400,
    );
    next = (await call(owner, "task-summary", {
      id: next.id,
      version: next.version,
      patch: {
        dependencyIds: [task.id],
        dependencyReason: "Prior delivery required",
      },
    })) as Task;
    assert.deepEqual(next.dependencyIds, [task.id]);
    const restriction = {
      permissions: { [joiner.id]: { Marketing: { view: false } } },
    };
    await reject(
      call(owner, "workspace-policy", { version: 1, config: restriction }),
      400,
    );
    await reject(
      call(worker, "workspace-policy", {
        version: 1,
        config: restriction,
        reason: "Not owner",
      }),
      403,
    );
    await call(owner, "workspace-policy", {
      version: 1,
      config: restriction,
      reason: "Owner-approved temporary review",
    });
    const restricted = await withBusiness(joiner, businessId, (actor) =>
      snapshot(actor),
    );
    assert.ok(!restricted.tasks.some((item) => item.id === task.id));
    await call(owner, "workspace-policy", {
      version: 2,
      config: { permissions: {} },
    });
    assert.ok(
      (
        await withBusiness(joiner, businessId, (actor) => snapshot(actor))
      ).tasks.some((item) => item.id === task.id),
    );
    next = (await call(owner, "task-summary", {
      id: next.id,
      version: next.version,
      patch: { recurrence: "None" },
    })) as Task;
    await call(worker, "tasks", {
      id: next.id,
      version: next.version,
      patch: { status: "Done" },
    });
    await materializeRecurringTasks(businessId);
    assert.equal(
      await db.task.count({ where: { recurrenceSourceId: next.id } }),
      0,
    );
  } finally {
    if (businessId) {
      await db.notification.deleteMany({ where: { businessId } });
      await db.audit.deleteMany({ where: { businessId } });
      await db.task.deleteMany({ where: { businessId } });
      await db.record.deleteMany({ where: { businessId } });
      await db.businessMembership.deleteMany({ where: { businessId } });
      await db.business.delete({ where: { id: businessId } });
    }
    await db.user.deleteMany({
      where: { id: { in: users.map((user) => user.id) } },
    });
    await db.$disconnect();
  }
});
