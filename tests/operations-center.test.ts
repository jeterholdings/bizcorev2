import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { withBusiness } from "../lib/business-context";
import { mutate, snapshot } from "../lib/service";
import type { User } from "@prisma/client";
const stamp = `ops-center-${Date.now()}`;
test("Operations uses shared work, stable process runs, and scoped issues/projects", async (t) => {
  const users = await Promise.all(
    [
      ["owner", "EXECUTIVE", "Executive"],
      ["manager", "OPERATIONS_MANAGER", "Operations"],
      ["member", "TEAM_MEMBER", "Operations"],
      ["tech", "TEAM_MEMBER", "Technology"],
      ["other", "EXECUTIVE", "Executive"],
    ].map(([name, role, center]) =>
      db.user.create({
        data: {
          name: `Operations ${name}`,
          email: `${stamp}-${name}@example.test`,
          passwordHash: "fixture",
          role,
          center,
        },
      }),
    ),
  );
  const [owner, manager, member, tech, other] = users;
  const business = await db.business.create({
    data: { name: stamp, ownerId: owner.id, industry: "General" },
  });
  const foreign = await db.business.create({
    data: { name: `${stamp}-foreign`, ownerId: other.id, industry: "General" },
  });
  await db.businessMembership.createMany({
    data: [manager, member, tech].map((user) => ({
      businessId: business.id,
      userId: user.id,
      role: user.role,
      center: user.center,
    })),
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
  let processId = "",
    taskId = "",
    projectId = "";
  const runBody = {
    center: "Technology",
    assigneeId: tech.id,
    title: "Run the procedure",
    description: "",
    status: "To do",
    priority: "Normal",
    processRunKey: `${stamp}-run`,
  };
  try {
    const foreignTask = await db.task.create({
      data: {
        businessId: foreign.id,
        title: "Foreign work",
        center: "Operations",
        creatorId: other.id,
        assigneeId: other.id,
      },
    });
    await t.test(
      "managers define processes; published instructions are readable but not editable by ordinary Operations staff",
      async () => {
        const body = {
          module: "Processes & SOPs",
          title: "Check a delivery",
          description: "Keep the original instructions",
          ownerId: manager.id,
          status: "Active",
          fields: {
            steps: "Confirm the request\nCheck the result",
            revision: "1",
            roles: "Delivery owner",
            evidenceRequired: "Yes",
          },
        };
        await rejects(
          call(member, "operations-records", { ...body, ownerId: member.id }),
          403,
        );
        const record = (await call(manager, "operations-records", body)) as {
          id: string;
          version: number;
        };
        processId = record.id;
        const data = await withBusiness(member, business.id, (actor) =>
          snapshot(actor),
        );
        assert.ok(data.records.some((item) => item.id === record.id));
        await rejects(
          call(member, "records", {
            ...body,
            id: record.id,
            version: record.version,
            center: "Operations",
            ownerId: member.id,
          }),
          403,
        );
        await rejects(
          call(tech, "tasks", {
            ...runBody,
            processId,
            processVersion: record.version,
          }),
          403,
        );
        const task = (await call(manager, "tasks", {
          ...runBody,
          processId,
          processVersion: record.version,
        })) as { id: string; processContext: { instructions: string } };
        taskId = task.id;
        assert.equal(
          task.processContext.instructions,
          "Keep the original instructions",
        );
        const assigned = await withBusiness(tech, business.id, (actor) =>
          snapshot(actor),
        );
        assert.ok(!assigned.records.some((item) => item.id === processId));
        assert.equal(
          assigned.tasks.find((item) => item.id === taskId)?.processSteps
            .length,
          2,
        );
        const retry = (await call(manager, "tasks", {
          ...runBody,
          processId,
          processVersion: record.version,
        })) as { id: string };
        assert.equal(retry.id, task.id);
        assert.equal(
          await db.task.count({
            where: {
              businessId: business.id,
              processRunKey: runBody.processRunKey,
            },
          }),
          1,
        );
      },
    );
    await t.test(
      "checklists enforce order/evidence and block review until all steps are complete",
      async () => {
        let task = await db.task.findUniqueOrThrow({
          where: { id: taskId },
          include: { processSteps: { orderBy: { position: "asc" } } },
        });
        await rejects(
          call(tech, "process-check", {
            id: task.id,
            version: task.version,
            stepId: task.processSteps[1].id,
            done: true,
            evidence: "Checked",
          }),
          409,
        );
        await rejects(
          call(tech, "process-check", {
            id: task.id,
            version: task.version,
            stepId: task.processSteps[0].id,
            done: true,
            evidence: "",
          }),
          400,
        );
        await rejects(
          call(tech, "tasks", { ...task, status: "In review" }),
          409,
        );
        await call(tech, "process-check", {
          id: task.id,
          version: task.version,
          stepId: task.processSteps[0].id,
          done: true,
          evidence: "Request verified",
        });
        await rejects(
          call(tech, "process-check", {
            id: task.id,
            version: task.version,
            stepId: task.processSteps[0].id,
            done: true,
            evidence: "Stale",
          }),
          409,
        );
        task = await db.task.findUniqueOrThrow({
          where: { id: taskId },
          include: { processSteps: { orderBy: { position: "asc" } } },
        });
        await call(tech, "process-check", {
          id: task.id,
          version: task.version,
          stepId: task.processSteps[1].id,
          done: true,
          evidence: "Result checked",
        });
        task = await db.task.findUniqueOrThrow({
          where: { id: taskId },
          include: { processSteps: { orderBy: { position: "asc" } } },
        });
        await rejects(
          call(tech, "process-check", {
            id: task.id,
            version: task.version,
            stepId: task.processSteps[0].id,
            done: false,
          }),
          409,
        );
        await call(tech, "tasks", { ...task, status: "In review" });
        task = await db.task.findUniqueOrThrow({
          where: { id: taskId },
          include: { processSteps: { orderBy: { position: "asc" } } },
        });
        await rejects(
          call(tech, "process-check", {
            id: task.id,
            version: task.version,
            stepId: task.processSteps[1].id,
            done: false,
          }),
          409,
        );
        await rejects(
          call(manager, "process-check", {
            id: foreignTask.id,
            version: 1,
            stepId: "unknown",
            done: true,
          }),
          403,
        );
      },
    );
    await t.test(
      "procedure revisions and archival do not rewrite in-flight checklists",
      async () => {
        const process = await db.record.findUniqueOrThrow({
          where: { id: processId },
        });
        await rejects(
          call(manager, "operations-records", {
            ...process,
            fields: { ...(process.fields as object), steps: "Changed step" },
          }),
          400,
        );
        const revised = (await call(manager, "operations-records", {
          ...process,
          fields: {
            ...(process.fields as object),
            steps: "Changed step",
            revision: "2",
          },
        })) as { version: number };
        const originalRun = await db.task.findUniqueOrThrow({
          where: { id: taskId },
          include: { processSteps: { orderBy: { position: "asc" } } },
        });
        assert.equal(originalRun.processRevision, "1");
        assert.equal(originalRun.processSteps[0].title, "Confirm the request");
        const secondRun = (await call(manager, "tasks", {
          ...runBody,
          processId,
          processVersion: revised.version,
          processRunKey: `${stamp}-second`,
        })) as { id: string };
        const latestRun = await db.task.findUniqueOrThrow({
          where: { id: secondRun.id },
          include: { processSteps: true },
        });
        assert.equal(latestRun.processRevision, "2");
        assert.equal(latestRun.processSteps.length, 1);
        const latest = await db.record.findUniqueOrThrow({
          where: { id: processId },
        });
        await call(manager, "records", { ...latest, archived: true });
        await rejects(
          call(manager, "tasks", {
            ...runBody,
            processId,
            processVersion: latest.version,
            processRunKey: `${stamp}-archived`,
          }),
          400,
        );
        await rejects(
          call(manager, "tasks", {
            ...runBody,
            processId: "missing-process",
            processVersion: 1,
            processRunKey: `${stamp}-missing`,
          }),
          400,
        );
      },
    );
    await t.test(
      "projects link existing work, validate dependencies, and add assignments atomically",
      async () => {
        const body = {
          module: "Projects & Initiatives",
          title: "Improve delivery",
          description: "Deliver a reliable outcome",
          ownerId: manager.id,
          dueDate: "2027-03-31",
          status: "Active",
          fields: {
            milestones: JSON.stringify([
              {
                id: "first",
                title: "Plan",
                dueDate: "2027-01-01",
                done: false,
                dependsOn: "",
              },
              {
                id: "second",
                title: "Launch",
                dueDate: "2027-03-01",
                done: false,
                dependsOn: "first",
              },
            ]),
            linkedTaskIds: [taskId],
            budget: 1000,
            progress: 10,
          },
        };
        await rejects(
          call(manager, "operations-records", {
            ...body,
            fields: { ...body.fields, linkedTaskIds: [foreignTask.id] },
          }),
          400,
        );
        await rejects(
          call(manager, "operations-records", {
            ...body,
            fields: {
              ...body.fields,
              milestones: JSON.stringify([
                {
                  id: "first",
                  title: "Plan",
                  dueDate: "",
                  done: true,
                  dependsOn: "unknown",
                },
              ]),
            },
          }),
          400,
        );
        const project = (await call(manager, "operations-records", body)) as {
          id: string;
          version: number;
        };
        projectId = project.id;
        const created = (await call(manager, "tasks", {
          center: "Operations",
          assigneeId: member.id,
          title: "Prepare launch",
          status: "To do",
          projectId: project.id,
          projectVersion: project.version,
        })) as { id: string };
        const linked = await db.record.findUniqueOrThrow({
          where: { id: projectId },
        });
        assert.ok(
          String(
            (linked.fields as Record<string, unknown>).linkedTaskIds,
          ).includes(created.id),
        );
        const count = await db.task.count({
          where: { businessId: business.id },
        });
        await rejects(
          call(manager, "tasks", {
            center: "Operations",
            assigneeId: member.id,
            title: "Stale project add",
            projectId: project.id,
            projectVersion: project.version,
          }),
          409,
        );
        assert.equal(
          await db.task.count({ where: { businessId: business.id } }),
          count,
        );
        await rejects(
          call(manager, "operations-records", {
            ...body,
            id: projectId,
            version: linked.version,
            status: "Completed",
          }),
          409,
        );
        const legacy = await db.record.create({
          data: {
            center: "Executive",
            module: "Projects & Initiatives",
            businessId: business.id,
            ownerId: manager.id,
            creatorId: owner.id,
            title: "Existing initiative",
            description: "Keep its identity",
            dueDate: new Date("2027-03-31"),
            fields: { milestone: "Existing milestone" },
          },
        });
        const data = await withBusiness(manager, business.id, (actor) =>
          snapshot(actor),
        );
        assert.ok(data.records.some((item) => item.id === legacy.id));
        const edited = (await call(manager, "operations-records", {
          ...legacy,
          fields: { milestone: "Existing milestone", progress: 40 },
        })) as { id: string; center: string };
        assert.equal(edited.id, legacy.id);
        assert.equal(edited.center, "Executive");
      },
    );
    await t.test(
      "issue closure requires rationale; escalation decisions never resolve the source",
      async () => {
        const issue = (await call(manager, "operations-records", {
          module: "Risks & Issues",
          title: "Delivery delay",
          description: "Supplier is late",
          ownerId: manager.id,
          status: "Active",
          fields: {
            kind: "Issue",
            severity: "High",
            mitigation: "Find an alternative",
            linkedTaskIds: [taskId],
            projectId,
          },
        })) as { id: string; version: number };
        const request = (await call(manager, "approvals", {
          title: "Authorize alternate supplier",
          description: "Resolve the delay",
          recordId: issue.id,
          approverId: owner.id,
          kind: "Escalation",
        })) as { id: string };
        await call(owner, "decisions", {
          id: request.id,
          status: "Approved",
          decisionNote: "Use the alternate supplier",
        });
        let source = await db.record.findUniqueOrThrow({
          where: { id: issue.id },
        });
        assert.equal(source.status, "Active");
        await rejects(
          call(manager, "operations-records", {
            ...source,
            status: "Completed",
          }),
          400,
        );
        await call(manager, "operations-records", {
          ...source,
          status: "Completed",
          fields: {
            ...(source.fields as object),
            resolution: "Alternative supplier engaged",
          },
        });
        source = await db.record.findUniqueOrThrow({ where: { id: issue.id } });
        assert.equal(source.status, "Completed");
        assert.equal(
          (await db.task.findUniqueOrThrow({ where: { id: taskId } })).status,
          "In review",
        );
      },
    );
    await t.test(
      "service deliveries use the existing customer and reject other-business or prospect contacts",
      async () => {
        const contact = await db.contact.create({
          data: {
            businessId: business.id,
            ownerId: manager.id,
            name: "Actual customer",
            email: `${stamp}-client@example.test`,
            stage: "Client",
          },
        });
        const prospect = await db.contact.create({
          data: {
            businessId: business.id,
            ownerId: manager.id,
            name: "Prospect",
            email: `${stamp}-lead@example.test`,
            stage: "Lead",
          },
        });
        const body = {
          module: "Service Delivery",
          title: "Customer delivery",
          ownerId: manager.id,
          status: "Active",
          fields: {
            client: "Spoofed customer",
            service: "Support",
            contactId: contact.id,
          },
        };
        const record = (await call(manager, "operations-records", body)) as {
          fields: Record<string, unknown>;
        };
        assert.equal(record.fields.client, contact.name);
        assert.equal(record.fields.contactId, contact.id);
        await rejects(
          call(manager, "operations-records", {
            ...body,
            fields: { ...body.fields, contactId: prospect.id },
          }),
          400,
        );
        assert.equal(
          await db.contact.count({ where: { businessId: business.id } }),
          2,
        );
      },
    );
  } finally {
    const ids = [business.id, foreign.id];
    await db.notification.deleteMany({ where: { businessId: { in: ids } } });
    await db.approval.deleteMany({ where: { businessId: { in: ids } } });
    await db.audit.deleteMany({ where: { businessId: { in: ids } } });
    await db.task.deleteMany({ where: { businessId: { in: ids } } });
    await db.record.deleteMany({ where: { businessId: { in: ids } } });
    await db.contact.deleteMany({ where: { businessId: { in: ids } } });
    await db.businessMembership.deleteMany({
      where: { businessId: { in: ids } },
    });
    await db.business.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({
      where: { id: { in: users.map((user) => user.id) } },
    });
    await db.$disconnect();
  }
});
