import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import type { Task, User } from "@prisma/client";
import {
  submissionStatus,
  defaultStatusOptions,
} from "../lib/task-collaboration";

test("Assignees complete tasks directly; explicit submission allows CEO completion", async (t) => {
  const prefix = `completion-${Date.now()}`;
  const users: User[] = [];
  const businesses: string[] = [];
  const call = (
    user: User,
    action: string,
    body: Record<string, unknown>,
    business = businesses[0],
  ) => withBusiness(user, business, (actor) => mutate(actor, action, body));
  const rejects = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === status,
    );
  try {
    for (const [i, role, center] of [
      [0, "EXECUTIVE", "Executive"],
      [1, "TECHNOLOGY_LEAD", "Technology"],
      [2, "TEAM_MEMBER", "Technology"],
      [3, "TEAM_MEMBER", "Technology"],
      [4, "EXECUTIVE", "Executive"],
    ] as const) {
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
    }
    const [owner, manager, member, peer, executive] = users;
    for (const name of [prefix, `${prefix}-foreign`])
      businesses.push(
        (
          await db.business.create({
            data: { name, industry: "General", ownerId: owner.id },
          })
        ).id,
      );
    for (const user of [manager, member, peer, executive])
      await db.businessMembership.create({
        data: {
          businessId: businesses[0],
          userId: user.id,
          role: user.role,
          center: user.center,
        },
      });
    const create = (requiresReview = false) =>
      call(manager, "tasks", {
        title: `${prefix} task`,
        center: "Technology",
        businessId: businesses[0],
        assigneeId: member.id,
        status: "To do",
        requiresReview,
      }) as Promise<Task>;
    await t.test(
      "ordinary task completes with empty description and evidence through normal and bulk updates",
      async () => {
        let task = await create();
        assert.equal(task.requiresReview, false);
        assert.equal(
          submissionStatus("Done", defaultStatusOptions, member, task),
          "Done",
        );
        await rejects(call(peer, "tasks", { ...task, status: "Done" }), 403);
        task = (await call(member, "tasks", {
          ...task,
          status: "Done",
          evidence: "",
          description: "",
        })) as Task;
        assert.equal(task.status, "Done");
        assert.equal(task.reviewOutcome, "Completed");
        assert.equal(task.evidence, "");
        const bulk = await create();
        await call(member, "tasks-bulk", {
          tasks: [{ id: bulk.id, version: bulk.version }],
          patch: { status: "Done" },
        });
        assert.equal(
          (await db.task.findUniqueOrThrow({ where: { id: bulk.id } })).status,
          "Done",
        );
      },
    );
    await t.test(
      "completion is independent of legacy review flags; explicit submission notifies the CEO",
      async () => {
        let task = await create(true);
        assert.equal(task.reviewerId, owner.id);
        await rejects(
          call(member, "task-properties", {
            id: task.id,
            version: task.version,
            requiresReview: false,
          }),
          403,
        );
        await rejects(
          call(member, "tasks", {
            ...task,
            status: "Done",
            requiresReview: false,
          }),
          403,
        );
        task = (await call(member, "tasks", {
          ...task,
          status: "Done",
          evidence: "",
          description: "",
        })) as Task;
        assert.equal(task.status, "Done");
        assert.equal(task.reviewOutcome, "Completed");
        assert.equal(
          await db.notification.count({
            where: { userId: owner.id, taskId: task.id },
          }),
          0,
        );
        task = await create(true);
        task = (await call(member, "tasks", {
          ...task,
          status: "In review",
          evidence: "",
          description: "",
        })) as Task;
        assert.equal(task.status, "In review");
        assert.equal(task.reviewOutcome, "Awaiting review");
        assert.equal(task.evidence, "");
        assert.ok(
          await db.notification.findFirst({
            where: { userId: owner.id, taskId: task.id },
          }),
        );
        await rejects(
          call(manager, "task-review", {
            id: task.id,
            version: task.version,
            outcome: "Accepted",
          }),
          403,
        );
        await rejects(
          call(executive, "task-review", {
            id: task.id,
            version: task.version,
            outcome: "Accepted",
          }),
          403,
        );
        await rejects(
          call(member, "task-review", {
            id: task.id,
            version: task.version,
            outcome: "Accepted",
          }),
          403,
        );
        await rejects(
          call(manager, "task-properties", {
            id: task.id,
            version: task.version,
            requiresReview: false,
          }),
          403,
        );
        task = (await call(owner, "task-review", {
          id: task.id,
          version: task.version,
          outcome: "Changes requested",
          note: "Please revise",
        })) as Task;
        assert.equal(task.status, "In progress");
        assert.equal(task.requiresReview, true);
        task = (await call(member, "tasks", {
          ...task,
          status: "In review",
        })) as Task;
        assert.equal(task.status, "In review");
        task = (await call(owner, "task-review", {
          id: task.id,
          version: task.version,
          outcome: "Accepted",
        })) as Task;
        assert.equal(task.status, "Done");
        assert.equal(task.reviewOutcome, "Accepted");
      },
    );
    await t.test(
      "explicit review submission and bulk completion remain independent",
      async () => {
        let voluntary = await create();
        voluntary = (await call(member, "tasks", {
          ...voluntary,
          status: "In review",
        })) as Task;
        assert.equal(voluntary.requiresReview, true);
        assert.equal(voluntary.reviewerId, owner.id);
        voluntary = (await call(member, "tasks", {
          ...voluntary,
          status: "Done",
        })) as Task;
        assert.equal(voluntary.status, "Done");
        assert.equal(voluntary.reviewOutcome, "Completed");
        const directBulk = await create(true);
        await call(member, "tasks-bulk", {
          tasks: [{ id: directBulk.id, version: directBulk.version }],
          patch: { status: "Done" },
        });
        assert.equal(
          (await db.task.findUniqueOrThrow({ where: { id: directBulk.id } }))
            .status,
          "Done",
        );

        const bulk = await create(true);
        await call(member, "tasks-bulk", {
          tasks: [{ id: bulk.id, version: bulk.version }],
          patch: { status: "In review" },
        });
        const result = await db.task.findUniqueOrThrow({
          where: { id: bulk.id },
        });
        assert.equal(result.status, "In review");
        assert.equal(result.reviewerId, owner.id);
        assert.ok(
          await db.notification.findFirst({
            where: { userId: owner.id, taskId: bulk.id },
          }),
        );
        const task = await create();
        await call(manager, "task-properties", {
          id: task.id,
          version: task.version,
          requiresReview: true,
        });
        assert.equal(
          (await db.task.findUniqueOrThrow({ where: { id: task.id } }))
            .requiresReview,
          true,
        );
        await rejects(
          call(member, "tasks", {
            ...task,
            version: task.version + 1,
            requiresReview: false,
            status: "Done",
          }),
          403,
        );
        await rejects(
          call(
            owner,
            "tasks-bulk",
            {
              tasks: [{ id: bulk.id, version: result.version }],
              patch: { status: "In review" },
            },
            businesses[1],
          ),
          403,
        );
        assert.ok(
          (await withBusiness(owner, businesses[0], snapshot)).tasks.some(
            (item) => item.id === bulk.id && item.status === "In review",
          ),
        );
      },
    );
    await t.test(
      "completion still checks supporting work and optimistic versions",
      async () => {
        let task = await create();
        await call(member, "task-breakdown", {
          id: task.id,
          version: task.version,
          checklist: [
            { id: "check", title: "Finish work", done: false, dueDate: "" },
          ],
          milestones: [],
        });
        task = await db.task.findUniqueOrThrow({ where: { id: task.id } });
        await rejects(call(member, "tasks", { ...task, status: "Done" }), 409);
        await rejects(
          call(member, "tasks-bulk", {
            tasks: [{ id: task.id, version: task.version }],
            patch: { status: "Done" },
          }),
          409,
        );
        const fresh = await create();
        await call(member, "tasks", { ...fresh, status: "Done" });
        await rejects(call(member, "tasks", { ...fresh, status: "Done" }), 409);
      },
    );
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
