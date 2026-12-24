import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import { uploadTaskFile, downloadTaskFile } from "../lib/task-files";
import type { User, Task } from "@prisma/client";

test("Popup patches, nested tasks, comment actions, preferences and files enforce access and persist", async () => {
  const prefix = `popup-${Date.now()}`;
  const users: User[] = [];
  let business = "",
    otherBusiness = "";
  const call = (user: User, action: string, body: Record<string, unknown>) =>
    withBusiness(user, business, (actor) => mutate(actor, action, body));
  const reject = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === status,
    );
  try {
    for (let i = 0; i < 3; i++)
      users.push(
        await db.user.create({
          data: {
            name: `${prefix}-${i}`,
            email: `${prefix}-${i}@test.example`,
            passwordHash: "test-only",
            role: i === 0 ? "EXECUTIVE" : "TEAM_MEMBER",
            center: i === 0 ? "Executive" : "Technology",
          },
        }),
      );
    const [owner, member, outsider] = users;
    business = (
      await db.business.create({
        data: { name: prefix, industry: "General", ownerId: owner.id },
      })
    ).id;
    otherBusiness = (
      await db.business.create({
        data: {
          name: `${prefix}-other`,
          industry: "General",
          ownerId: outsider.id,
        },
      })
    ).id;
    await db.businessMembership.create({
      data: {
        businessId: business,
        userId: member.id,
        role: member.role,
        center: member.center,
      },
    });
    let task = (await call(owner, "tasks", {
      title: "Popup task",
      description: "Original description",
      center: "Technology",
      businessId: business,
      assigneeId: member.id,
      status: "To do",
      priority: "Normal",
      estimatedHours: 2,
    })) as Task;
    const originalVersion = task.version;
    task = (await call(owner, "tasks", {
      id: task.id,
      version: task.version,
      patch: { title: "Updated inline" },
    })) as Task;
    assert.equal(task.description, "Original description");
    assert.equal(task.priority, "Normal");
    assert.equal(task.title, "Updated inline");
    await reject(
      call(owner, "tasks", {
        id: task.id,
        version: originalVersion,
        patch: { title: "Stale overwrite" },
      }),
      409,
    );
    await reject(
      call(owner, "tasks", {
        id: task.id,
        version: task.version,
        patch: { businessId: otherBusiness },
      }),
      400,
    );
    await reject(
      call(member, "tasks", {
        id: task.id,
        version: task.version,
        patch: { title: "Member cannot replan" },
      }),
      403,
    );
    const parent = (await call(member, "tasks", {
      title: "Child",
      parentTaskId: task.id,
      center: "Technology",
      businessId: business,
      assigneeId: member.id,
      status: "To do",
      priority: "Normal",
    })) as Task;
    let ownTask = (await call(member, "tasks", {
      id: parent.id,
      version: parent.version,
      patch: {
        title: "Creator renamed task",
        description: "Creator updated the requirements",
        dueDate: "2027-01-05T00:00:00.000Z",
        priority: "High",
        estimatedHours: 3,
      },
    })) as Task;
    assert.equal(ownTask.title, "Creator renamed task");
    assert.equal(ownTask.description, "Creator updated the requirements");
    assert.equal(ownTask.dueDate?.toISOString(), "2027-01-05T00:00:00.000Z");
    await reject(
      call(member, "tasks", {
        id: parent.id,
        version: parent.version,
        patch: { title: "Stale edit" },
      }),
      409,
    );
    await call(member, "task-properties", {
      id: ownTask.id,
      version: ownTask.version,
      startDate: "2027-01-01T00:00:00.000Z",
    });
    ownTask = await db.task.findUniqueOrThrow({ where: { id: ownTask.id } });
    await call(member, "tasks-bulk", {
      tasks: [{ id: ownTask.id, version: ownTask.version }],
      patch: { dueDate: "2027-01-06T00:00:00.000Z", priority: "Critical" },
    });
    ownTask = await db.task.findUniqueOrThrow({ where: { id: ownTask.id } });
    assert.equal(ownTask.startDate?.toISOString(), "2027-01-01T00:00:00.000Z");
    assert.equal(ownTask.dueDate?.toISOString(), "2027-01-06T00:00:00.000Z");
    assert.equal(ownTask.priority, "Critical");
    await reject(
      call(member, "tasks", {
        id: ownTask.id,
        version: ownTask.version,
        patch: { center: "Operations" },
      }),
      400,
    );
    await reject(
      call(member, "tasks", {
        id: ownTask.id,
        version: ownTask.version,
        patch: { assigneeId: owner.id, assigneeIds: [owner.id] },
      }),
      403,
    );
    const nested = (await call(member, "tasks", {
      title: "Nested",
      parentTaskId: parent.id,
      center: "Technology",
      businessId: business,
      assigneeId: member.id,
      status: "To do",
      priority: "Normal",
    })) as Task;
    assert.equal(nested.parentTaskId, parent.id);
    await reject(
      call(owner, "tasks", {
        id: task.id,
        version: task.version,
        patch: { center: "Operations" },
      }),
      409,
    );
    await call(member, "task-preference", {
      taskId: task.id,
      following: true,
      favorite: true,
    });
    const view = await withBusiness(member, business, snapshot);
    const visible = view.tasks.find((row) => row.id === task.id)!;
    assert.equal(visible.following, true);
    assert.equal(visible.favorite, true);
    assert.equal(visible.userPreferences, undefined);
    const comment = (await call(owner, "comments", {
      taskId: task.id,
      body: "**Review** the draft",
      mentionIds: [member.id],
      assigneeId: member.id,
    })) as { id: string; version: number };
    const reply = (await call(member, "comments", {
      taskId: task.id,
      body: "Checked it",
      parentId: comment.id,
    })) as { parentId: string };
    assert.equal(reply.parentId, comment.id);
    const resolved = (await call(member, "task-comment", {
      taskId: task.id,
      commentId: comment.id,
      version: comment.version,
      operation: "resolve",
      resolved: true,
    })) as { version: number; resolvedAt: Date };
    assert.ok(resolved.resolvedAt);
    await reject(
      call(member, "task-comment", {
        taskId: task.id,
        commentId: comment.id,
        version: comment.version,
        operation: "resolve",
        resolved: false,
      }),
      409,
    );
    const reacted = (await call(member, "task-comment", {
      taskId: task.id,
      commentId: comment.id,
      version: resolved.version,
      operation: "react",
      emoji: "👍",
    })) as { version: number; reactions: Record<string, string[]> };
    assert.deepEqual(reacted.reactions["👍"], [member.id]);
    await reject(
      call(member, "task-comment", {
        taskId: task.id,
        commentId: comment.id,
        version: reacted.version,
        operation: "edit",
        body: "Tampered",
      }),
      403,
    );
    const otherTask = (await withBusiness(outsider, otherBusiness, (actor) =>
      mutate(actor, "tasks", {
        title: "Other business",
        center: "Technology",
        businessId: otherBusiness,
        assigneeId: outsider.id,
        priority: "Normal",
        status: "To do",
      }),
    )) as Task;
    await reject(
      call(member, "comments", {
        taskId: otherTask.id,
        body: "Cross-business attempt",
      }),
      403,
    );
    await reject(
      call(member, "comments", {
        taskId: task.id,
        parentId: "missing",
        body: "Invalid thread",
      }),
      400,
    );
    await reject(
      call(member, "comments", {
        taskId: task.id,
        assigneeId: outsider.id,
        body: "Invalid assignment",
      }),
      403,
    );
    const form = new FormData();
    form.set("taskId", task.id);
    form.set(
      "file",
      new File(["Task evidence"], "evidence.txt", { type: "text/plain" }),
    );
    const uploaded = await withBusiness(member, business, (actor) =>
      uploadTaskFile(
        new Request("http://localhost/api/task-files", {
          method: "POST",
          body: form,
        }),
        actor,
      ),
    );
    const response = await withBusiness(member, business, (actor) =>
      downloadTaskFile(uploaded.id, actor),
    );
    assert.equal(await response.text(), "Task evidence");
    assert.match(response.headers.get("Content-Disposition")!, /^attachment/);
    await reject(
      withBusiness(outsider, otherBusiness, (actor) =>
        downloadTaskFile(uploaded.id, actor),
      ),
      404,
    );
    // Exercise binary previews as well as text downloads: image bytes must survive
    // multipart parsing, database storage, and the authenticated response unchanged.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    );
    const imageForm = new FormData();
    imageForm.set("taskId", task.id);
    imageForm.set(
      "file",
      new File([png], "preview.png", { type: "image/png" }),
    );
    const image = await withBusiness(member, business, (actor) =>
      uploadTaskFile(
        new Request("http://localhost/api/task-files", {
          method: "POST",
          body: imageForm,
        }),
        actor,
      ),
    );
    const preview = await withBusiness(member, business, (actor) =>
      downloadTaskFile(image.id, actor, true),
    );
    assert.equal(preview.headers.get("Content-Type"), "image/png");
    assert.match(preview.headers.get("Content-Disposition")!, /^inline/);
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), png);
    await reject(
      withBusiness(outsider, otherBusiness, (actor) =>
        downloadTaskFile(image.id, actor, true),
      ),
      404,
    );
    await call(member, "task-attachment-remove", {
      taskId: task.id,
      attachmentId: image.id,
    });
    const fileView = await withBusiness(member, business, snapshot);
    const files = fileView.tasks.find((row) => row.id === task.id)!.attachments;
    assert.equal(files.length, 1);
    assert.equal("bytes" in files[0], false);
    await call(member, "task-attachment-remove", {
      taskId: task.id,
      attachmentId: uploaded.id,
    });
    await reject(
      withBusiness(member, business, (actor) =>
        downloadTaskFile(uploaded.id, actor),
      ),
      404,
    );
    // Review/completion gates are preserved for parents and nested work.
    await reject(
      call(member, "tasks", {
        id: task.id,
        version: task.version,
        patch: { status: "Done" },
      }),
      409,
    );
  } finally {
    if (business || otherBusiness) {
      const ids = [business, otherBusiness].filter(Boolean);
      await db.notification.deleteMany({ where: { businessId: { in: ids } } });
      await db.audit.deleteMany({ where: { businessId: { in: ids } } });
      await db.comment.deleteMany({
        where: { task: { businessId: { in: ids } } },
      });
      await db.task.updateMany({
        where: { businessId: { in: ids } },
        data: { parentTaskId: null },
      });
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
