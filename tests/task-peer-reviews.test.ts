import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import type { User, Task, TaskReviewRequest } from "@prisma/client";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import { downloadTaskFile } from "../lib/task-files";

test("Atomic task updates and teammate reviews stay scoped, preserve task status, and never route to the CEO", async () => {
  const prefix = `peer-review-${Date.now()}`,
    users: User[] = [];
  let business = "",
    otherBusiness = "";
  const call = (user: User, action: string, body: Record<string, unknown>) =>
    withBusiness(user, business, (actor) => mutate(actor, action, body));
  const view = (user: User) => withBusiness(user, business, snapshot);
  const reject = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === status,
    );
  try {
    for (const [i, [role, center]] of [
      ["EXECUTIVE", "Executive"],
      ["TEAM_MEMBER", "Technology"],
      ["TEAM_MEMBER", "Marketing"],
      ["EXECUTIVE", "Executive"],
    ].entries())
      users.push(
        await db.user.create({
          data: {
            name: `${prefix}-${i}`,
            email: `${prefix}-${i}@example.test`,
            passwordHash: "test-only",
            role,
            center,
          },
        }),
      );
    const [ceo, requester, reviewer, outsider] = users;
    business = (
      await db.business.create({
        data: { name: prefix, industry: "General", ownerId: ceo.id },
      })
    ).id;
    otherBusiness = (
      await db.business.create({
        data: {
          name: `${prefix}-outside`,
          industry: "General",
          ownerId: outsider.id,
        },
      })
    ).id;
    for (const user of [requester, reviewer])
      await db.businessMembership.create({
        data: {
          businessId: business,
          userId: user.id,
          role: user.role,
          center: user.center,
        },
      });
    let task = (await call(ceo, "tasks", {
      title: "Review the onboarding",
      center: "Technology",
      businessId: business,
      assigneeId: requester.id,
      status: "In progress",
      priority: "Normal",
      description: "Initial notes",
    })) as Task;
    const oldVersion = task.version;
    task = (await call(ceo, "task-summary", {
      id: task.id,
      version: task.version,
      patch: {
        title: "Review the updated onboarding",
        description: "New notes",
        priority: "High",
        startDate: "2027-01-01",
        dueDate: "2027-01-09",
        tags: ["Launch"],
        checklist: [
          { id: "one", title: "Check login", done: false, dueDate: "" },
        ],
      },
    })) as Task;
    assert.equal(task.version, oldVersion + 1);
    assert.equal(task.title, "Review the updated onboarding");
    assert.equal(task.priority, "High");
    await reject(
      call(ceo, "task-summary", {
        id: task.id,
        version: oldVersion,
        patch: { title: "Stale" },
      }),
      409,
    );
    await reject(
      call(ceo, "task-summary", {
        id: task.id,
        version: task.version,
        patch: {
          title: "Must not persist",
          startDate: "2027-03-01",
          dueDate: "2027-01-09",
        },
      }),
      400,
    );
    assert.equal(
      (await db.task.findUniqueOrThrow({ where: { id: task.id } })).title,
      task.title,
    );
    await reject(
      call(requester, "task-summary", {
        id: task.id,
        version: task.version,
        patch: { title: "Unauthorized planning edit" },
      }),
      403,
    );
    await reject(
      call(ceo, "task-summary", {
        id: task.id,
        version: task.version,
        patch: { status: "Done" },
      }),
      400,
    );
    await reject(
      call(ceo, "task-summary", {
        id: task.id,
        version: task.version,
        patch: { dependencyIds: [task.id], title: "Also must not persist" },
      }),
      400,
    );
    assert.equal(
      (await db.task.findUniqueOrThrow({ where: { id: task.id } })).version,
      task.version,
    );
    assert.ok(
      (await view(reviewer)).tasks.some(
        (row) => row.id === task.id && row.reviewAccessOnly,
      ),
    );
    await db.notification.deleteMany({ where: { businessId: business } });
    const request = (await call(requester, "task-review-request", {
      taskId: task.id,
      reviewerId: reviewer.id,
      instructions:
        "Open the preview, sign in as a new customer, and check the welcome flow.",
      links: ["https://preview.example.test/onboarding"],
      dueDate: "2027-01-07",
    })) as TaskReviewRequest;
    assert.equal(request.status, "Pending");
    const notifications = await db.notification.findMany({
      where: { businessId: business },
    });
    assert.deepEqual(
      notifications.map((notice) => notice.userId),
      [reviewer.id],
    );
    const current = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    assert.equal(current.status, "In progress");
    assert.equal(current.requiresReview, false);
    assert.equal(current.reviewerId, null);
    assert.equal(current.version, task.version);
    const reviewerTask = (await view(reviewer)).tasks.find(
      (row) => row.id === task.id,
    )!;
    assert.ok(reviewerTask);
    assert.equal(reviewerTask.reviewAccessOnly, true);
    assert.equal(reviewerTask.reviewRequests[0].id, request.id);
    const attachment = await db.taskAttachment.create({
      data: {
        taskId: task.id,
        name: "notes.txt",
        mime: "text/plain",
        size: 4,
        uploadedBy: requester.id,
        bytes: Buffer.from("test"),
      },
    });
    const file = await withBusiness(reviewer, business, (actor) =>
      downloadTaskFile(attachment.id, actor),
    );
    assert.equal(await file.text(), "test");
    await reject(
      call(reviewer, "task-summary", {
        id: task.id,
        version: task.version,
        patch: { tags: ["Tampered"] },
      }),
      403,
    );
    await reject(
      call(requester, "task-review-request", {
        taskId: task.id,
        reviewerId: ceo.id,
        instructions: "Check it",
        links: ["https://example.test"],
      }),
      403,
    );
    await reject(
      call(requester, "task-review-request", {
        taskId: task.id,
        reviewerId: requester.id,
        instructions: "Self review",
        links: ["https://example.test"],
      }),
      403,
    );
    await reject(
      call(requester, "task-review-request", {
        taskId: task.id,
        reviewerId: outsider.id,
        instructions: "Outside",
        links: ["https://example.test"],
      }),
      403,
    );
    await reject(
      call(requester, "task-review-request", {
        taskId: task.id,
        reviewerId: reviewer.id,
        instructions: "Duplicate",
        links: ["https://example.test"],
      }),
      409,
    );
    await reject(
      call(requester, "task-review-respond", {
        id: request.id,
        taskId: task.id,
        version: request.version,
        status: "Reviewed",
        response: "Spoofed",
      }),
      403,
    );
    await reject(
      withBusiness(outsider, otherBusiness, (actor) =>
        mutate(actor, "task-review-respond", {
          id: request.id,
          taskId: task.id,
          version: request.version,
          status: "Reviewed",
          response: "Cross-business",
        }),
      ),
      404,
    );
    const reviewed = (await call(reviewer, "task-review-respond", {
      id: request.id,
      taskId: task.id,
      version: request.version,
      status: "Reviewed",
      response:
        "Checked the welcome flow. Please increase the contrast of the support link.",
    })) as TaskReviewRequest;
    assert.equal(reviewed.status, "Reviewed");
    const after = await db.task.findUniqueOrThrow({ where: { id: task.id } });
    assert.equal(after.status, current.status);
    assert.equal(after.requiresReview, current.requiresReview);
    assert.equal(after.reviewerId, current.reviewerId);
    assert.equal(after.version, current.version);
    assert.equal(
      await db.notification.count({
        where: { businessId: business, userId: ceo.id },
      }),
      0,
    );
    assert.equal(
      await db.notification.count({
        where: { businessId: business, userId: requester.id },
      }),
      1,
    );
    assert.equal(
      await db.comment.count({
        where: {
          taskId: task.id,
          authorId: reviewer.id,
          body: { contains: "Teammate review:" },
        },
      }),
      1,
    );
    await reject(
      call(reviewer, "task-review-respond", {
        id: request.id,
        taskId: task.id,
        version: request.version,
        status: "Reviewed",
        response: "Stale",
      }),
      409,
    );
    const pending = (await call(requester, "task-review-request", {
      taskId: task.id,
      reviewerId: reviewer.id,
      instructions: "Check the revised support link",
      links: ["https://preview.example.test"],
    })) as TaskReviewRequest;
    const declined = (await call(reviewer, "task-review-respond", {
      id: pending.id,
      taskId: task.id,
      version: pending.version,
      status: "Declined",
      response: "Unavailable this week; please ask another teammate.",
    })) as TaskReviewRequest;
    assert.equal(declined.status, "Declined");
    const cancellationTask = (await call(ceo, "tasks", {
      title: "Cancellation access test",
      center: "Technology",
      businessId: business,
      assigneeId: requester.id,
      status: "To do",
      priority: "Normal",
    })) as Task;
    await reject(
      call(requester, "task-review-request", {
        taskId: cancellationTask.id,
        reviewerId: reviewer.id,
        instructions: "Bad link",
        links: ["javascript:alert(1)"],
      }),
      400,
    );
    const cancellable = (await call(requester, "task-review-request", {
      taskId: cancellationTask.id,
      reviewerId: reviewer.id,
      instructions: "Check access",
      links: ["https://example.test"],
    })) as TaskReviewRequest;
    assert.ok(
      (await view(reviewer)).tasks.some(
        (row) => row.id === cancellationTask.id,
      ),
    );
    await call(requester, "task-review-cancel", {
      taskId: cancellationTask.id,
      id: cancellable.id,
      version: cancellable.version,
    });
    assert.ok(
      (await view(reviewer)).tasks.some(
        (row) => row.id === cancellationTask.id && row.reviewAccessOnly,
      ),
    );
  } finally {
    const ids = [business, otherBusiness].filter(Boolean);
    if (ids.length) {
      await db.notification.deleteMany({ where: { businessId: { in: ids } } });
      await db.audit.deleteMany({ where: { businessId: { in: ids } } });
      await db.task.deleteMany({ where: { businessId: { in: ids } } });
      await db.businessMembership.deleteMany({
        where: { businessId: { in: ids } },
      });
      await db.business.deleteMany({ where: { id: { in: ids } } });
    }
    await db.user.deleteMany({
      where: { id: { in: users.map((user) => user.id) } },
    });
    await db.$disconnect();
  }
});
