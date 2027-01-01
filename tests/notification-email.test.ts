import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import { processNotificationEmails } from "../lib/notification-email";
import { uploadTaskFile } from "../lib/task-files";
import { runWorkspaceJobs } from "../lib/planning";
import type { Task, User } from "@prisma/client";

test("task notifications deliver once, retry failures, and exclude removed members", async () => {
  const prefix = `notification-${Date.now()}`;
  const users: User[] = [];
  let businessId = "";
  const originalFetch = globalThis.fetch;
  const env = { ...process.env };
  const sent: {
    key: string;
    payload: { from: string; to: string[]; html: string; text: string };
  }[] = [];
  let fail = false;
  try {
    delete process.env.CRON_SECRET;
    delete process.env.RESEND_API_KEY;
    await assert.rejects(
      runWorkspaceJobs(
        new Request("https://bizcore.example.test/api/notification-jobs"),
        true,
      ),
      (error: { status?: number }) => error.status === 401,
    );
    process.env.BIZCORE_EMAIL_API_KEY = "test-key";
    process.env.BIZCORE_EMAIL_FROM = "BizCore <test@example.test>";
    process.env.BIZCORE_EMAIL_FOOTER = "BizCore notifications";
    process.env.BIZCORE_EMAIL_ORIGIN = "https://bizcore.example.test";
    delete process.env.BIZCORE_EMAIL_TEST_URL;
    globalThis.fetch = async (_input, init) => {
      assert.equal(String(_input), "https://api.resend.com/emails");
      if (fail) return new Response("unavailable", { status: 503 });
      sent.push({
        key: new Headers(init?.headers).get("Idempotency-Key")!,
        payload: JSON.parse(String(init?.body)),
      });
      return Response.json({ id: `email-${sent.length}` });
    };
    for (let i = 0; i < 2; i++)
      users.push(
        await db.user.create({
          data: {
            name: `${prefix}-${i}`,
            email: `${prefix}-${i}@example.test`,
            passwordHash: "test-only",
            role: i ? "TEAM_MEMBER" : "EXECUTIVE",
            center: i ? "Marketing" : "Executive",
          },
        }),
      );
    const [owner, worker] = users;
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
    const call = (u: User, action: string, body: Record<string, unknown>) =>
      withBusiness(u, businessId, (actor) => mutate(actor, action, body));
    let task = (await call(owner, "tasks", {
      title: "Email <script> test",
      center: "Marketing",
      assigneeId: worker.id,
    })) as Task;
    const ids = async () =>
      (await db.notification.findMany({ where: { businessId } })).map(
        (row) => row.id,
      );
    const drain = async () => processNotificationEmails(40, await ids());
    const initial = await db.notification.findMany({ where: { businessId } });
    assert.equal(initial.length, 1);
    assert.equal(initial[0].userId, worker.id); // No email to the actor.
    delete process.env.BIZCORE_EMAIL_API_KEY;
    assert.deepEqual(await drain(), { processed: 0, configured: false });
    assert.equal(
      (
        await db.notification.findUniqueOrThrow({
          where: { id: initial[0].id },
        })
      ).emailAttempts,
      0,
    );
    process.env.BIZCORE_EMAIL_API_KEY = "test-key";
    await Promise.all([drain(), drain()]);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].payload.from, "BizCore <test@example.test>");
    assert.deepEqual(sent[0].payload.to, [worker.email]);
    assert.match(sent[0].payload.html, /&lt;script&gt;/);
    assert.match(sent[0].payload.text, new RegExp(`task=${task.id}`));
    assert.match(sent[0].payload.text, new RegExp(`business=${businessId}`));
    await drain();
    assert.equal(sent.length, 1);
    task = (await call(owner, "tasks", {
      id: task.id,
      version: task.version,
      patch: { priority: "High" },
    })) as Task;
    fail = true;
    await drain();
    const retry = await db.notification.findFirstOrThrow({
      where: { businessId, emailStatus: "Pending" },
    });
    assert.equal(retry.emailAttempts, 1);
    assert.ok(retry.emailFirstAttemptAt);
    const originalPayload = retry.emailPayload;
    assert.ok(retry.emailNextAttemptAt.getTime() > Date.now());
    fail = false;
    process.env.BIZCORE_EMAIL_FROM = "BizCore Changed <changed@example.test>";
    process.env.BIZCORE_EMAIL_FOOTER = "Changed footer";
    await db.notification.update({
      where: { id: retry.id },
      data: { emailNextAttemptAt: new Date(0) },
    });
    await drain();
    assert.equal(sent.length, 2);
    assert.equal(sent[1].key, `notification/${retry.id}`);
    assert.equal(sent[1].payload.from, "BizCore <test@example.test>");
    const delivered = await db.notification.findUniqueOrThrow({
      where: { id: retry.id },
    });
    assert.deepEqual(delivered.emailPayload, originalPayload);
    assert.ok(delivered.emailProviderId);
    const comment = (await call(owner, "comments", {
      taskId: task.id,
      body: "Please review this",
      mentionIds: [worker.id],
    })) as { id: string; version: number };
    await drain();
    assert.equal(sent.length, 3);
    await call(worker, "task-comment", {
      taskId: task.id,
      commentId: comment.id,
      version: comment.version,
      operation: "react",
      emoji: "👍",
    });
    await drain();
    assert.equal(sent.length, 4);
    assert.deepEqual(sent[3].payload.to, [owner.email]);
    const form = new FormData();
    form.set("taskId", task.id);
    form.set(
      "file",
      new File(["example"], "notes.txt", { type: "text/plain" }),
    );
    const attachment = await withBusiness(owner, businessId, (actor) =>
      uploadTaskFile(
        new Request("https://bizcore.example.test/api/task-files", {
          method: "POST",
          body: form,
        }),
        actor,
      ),
    );
    await drain();
    assert.equal(sent.length, 5);
    await call(owner, "task-attachment-remove", {
      taskId: task.id,
      attachmentId: attachment.id,
    });
    await drain();
    assert.equal(sent.length, 6);
    // A notification queued before credentials existed still gets a full retry window.
    const delayed = await db.notification.create({
      data: {
        businessId,
        userId: worker.id,
        taskId: task.id,
        title: "Delayed notification",
        createdAt: new Date(Date.now() - 3 * 86400_000),
      },
    });
    fail = true;
    await drain();
    const deferred = await db.notification.findUniqueOrThrow({
      where: { id: delayed.id },
    });
    assert.equal(deferred.emailStatus, "Pending");
    assert.ok(deferred.emailFirstAttemptAt!.getTime() > Date.now() - 10000);
    await db.notification.update({
      where: { id: delayed.id },
      data: { emailNextAttemptAt: new Date(0) },
    });
    fail = false;
    await drain();
    assert.equal(sent.length, 7);
    const exhausted = await db.notification.create({
      data: {
        businessId,
        userId: worker.id,
        taskId: task.id,
        title: "Exhausted delivery",
        emailAttempts: 7,
        emailFirstAttemptAt: new Date(),
      },
    });
    fail = true;
    await drain();
    assert.equal(
      (await db.notification.findUniqueOrThrow({ where: { id: exhausted.id } }))
        .emailStatus,
      "Failed",
    );
    fail = false;
    // Create a real comment notification, then revoke membership before delivery.
    await call(owner, "comments", {
      taskId: task.id,
      body: "Please check this",
    });
    assert.ok(
      await db.notification.count({
        where: { businessId, emailStatus: "Pending" },
      }),
    );
    await db.businessMembership.updateMany({
      where: { businessId, userId: worker.id },
      data: { active: false },
    });
    await drain();
    assert.equal(sent.length, 7);
    assert.ok(
      await db.notification.count({
        where: { businessId, emailStatus: "Skipped" },
      }),
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env))
      if (!(key in env)) delete process.env[key];
    Object.assign(process.env, env);
    if (businessId) {
      await db.taskAttachment.deleteMany({ where: { task: { businessId } } });
      await db.comment.deleteMany({ where: { task: { businessId } } });
      await db.notification.deleteMany({ where: { businessId } });
      await db.audit.deleteMany({ where: { businessId } });
      await db.task.deleteMany({ where: { businessId } });
      await db.businessMembership.deleteMany({ where: { businessId } });
      await db.business.delete({ where: { id: businessId } });
    }
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await db.$disconnect();
  }
});
