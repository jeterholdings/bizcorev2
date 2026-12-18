import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { withBusiness } from "../lib/business-context";
import { mutate, snapshot } from "../lib/service";
import { executiveDecisions } from "../lib/executive";
import type { User } from "@prisma/client";

const stamp = `executive-${Date.now()}`;
test("executive goals, sources, decisions and notifications preserve business and approval boundaries", async (t) => {
  const owner = await db.user.create({
    data: {
      name: "Executive test",
      email: `${stamp}@example.test`,
      passwordHash: "fixture",
      role: "EXECUTIVE",
      center: "Executive",
    },
  });
  const colleague = await db.user.create({
    data: {
      name: "Operations test",
      email: `${stamp}-ops@example.test`,
      passwordHash: "fixture",
      role: "OPERATIONS_MANAGER",
      center: "Operations",
    },
  });
  const otherOwner = await db.user.create({
    data: {
      name: "Other executive test",
      email: `${stamp}-other@example.test`,
      passwordHash: "fixture",
      role: "EXECUTIVE",
      center: "Executive",
    },
  });
  const business = await db.business.create({
    data: { name: stamp, ownerId: owner.id, industry: "General" },
  });
  const otherBusiness = await db.business.create({
    data: {
      name: `${stamp}-other`,
      ownerId: otherOwner.id,
      industry: "General",
    },
  });
  await db.businessMembership.create({
    data: {
      businessId: business.id,
      userId: colleague.id,
      role: "OPERATIONS_MANAGER",
      center: "Operations",
    },
  });
  // A second executive reviewer is an explicit member, not implicitly authorized by their account role.
  await db.businessMembership.create({
    data: {
      businessId: business.id,
      userId: otherOwner.id,
      role: "EXECUTIVE",
      center: "Executive",
    },
  });
  const call = (user: User, action: string, body: Record<string, unknown>) =>
    withBusiness(user, business.id, (actor) => mutate(actor, action, body));
  const rejects = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: unknown) =>
        !!error &&
        typeof error === "object" &&
        "status" in error &&
        error.status === status,
    );
  let goalId = "";
  try {
    const task = await db.task.create({
      data: {
        businessId: business.id,
        title: "Deliver the plan",
        center: "Operations",
        creatorId: owner.id,
        assigneeId: colleague.id,
        status: "Blocked",
        delayReason: "Supplier delay",
      },
    });
    const foreignTask = await db.task.create({
      data: {
        businessId: otherBusiness.id,
        title: "Other business work",
        center: "Operations",
        creatorId: otherOwner.id,
        assigneeId: otherOwner.id,
      },
    });
    const initiative = await db.record.create({
      data: {
        businessId: business.id,
        center: "Executive",
        module: "Projects & Initiatives",
        title: "Open another location",
        ownerId: colleague.id,
        creatorId: owner.id,
      },
    });
    const goalBody = {
      title: "Improve delivery",
      description: "A business outcome",
      ownerId: colleague.id,
      dueDate: "2027-03-31",
      status: "Active",
      fields: {
        target: "Reduce late delivery by 20%",
        metric: "Late deliveries as a share of completed deliveries",
        priority: "High",
        progress: 10,
        linkedTaskIds: [task.id],
        linkedInitiativeIds: [initiative.id],
      },
    };
    await t.test(
      "goals require a measure and deadline and reject unqualified roles",
      async () => {
        await rejects(call(colleague, "goals", goalBody), 403);
        await rejects(
          call(owner, "goals", {
            ...goalBody,
            fields: { ...goalBody.fields, metric: "" },
          }),
          400,
        );
        await rejects(call(owner, "goals", { ...goalBody, dueDate: "" }), 400);
        await rejects(
          call(owner, "goals", {
            ...goalBody,
            fields: { ...goalBody.fields, progress: 101 },
          }),
          400,
        );
      },
    );
    await t.test(
      "linked work is validated and persists without making a second assignment",
      async () => {
        await rejects(
          call(owner, "goals", {
            ...goalBody,
            fields: { ...goalBody.fields, linkedTaskIds: [foreignTask.id] },
          }),
          400,
        );
        await rejects(
          call(owner, "goals", { ...goalBody, ownerId: "missing-person" }),
          403,
        );
        const created = (await call(owner, "goals", goalBody)) as {
          id: string;
          version: number;
          fields: { linkedTaskIds: string };
        };
        goalId = created.id;
        assert.equal(created.fields.linkedTaskIds, task.id);
        assert.equal(
          await db.task.count({ where: { businessId: business.id } }),
          1,
        );
        const changed = (await call(owner, "goals", {
          ...goalBody,
          id: created.id,
          version: created.version,
          fields: { ...goalBody.fields, progress: 35 },
        })) as { version: number };
        assert.equal(changed.version, created.version + 1);
        await rejects(
          call(owner, "goals", {
            ...goalBody,
            id: created.id,
            version: created.version,
          }),
          409,
        );
        await rejects(
          withBusiness(otherOwner, otherBusiness.id, (actor) =>
            mutate(actor, "goals", {
              ...goalBody,
              id: created.id,
              version: changed.version,
            }),
          ),
          403,
        );
      },
    );
    await t.test(
      "assigned owners see only their goals and report progress without changing the plan",
      async () => {
        const current = await db.record.findUniqueOrThrow({
          where: { id: goalId },
        });
        const anotherGoal = await db.record.create({
          data: {
            businessId: business.id,
            center: "Executive",
            module: "Business Strategy",
            title: "Private executive goal",
            ownerId: owner.id,
            creatorId: owner.id,
          },
        });
        const employeeData = await withBusiness(
          colleague,
          business.id,
          (actor) => snapshot(actor),
        );
        assert.ok(employeeData.records.some((record) => record.id === goalId));
        assert.ok(
          !employeeData.records.some((record) => record.id === anotherGoal.id),
        );
        await rejects(
          call(colleague, "goal-progress", {
            id: goalId,
            version: current.version,
            progress: 40,
            title: "Change the outcome",
          }),
          400,
        );
        const result = (await call(colleague, "goal-progress", {
          id: goalId,
          version: current.version,
          progress: 40,
        })) as { version: number; fields: Record<string, unknown> };
        assert.equal(result.fields.progress, 40);
        assert.equal(result.fields.target, goalBody.fields.target);
        await rejects(
          call(colleague, "records", {
            ...current,
            fields: { target: "Another target" },
          }),
          403,
        );
        await rejects(
          call(colleague, "goal-progress", {
            id: anotherGoal.id,
            version: anotherGoal.version,
            progress: 40,
          }),
          403,
        );
        await rejects(
          call(colleague, "goal-progress", {
            id: goalId,
            version: current.version,
            progress: 50,
          }),
          409,
        );
        assert.ok(
          await db.notification.findFirst({
            where: { recordId: goalId, userId: owner.id },
          }),
        );
      },
    );
    await t.test(
      "legacy goals retain identity and fields when edited through the consolidated function",
      async () => {
        const legacy = await db.record.create({
          data: {
            businessId: business.id,
            center: "Executive",
            module: "Business Portfolio",
            title: "Existing business target",
            ownerId: owner.id,
            creatorId: owner.id,
            fields: {
              target: "Grow recurring revenue",
              metric: "Monthly recurring revenue",
            },
          },
        });
        const changed = (await call(owner, "goals", {
          id: legacy.id,
          version: legacy.version,
          title: legacy.title,
          ownerId: owner.id,
          dueDate: "2027-04-01",
          status: "Active",
          fields: { progress: 25 },
        })) as { id: string; module: string; fields: Record<string, unknown> };
        assert.equal(changed.id, legacy.id);
        assert.equal(changed.module, "Business Portfolio");
        assert.equal(changed.fields.target, "Grow recurring revenue");
      },
    );
    await t.test(
      "task escalation has one decision, source context, and linked notifications",
      async () => {
        await rejects(
          call(colleague, "approvals", {
            title: "Foreign work",
            description: "Inspect",
            approverId: owner.id,
            taskId: foreignTask.id,
          }),
          403,
        );
        await rejects(
          call(colleague, "approvals", {
            title: "Bad type",
            description: "Inspect",
            approverId: owner.id,
            kind: "Unknown",
          }),
          400,
        );
        const request = (await call(colleague, "approvals", {
          title: "Resolve the delay",
          description: "Authorize another supplier",
          approverId: owner.id,
          taskId: task.id,
          kind: "Escalation",
          priority: "Critical",
        })) as { id: string; center: string; taskId: string };
        assert.equal(request.center, "Operations");
        assert.equal(request.taskId, task.id);
        assert.ok(
          await db.notification.findFirst({
            where: { approvalId: request.id, userId: owner.id },
          }),
        );
        await rejects(
          call(otherOwner, "decisions", {
            id: request.id,
            status: "Approved",
            decisionNote: "Not my request",
          }),
          403,
        );
        await call(owner, "decisions", {
          id: request.id,
          status: "Approved",
          decisionNote: "Use the alternate supplier",
        });
        assert.equal(
          (await db.task.findUniqueOrThrow({ where: { id: task.id } })).status,
          "Blocked",
          "Deciding an escalation must not complete its source work",
        );
        assert.ok(
          await db.notification.findFirst({
            where: { approvalId: request.id, userId: colleague.id },
          }),
        );
        await rejects(
          call(owner, "decisions", {
            id: request.id,
            status: "Rejected",
            decisionNote: "Repeat",
          }),
          409,
        );
      },
    );
    await t.test(
      "record escalation leaves its source status intact; approval still locks and updates it",
      async () => {
        const issue = await db.record.create({
          data: {
            businessId: business.id,
            center: "Operations",
            module: "Risks & Issues",
            title: "Supplier problem",
            ownerId: colleague.id,
            creatorId: colleague.id,
            status: "Active",
            fields: { mitigation: "Find an alternative" },
          },
        });
        const escalation = (await call(colleague, "approvals", {
          title: "Choose supplier",
          description: "Decision needed",
          approverId: owner.id,
          recordId: issue.id,
          kind: "Escalation",
        })) as { id: string };
        assert.equal(
          (await db.record.findUniqueOrThrow({ where: { id: issue.id } }))
            .status,
          "Active",
        );
        await call(owner, "decisions", {
          id: escalation.id,
          status: "Approved",
          decisionNote: "Proceed",
        });
        assert.equal(
          (await db.record.findUniqueOrThrow({ where: { id: issue.id } }))
            .status,
          "Active",
        );
        const approval = (await call(colleague, "approvals", {
          title: "Approve mitigation",
          description: "Review plan",
          approverId: owner.id,
          recordId: issue.id,
        })) as { id: string };
        assert.equal(
          (await db.record.findUniqueOrThrow({ where: { id: issue.id } }))
            .status,
          "In review",
        );
        await call(owner, "decisions", {
          id: approval.id,
          status: "Approved",
          decisionNote: "Plan approved",
        });
        assert.equal(
          (await db.record.findUniqueOrThrow({ where: { id: issue.id } }))
            .status,
          "Approved",
        );
      },
    );
    await t.test(
      "recorded decisions require rationale and outcome and retain their source",
      async () => {
        const body = {
          title: "Prioritize delivery",
          description: "Align the business",
          ownerId: owner.id,
          status: "Completed",
          fields: {
            kind: "Decision",
            rationale: "Delivery is the main constraint",
            outcome: "Fund the alternate supplier",
            sourceRecordId: goalId,
          },
        };
        await rejects(call(colleague, "executive-decisions", body), 403);
        await rejects(
          call(owner, "executive-decisions", {
            ...body,
            fields: { ...body.fields, outcome: "" },
          }),
          400,
        );
        const decision = (await call(owner, "executive-decisions", body)) as {
          id: string;
          fields: Record<string, unknown>;
        };
        assert.equal(decision.fields.sourceRecordId, goalId);
        const data = await withBusiness(owner, business.id, (actor) =>
          snapshot(actor),
        );
        const items = executiveDecisions(JSON.parse(JSON.stringify(data)));
        assert.equal(
          items.filter((item) => item.id === `record:${decision.id}`).length,
          1,
        );
        assert.ok(
          items.find(
            (item) =>
              item.record?.id === decision.id && item.status === "Recorded",
          ),
        );
      },
    );
  } finally {
    const ids = [business.id, otherBusiness.id];
    await db.notification.deleteMany({ where: { businessId: { in: ids } } });
    await db.approval.deleteMany({ where: { businessId: { in: ids } } });
    await db.audit.deleteMany({ where: { businessId: { in: ids } } });
    await db.task.deleteMany({ where: { businessId: { in: ids } } });
    await db.record.deleteMany({ where: { businessId: { in: ids } } });
    await db.businessMembership.deleteMany({
      where: { businessId: { in: ids } },
    });
    await db.business.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, colleague.id, otherOwner.id] } },
    });
    await db.$disconnect();
  }
});
