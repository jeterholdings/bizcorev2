import { AsyncLocalStorage } from "node:async_hooks";
import type { User, Business, Prisma } from "@prisma/client";
import { db } from "./db";
import { HttpError } from "./errors";
import { roles, centers, roleCenter, type CenterPermission } from "./config";
type BusinessContext = { business: Business; user: User };
const storage = new AsyncLocalStorage<BusinessContext>();
export function currentBusiness() {
  const c = storage.getStore();
  if (!c) throw new HttpError(403, "Select an authorized business workspace");
  return c.business;
}
export const businessId = () => currentBusiness().id;
export async function accessibleBusinesses(u: User) {
  return db.business.findMany({
    where: {
      OR: [
        { ownerId: u.id },
        { memberships: { some: { userId: u.id, active: true } } },
      ],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}
export async function businessMember(id: string, selected = businessId()) {
  const business = await db.business.findUnique({ where: { id: selected } }),
    u = await db.user.findUnique({ where: { id } });
  if (!business || !u?.active)
    throw new HttpError(403, "User is not an active member of this business");
  if (business.ownerId === id)
    return { ...u, role: "EXECUTIVE", center: "Executive", centerAccess: [] };
  const membership = await db.businessMembership.findUnique({
    where: { businessId_userId: { businessId: selected, userId: id } },
  });
  if (!membership?.active)
    throw new HttpError(403, "User is not an active member of this business");
  return {
    ...u,
    role: membership.role,
    center: membership.center,
    centerAccess: membership.centerAccess,
    centerPermissions:
      (
        business.workspaceConfig as {
          permissions?: Record<string, Record<string, CenterPermission>>;
        } | null
      )?.permissions?.[u.id] ?? {},
    teamIds:
      (business.workspaceConfig as { teams?: Record<string, string[]> } | null)
        ?.teams?.[u.id] ??
      (
        await db.user.findMany({
          where: {
            managerId: u.id,
            memberships: { some: { businessId: selected, active: true } },
          },
          select: { id: true },
        })
      ).map((person) => person.id),
  };
}
export async function withBusiness<T>(
  u: User,
  selected: string | undefined,
  fn: (actor: User) => Promise<T>,
) {
  const businesses = await accessibleBusinesses(u);
  const b = selected
    ? businesses.find((b) => b.id === selected)
    : businesses[0];
  if (!b?.ownerId)
    throw new HttpError(
      403,
      "You do not have access to this business workspace",
    );
  const actor = await businessMember(u.id, b.id);
  return storage.run({ business: b, user: actor }, () => fn(actor));
}
export const requireBusinessOwner = (u: User) => {
  if (currentBusiness().ownerId !== u.id)
    throw new HttpError(
      403,
      "Only this business owner can manage business access",
    );
};
export async function assertEntityBusiness(actual: string | null | undefined) {
  if (actual !== businessId())
    throw new HttpError(
      403,
      "This record is not available in the selected business",
    );
}
export async function assertCaseBusiness(id: string) {
  const c = await db.serviceCase.findUnique({
    where: { id },
    include: { contact: { select: { businessId: true } } },
  });
  if (!c) throw new HttpError(404, "Service case not found");
  await assertEntityBusiness(c.contact.businessId);
  return c;
}
export async function assertMutationScope(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  const selected = businessId();
  if (b.businessId && b.businessId !== selected)
    throw new HttpError(
      403,
      "Switch to that business before changing its records",
    );
  // Direct targets and their parent identities are checked before domain logic or status changes.
  let target: string | null | undefined;
  let found = false;
  if (
    [
      "tasks",
      "process-check",
      "task-archive",
      "task-breakdown",
      "task-review",
      "task-properties",
      "task-summary",
    ].includes(action) &&
    b.id
  ) {
    const x = await db.task.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "comments" || (action === "time" && !b.stop)) {
    const x = await db.task.findUnique({ where: { id: String(b.taskId) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "time" && b.stop) {
    const x = await db.timeEntry.findUnique({
      where: { id: String(b.id) },
      include: { task: { select: { businessId: true } } },
    });
    if (x) {
      target = x.task.businessId;
      found = true;
    }
  }
  if (
    [
      "operations-records",
      "goal-progress",
      "goals",
      "executive-decisions",
      "records",
      "content-publication",
      "content-schedule",
      "content-next-stage",
      "content-reopen-plan",
    ].includes(action) &&
    b.id
  ) {
    const x = await db.record.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "approvals" && b.taskId) {
    const task = await db.task.findUnique({ where: { id: String(b.taskId) } });
    if (task) await assertEntityBusiness(task.businessId);
  }
  if (action === "approvals" && b.recordId) {
    const x = await db.record.findUnique({ where: { id: String(b.recordId) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "decisions") {
    const x = await db.approval.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "contacts" && b.id) {
    const x = await db.contact.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "communications" || action === "service-cases") {
    const x = await db.contact.findUnique({
      where: { id: String(b.contactId) },
    });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "workflow-templates" && b.id) {
    const x = await db.workflowTemplate.findUnique({
      where: { id: String(b.id) },
    });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "service-progress") await assertCaseBusiness(String(b.id));
  if (action === "service-cases") {
    const x = await db.workflowTemplate.findUnique({
      where: { id: String(b.templateId) },
    });
    if (x) await assertEntityBusiness(x.businessId);
  }
  if (["reconcile-invoice", "commission-paid"].includes(action)) {
    const x = await db.invoice.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "attendance" && b.stop) {
    const x = await db.attendance.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (action === "read" && (b.id || b.messageId)) {
    const x = b.messageId
      ? await db.message.findUnique({ where: { id: String(b.messageId) } })
      : await db.notification.findUnique({ where: { id: String(b.id) } });
    if (x) {
      target = x.businessId;
      found = true;
    }
  }
  if (found) await assertEntityBusiness(target);
  for (const key of ["assigneeId", "ownerId", "approverId", "recipientId"])
    if (b[key]) await businessMember(String(b[key]));
  if (
    b.fields &&
    typeof b.fields === "object" &&
    (b.fields as Record<string, unknown>).employeeId
  )
    await businessMember(
      String((b.fields as Record<string, unknown>).employeeId),
    );
  if (
    ["tasks", "records", "contacts", "workflow-templates", "invoices"].includes(
      action,
    )
  )
    b.businessId = selected;
  if (action === "businesses") {
    requireBusinessOwner(u);
    if (b.id && b.id !== selected)
      throw new HttpError(403, "Switch to that business before editing it");
  }
  if (action === "users" && b.id) {
    const user = await db.user.findUnique({ where: { id: String(b.id) } });
    if (
      user &&
      user.managerId !== currentBusiness().ownerId &&
      user.id !== currentBusiness().ownerId
    )
      throw new HttpError(
        403,
        "This account is managed by another executive; manage its business membership instead",
      );
    if (
      String(b.id) !== currentBusiness().ownerId &&
      !(await db.businessMembership.findUnique({
        where: {
          businessId_userId: { businessId: selected, userId: String(b.id) },
        },
      }))
    )
      throw new HttpError(403, "Account is not part of this business");
  }
}
export async function manageMembership(u: User, b: Record<string, unknown>) {
  requireBusinessOwner(u);
  let user = b.userId
    ? await db.user.findUnique({ where: { id: String(b.userId) } })
    : typeof b.email === "string"
      ? await db.user.findUnique({
          where: { email: b.email.trim().toLowerCase() },
        })
      : null;
  if (!user)
    throw new HttpError(
      404,
      "No account found. Create the team account first, or enter its exact email.",
    );
  if (user.id === u.id)
    throw new HttpError(400, "The owner always has access to their business");
  const previous = await db.businessMembership.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: user.id } },
  });
  const role = String(b.role ?? previous?.role ?? "TEAM_MEMBER"),
    center = String(b.center ?? previous?.center ?? user.center),
    access = b.centerAccess ?? previous?.centerAccess ?? [];
  if (
    !roles.includes(role as (typeof roles)[number]) ||
    !centers.includes(center as (typeof centers)[number]) ||
    (roleCenter[role] && roleCenter[role] !== center) ||
    !Array.isArray(access) ||
    access.some((c) => !centers.includes(c))
  )
    throw new HttpError(400, "Invalid role, center, or center access");
  const active = b.active !== false;
  const membership = await db.$transaction(async (tx) => {
    const m = await tx.businessMembership.upsert({
      where: {
        businessId_userId: { businessId: businessId(), userId: user!.id },
      },
      create: {
        businessId: businessId(),
        userId: user!.id,
        role,
        center,
        centerAccess: access,
        active,
      },
      update: { role, center, centerAccess: access, active },
    });
    if (!active) await stopBusinessWork(tx, user!.id);
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        action: active
          ? "Business membership granted"
          : "Business membership revoked",
        entityId: m.id,
        center: "HR",
        details: `${user!.name} · ${role}`,
      },
    });
    return m;
  });
  return membership;
}

export async function stopBusinessWork(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await tx.attendance.updateMany({
    where: { businessId: businessId(), userId: userId, endedAt: null },
    data: { endedAt: new Date(), note: "Business access revoked" },
  });
  const entries = await tx.timeEntry.findMany({
    where: {
      userId: userId,
      endedAt: null,
      task: { businessId: businessId() },
    },
  });
  for (const e of entries)
    await tx.timeEntry.update({
      where: { id: e.id },
      data: {
        endedAt: new Date(),
        minutes: Math.max(
          1,
          Math.round((Date.now() - e.startedAt.getTime()) / 60000),
        ),
        note: "Business access revoked",
      },
    });
}
