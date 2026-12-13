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
import type { User, Prisma } from "@prisma/client";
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
const notify = (userId: string, title: string, taskId?: string) =>
  db.notification.create({
    data: { userId, title, taskId, businessId: businessId() },
  });
const recordAccess = (
  u: User,
  r: { center: string; ownerId: string; creatorId: string },
) =>
  canCenter(u, r.center) &&
  (manages(u) || r.ownerId === u.id || r.creatorId === u.id);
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
      include: { comments: { orderBy: { createdAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.record.findMany({
      where: {
        businessId: selected,
        ...(isExecutive(u)
          ? {}
          : {
              OR: [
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
  return {
    ...revisions,
    ...email,
    scheduleSeries,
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
    tasks: tasks.filter((t) => canTask(u, t)),
    records: records.filter(
      (r) =>
        recordAccess(u, r) ||
        approvals.some((a) => a.recordId === r.id && a.approverId === u.id),
    ),
    approvals,
    messages,
    notifications,
    timeEntries,
    activity,
  };
}
export async function mutate(
  u: User,
  action: string,
  b: Record<string, unknown>,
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
  if (action === "memberships") return manageMembership(u, b);
  if (action.startsWith("email-")) return marketingMutation(u, action, b);
  if (action.startsWith("calendar-") || action === "backlog-import")
    return planningMutation(u, action, b);
  if (action === "tasks") {
    const existing = b.id
      ? await db.task.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !existing) fail(404, "Task not found");
    if (existing) requireThat(canTask(u, existing));
    const c = text(b.center ?? existing?.center, "Center");
    if (!centers.includes(c as (typeof centers)[number]))
      fail(400, "Invalid center");
    const a = await owner(b.assigneeId ?? existing?.assigneeId);
    const manager =
      isExecutive(u) ||
      (manages(u) &&
        (canCenter(u, c) ||
          (u.role === "OPERATIONS_MANAGER" &&
            !["Executive", "HR", "Finance"].includes(c))));
    if (!existing) requireThat(manager || (a.id === u.id && c === u.center));
    if (existing && !manager) {
      requireThat(
        a.id === existing.assigneeId &&
          c === existing.center &&
          b.title === existing.title &&
          optional(b.description) === existing.description &&
          (b.businessId || null) === existing.businessId &&
          (date(b.dueDate)?.toISOString() ?? null) ===
            (existing.dueDate?.toISOString() ?? null) &&
          b.priority === existing.priority &&
          numeric(b.estimatedHours) === existing.estimatedHours,
        "Only managers can change task assignments or planning",
      );
    }
    requireThat(
      canCenter(a, c) ||
        isExecutive(u) ||
        (u.role === "OPERATIONS_MANAGER" &&
          c !== "Executive" &&
          c !== "HR" &&
          c !== "Finance"),
      "Assignee belongs to a different center",
    );
    const status = text(b.status ?? "To do", "Status");
    if (!taskStatuses.includes(status)) fail(400, "Invalid task status");
    if (status === "Done" && existing?.status !== "Done") {
      requireThat(
        existing && existing.status === "In review",
        "Submit the task for review before completion",
      );
      requireThat(
        isExecutive(u) ||
          (existing!.creatorId === u.id && existing!.assigneeId !== u.id),
        "Only the executive or assigning manager can accept delivery",
      );
    }
    const data = {
      title: text(b.title, "Title", 200),
      description: optional(b.description),
      center: c,
      businessId: await business(b.businessId),
      assigneeId: a.id,
      status,
      priority: text(b.priority ?? "Normal", "Priority"),
      dueDate: date(b.dueDate),
      estimatedHours: numeric(b.estimatedHours),
      evidence: optional(b.evidence, 2000),
      delayReason: optional(b.delayReason),
    };
    if (!["Low", "Normal", "High", "Critical"].includes(data.priority))
      fail(400, "Invalid priority");
    if (data.evidence && !/^https?:\/\//.test(data.evidence))
      fail(400, "Evidence must be an HTTP or HTTPS URL");
    if (status === "In review" && !data.evidence && !data.description)
      fail(400, "Add delivery details or an evidence URL before review");
    let t;
    if (existing) {
      const updated = await db.task.updateMany({
        where: { id: existing.id, version: Number(b.version) },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count)
        fail(409, "This task changed. Refresh and try again.");
      t = await db.task.findUniqueOrThrow({ where: { id: existing.id } });
    } else t = await db.task.create({ data: { ...data, creatorId: u.id } });
    await audit(
      u,
      existing ? "Task updated" : "Task assigned",
      t.id,
      c,
      `${t.title}: ${status}`,
    );
    for (const id of new Set([a.id, t.creatorId]))
      if (id !== u.id)
        await notify(
          id,
          `${u.name} ${existing ? "updated" : "assigned"} “${t.title}” · ${status}`,
          t.id,
        );
    return t;
  }
  if (action === "comments") {
    const t = await db.task.findUnique({ where: { id: String(b.taskId) } });
    if (!t) fail(404, "Task not found");
    requireThat(canTask(u, t!));
    const comment = await db.comment.create({
      data: {
        taskId: t!.id,
        authorId: u.id,
        body: text(b.body, "Comment", 5000),
      },
    });
    for (const id of new Set([t!.assigneeId, t!.creatorId]))
      if (id !== u.id)
        await notify(id, `${u.name} commented on “${t!.title}”`, t!.id);
    await audit(u, "Comment added", t!.id, t!.center, t!.title);
    return comment;
  }
  if (action === "records") {
    const r = b.id
      ? await db.record.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !r) fail(404, "Record not found");
    if (r) requireThat(recordAccess(u, r));
    const center = text(b.center, "Center"),
      module = text(b.module, "Module");
    requireThat(canCenter(u, center));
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
    if (!isExecutive(u) && !canCenter(a, center))
      fail(400, "Select an owner from this center");
    const raw = (b.fields ?? {}) as Record<string, unknown>;
    const fields: Record<string, string | number> = {};
    for (const f of moduleFields[module] ?? []) {
      const v = raw[f.key];
      if (f.required && (v === undefined || v === ""))
        fail(400, `${f.label} is required`);
      if (v === undefined || v === "") continue;
      if (f.linkedModule) {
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
    if (module === "Payroll & Compensation")
      fields.grossPay = Number(fields.rate ?? 0) * Number(fields.hours ?? 0);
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
      await notify(a.id, `${u.name} assigned you “${result.title}”`);
    return result;
  }
  if (action === "approvals") {
    const approver = await owner(b.approverId);

    let r = null;
    if (b.recordId) {
      r = await db.record.findUnique({ where: { id: String(b.recordId) } });
      if (!r) fail(404, "Record not found");
      requireThat(recordAccess(u, r!));
      if (
        ["In review", "Approved"].includes(r!.status) ||
        (r!.module === "Content Studio" &&
          (r!.fields as Record<string, unknown>).publicationStatus === "Posted")
      )
        fail(409, "This record has already been submitted");
    }
    requireThat(
      approver.role === "EXECUTIVE" ||
        (r?.center === "Marketing" && approver.role === "OPERATIONS_MANAGER"),
      "Only the executive or marketing operations reviewer can approve this record",
    );
    const fields = (r?.fields ?? {}) as Record<string, unknown>;
    if (
      r?.module === "Influencer Marketing" &&
      fields.rate === undefined &&
      fields.fee === undefined
    )
      fail(400, "Enter the proposed creator rate before requesting approval");
    if (r?.module === "Email Campaigns" && approver.role !== "EXECUTIVE")
      fail(400, "Email campaigns require executive approval");
    if (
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
      if (r) {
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
          businessId: businessId(),
        },
      });
    });
    await notify(approver.id, `Approval requested: ${result.title}`);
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
      if (a!.recordId) {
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
    await notify(a!.requesterId, `${a!.title}: ${b.status}. ${note}`);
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
    requireThat(isExecutive(u) || u.role === "HR_MANAGER");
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
    const result = b.id
      ? await db.business.update({ where: { id: String(b.id) }, data })
      : await db.business.create({ data });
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
          note: optional(b.note),
        },
      });
    }
    const t = await db.task.findUnique({ where: { id: String(b.taskId) } });
    if (!t) fail(404, "Task not found");
    requireThat(canTask(u, t!));
    if (
      await db.timeEntry.findFirst({ where: { userId: u.id, endedAt: null } })
    )
      fail(409, "Stop your running timer first");
    return db.timeEntry.create({ data: { userId: u.id, taskId: t!.id } });
  }
  return revisionMutation(u, action, b);
}
