import { canViewTask } from "./config";
import {
  materializeRecurringTasks,
  recurrenceValue,
  validateRecurringDates,
} from "./task-recurrence";
import { taskSummaryMutation } from "./task-summary-service";
import { taskReviewRequestMutation } from "./task-review-service";
import { canReceiveTaskReview } from "./task-review-access";
import {
  taskProperties,
  taskConfiguration,
  bulkTasks,
} from "./task-customization-service";
import {
  readTaskCustomization,
  validateFieldValues,
  stringList,
} from "./task-customization";
import {
  personalWorkspaceSnapshot,
  personalWorkspaceMutation,
} from "./personal-workspace-service";
import { taskApiKeysMutation } from "./task-api";
import { taskMutation } from "./task-mutations";
import {
  addTaskComment,
  taskPopupMutation,
  taskFollowerIds,
  notifyTaskParticipants,
} from "./task-popup-service";
import {
  taskAssignees,
  statusOptions,
  submissionStatus,
  taskReviewSettings,
  taskItems,
} from "./task-collaboration";
import {
  enforceWorkspaceAction,
  saveWorkspacePolicy,
  moduleEnabled,
} from "./workspace-policy";
import {
  canManageOperations,
  canAccessLegacyProject,
  publishedProcess,
  procedureSteps,
  milestones,
  operationsModules,
  projectModule,
  processModule,
  issueModule,
  deliveryModules,
} from "./operations-center";
import {
  goalModules,
  linkedIds,
  decisionKinds,
  executivePriorities,
} from "./executive";
import { capabilityRecommendations } from "./workspace-capabilities";
import { industryKey } from "./industries";
import {
  businessId,
  currentBusiness,
  accessibleBusinesses,
  businessMember,
  assertMutationScope,
  manageMembership,
  requireBusinessOwner,
  stopBusinessWork,
} from "./business-context";
import { db } from "./db";
import {
  centers,
  roles,
  roleCenter,
  canCenter,
  canAction,
  scopeAllows,
  canTask,
  isExecutive,
  manages,
  modules,
  moduleFields,
  taskStatuses,
  socialPlatforms,
} from "./config";
import { hashPassword, verifyPassword, sessionHash } from "./password";
import { randomBytes } from "node:crypto";
import type { User, Prisma, Task as StoredTask } from "@prisma/client";
import { HttpError } from "./errors";
export { HttpError } from "./errors";
import { planningMutation } from "./planning";
import { marketingEmailSnapshot, marketingMutation } from "./marketing-email";
import { revisionSnapshot, revisionMutation } from "./revisions";
const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};
const requireThat = (condition: unknown, message = "Access denied") => {
  if (!condition) fail(403, message);
};
const text = (value: unknown, label: string, max = 10000) => {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    fail(400, `${label} is required (maximum ${max} characters)`);
  return (value as string).trim();
};
const optional = (v: unknown, max = 10000) =>
  v == null
    ? ""
    : typeof v === "string" && v.length <= max
      ? v.trim()
      : fail(400, "Invalid text");
const date = (v: unknown) => {
  if (!v) return null;
  const d = new Date(String(v));
  if (Number.isNaN(+d)) fail(400, "Invalid date");
  return d;
};
const numeric = (v: unknown) => {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0 || n > 1e12)
    fail(400, "Number must be between 0 and 1 trillion");
  return n;
};
const publicUser = (u: User) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  center: u.center,
  title: u.title,
  active: u.active,
  weeklyHours: u.weeklyHours,
  centerAccess: u.centerAccess,
  centerPermissions: (u as User & import("./config").Actor).centerPermissions,
  teamIds: (u as User & import("./config").Actor).teamIds,
});
const audit = (
  u: User,
  action: string,
  entityId: string,
  center: string,
  details: string,
) =>
  db.audit.create({
    data: {
      actorId: u.id,
      action,
      entityId,
      center,
      details,
      businessId: businessId(),
    },
  });
const notify = (
  userId: string,
  title: string,
  taskId?: string,
  approvalId?: string,
  recordId?: string,
) =>
  db.notification.create({
    data: {
      userId,
      title,
      taskId,
      approvalId,
      recordId,
      businessId: businessId(),
    },
  });
const recordAccess = (
  u: User,
  r: { center: string; module?: string; ownerId: string; creatorId: string },
) =>
  scopeAllows(u, r.center, r) &&
  (canAccessLegacyProject(u, r) ||
    (r.center === "Executive" &&
      goalModules.includes(r.module ?? "") &&
      r.ownerId === u.id) ||
    (canCenter(u, r.center) &&
      (manages(u) || r.ownerId === u.id || r.creatorId === u.id)));
async function owner(id: unknown) {
  const u = await db.user.findUnique({ where: { id: text(id, "Owner") } });
  if (!u?.active) fail(400, "Select an active team member");
  return businessMember(u!.id);
}
async function business(id: unknown) {
  if (!id) return businessId();
  if (id !== businessId()) fail(403, "Use the selected business workspace");
  const b = await db.business.findUnique({ where: { id: String(id) } });
  if (!b) fail(400, "Business not found");
  return b!.id;
}
export async function authenticate(token: string | undefined) {
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { id: sessionHash(token) },
    include: { user: true },
  });
  return s && s.expiresAt > new Date() && s.user.active ? s.user : null;
}
export async function login(email: unknown, password: unknown, ip: string) {
  const address = text(email, "Email", 254).toLowerCase();
  const pass = text(password, "Password", 200);
  const key = `${ip}:${address}`;
  const attempt = await db.loginAttempt.findUnique({ where: { key } });
  if (attempt && attempt.resetAt > new Date() && attempt.count >= 10)
    fail(429, "Too many login attempts. Try again in 15 minutes.");
  const u = await db.user.findUnique({ where: { email: address } });
  if (!u?.active || !verifyPassword(pass, u.passwordHash)) {
    await db.loginAttempt.upsert({
      where: { key },
      create: { key, resetAt: new Date(Date.now() + 900000) },
      update:
        !attempt || attempt.resetAt < new Date()
          ? { count: 1, resetAt: new Date(Date.now() + 900000) }
          : { count: { increment: 1 } },
    });
    fail(401, "Email or password is incorrect");
  }
  await db.loginAttempt.deleteMany({ where: { key } });
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      id: sessionHash(token),
      userId: u!.id,
      expiresAt: new Date(Date.now() + 86400000),
    },
  });
  return { token, user: publicUser(u!) };
}
export async function snapshot(u: User) {
  const selected = businessId(),
    activeBusiness = currentBusiness();
  await materializeRecurringTasks(selected);
  const [
    users,
    businesses,
    tasks,
    records,
    approvals,
    messages,
    notifications,
    timeEntries,
    activity,
    revisions,
    email,
    scheduleSeries,
  ] = await Promise.all([
    db.user.findMany({
      where: {
        OR: [
          { id: activeBusiness.ownerId! },
          { memberships: { some: { businessId: selected } } },
        ],
      },
      orderBy: { name: "asc" },
    }),
    accessibleBusinesses(u),
    db.task.findMany({
      where: { businessId: selected },
      include: {
        comments: { orderBy: { createdAt: "asc" } },
        reviewRequests: { orderBy: { createdAt: "desc" } },
        processSteps: { orderBy: { position: "asc" } },
        attachments: {
          select: {
            id: true,
            name: true,
            mime: true,
            size: true,
            uploadedBy: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
        userPreferences: { where: { userId: u.id } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.record.findMany({
      where: {
        businessId: selected,
        ...(isExecutive(u)
          ? {}
          : {
              OR: [
                {
                  center: "Executive",
                  module: { in: goalModules },
                  ownerId: u.id,
                },
                ...(canCenter(u, "Operations")
                  ? [
                      {
                        center: "Executive",
                        module: projectModule,
                        ...(manages(u)
                          ? {}
                          : { OR: [{ ownerId: u.id }, { creatorId: u.id }] }),
                      },
                    ]
                  : []),
                { center: { in: [u.center, ...u.centerAccess] } },
                { approvals: { some: { approverId: u.id } } },
              ],
            }),
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.approval.findMany({
      where: {
        businessId: selected,
        ...(isExecutive(u)
          ? {}
          : { OR: [{ requesterId: u.id }, { approverId: u.id }] }),
      },
      orderBy: { createdAt: "desc" },
    }),
    db.message.findMany({
      where: {
        businessId: selected,
        OR: [{ senderId: u.id }, { recipientId: u.id }],
      },
      orderBy: { createdAt: "desc" },
    }),
    db.notification.findMany({
      where: { businessId: selected, userId: u.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.timeEntry.findMany({
      where: {
        task: { businessId: selected },
        ...(!isExecutive(u) &&
        !["HR_MANAGER", "OPERATIONS_MANAGER"].includes(u.role)
          ? { userId: u.id }
          : {}),
      },
      orderBy: { startedAt: "desc" },
    }),
    db.audit.findMany({
      where: {
        businessId: selected,
        ...(isExecutive(u)
          ? {}
          : manages(u)
            ? { OR: [{ actorId: u.id }, { center: u.center }] }
            : { actorId: u.id }),
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    revisionSnapshot(u),
    marketingEmailSnapshot(u),
    db.scheduleSeries.findMany({
      where: { businessId: selected },
      orderBy: [{ startsOn: "asc" }, { title: "asc" }],
    }),
  ]);
  const visibleTasks = tasks.filter(
    (task) =>
      canViewTask(u, task) ||
      (canReceiveTaskReview(u, task) &&
        task.reviewRequests.some(
          (request) =>
            request.reviewerId === u.id && request.status !== "Cancelled",
        )),
  );
  const taskHistory = await db.audit.findMany({
    where: {
      businessId: selected,
      entityId: { in: visibleTasks.map((task) => task.id) },
    },
    orderBy: { createdAt: "asc" },
  });
  const withHistory = visibleTasks.map((task) => ({
    ...task,
    reviewAccessOnly: !canTask(u, task),
    following: task.userPreferences[0]?.following ?? false,
    favorite: task.userPreferences[0]?.favorite ?? false,
    userPreferences: undefined,
    history: taskHistory.filter((entry) => entry.entityId === task.id),
  }));
  return {
    ...revisions,
    ...email,
    taskCustomization: readTaskCustomization(activeBusiness.taskCustomization),
    taskCustomizationVersion: activeBusiness.taskCustomizationVersion,
    personalWorkspace: await personalWorkspaceSnapshot(u),
    taskApiKeys: await db.taskApiKey.findMany({
      where: { businessId: selected, userId: u.id },
      select: {
        id: true,
        label: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    scheduleSeries,
    peopleIdentities:
      canCenter(u, "Technology") || canCenter(u, "HR")
        ? await db.record.findMany({
            where: {
              businessId: selected,
              module: "People Directory",
              archived: false,
            },
            select: { id: true, title: true },
          })
        : [],
    user: publicUser(u),
    users: await Promise.all(
      users.map(async (person) => {
        const membership = await db.businessMembership.findUnique({
          where: {
            businessId_userId: { businessId: selected, userId: person.id },
          },
        });
        return {
          ...publicUser(person),
          role:
            person.id === activeBusiness.ownerId
              ? "EXECUTIVE"
              : (membership?.role ?? person.role),
          center:
            person.id === activeBusiness.ownerId
              ? "Executive"
              : (membership?.center ?? person.center),
          centerAccess: membership?.centerAccess ?? [],
          active:
            person.active &&
            (person.id === activeBusiness.ownerId || !!membership?.active),
          accountManaged:
            (person.managerId === activeBusiness.ownerId ||
              person.id === activeBusiness.ownerId) &&
            !(person.role === "EXECUTIVE" && person.id !== u.id),
        };
      }),
    ),
    businesses: [...businesses].sort((a, b) =>
      a.id === selected
        ? -1
        : b.id === selected
          ? 1
          : a.name.localeCompare(b.name),
    ),
    activeBusinessId: selected,
    isBusinessOwner: activeBusiness.ownerId === u.id,
    memberships: await db.businessMembership.findMany({
      where: { businessId: selected },
    }),
    taskStatusOptions: statusOptions(activeBusiness.taskStatusOptions),
    taskStatusVersion: activeBusiness.taskStatusVersion,
    tasks: withHistory.filter((task) => !task.archived),
    archivedTasks: withHistory.filter((task) => task.archived),
    records: records.filter(
      (r) =>
        canAction(u, r.center, "view") &&
        (recordAccess(u, r) ||
          (r.module === "Content Studio" &&
            canCenter(u, r.center) &&
            scopeAllows(u, r.center, r)) ||
          (canCenter(u, "Operations") &&
            r.center === "Operations" &&
            publishedProcess(r)) ||
          approvals.some((a) => a.recordId === r.id && a.approverId === u.id)),
    ),
    approvals: approvals.filter((a) =>
      canAction(
        u,
        records.find((r) => r.id === a.recordId)?.center ??
          tasks.find((t) => t.id === a.taskId)?.center ??
          a.center ??
          "Executive",
        "view",
      ),
    ),
    messages,
    notifications,
    timeEntries,
    activity: activity.filter(
      (a) =>
        canAction(u, a.center, "view") &&
        scopeAllows(u, a.center, { creatorId: a.actorId }),
    ),
  };
}
export async function mutate(
  u: User,
  action: string,
  b: Record<string, unknown>,
  integration?: { reference: string; hash: string },
) {
  if (action === "logout") {
    await db.session.deleteMany({ where: { id: String(b.sessionId) } });
    return {};
  }
  if (action === "password") {
    requireThat(
      verifyPassword(
        text(b.currentPassword, "Current password", 200),
        u.passwordHash,
      ),
      "Current password is incorrect",
    );
    const p = text(b.password, "New password", 200);
    if (p.length < 12) fail(400, "Use at least 12 characters");
    await db.user.update({
      where: { id: u.id },
      data: { passwordHash: hashPassword(p) },
    });
    await db.session.deleteMany({ where: { userId: u.id } });
    return {};
  }
  await assertMutationScope(u, action, b);
  if (["personal-workspace", "profile"].includes(action))
    return personalWorkspaceMutation(u, action, b);
  if (action === "task-summary") return taskSummaryMutation(u, b);
  if (
    [
      "task-review-request",
      "task-review-respond",
      "task-review-cancel",
    ].includes(action)
  )
    return taskReviewRequestMutation(u, action, b);
  if (action === "task-properties") return taskProperties(u, b);
  if (action === "task-configuration") return taskConfiguration(u, b);
  if (action === "tasks-bulk") return bulkTasks(u, b);
  if (action === "task-api-keys") return taskApiKeysMutation(u, b);
  if (action === "workspace-policy") return saveWorkspacePolicy(u, b);
  if (action === "task-preference") return taskPopupMutation(u, action, b);
  await enforceWorkspaceAction(u, action, b);
  if (["task-comment", "task-attachment-remove"].includes(action))
    return taskPopupMutation(u, action, b);
  if (
    ["task-statuses", "task-archive", "task-breakdown", "task-review"].includes(
      action,
    )
  )
    return taskMutation(u, action, b);
  if (action === "memberships") return manageMembership(u, b);
  if (action.startsWith("email-")) return marketingMutation(u, action, b);
  if (action.startsWith("calendar-") || action === "backlog-import")
    return planningMutation(u, action, b);
  if (action === "hire-candidate") {
    requireThat(canCenter(u, "HR") && manages(u));
    const candidate = await db.record.findFirst({
      where: {
        id: String(b.id),
        businessId: businessId(),
        module: "Talent Management",
        archived: false,
      },
    });
    if (!candidate) fail(404, "Candidate not found");
    requireThat(recordAccess(u, candidate!));
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":workspace"}))::text`;
      const config = await tx.business.findUniqueOrThrow({
        where: { id: businessId() },
      });
      if (!moduleEnabled(config.workspaceConfig, "Talent Management"))
        fail(409, "Hiring is disabled");
      const people = await tx.record.findMany({
        where: { businessId: businessId(), module: "People Directory" },
      });
      const existing = people.find(
        (p) =>
          (p.fields as Record<string, unknown>).sourceCandidate ===
          candidate!.id,
      );
      if (existing) return existing;
      const fields = candidate!.fields as Record<string, string>;
      if (fields.stage !== "Offer")
        fail(409, "Record the offer before handing this candidate into People");
      const changed = await tx.record.updateMany({
        where: { id: candidate!.id, version: Number(b.version) },
        data: {
          status: "Completed",
          fields: { ...fields, stage: "Hired" },
          version: { increment: 1 },
        },
      });
      if (!changed.count) fail(409, "Candidate changed; reload before hiring");
      const person = await tx.record.create({
        data: {
          businessId: businessId(),
          center: "HR",
          module: "People Directory",
          title: fields.candidate,
          description:
            "Hired from the existing candidate record. Create onboarding work from People.",
          ownerId: candidate!.ownerId,
          creatorId: u.id,
          status: "Active",
          fields: {
            relationship: "Employee",
            email: fields.email,
            position: fields.position,
            sourceCandidate: candidate!.id,
          },
        },
      });
      await tx.audit.create({
        data: {
          businessId: businessId(),
          actorId: u.id,
          action: "Candidate handed into People",
          entityId: person.id,
          center: "HR",
          details: candidate!.id,
        },
      });
      return person;
    });
  }
  if (action === "operations-records") {
    requireThat(canCenter(u, "Operations"));
    const existing = b.id
      ? await db.record.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !existing) fail(404, "Record not found");
    if (existing)
      requireThat(
        recordAccess(u, existing) &&
          (existing.center === "Operations" ||
            canAccessLegacyProject(u, existing)),
      );
    const module = existing?.module ?? String(b.module);
    if (!operationsModules.includes(module))
      fail(400, "Choose an Operations function");
    if ([projectModule, processModule].includes(module))
      requireThat(canManageOperations(u));
    const responsible = await owner(b.ownerId);
    requireThat(
      canCenter(responsible, "Operations"),
      "Choose an owner with Operations access",
    );
    const fields = {
      ...((existing?.fields as Record<string, unknown>) ?? {}),
      ...((b.fields as Record<string, unknown>) ?? {}),
    };
    if (module === projectModule) {
      text(b.description, "Project outcome");
      if (!date(b.dueDate)) fail(400, "A project target date is required");
    }
    if (module === issueModule) {
      fields.kind ??= "Issue";
      text(fields.mitigation, "Response or mitigation");
    }
    if (module === "Business Operations")
      text(fields.outcome, "Delivery outcome");
    if (module === "Service Delivery" && !existing && !fields.contactId)
      fail(400, "Choose a customer for this service delivery");
    if (module === "Service Delivery" && fields.contactId) {
      const contact = await db.contact.findFirst({
        where: {
          id: String(fields.contactId),
          businessId: businessId(),
          stage: "Client",
          archived: false,
        },
      });
      if (!contact) fail(400, "Choose an active customer in this business");
      fields.client = contact!.name;
    }
    return mutate(u, "records", {
      ...b,
      center: existing?.center ?? "Operations",
      module,
      fields,
    });
  }
  if (action === "process-check") {
    const task = await db.task.findUnique({
      where: { id: String(b.id) },
      include: { processSteps: { orderBy: { position: "asc" } } },
    });
    if (!task) fail(404, "Assignment not found");
    if (task!.archived) fail(409, "Restore this task before making changes");
    requireThat(task!.businessId === businessId() && canTask(u, task!));
    if (["In review", "Done", "Cancelled"].includes(task!.status))
      fail(409, "The checklist is locked during review or after closure");
    const step = task!.processSteps.find((item) => item.id === b.stepId);
    if (!step) fail(404, "Checklist step not found");
    if (typeof b.done !== "boolean")
      fail(400, "Choose whether the step is complete");
    if (
      b.done &&
      task!.processSteps.some(
        (item) => item.position < step!.position && !item.done,
      )
    )
      fail(409, "Complete the earlier steps first");
    if (
      !b.done &&
      task!.processSteps.some(
        (item) => item.position > step!.position && item.done,
      )
    )
      fail(409, "Undo later steps before reopening this step");
    const evidence = b.done ? optional(b.evidence, 2000) : step!.evidence;
    if (b.done && step!.requiresEvidence && !evidence)
      fail(400, "Add completion evidence for this step");
    if (task!.version !== Number(b.version))
      fail(409, "Assignment changed. Refresh and try again.");
    await db.$transaction(async (tx) => {
      const lock = await tx.task.updateMany({
        where: {
          id: task!.id,
          version: task!.version,
          status: { notIn: ["In review", "Done", "Cancelled"] },
        },
        data: { version: { increment: 1 } },
      });
      if (!lock.count) fail(409, "Assignment changed. Refresh and try again.");
      await tx.taskProcessStep.update({
        where: { id: step!.id },
        data: {
          done: b.done as boolean,
          evidence,
          completedAt: b.done ? new Date() : null,
        },
      });
      await notifyTaskParticipants(
        tx,
        u,
        task!,
        b.done ? "completed a process step" : "reopened a process step",
      );
    });
    await audit(
      u,
      b.done ? "Process step completed" : "Process step reopened",
      task!.id,
      task!.center,
      step!.title,
    );
    return db.task.findUniqueOrThrow({
      where: { id: task!.id },
      include: { processSteps: { orderBy: { position: "asc" } } },
    });
  }
  if (action === "goal-progress") {
    const record = await db.record.findUnique({ where: { id: String(b.id) } });
    if (!record) fail(404, "Goal not found");
    requireThat(
      record!.businessId === businessId() &&
        record!.center === "Executive" &&
        goalModules.includes(record!.module) &&
        (isExecutive(u) || record!.ownerId === u.id),
    );
    if (
      record!.archived ||
      ["In review", "Approved", "Completed"].includes(record!.status)
    )
      fail(409, "This goal is closed or locked for review");
    if (
      Object.keys(b).some(
        (key) => !["id", "version", "progress", "businessId"].includes(key),
      )
    )
      fail(400, "Use goal progress to report progress only");
    if (b.progress === undefined || b.progress === null || b.progress === "")
      fail(400, "Enter reported progress");
    if (!Number.isInteger(Number(b.version)) || Number(b.version) < 1)
      fail(400, "A goal version is required");
    const progress = numeric(b.progress);
    if (progress > 100) fail(400, "Progress must be 0–100");
    const changed = await db.record.updateMany({
      where: {
        id: record!.id,
        version: Number(b.version),
        archived: false,
        status: { notIn: ["In review", "Approved", "Completed"] },
        ...(isExecutive(u) ? {} : { ownerId: u.id }),
      },
      data: {
        fields: { ...(record!.fields as Prisma.JsonObject), progress },
        version: { increment: 1 },
      },
    });
    if (!changed.count) fail(409, "Goal changed. Refresh and try again.");
    await audit(
      u,
      "Goal progress reported",
      record!.id,
      "Executive",
      `${record!.title}: ${progress}%`,
    );
    if (record!.creatorId !== u.id)
      await notify(
        record!.creatorId,
        `${u.name} reported ${progress}% progress on “${record!.title}”`,
        undefined,
        undefined,
        record!.id,
      );
    return db.record.findUniqueOrThrow({ where: { id: record!.id } });
  }
  if (action === "goals" || action === "executive-decisions") {
    requireThat(
      isExecutive(u),
      "Only an executive can manage business goals and recorded decisions",
    );
    const existing = b.id
      ? await db.record.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !existing) fail(404, "Record not found");
    if (
      existing &&
      (!Number.isInteger(Number(b.version)) || Number(b.version) < 1)
    )
      fail(400, "A record version is required");
    if (existing)
      requireThat(existing.center === "Executive" && recordAccess(u, existing));
    const module =
      existing?.module ??
      (action === "goals" ? "Business Strategy" : "Executive Affairs");
    if (
      action === "goals"
        ? !goalModules.includes(module)
        : module !== "Executive Affairs"
    )
      fail(400, "Choose a record from this workspace");
    if (!b.fields || typeof b.fields !== "object" || Array.isArray(b.fields))
      fail(400, "Enter the goal or decision details");
    const fields = {
      ...((existing?.fields as Record<string, unknown>) ?? {}),
      ...(b.fields as Record<string, unknown>),
    };
    if (action === "goals") {
      fields.target = text(
        fields.target ?? fields.outcome,
        "Measurable target",
      );
      fields.metric = text(fields.metric, "Success measure");
      if (!date(b.dueDate)) fail(400, "A target date is required");
      fields.priority ??= "Normal";
      fields.progress ??= 0;
    } else {
      if (fields.sourceRecordId && fields.sourceTaskId)
        fail(400, "Choose one supporting source");
      fields.rationale = text(fields.rationale, "Decision rationale");
      if (b.status === "Completed")
        fields.outcome = text(fields.outcome, "Decision outcome");
    }
    return mutate(u, "records", { ...b, center: "Executive", module, fields });
  }
  if (action === "tasks") {
    if (integration) {
      const prior = await db.task.findUnique({
        where: {
          businessId_importReference: {
            businessId: businessId(),
            importReference: integration.reference,
          },
        },
      });
      if (prior) {
        if (
          prior.creatorId !== u.id ||
          prior.integrationRequestHash !== integration.hash ||
          !canTask(u, prior)
        )
          fail(
            409,
            "This request ID was already used for another task payload",
          );
        return prior;
      }
    }
    const existing = b.id
      ? await db.task.findUnique({
          where: { id: String(b.id) },
          include: { processSteps: true },
        })
      : null;
    if (b.id && !existing) fail(404, "Task not found");
    if (existing && existing.version !== Number(b.version))
      fail(409, "This task changed. Refresh and try again.");
    if (b.patch !== undefined) {
      if (
        !existing ||
        !b.patch ||
        typeof b.patch !== "object" ||
        Array.isArray(b.patch)
      )
        fail(400, "Provide a task and a valid field patch");
      const patch = b.patch as Record<string, unknown>;
      const allowed = [
        "title",
        "description",
        "assigneeId",
        "assigneeIds",
        "priority",
        "dueDate",
        "startDate",
        "recurrence",
        "estimatedHours",
        "status",
        "evidence",
        "delayReason",
        "center",
      ];
      if (
        !Object.keys(patch).length ||
        Object.keys(patch).some((key) => !allowed.includes(key))
      )
        fail(400, "Choose editable task fields");
      b = {
        ...existing!,
        status: existing!.statusLabel || existing!.status,
        ...patch,
        id: existing!.id,
        version: b.version,
      };
    }
    if (existing && (b.processId || b.projectId))
      fail(400, "Start process runs or attach work from the project planner");
    if (!existing && b.processId && b.processRunKey) {
      const prior = await db.task.findUnique({
        where: {
          businessId_processRunKey: {
            businessId: businessId(),
            processRunKey: String(b.processRunKey),
          },
        },
      });
      if (prior) {
        requireThat(
          prior.creatorId === u.id &&
            prior.processRecordId === b.processId &&
            canTask(u, prior),
        );
        return prior;
      }
    }
    if (existing) {
      requireThat(canTask(u, existing));
      if (existing.archived)
        fail(409, "Restore this task before making changes");
    }
    const parent =
      !existing && b.parentTaskId
        ? await db.task.findFirst({
            where: {
              id: String(b.parentTaskId),
              businessId: businessId(),
              archived: false,
            },
          })
        : null;
    if (!existing && b.parentTaskId && (!parent || !canTask(u, parent)))
      fail(403, "Choose an accessible parent task in this business");
    if (parent && ["Done", "Cancelled", "In review"].includes(parent.status))
      fail(409, "Reopen the parent task before adding subtasks");
    if (parent) {
      let ancestor = parent;
      const visited = new Set([parent.id]);
      while (ancestor.parentTaskId) {
        const next = await db.task.findFirst({
          where: {
            id: ancestor.parentTaskId,
            businessId: businessId(),
            archived: false,
          },
        });
        if (!next || !canTask(u, next))
          fail(403, "Parent task is not accessible");
        if (["Done", "Cancelled", "In review"].includes(next!.status))
          fail(409, "Reopen ancestor tasks before adding subtasks");
        if (visited.has(next!.id) || visited.size >= 5)
          fail(400, "Use at most five subtask levels");
        visited.add(next!.id);
        ancestor = next!;
      }
    }
    const c = text(b.center ?? existing?.center, "Center");
    if (parent && c !== parent.center)
      fail(400, "Subtasks must use their parent's center");
    if (existing?.parentTaskId) {
      const parentTask = await db.task.findUnique({
        where: { id: existing.parentTaskId },
      });
      if (parentTask && c !== parentTask.center)
        fail(400, "Subtasks must use their parent's center");
    }
    if (!centers.includes(c as (typeof centers)[number]))
      fail(400, "Invalid center");
    if (
      existing &&
      c !== existing.center &&
      (await db.task.count({ where: { parentTaskId: existing.id } }))
    )
      fail(
        409,
        "Move or delete the subtasks before moving their parent to another center",
      );
    const a = await owner(b.assigneeId ?? existing?.assigneeId);
    const requestedIds =
      b.assigneeIds === undefined
        ? existing
          ? taskAssignees(existing)
          : [a.id]
        : b.assigneeIds;
    if (
      !Array.isArray(requestedIds) ||
      requestedIds.length > 30 ||
      requestedIds.some((id) => typeof id !== "string")
    )
      fail(400, "Choose at most 30 assignees");
    const assigneeIds = [...new Set([a.id, ...(requestedIds as string[])])];
    const assignees = await Promise.all(assigneeIds.map((id) => owner(id)));
    for (const assignee of assignees)
      requireThat(
        canAction(assignee, c, "view") &&
          scopeAllows(assignee, c, {
            assigneeId: a.id,
            assigneeIds,
            creatorId: existing?.creatorId ?? u.id,
          }),
        "Assignee does not have permission to access this work",
      );
    const manager =
      isExecutive(u) ||
      (manages(u) &&
        (canCenter(u, c) ||
          (u.role === "OPERATIONS_MANAGER" &&
            !["Executive", "HR", "Finance"].includes(c))));
    if (!existing)
      requireThat(
        manager ||
          (a.id === u.id && c === u.center) ||
          (parent && canTask(u, parent)),
      );
    if (!manager && existing)
      requireThat(
        JSON.stringify([...assigneeIds].sort()) ===
          JSON.stringify(taskAssignees(existing).sort()),
        "Only managers can change task assignments",
      );
    if (existing && !manager) {
      requireThat(
        a.id === existing.assigneeId &&
          c === existing.center &&
          (b.businessId || null) === existing.businessId,
        "Only managers can change task assignments or centers",
      );
    }
    if (existing && !manager && existing.creatorId !== u.id) {
      requireThat(
        b.title === existing.title &&
          optional(b.description) === existing.description &&
          (b.businessId || null) === existing.businessId &&
          (date(b.dueDate)?.toISOString() ?? null) ===
            (existing.dueDate?.toISOString() ?? null) &&
          (b.startDate === undefined
            ? (existing.startDate?.toISOString() ?? null)
            : (date(b.startDate)?.toISOString() ?? null)) ===
            (existing.startDate?.toISOString() ?? null) &&
          (b.recurrence ?? existing.recurrence) === existing.recurrence &&
          b.priority === existing.priority &&
          numeric(b.estimatedHours) === existing.estimatedHours,
        "Only managers can change task assignments or planning",
      );
    }
    const review = taskReviewSettings(
      existing,
      b.requiresReview,
      manager,
      currentBusiness().ownerId!,
      u.id,
    );
    const requestedStatus = submissionStatus(
      text(b.status ?? "To do", "Status"),
      statusOptions(currentBusiness().taskStatusOptions),
      u,
      {
        ...(existing ?? {
          status: "To do",
          creatorId: u.id,
          assigneeId: a.id,
          assigneeIds,
        }),
        ...review,
      },
    );
    const options = statusOptions(currentBusiness().taskStatusOptions);
    const option = options.find((item) => item.name === requestedStatus);
    const status = option?.state ?? requestedStatus;
    if (!option && !taskStatuses.includes(status))
      fail(400, "Invalid task status");
    // Explicit labels select custom statuses; canonical stages remain stable for existing integrations.
    const statusLabel =
      option?.name ??
      options.find((item) => item.state === status)?.name ??
      status;
    if (
      ["Done", "In review"].includes(status) &&
      existing &&
      !manager &&
      !taskAssignees(existing).includes(u.id)
    )
      fail(403, "Only an assignee or manager can complete this task");
    if (status === "In review") {
      review.requiresReview = true;
      review.reviewerId = currentBusiness().ownerId!;
    }
    if (
      ["In review", "Done"].includes(status) &&
      (existing?.processSteps ?? []).some((step) => !step.done)
    )
      fail(
        409,
        "Complete the process checklist before submitting or accepting delivery",
      );
    if (["In review", "Done"].includes(status) && existing) {
      if (
        taskItems(existing.checklist).some((item) => !item.done) ||
        taskItems(existing.milestones).some((item) => !item.done) ||
        (await db.task.count({
          where: {
            parentTaskId: existing.id,
            archived: false,
            status: { notIn: ["Done", "Cancelled"] },
          },
        }))
      )
        fail(
          409,
          "Complete the checklist, milestones, and subtasks before submitting delivery",
        );
    }
    let process = null;
    if (!existing && b.processId) {
      requireThat(canCenter(u, "Operations"));
      process = await db.record.findFirst({
        where: {
          id: String(b.processId),
          businessId: businessId(),
          center: "Operations",
          module: processModule,
        },
      });
      if (!process || !publishedProcess(process))
        fail(400, "Choose an active process in this business");
      if (process!.version !== Number(b.processVersion))
        fail(409, "Process changed. Reload before starting work.");
      text(b.processRunKey, "Process run reference", 200);
      if (["In review", "Done"].includes(status))
        fail(
          409,
          "Complete the process checklist before submitting delivery for review",
        );
      const steps = procedureSteps(process!.fields as Record<string, unknown>);
      if (
        !steps.length ||
        steps.length > 50 ||
        steps.some((step) => step.length > 500)
      )
        fail(400, "The process needs 1–50 valid steps");
    }
    const project =
      !existing && b.projectId
        ? await db.record.findFirst({
            where: {
              id: String(b.projectId),
              businessId: businessId(),
              module: projectModule,
            },
          })
        : null;
    if (b.projectId && !project) fail(400, "Choose a project in this business");
    if (project) {
      requireThat(canManageOperations(u) && recordAccess(u, project));
      if (project.archived || !["Draft", "Active"].includes(project.status))
        fail(409, "This project is closed or locked for review");
      if (
        linkedIds((project.fields as Record<string, unknown>).linkedTaskIds)
          .length >= 50
      )
        fail(
          400,
          "Manage the project's existing assignment links before adding more",
        );
      if (project.version !== Number(b.projectVersion))
        fail(409, "Project changed. Refresh before adding work.");
    }
    const taskConfig = readTaskCustomization(
      currentBusiness().taskCustomization,
    );
    const customFields = validateFieldValues(
      b.customFields ?? existing?.customFields ?? {},
      taskConfig.fields,
      ["In review", "Done"].includes(status),
    );
    for (const field of taskConfig.fields.filter(
      (field) => field.type === "people",
    ))
      for (const id of (customFields[field.id] as string[] | null) ?? [])
        await businessMember(id);
    const taskType = String(b.taskType ?? existing?.taskType ?? "Task");
    if (!taskConfig.types.includes(taskType))
      fail(400, "Choose a configured task type");
    if (
      ["In review", "Done"].includes(status) &&
      existing?.dependencyIds.length &&
      (await db.task.count({
        where: {
          businessId: businessId(),
          id: { in: existing.dependencyIds },
          status: { notIn: ["Done", "Cancelled"] },
        },
      }))
    )
      fail(409, "Complete dependencies before submitting delivery");
    const data = {
      ...review,
      customFields: customFields as Prisma.InputJsonValue,
      taskType,
      tags:
        b.tags === undefined ? (existing?.tags ?? []) : stringList(b.tags, 20),
      ...(!existing && b.checklist
        ? { checklist: taskItems(b.checklist) }
        : {}),
      title: text(b.title, "Title", 200),
      description: optional(b.description),
      center: c,
      businessId: await business(b.businessId),
      assigneeId: a.id,
      assigneeIds,
      ...(!existing && integration
        ? {
            importReference: integration.reference,
            integrationRequestHash: integration.hash,
          }
        : {}),
      status,
      statusLabel,
      reviewOutcome:
        status === "Done"
          ? existing?.status === "Done" && existing.reviewOutcome === "Accepted"
            ? "Accepted"
            : "Completed"
          : status === "In review"
            ? "Awaiting review"
            : ["Changes requested", "Rejected"].includes(
                  existing?.reviewOutcome ?? "",
                )
              ? existing!.reviewOutcome
              : "",
      priority: text(b.priority ?? "Normal", "Priority"),
      startDate:
        b.startDate === undefined
          ? (existing?.startDate ?? null)
          : date(b.startDate),
      recurrence: recurrenceValue(
        b.recurrence ?? existing?.recurrence ?? "None",
      ),
      dueDate: date(b.dueDate),
      estimatedHours: numeric(b.estimatedHours),
      evidence: optional(b.evidence, 2000),
      delayReason: optional(b.delayReason),
    };
    if (data.startDate && data.dueDate && data.startDate > data.dueDate)
      fail(400, "Due date must be on or after the start date");
    validateRecurringDates(data.recurrence, data.startDate, data.dueDate);
    if (!["Low", "Normal", "High", "Critical"].includes(data.priority))
      fail(400, "Invalid priority");
    if (data.evidence && !/^https?:\/\//.test(data.evidence))
      fail(400, "Evidence must be an HTTP or HTTPS URL");
    if (
      ["Done", "In review"].includes(status) &&
      !existing &&
      b.checklist &&
      taskItems(b.checklist).some((item) => !item.done)
    )
      fail(409, "Complete the checklist before completing this task");
    const finishTask = async (
      tx: Prisma.TransactionClient,
      saved: StoredTask,
    ) => {
      await tx.audit.create({
        data: {
          actorId: u.id,
          businessId: businessId(),
          entityId: saved.id,
          center: c,
          action: existing ? "Task updated" : "Task assigned",
          details: existing
            ? JSON.stringify({
                before: {
                  requiresReview: existing.requiresReview,
                  reviewerId: existing.reviewerId,
                  title: existing.title,
                  description: existing.description,
                  center: existing.center,
                  reviewOutcome: existing.reviewOutcome,
                  assigneeIds: taskAssignees(existing),
                  status: existing.status,
                  statusLabel: existing.statusLabel,
                  dueDate: existing.dueDate,
                  startDate: existing.startDate,
                  recurrence: existing.recurrence,
                  evidence: existing.evidence,
                  priority: existing.priority,
                  estimatedHours: existing.estimatedHours,
                  delayReason: existing.delayReason,
                  customFields: existing.customFields,
                  tags: existing.tags,
                  taskType: existing.taskType,
                },
                after: data,
              })
            : `${saved.title}: ${statusLabel}`,
        },
      });
      await tx.notification.createMany({
        data: [
          ...new Set([
            ...assigneeIds,
            ...(await taskFollowerIds(saved)),
            saved.creatorId,
            ...(status === "In review" && review.reviewerId
              ? [review.reviewerId]
              : []),
          ]),
        ]
          .filter((id) => id !== u.id)
          .map((userId) => ({
            userId,
            businessId: businessId(),
            taskId: saved.id,
            title: `${u.name} ${existing ? "updated" : "assigned"} “${saved.title}” · ${statusLabel}`,
          })),
      });
      return saved;
    };
    let t;
    if (existing) {
      t = await db.$transaction(async (tx) => {
        const updated = await tx.task.updateMany({
          where: {
            id: existing.id,
            version: Number(b.version),
            archived: false,
          },
          data: { ...data, version: { increment: 1 } },
        });
        if (!updated.count)
          fail(409, "This task changed. Refresh and try again.");
        return finishTask(
          tx,
          await tx.task.findUniqueOrThrow({ where: { id: existing.id } }),
        );
      });
    } else {
      try {
        t = await db.$transaction(async (tx) => {
          if (parent) {
            const lock = await tx.task.updateMany({
              where: {
                id: parent.id,
                version: parent.version,
                archived: false,
                status: { notIn: ["Done", "Cancelled", "In review"] },
              },
              data: { version: { increment: 1 } },
            });
            if (!lock.count)
              fail(
                409,
                "Parent task changed. Refresh before adding a subtask.",
              );
          }
          const created = await tx.task.create({
            data: {
              ...data,
              creatorId: u.id,
              parentTaskId: parent?.id,
              ...(process
                ? {
                    processRecordId: process.id,
                    processRevision: String(
                      (process.fields as Record<string, unknown>).revision,
                    ),
                    processContext: {
                      instructions: process.description,
                      roles: String(
                        (process.fields as Record<string, unknown>).roles ?? "",
                      ),
                      documentation: String(
                        (process.fields as Record<string, unknown>)
                          .documentation ?? "",
                      ),
                    },
                    processRunKey: String(b.processRunKey),
                    processSteps: {
                      create: procedureSteps(
                        process.fields as Record<string, unknown>,
                      ).map((title, position) => ({
                        title,
                        position,
                        requiresEvidence:
                          (process.fields as Record<string, unknown>)
                            .evidenceRequired === "Yes",
                      })),
                    },
                  }
                : {}),
            },
          });
          if (project) {
            const fields = project.fields as Record<string, unknown>;
            const changed = await tx.record.updateMany({
              where: {
                id: project.id,
                version: project.version,
                archived: false,
                status: { in: ["Draft", "Active"] },
              },
              data: {
                fields: {
                  ...fields,
                  linkedTaskIds: [
                    ...new Set([
                      ...linkedIds(fields.linkedTaskIds),
                      created.id,
                    ]),
                  ].join(","),
                } as Prisma.InputJsonValue,
                version: { increment: 1 },
              },
            });
            if (!changed.count)
              fail(409, "Project changed. Refresh before adding work.");
          }
          return finishTask(tx, created);
        });
      } catch (error) {
        if (integration && (error as { code?: string }).code === "P2002") {
          const prior = await db.task.findUnique({
            where: {
              businessId_importReference: {
                businessId: businessId(),
                importReference: integration.reference,
              },
            },
          });
          if (
            prior &&
            prior.creatorId === u.id &&
            prior.integrationRequestHash === integration.hash &&
            canTask(u, prior)
          )
            return prior;
          fail(
            409,
            "This request ID was already used for another task payload",
          );
        }
        if (process && (error as { code?: string }).code === "P2002") {
          const prior = await db.task.findUnique({
            where: {
              businessId_processRunKey: {
                businessId: businessId(),
                processRunKey: String(b.processRunKey),
              },
            },
          });
          if (
            prior &&
            prior.creatorId === u.id &&
            prior.processRecordId === process.id &&
            canTask(u, prior)
          )
            return prior;
        }
        throw error;
      }
    }
    return t;
  }
  if (action === "comments") return addTaskComment(u, b);

  if (action === "records") {
    const r = b.id
      ? await db.record.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !r) fail(404, "Record not found");
    if (r) requireThat(recordAccess(u, r));
    const center = text(b.center, "Center"),
      module = text(b.module, "Module");
    requireThat(canCenter(u, center) || (!!r && canAccessLegacyProject(u, r)));
    if (!modules[center]?.includes(module)) fail(400, "Invalid module");
    if (r)
      requireThat(
        r.center === center && r.module === module,
        "Record center and module cannot change",
      );
    if (
      r?.status === "In review" ||
      r?.status === "Approved" ||
      (r?.module === "Content Studio" &&
        (r.fields as Record<string, unknown>).publicationStatus === "Posted")
    )
      fail(
        409,
        "Reviewed records are locked. Create a revision for new changes.",
      );
    const a = await owner(b.ownerId);
    requireThat(manages(u) || a.id === u.id);
    requireThat(scopeAllows(u, center, { ownerId: a.id, creatorId: u.id }));
    if (
      !isExecutive(u) &&
      !canCenter(a, center) &&
      !(
        module === projectModule &&
        canAccessLegacyProject(
          u,
          r ?? { center, module, ownerId: a.id, creatorId: u.id },
        ) &&
        canCenter(a, "Operations")
      )
    )
      fail(400, "Select an owner from this center");
    const raw = (b.fields ?? {}) as Record<string, unknown>;
    const fields: Record<string, string | number> = {};
    for (const f of moduleFields[module] ?? []) {
      const v = raw[f.key];
      if (f.required && (v === undefined || v === ""))
        fail(400, `${f.label} is required`);
      if (v === undefined || v === "") continue;
      if (f.type === "worker") {
        requireThat(canCenter(u, "Technology") || canCenter(u, "HR"));
        const person = await db.record.findFirst({
          where: {
            id: String(v),
            businessId: businessId(),
            module: "People Directory",
            archived: false,
          },
          select: { id: true },
        });
        if (!person) fail(400, "Choose a working profile in this business");
        fields[f.key] = person!.id;
      } else if (f.type === "milestones") {
        fields[f.key] = JSON.stringify(milestones({ milestones: v }, true));
      } else if (f.type === "contact") {
        const contact = await db.contact.findFirst({
          where: {
            id: String(v),
            businessId: businessId(),
            stage: "Client",
            archived: false,
          },
        });
        if (!contact || !canCenter(u, "Operations"))
          fail(400, "Choose an active customer in this business");
        fields[f.key] = contact!.id;
      } else if (
        ["task-links", "initiative-links", "record-link", "task-link"].includes(
          f.type ?? "",
        )
      ) {
        const ids = linkedIds(v);
        if (
          ["record-link", "task-link"].includes(f.type ?? "") &&
          ids.length > 1
        )
          fail(400, "Choose one source record");
        if (f.type === "task-links" || f.type === "task-link") {
          const tasks = await db.task.findMany({
            where: { id: { in: ids }, businessId: businessId() },
          });
          if (
            tasks.length !== ids.length ||
            tasks.some((task) => !canTask(u, task))
          )
            fail(400, "Choose assignments available in this business");
        } else {
          const records = await db.record.findMany({
            where: {
              id: { in: ids },
              businessId: businessId(),
              ...(f.type === "initiative-links"
                ? { module: "Projects & Initiatives" }
                : {}),
            },
          });
          if (
            records.length !== ids.length ||
            records.some(
              (record) => record.id === r?.id || !recordAccess(u, record),
            )
          )
            fail(400, "Choose source records available in this business");
        }
        fields[f.key] = ids.join(",");
      } else if (f.linkedModule) {
        const linked = await db.record.findFirst({
          where: {
            id: text(v, f.label, 200),
            businessId: businessId(),
            module: f.linkedModule,
            archived: false,
          },
        });
        if (!linked)
          fail(
            400,
            `Select a valid ${f.label.toLowerCase()} in this workspace`,
          );
        if (!recordAccess(u, linked!))
          fail(400, "Choose a project you can access");
        fields[f.key] = linked!.id;
        if (f.key === "plan") {
          const plan = linked!.fields as Record<string, string>;
          const before = (r?.fields ?? {}) as Record<string, string>;
          const plannedDay = String(
            raw.plannedOn || raw.scheduledAt || "",
          ).slice(0, 10);
          if (!plannedDay || plannedDay < plan.start || plannedDay > plan.end)
            fail(400, "Choose a publication date within the content plan");
          if (
            ["In review", "Approved"].includes(linked!.status) &&
            (before.plan !== linked!.id ||
              before.scheduledAt !== raw.scheduledAt ||
              before.plannedOn !== raw.plannedOn ||
              r?.title !== b.title ||
              Boolean(b.archived))
          )
            fail(
              409,
              "Reopen the content plan before changing its dates or entries",
            );
        }
      } else if (f.type === "platforms") {
        const platforms = [
          ...new Set(
            Array.isArray(v)
              ? v
              : String(v)
                  .split(",")
                  .map((item) => item.trim()),
          ),
        ];
        if (
          platforms.some(
            (platform) =>
              typeof platform !== "string" ||
              !socialPlatforms.includes(
                platform as (typeof socialPlatforms)[number],
              ),
          )
        )
          fail(400, "Choose supported social platforms");
        fields[f.key] = platforms.join(", ");
      } else if (f.type === "user") {
        fields[f.key] = (await owner(v)).id;
      } else if (f.type === "number") {
        const n = numeric(v);
        if (f.key === "rating" && (n < 1 || n > 5))
          fail(400, "Rating must be 1–5");
        if (f.key === "progress" && n > 100)
          fail(400, "Progress must be 0–100");
        fields[f.key] = n;
      } else {
        const s = text(v, f.label);
        if (f.options && !f.options.includes(s))
          fail(400, `Invalid ${f.label}`);
        if (f.type === "url" && !/^https?:\/\//.test(s))
          fail(400, `${f.label} must use HTTP or HTTPS`);
        if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
          fail(400, "Invalid email");
        if (["date", "datetime-local"].includes(f.type ?? "")) date(s);
        fields[f.key] = s;
      }
    }
    if (
      fields.start &&
      fields.end &&
      new Date(fields.end) < new Date(fields.start)
    )
      fail(400, "End must be after start");
    if (module === processModule) {
      const steps = procedureSteps(fields);
      if (
        !steps.length ||
        steps.length > 50 ||
        steps.some((step) => step.length > 500)
      )
        fail(
          400,
          "Enter 1–50 process steps, one per line, up to 500 characters each",
        );
      const before = (r?.fields ?? {}) as Record<string, unknown>;
      if (
        r &&
        (fields.steps !== before.steps ||
          optional(b.description) !== r.description ||
          (fields.evidenceRequired ?? "No") !==
            (before.evidenceRequired ?? "No")) &&
        fields.revision === before.revision
      )
        fail(
          400,
          "Use a new revision when changing process instructions or steps",
        );
    }
    if (module === issueModule && b.status === "Completed")
      text(fields.resolution, "Resolution or closure rationale");
    if (module === projectModule && b.status === "Completed") {
      if (milestones(fields, true).some((milestone) => !milestone.done))
        fail(409, "Complete the milestones before closing this project");
      const ids = linkedIds(fields.linkedTaskIds);
      const unfinished = await db.task.count({
        where: {
          id: { in: ids },
          businessId: businessId(),
          archived: false,
          status: { notIn: ["Done", "Cancelled"] },
        },
      });
      if (unfinished)
        fail(
          409,
          "Complete or cancel the supporting assignments before closing this project",
        );
    }
    if (module === "Content Studio") {
      const before = (r?.fields ?? {}) as Record<string, unknown>;
      if (before.plan && before.plan !== fields.plan) {
        const oldPlan = await db.record.findFirst({
          where: {
            id: String(before.plan),
            businessId: businessId(),
            module: "Content Plans",
          },
        });
        if (oldPlan && ["In review", "Approved"].includes(oldPlan.status))
          fail(
            409,
            "Reopen the original content plan before removing this item",
          );
      }
      if (
        (fields.plannedOn || fields.scheduledAt) &&
        fields.expiresOn &&
        String(fields.plannedOn || fields.scheduledAt).slice(0, 10) >
          String(fields.expiresOn)
      )
        fail(400, "Publication must be scheduled before content expires");
    }
    if (
      module === "Creator Deliverables" &&
      Number(fields.paid) > 0 &&
      !fields.paymentReference
    )
      fail(400, "Add a payment reference for the recorded amount");
    if (
      module === "Influencer Marketing" &&
      fields.perMonth !== undefined &&
      !Number.isInteger(fields.perMonth)
    )
      fail(400, "Deliverables per month must be a whole number");
    if (
      ["Email Campaigns", "Email Templates"].includes(module) &&
      Boolean(fields.cta) !== Boolean(fields.ctaUrl)
    )
      fail(400, "Enter both the button label and URL");
    if (module === "System Access" && !fields.person && !fields.worker)
      fail(400, "Choose a working profile or a BizCore account");
    if (
      module === "System Access" &&
      fields.externalStatus === "Confirmed" &&
      !fields.confirmation
    )
      fail(
        400,
        "Record provider confirmation before confirming an external change",
      );
    if (
      module === "Technology Support" &&
      b.status === "Completed" &&
      !fields.resolution
    )
      fail(400, "Record the resolution before closing support work");
    if (module === "People Transitions" && b.status === "Completed") {
      if (!fields.confirmation || fields.accessStatus === "Requested")
        fail(
          400,
          "Complete transition evidence and confirm outstanding access administration",
        );
    }
    if (
      module === "People Directory" &&
      fields.startsOn &&
      fields.endsOn &&
      fields.endsOn < fields.startsOn
    )
      fail(400, "End date must follow the start date");
    if (
      module === "Pay Arrangements" &&
      fields.endsOn &&
      fields.endsOn < fields.effectiveOn
    )
      fail(400, "End date must follow the effective date");
    if (
      module === "Talent Management" &&
      fields.stage === "Hired" &&
      (r?.fields as Record<string, unknown> | undefined)?.stage !== "Hired"
    )
      fail(
        400,
        "Use Hire & create People profile to preserve the hiring handoff",
      );
    if (module === "Workforce" && !manages(u) && fields.employeeId !== u.id)
      fail(403, "Record your own availability only");
    if (module === "Payroll & Compensation")
      fields.grossPay = Number(fields.rate ?? 0) * Number(fields.hours ?? 0);
    if (["Balances Due", "Cash Movements", "Budget Plans"].includes(module)) {
      if (
        !Number.isFinite(Number(fields.amount)) ||
        Number(fields.amount) <= 0 ||
        !Number.isSafeInteger(Math.round(Number(fields.amount) * 100))
      )
        fail(400, "Enter a positive supported monetary amount");
      fields.amount = Math.round(Number(fields.amount) * 100) / 100;
    }
    if (
      ["Balances Due", "Cash Movements"].includes(module) &&
      fields.incomeExpense
    ) {
      const source = await db.record.findUniqueOrThrow({
        where: { id: String(fields.incomeExpense) },
      });
      const kind = (source.fields as Record<string, string>).kind;
      const incoming =
        module === "Balances Due"
          ? fields.direction === "Receivable"
          : fields.direction === "In";
      if ((kind === "Revenue" && !incoming) || (kind === "Expense" && incoming))
        fail(400, "Choose an earned / incurred source matching this direction");
    }
    if (module === "Cash Movements") {
      if (Boolean(fields.statementReference) !== Boolean(fields.reconciledOn))
        fail(400, "Enter both the statement reference and reconciliation date");
      if (fields.balance) {
        const balance = await db.record.findUniqueOrThrow({
          where: { id: String(fields.balance) },
        });
        const details = balance.fields as Record<string, string>;
        if (
          (details.direction === "Receivable" ? "In" : "Out") !==
          fields.direction
        )
          fail(400, "Payment direction must match the balance");
        if (
          fields.incomeExpense &&
          details.incomeExpense &&
          fields.incomeExpense !== details.incomeExpense
        )
          fail(
            400,
            "Payment and balance must refer to the same earned / incurred record",
          );
      }
    }
    if (module === "Balances Due" && !b.dueDate)
      fail(400, "Enter the balance due date");
    const status = String(b.status ?? "Draft");
    if (!["Draft", "Active", "Completed"].includes(status))
      fail(400, "Use the approval workflow for review decisions");
    const data = {
      center,
      module,
      title: text(b.title, "Title", 200),
      description: optional(b.description),
      businessId: await business(b.businessId),
      ownerId: a.id,
      status,
      dueDate: date(b.dueDate),
      fields: fields as Prisma.InputJsonValue,
      archived: Boolean(b.archived),
    };
    const result = await db.$transaction(async (tx) => {
      if (module === "Cash Movements") {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":cash"}))::text`;
        const duplicates = await tx.record.findMany({
          where: { businessId: businessId(), module, NOT: { id: r?.id ?? "" } },
        });
        if (
          duplicates.some(
            (item) =>
              (item.fields as Record<string, unknown>).reference ===
              fields.reference,
          )
        )
          fail(
            409,
            "This payment reference is already recorded; open the existing movement",
          );
      }
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":workspace"}))::text`;
      const workspace = await tx.business.findUniqueOrThrow({
        where: { id: businessId() },
      });
      if (
        module === "Finance Register" &&
        fields.kind === "Investment" &&
        !moduleEnabled(workspace.workspaceConfig, "Money & Investments")
      )
        fail(409, "Investment tracking is disabled");
      if (!moduleEnabled(workspace.workspaceConfig, module))
        fail(409, "This capability is disabled");
      if (
        module === "Budget Plans" &&
        !data.archived &&
        ["Active", "Completed"].includes(status)
      ) {
        const plans = await tx.record.findMany({
          where: {
            businessId: businessId(),
            module,
            archived: false,
            status: { in: ["Active", "Approved", "Completed"] },
            NOT: { id: r?.id ?? "" },
          },
        });
        if (
          plans.some(
            (p) =>
              (p.fields as Record<string, unknown>).period === fields.period,
          )
        )
          fail(
            409,
            "A spending plan already exists for this month; update the original plan",
          );
      }
      if (["Cash Movements", "Balances Due"].includes(module)) {
        const balanceId =
          module === "Balances Due" ? r?.id : String(fields.balance || "");
        if (balanceId) {
          const source =
            module === "Balances Due"
              ? { fields }
              : await tx.record.findUniqueOrThrow({ where: { id: balanceId } });
          const amount = Number(
            (source.fields as Record<string, unknown>).amount,
          );
          const payments = await tx.record.findMany({
            where: {
              businessId: businessId(),
              module: "Cash Movements",
              archived: false,
              status: { in: ["Active", "Approved", "Completed"] },
              NOT: { id: module === "Cash Movements" ? (r?.id ?? "") : "" },
            },
          });
          const paid = payments
            .filter(
              (p) =>
                (p.fields as Record<string, unknown>).balance === balanceId,
            )
            .reduce(
              (n, p) =>
                n +
                Math.round(
                  Number((p.fields as Record<string, unknown>).amount) * 100,
                ),
              0,
            );
          const incoming =
            module === "Cash Movements" &&
            !data.archived &&
            ["Active", "Completed"].includes(status)
              ? Math.round(Number(fields.amount) * 100)
              : 0;
          if (paid + incoming > Math.round(amount * 100))
            fail(
              409,
              "Recorded payments exceed this balance; reload and check the amount",
            );
        }
      }
      if (module === "People Directory" && fields.userId) {
        const people = await tx.record.findMany({
          where: { businessId: businessId(), module, NOT: { id: r?.id ?? "" } },
        });
        if (
          people.some(
            (p) =>
              (p.fields as Record<string, unknown>).userId === fields.userId,
          )
        )
          fail(
            409,
            "This BizCore account already has a working profile; open the existing profile",
          );
      }
      const previous = (r?.fields ?? {}) as Record<string, unknown>;
      const planChanged =
        module === "Content Studio" &&
        (fields.plan !== previous.plan ||
          fields.scheduledAt !== previous.scheduledAt ||
          fields.plannedOn !== previous.plannedOn ||
          data.title !== r?.title ||
          data.archived !== r?.archived ||
          fields.platforms !== previous.platforms ||
          fields.channel !== previous.channel);
      if (planChanged) {
        const ids = [
          ...new Set(
            [previous.plan, fields.plan].filter(
              (id): id is string => typeof id === "string" && !!id,
            ),
          ),
        ].sort();
        for (const id of ids) {
          const where = {
            id,
            businessId: businessId(),
            module: "Content Plans",
            archived: false,
          };
          const touched = await tx.record.updateMany({
            where: { ...where, status: { notIn: ["In review", "Approved"] } },
            data: { version: { increment: 1 } },
          });
          if (!touched.count)
            fail(
              409,
              "Reopen the content plan before changing its schedule or entries",
            );
          if (id === fields.plan) {
            const current = await tx.record.findFirstOrThrow({ where });
            const range = current.fields as Record<string, string>;
            const day = String(
              fields.plannedOn || fields.scheduledAt || "",
            ).slice(0, 10);
            if (!day || day < range.start || day > range.end)
              fail(400, "Choose a publication date within the content plan");
          }
        }
      }
      if (!r) return tx.record.create({ data: { ...data, creatorId: u.id } });
      const updated = await tx.record.updateMany({
        where: { id: r.id, version: Number(b.version) },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count) fail(409, "Record changed. Refresh and try again.");
      if (module === "Content Plans") {
        const entries = await tx.record.findMany({
          where: {
            module: "Content Studio",
            businessId: businessId(),
            archived: false,
            fields: { path: ["plan"], equals: r.id },
          },
          select: { fields: true },
        });
        if (
          entries.some((entry) => {
            const details = entry.fields as Record<string, string>;
            const day = String(
              details.plannedOn ||
                details.plannedAt ||
                details.scheduledAt ||
                "",
            ).slice(0, 10);
            return day < String(fields.start) || day > String(fields.end);
          })
        )
          fail(
            400,
            "Move posts into the new date range before changing this plan",
          );
      }
      return tx.record.findUniqueOrThrow({ where: { id: r.id } });
    });
    await audit(
      u,
      r ? "Record updated" : "Record created",
      result.id,
      center,
      `${module}: ${result.title}`,
    );
    if (a.id !== u.id)
      await notify(
        a.id,
        `${u.name} assigned you “${result.title}”`,
        undefined,
        undefined,
        result.id,
      );
    return result;
  }
  if (action === "approvals") {
    if (b.recordId && b.taskId) fail(400, "Choose one source for the request");
    const kind = String(b.kind ?? "Approval"),
      priority = String(b.priority ?? "Normal");
    if (
      !decisionKinds.includes(kind) ||
      !executivePriorities.includes(priority)
    )
      fail(400, "Choose a valid request type and priority");
    const sourceTask = b.taskId
      ? await db.task.findUnique({ where: { id: String(b.taskId) } })
      : null;
    if (b.taskId && !sourceTask) fail(404, "Assignment not found");
    if (sourceTask)
      requireThat(
        sourceTask.businessId === businessId() && canTask(u, sourceTask),
      );
    const approver = await owner(b.approverId);

    let r = null;
    if (b.recordId) {
      r = await db.record.findUnique({ where: { id: String(b.recordId) } });
      if (!r) fail(404, "Record not found");
      requireThat(recordAccess(u, r!));
      if (
        kind === "Approval" &&
        (["In review", "Approved"].includes(r!.status) ||
          (r!.module === "Content Studio" &&
            (r!.fields as Record<string, unknown>).publicationStatus ===
              "Posted"))
      )
        fail(409, "This record has already been submitted");
    }
    requireThat(
      approver.role === "EXECUTIVE" ||
        (kind === "Approval" &&
          r?.center === "Marketing" &&
          approver.role === "OPERATIONS_MANAGER"),
      "Only the executive or marketing operations reviewer can approve this record",
    );
    const requestCenter =
      r?.center ?? sourceTask?.center ?? String(b.center ?? u.center);
    if (!centers.some((center) => center === requestCenter))
      fail(400, "Choose a valid center");
    if (!r && !sourceTask) requireThat(canCenter(u, requestCenter));
    const fields = (r?.fields ?? {}) as Record<string, unknown>;
    if (
      kind === "Approval" &&
      r?.module === "Influencer Marketing" &&
      fields.rate === undefined &&
      fields.fee === undefined
    )
      fail(400, "Enter the proposed creator rate before requesting approval");
    if (r?.module === "Email Campaigns" && approver.role !== "EXECUTIVE")
      fail(400, "Email campaigns require executive approval");
    if (
      kind === "Approval" &&
      r?.module === "Content Studio" &&
      fields.reviewStage === "Finished creative" &&
      (!fields.cta || !fields.leadMagnet)
    )
      fail(
        400,
        "Add the call to action and lead magnet before requesting creative approval",
      );
    requireThat(approver.id !== u.id, "Choose a different reviewer");
    const result = await db.$transaction(async (tx) => {
      if (r && kind === "Approval") {
        const lock = await tx.record.updateMany({
          where: {
            id: r.id,
            version: r.version,
            status: { notIn: ["In review", "Approved"] },
          },
          data: { status: "In review", version: { increment: 1 } },
        });
        if (!lock.count) fail(409, "Record changed. Refresh and try again.");
      }
      let description = text(b.description, "Request details");
      if (r?.module === "Content Plans") {
        const entries = await tx.record.findMany({
          where: {
            businessId: businessId(),
            module: "Content Studio",
            archived: false,
            fields: { path: ["plan"], equals: r.id },
          },
          orderBy: { title: "asc" },
        });
        if (!entries.length)
          fail(400, "Add at least one dated draft to this plan");
        const days = entries
          .map((entry) => ({
            title: entry.title,
            fields: entry.fields as Record<string, string>,
          }))
          .sort((a, b) =>
            String(
              a.fields.plannedOn ||
                a.fields.plannedAt ||
                a.fields.scheduledAt ||
                "",
            ).localeCompare(
              String(
                b.fields.plannedOn ||
                  b.fields.plannedAt ||
                  b.fields.scheduledAt ||
                  "",
              ),
            ),
          );
        description +=
          "\n\n" +
          days
            .map(
              ({ title, fields }) =>
                `${String(fields.plannedOn || fields.plannedAt || fields.scheduledAt || "").slice(0, 10)} · ${fields.platforms || fields.channel || "Channel pending"} · ${title}`,
            )
            .join("\n");
      }
      return tx.approval.create({
        data: {
          title: text(b.title, "Title", 200),
          description,
          requesterId: u.id,
          approverId: approver.id,
          recordId: r?.id,
          taskId: sourceTask?.id,
          kind,
          priority,
          center: requestCenter,
          businessId: businessId(),
        },
      });
    });
    await notify(
      approver.id,
      `${kind} requested: ${result.title}`,
      sourceTask?.id,
      result.id,
    );
    await audit(
      u,
      "Approval requested",
      result.id,
      r?.center ?? u.center,
      result.title,
    );
    return result;
  }
  if (action === "decisions") {
    const a = await db.approval.findUnique({ where: { id: String(b.id) } });
    if (!a) fail(404, "Approval not found");
    requireThat(
      a!.approverId === u.id &&
        (isExecutive(u) || u.role === "OPERATIONS_MANAGER"),
    );
    if (!["Approved", "Rejected"].includes(String(b.status)))
      fail(400, "Invalid decision");
    const note = text(b.decisionNote, "Decision rationale");
    await db.$transaction(async (tx) => {
      const changed = await tx.approval.updateMany({
        where: { id: a!.id, status: "Pending" },
        data: {
          status: String(b.status),
          decisionNote: note,
          decidedAt: new Date(),
        },
      });
      if (!changed.count) fail(409, "This request was already decided");
      if (a!.recordId && a!.kind === "Approval") {
        const record = await tx.record.findUniqueOrThrow({
          where: { id: a!.recordId },
        });
        if (record.status !== "In review")
          fail(409, "The source is no longer in review");
        const fields = record.fields as Record<
          string,
          string | number | boolean
        >;
        if (
          b.status === "Approved" &&
          record.module === "Content Studio" &&
          fields.reviewStage === "Finished creative"
        ) {
          if (
            !fields.cta ||
            !fields.leadMagnet ||
            ![true, "on"].includes(b.ctaVerified as string | boolean)
          )
            fail(
              400,
              "Verify the call to action and lead-magnet link before approval",
            );
          fields.ctaVerified = true;
        }
        await tx.record.update({
          where: { id: record.id },
          data: { status: String(b.status), fields, version: { increment: 1 } },
        });
      }
    });
    await notify(
      a!.requesterId,
      `${a!.title}: ${b.status}. ${note}`,
      a!.taskId ?? undefined,
      a!.id,
    );
    await audit(u, `Approval ${b.status}`, a!.id, "Executive", note);
    return {};
  }
  if (action === "messages") {
    const recipient = await owner(b.recipientId);
    if (recipient.id === u.id) fail(400, "Choose a different recipient");
    const m = await db.message.create({
      data: {
        senderId: u.id,
        businessId: businessId(),
        recipientId: recipient.id,
        subject: text(b.subject, "Subject", 200),
        body: text(b.body, "Message"),
      },
    });
    await notify(recipient.id, `Message from ${u.name}: ${m.subject}`);
    return m;
  }
  if (action === "read") {
    if (b.messageId)
      await db.message.updateMany({
        where: {
          businessId: businessId(),
          id: String(b.messageId),
          recipientId: u.id,
        },
        data: { readAt: new Date() },
      });
    else
      await db.notification.updateMany({
        where: {
          businessId: businessId(),
          userId: u.id,
          ...(b.id ? { id: String(b.id) } : {}),
        },
        data: { readAt: new Date() },
      });
    return {};
  }
  if (action === "users") {
    if (isExecutive(u)) requireBusinessOwner(u);
    requireThat(
      isExecutive(u) || ["HR_MANAGER", "OPERATIONS_MANAGER"].includes(u.role),
    );
    const existing = b.id
      ? await db.user.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !existing) fail(404, "User not found");
    if (existing?.role === "EXECUTIVE" && existing.id !== u.id)
      fail(403, "Another executive manages their own account");
    const existingMembership = existing
      ? await db.businessMembership.findUnique({
          where: {
            businessId_userId: {
              businessId: businessId(),
              userId: existing.id,
            },
          },
        })
      : null;
    const existingRole = existingMembership?.role ?? existing?.role,
      existingCenter = existingMembership?.center ?? existing?.center;
    const role = text(b.role, "Role"),
      center = text(b.center, "Center");
    if (
      !roles.includes(role as (typeof roles)[number]) ||
      !centers.includes(center as (typeof centers)[number]) ||
      (roleCenter[role] && roleCenter[role] !== center)
    )
      fail(400, "Role and center do not match");
    if (!isExecutive(u)) {
      requireThat(
        !["Executive", "Finance"].includes(center) &&
          (!existing || !["Executive", "Finance"].includes(existingCenter!)),
        "Only the executive manages executive and finance accounts",
      );
      requireThat(
        (!existing || existingRole === "TEAM_MEMBER") && role === "TEAM_MEMBER",
        "Only the executive manages leadership roles",
      );
    }
    if (existing?.id === u.id)
      requireThat(
        b.active !== false && role === u.role,
        "You cannot disable or change your own role",
      );
    if (
      existing?.role === "EXECUTIVE" &&
      (role !== "EXECUTIVE" || b.active === false)
    ) {
      if (
        (await db.user.count({
          where: { role: "EXECUTIVE", active: true, id: { not: existing.id } },
        })) === 0
      )
        fail(400, "At least one active executive is required");
    }
    const email = text(b.email, "Email", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Invalid email");
    const hours = numeric(b.weeklyHours ?? 40);
    if (hours > 168) fail(400, "Weekly hours cannot exceed 168");
    const password = optional(b.password, 200);
    if (existing && !isExecutive(u) && (password || email !== existing.email))
      fail(
        403,
        "Only the account executive can change existing login credentials",
      );
    if ((!existing || password) && password.length < 12)
      fail(400, "Passwords need at least 12 characters");
    const grants =
      b.centerAccess === undefined
        ? (existingMembership?.centerAccess ?? [])
        : b.centerAccess;
    if (!Array.isArray(grants) || grants.some((c) => !centers.includes(c)))
      fail(400, "Invalid center access");
    if (
      !isExecutive(u) &&
      JSON.stringify(grants) !==
        JSON.stringify(existingMembership?.centerAccess ?? [])
    )
      fail(403, "Only the executive can change center access");
    const data = {
      centerAccess: [...new Set(grants as string[])],
      name: text(b.name, "Name", 120),
      email,
      role,
      center,
      title: optional(b.title, 200),
      active: b.active !== false,
      weeklyHours: Math.round(hours),
      ...(password ? { passwordHash: hashPassword(password) } : {}),
    };
    const result = existing
      ? await db.user.update({
          where: { id: existing.id },
          data: {
            name: data.name,
            email: data.email,
            title: data.title,
            weeklyHours: data.weeklyHours,
            ...(password ? { passwordHash: hashPassword(password) } : {}),
          },
        })
      : await db.user.create({
          data: {
            ...data,
            managerId: currentBusiness().ownerId,
            passwordHash: hashPassword(password),
          },
        });
    await db.businessMembership.upsert({
      where: {
        businessId_userId: { businessId: businessId(), userId: result.id },
      },
      create: {
        businessId: businessId(),
        userId: result.id,
        role,
        center,
        centerAccess: data.centerAccess,
        active: data.active,
      },
      update: {
        role,
        center,
        centerAccess: data.centerAccess,
        active: data.active,
      },
    });
    if (!data.active)
      await db.$transaction((tx) => stopBusinessWork(tx, result.id));
    if (existing)
      await db.session.deleteMany({ where: { userId: existing.id } });
    await audit(
      u,
      existing ? "Team member updated" : "Team member created",
      result.id,
      "HR",
      `${result.name} · ${role}`,
    );
    return {
      ...publicUser(result),
      role,
      center,
      centerAccess: data.centerAccess,
      active: data.active,
    };
  }
  if (action === "businesses") {
    requireBusinessOwner(u);
    const data = {
      ownerId: u.id,
      name: text(b.name, "Business name", 200),
      industry: text(b.industry, "Industry", 200),
      industryKey: industryKey(text(b.industry, "Industry", 200)),
      description: optional(b.description),
    };
    const profile = {
      teamSize: String(b.teamSize || "Unspecified"),
      operatingModel: String(b.operatingModel || "Unspecified"),
    };
    const recommendations = capabilityRecommendations(profile);
    const result = b.id
      ? await db.business.update({ where: { id: String(b.id) }, data })
      : await db.business.create({
          data: {
            ...data,
            workspaceConfig: {
              profile,
              disabled: Object.entries(recommendations)
                .filter(([, enabled]) => !enabled)
                .map(([key]) => key),
              permissions: {},
            },
          },
        });
    await audit(u, "Business saved", result.id, u.center, result.name);
    return result;
  }
  if (action === "time") {
    if (b.stop) {
      const entry = await db.timeEntry.findFirst({
        where: { id: String(b.id), userId: u.id, endedAt: null },
      });
      if (!entry) fail(404, "Running timer not found");
      return db.timeEntry.update({
        where: { id: entry!.id },
        data: {
          endedAt: new Date(),
          minutes: Math.max(
            1,
            Math.round((Date.now() - entry!.startedAt.getTime()) / 60000),
          ),
          ...(b.note === undefined ? {} : { note: optional(b.note, 5000) }),
        },
      });
    }
    const t = await db.task.findUnique({ where: { id: String(b.taskId) } });
    if (!t) fail(404, "Task not found");
    if (t!.archived) fail(409, "Restore this task before making changes");
    requireThat(canTask(u, t!));
    if (
      await db.timeEntry.findFirst({ where: { userId: u.id, endedAt: null } })
    )
      fail(409, "Stop your running timer first");
    return db.timeEntry.create({
      data: { userId: u.id, taskId: t!.id, note: optional(b.note, 5000) },
    });
  }
  return revisionMutation(u, action, b);
}
