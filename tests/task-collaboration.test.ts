import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import {
  defaultStatusOptions,
  submissionStatus,
  validateStatusOptions,
} from "../lib/task-collaboration";
import type { User, Task } from "@prisma/client";

test("Shared tasks, breakdowns, review, notifications, history, and archive respect business permissions", async (t) => {
  const prefix = `task-collaboration-${Date.now()}`;
  const users: User[] = [];
  let businessId = "";
  let otherId = "";
  const call = (u: User, action: string, body: Record<string, unknown>) =>
    withBusiness(u, businessId, (actor) => mutate(actor, action, body));
  const view = (u: User) =>
    withBusiness(u, businessId, (actor) => snapshot(actor));
  const rejects = (promise: Promise<unknown>, code: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === code,
    );
  try {
    for (const [index, center] of [
      "Executive",
      "Technology",
      "Marketing",
      "Operations",
      "Finance",
    ].entries()) {
      users.push(
        await db.user.create({
          data: {
            name: `${prefix} ${index}`,
            email: `${prefix}-${index}@example.test`,
            passwordHash: "test-only",
            center,
            role:
              index === 0
                ? "EXECUTIVE"
                : index === 3
                  ? "OPERATIONS_MANAGER"
                  : "TEAM_MEMBER",
          },
        }),
      );
    }
    const [executive, technology, marketing, manager, outsider] = users;
    await db.user.update({
      where: { id: technology.id },
      data: { managerId: manager.id },
    });
    businessId = (
      await db.business.create({
        data: { name: prefix, industry: "General", ownerId: executive.id },
      })
    ).id;
    otherId = (
      await db.business.create({
        data: {
          name: `${prefix} other`,
          industry: "General",
          ownerId: executive.id,
        },
      })
    ).id;
    for (const user of users.slice(1))
      await db.businessMembership.create({
        data: {
          businessId,
          userId: user.id,
          center: user.center,
          role: user.role,
        },
      });
    let task: Task;
    await t.test(
      "one task appears for every cross-center collaborator and their manager",
      async () => {
        task = (await call(executive, "tasks", {
          title: "Shared launch",
          requiresReview: true,
          description: "Deliver the launch",
          center: "Technology",
          businessId,
          assigneeId: technology.id,
          assigneeIds: [technology.id, marketing.id],
          status: "To do",
        })) as Task;
        for (const user of [technology, marketing, manager])
          assert.ok(
            (await view(user)).tasks.some((item) => item.id === task.id),
          );
        assert.equal(
          (await view(outsider)).tasks.some(
            (item) => item.id === task.id && item.reviewAccessOnly,
          ),
          true,
        );
        await rejects(
          call(outsider, "task-breakdown", {
            id: task.id,
            version: task.version,
            checklist: [],
            milestones: [],
          }),
          403,
        );
        await rejects(
          withBusiness(executive, otherId, (actor) =>
            mutate(actor, "task-archive", {
              id: task.id,
              version: task.version,
              archived: true,
            }),
          ),
          403,
        );
      },
    );
    await t.test(
      "collaborators can save checklists and milestones with optimistic concurrency",
      async () => {
        task = (await call(marketing, "task-breakdown", {
          id: task.id,
          version: task.version,
          checklist: [
            { id: "copy", title: "Draft copy", done: false, dueDate: "" },
          ],
          milestones: [
            {
              id: "release",
              title: "Release",
              done: false,
              dueDate: "2026-12-23",
            },
          ],
        })) as Task;
        await rejects(
          call(marketing, "task-breakdown", {
            id: task.id,
            version: task.version - 1,
            checklist: [],
            milestones: [],
          }),
          409,
        );
        await rejects(
          call(technology, "tasks", { ...task, status: "In review" }),
          409,
        );
        task = (await call(marketing, "task-breakdown", {
          id: task.id,
          version: task.version,
          checklist: [
            { id: "copy", title: "Draft copy", done: true, dueDate: "" },
          ],
          milestones: [
            {
              id: "release",
              title: "Release",
              done: true,
              dueDate: "2026-12-23",
            },
          ],
        })) as Task;
      },
    );
    await t.test(
      "subtasks retain parent linkage and block premature parent completion",
      async () => {
        let sub = (await call(marketing, "tasks", {
          title: "Publish launch",
          description: "Published copy",
          center: "Technology",
          businessId,
          assigneeId: marketing.id,
          parentTaskId: task.id,
        })) as Task;
        assert.equal(sub.parentTaskId, task.id);
        await rejects(
          call(technology, "tasks", { ...task, status: "In review" }),
          409,
        );
        sub = (await call(marketing, "tasks", {
          ...sub,
          status: "In review",
        })) as Task;
        await rejects(
          call(marketing, "task-review", {
            id: sub.id,
            version: sub.version,
            outcome: "Accepted",
          }),
          403,
        );
        await call(executive, "task-review", {
          id: sub.id,
          version: sub.version,
          outcome: "Accepted",
        });
        await rejects(
          call(executive, "task-archive", {
            id: task.id,
            version: task.version,
            archived: true,
          }),
          409,
        );
        sub = await db.task.findUniqueOrThrow({ where: { id: sub.id } });
        await call(executive, "task-archive", {
          id: sub.id,
          version: sub.version,
          archived: true,
        });
        task = await db.task.findUniqueOrThrow({ where: { id: task.id } });
      },
    );
    await t.test(
      "mentions notify accessible people and reject users without task access",
      async () => {
        await call(marketing, "comments", {
          taskId: task.id,
          body: "Ready for review ✅",
          mentionIds: [technology.id, manager.id],
        });
        const state = await view(technology);
        assert.ok(
          state.notifications.some(
            (item) =>
              item.taskId === task.id && item.title.includes("mentioned you"),
          ),
        );
        assert.deepEqual(
          state.tasks
            .find((item) => item.id === task.id)
            ?.comments[0].mentionIds.sort(),
          [technology.id, manager.id].sort(),
        );
        await rejects(
          call(marketing, "comments", {
            taskId: task.id,
            body: "Private",
            mentionIds: [outsider.id],
          }),
          403,
        );
      },
    );
    await t.test(
      "completion and explicit review submission are different choices",
      async () => {
        assert.equal(
          submissionStatus("Done", defaultStatusOptions, marketing, task),
          "Done",
        );
        task = (await call(marketing, "tasks", {
          ...task,
          status: "Done",
        })) as Task;
        assert.equal(task.status, "Done");
        task = (await call(marketing, "tasks", {
          ...task,
          status: "In review",
        })) as Task;
        await rejects(
          call(marketing, "task-review", {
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
            outcome: "Changes requested",
            note: "",
          }),
          400,
        );
        task = (await call(executive, "task-review", {
          id: task.id,
          version: task.version,
          outcome: "Changes requested",
          note: "Please revise the headline",
        })) as Task;
        assert.equal(task.status, "In progress");
        assert.equal(task.reviewOutcome, "Changes requested");
        task = (await call(marketing, "tasks", {
          ...task,
          status: "In review",
        })) as Task;
        task = (await call(executive, "task-review", {
          id: task.id,
          version: task.version,
          outcome: "Accepted",
          note: "Approved",
        })) as Task;
        assert.equal(task.status, "Done");
        assert.equal(task.reviewOutcome, "Accepted");
      },
    );
    await t.test(
      "status labels can be added, renamed in use, and removed safely",
      async () => {
        const options = [
          ...defaultStatusOptions.map((option) =>
            option.state === "Done"
              ? { name: "Completed", state: "Done" }
              : option,
          ),
          { name: "In revision", state: "In progress" },
        ];
        await rejects(
          call(marketing, "task-statuses", { version: 0, options }),
          400,
        );
        await call(marketing, "task-statuses", {
          version: 1,
          options,
          renames: { Done: "Completed" },
        });
        task = await db.task.findUniqueOrThrow({ where: { id: task.id } });
        assert.equal(task.statusLabel, "Completed");
        assert.equal(task.status, "Done");
        await rejects(
          call(executive, "task-statuses", {
            version: 2,
            options: options.filter((option) => option.name !== "Completed"),
          }),
          400,
        );
        await call(executive, "task-statuses", {
          version: 2,
          options: options.filter((option) => option.name !== "In revision"),
        });
        assert.throws(
          () => validateStatusOptions([{ name: "Done", state: "In progress" }]),
          /Keep a status|standard status/,
        );
      },
    );
    await t.test(
      "archiving removes work from dashboards and retains history and comments for restoration",
      async () => {
        const state = await view(marketing);
        const history =
          state.tasks.find((item) => item.id === task.id)?.history ?? [];
        assert.ok(
          history.some(
            (entry) =>
              entry.action === "Task breakdown updated" &&
              entry.details.includes("Draft copy"),
          ),
        );
        assert.ok(
          history.some(
            (entry) => entry.action === "Delivery changes requested",
          ),
        );
        await rejects(
          call(marketing, "task-archive", {
            id: task.id,
            version: task.version,
            archived: true,
          }),
          403,
        );
        task = (await call(executive, "task-archive", {
          id: task.id,
          version: task.version,
          archived: true,
        })) as Task;
        const archived = await view(marketing);
        assert.equal(
          archived.tasks.some((item) => item.id === task.id),
          false,
        );
        assert.ok(
          archived.archivedTasks.find((item) => item.id === task.id)?.comments
            .length,
        );
        await rejects(
          call(marketing, "comments", {
            taskId: task.id,
            body: "After archive",
          }),
          409,
        );
        task = (await call(executive, "task-archive", {
          id: task.id,
          version: task.version,
          archived: false,
        })) as Task;
        assert.ok(
          (await view(marketing)).tasks.some((item) => item.id === task.id),
        );
      },
    );
  } finally {
    const ids = users.map((user) => user.id);
    const tasks = await db.task.findMany({
      where: { businessId: { in: [businessId, otherId].filter(Boolean) } },
      select: { id: true },
    });
    const taskIds = tasks.map((task) => task.id);
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.audit.deleteMany({ where: { actorId: { in: ids } } });
    await db.comment.deleteMany({ where: { taskId: { in: taskIds } } });
    await db.task.deleteMany({
      where: { id: { in: taskIds }, parentTaskId: { not: null } },
    });
    await db.task.deleteMany({ where: { id: { in: taskIds } } });
    await db.businessMembership.deleteMany({ where: { userId: { in: ids } } });
    await db.business.deleteMany({
      where: { id: { in: [businessId, otherId].filter(Boolean) } },
    });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
