import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import {
  defaultStatusOptions,
  validateStatusOptions,
  taskStatusLimit,
  canManageTaskStatuses,
  type StatusOption,
} from "../lib/task-collaboration";
import { matchesRules } from "../lib/task-customization";
import type { User, Task } from "@prisma/client";

test("Custom statuses extend the defaults, validate colors and names, and retain lifecycle categories", () => {
  const many = [
    ...defaultStatusOptions,
    ...Array.from(
      { length: taskStatusLimit - defaultStatusOptions.length },
      (_, i) => ({
        name: `Custom ${i}`,
        state: "In progress",
        color: "#123abc",
      }),
    ),
  ];
  assert.equal(validateStatusOptions(many).length, 100);
  assert.equal(
    matchesRules(
      { status: "Waiting, client" },
      {
        match: "all",
        rules: [
          {
            id: "r",
            field: "status",
            operator: "is",
            value: "Waiting, client",
          },
        ],
      },
    ),
    true,
  );
  assert.throws(
    () =>
      validateStatusOptions([
        ...many,
        { name: "Overflow", state: "In progress" },
      ]),
    /1–100/,
  );
  assert.throws(
    () =>
      validateStatusOptions([
        ...defaultStatusOptions,
        { name: " to DO ", state: "In progress" },
      ]),
    /unique/,
  );
  assert.throws(
    () =>
      validateStatusOptions([
        ...defaultStatusOptions,
        { name: "Testing", state: "In progress", color: "red" },
      ]),
    /color/,
  );
  assert.throws(
    () =>
      validateStatusOptions(
        defaultStatusOptions.filter((option) => option.state !== "Done"),
      ),
    /completion/,
  );
  assert.equal(
    canManageTaskStatuses({
      id: "ops",
      role: "OPERATIONS_MANAGER",
      center: "Operations",
    }),
    true,
  );
  assert.equal(
    canManageTaskStatuses({
      id: "ops",
      role: "OPERATIONS_MANAGER",
      center: "Operations",
      centerPermissions: { Operations: { administer: false } },
    }),
    true,
  );
  assert.equal(
    canManageTaskStatuses({
      id: "member",
      role: "TEAM_MEMBER",
      center: "Technology",
    }),
    true,
  );
  assert.equal(
    canManageTaskStatuses({
      id: "inactive",
      role: "TEAM_MEMBER",
      center: "Technology",
      active: false,
    }),
    false,
  );
});
test("Shared custom statuses persist, apply to member tasks, and safely rename archived work", async () => {
  const prefix = `statuses-${Date.now()}`,
    users: User[] = [],
    businesses: string[] = [];
  try {
    for (const [i, role, center] of [
      [0, "EXECUTIVE", "Executive"],
      [1, "OPERATIONS_MANAGER", "Operations"],
      [2, "TEAM_MEMBER", "Technology"],
    ] as const)
      users.push(
        await db.user.create({
          data: {
            name: `${prefix}-${i}`,
            email: `${prefix}-${i}@example.test`,
            passwordHash: "fixture",
            title: "Team",
            role,
            center,
          },
        }),
      );
    const [owner, ops, member] = users;
    for (const name of [prefix, `${prefix}-foreign`])
      businesses.push(
        (
          await db.business.create({
            data: { name, ownerId: owner.id, industry: "General" },
          })
        ).id,
      );
    for (const user of [ops, member])
      await db.businessMembership.create({
        data: {
          businessId: businesses[0],
          userId: user.id,
          role: user.role,
          center: user.center,
        },
      });
    const call = (
      user: User,
      action: string,
      body: Record<string, unknown>,
      business = businesses[0],
    ) => withBusiness(user, business, (actor) => mutate(actor, action, body));
    const reject = (promise: Promise<unknown>, status: number) =>
      assert.rejects(
        promise,
        (error: { status?: number }) => error.status === status,
      );
    let options: StatusOption[] = [
      ...defaultStatusOptions,
      { name: "Testing", state: "In progress", color: "#123abc" },
      { name: "Waiting on client", state: "Blocked", color: "#abcdef" },
      { name: "Released", state: "Done", color: "#087e72" },
    ];
    await call(member, "task-statuses", { version: 1, options });
    await reject(call(owner, "task-statuses", { version: 1, options }), 409);
    await reject(
      call(member, "task-statuses", { version: 1, options }, businesses[1]),
      403,
    );
    options = [
      options[6],
      ...options.filter((option) => option.name !== "Testing"),
    ];
    await call(ops, "task-statuses", { version: 2, options });
    const stored = await db.business.findUniqueOrThrow({
      where: { id: businesses[0] },
    });
    assert.equal(
      (stored.taskStatusOptions as StatusOption[])[0].name,
      "Testing",
    );
    assert.equal(
      (stored.taskStatusOptions as StatusOption[])[0].color,
      "#123abc",
    );
    let task = (await call(owner, "tasks", {
      title: "Test release",
      center: "Technology",
      businessId: businesses[0],
      assigneeId: member.id,
      status: "Testing",
    })) as Task;
    assert.equal(task.status, "In progress");
    assert.equal(task.statusLabel, "Testing");
    task = (await call(member, "tasks", {
      ...task,
      status: "Waiting on client",
    })) as Task;
    assert.equal(task.status, "Blocked");
    task = (await call(member, "tasks", {
      ...task,
      status: "Released",
      evidence: "",
    })) as Task;
    assert.equal(task.status, "Done");
    assert.equal(task.reviewOutcome, "Completed");
    let archived = (await call(owner, "tasks", {
      title: "Archived QA",
      center: "Technology",
      businessId: businesses[0],
      assigneeId: member.id,
      status: "Testing",
    })) as Task;
    await call(owner, "task-archive", {
      id: archived.id,
      version: archived.version,
      archived: true,
    });
    options = options.map((option) =>
      option.name === "Testing" ? { ...option, name: "Quality check" } : option,
    );
    const previous = await db.task.findUniqueOrThrow({
      where: { id: archived.id },
    });
    const renamed = await call(ops, "task-statuses", {
      editingTaskId: archived.id,
      version: 3,
      options,
      renames: { Testing: "Quality check" },
    });
    archived = await db.task.findUniqueOrThrow({ where: { id: archived.id } });
    assert.deepEqual((renamed as { editedTask: unknown }).editedTask, {
      id: archived.id,
      previousVersion: previous.version,
      version: previous.version + 1,
      statusLabel: "Quality check",
    });
    assert.equal(archived.archived, true);
    assert.equal(archived.statusLabel, "Quality check");
    await reject(
      call(owner, "task-statuses", {
        version: 4,
        options: options.filter((option) => option.name !== "Quality check"),
      }),
      409,
    );
    await reject(
      call(member, "task-statuses", {
        version: 4,
        options: options.filter((option) => option.name !== "Quality check"),
      }),
      409,
    );
    await reject(call(owner, "task-statuses", { version: 3, options }), 409);
    assert.equal(
      (await db.business.findUniqueOrThrow({ where: { id: businesses[1] } }))
        .taskStatusVersion,
      1,
    );
    options = [
      ...options.filter(
        (option) =>
          option.name !== "Waiting on client" &&
          option.name !== "Quality check",
      ),
      { name: "Waiting for feedback", state: "Blocked", color: "#fedcba" },
      { name: "Quality check", state: "In progress", color: "#ff0000" },
    ];
    await call(member, "task-statuses", {
      version: 4,
      options,
      renames: { "Waiting on client": "Waiting for feedback" },
    });
    const changed = await db.business.findUniqueOrThrow({
      where: { id: businesses[0] },
    });
    assert.equal(changed.taskStatusVersion, 5);
    assert.equal(
      (changed.taskStatusOptions as StatusOption[]).at(-1)?.color,
      "#ff0000",
    );
    options = options.filter(
      (option) => option.name !== "Waiting for feedback",
    );
    await call(member, "task-statuses", { version: 5, options });
    await db.business.update({
      where: { id: businesses[0] },
      data: {
        workspaceConfig: {
          permissions: { [ops.id]: { Operations: { administer: false } } },
        },
      },
    });
    await call(ops, "task-statuses", { version: 6, options });
    await db.businessMembership.update({
      where: {
        businessId_userId: { businessId: businesses[0], userId: member.id },
      },
      data: { active: false },
    });
    await reject(call(member, "task-statuses", { version: 7, options }), 403);
  } finally {
    await db.notification.deleteMany({
      where: { businessId: { in: businesses } },
    });
    await db.audit.deleteMany({ where: { businessId: { in: businesses } } });
    await db.task.deleteMany({ where: { businessId: { in: businesses } } });
    await db.business.deleteMany({ where: { id: { in: businesses } } });
    await db.user.deleteMany({
      where: { id: { in: users.map((user) => user.id) } },
    });
    await db.$disconnect();
  }
});
