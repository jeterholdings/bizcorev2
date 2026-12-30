import { db } from "./db";
import {
  currentBusiness,
  businessId,
  requireBusinessOwner,
} from "./business-context";
import {
  centers,
  canAction,
  scopeAllows,
  type CenterPermission,
} from "./config";
import { HttpError } from "./errors";
import type { User, Prisma } from "@prisma/client";
import {
  optionalCapabilities,
  workspaceConfig,
  moduleEnabled,
  type WorkspaceConfig,
} from "./workspace-capabilities";
export { moduleEnabled } from "./workspace-capabilities";
export async function saveWorkspacePolicy(u: User, b: Record<string, unknown>) {
  requireBusinessOwner(u);
  const previous = currentBusiness();
  if (!Number.isSafeInteger(Number(b.version)) || Number(b.version) < 1)
    throw new HttpError(
      400,
      "Reload the workspace configuration before saving",
    );
  const raw = workspaceConfig(b.config);
  const config: WorkspaceConfig = {
    profile: {
      teamSize: String(raw.profile?.teamSize || "Unspecified"),
      operatingModel: String(raw.profile?.operatingModel || "Unspecified"),
    },
    disabled: [],
    permissions: {},
    teams: {},
  };
  if (
    !["Solo", "2–10", "11–50", "51+", "Unspecified"].includes(
      config.profile!.teamSize,
    ) ||
    !["Online", "In person", "Hybrid", "Unspecified"].includes(
      config.profile!.operatingModel,
    )
  )
    throw new HttpError(400, "Choose a supported business profile");
  if (!Array.isArray(raw.disabled ?? []))
    throw new HttpError(400, "Invalid capabilities");
  for (const key of raw.disabled ?? []) {
    if (!(key in optionalCapabilities))
      throw new HttpError(400, "Unknown capability");
    config.disabled!.push(key);
  }
  const members = await db.businessMembership.findMany({
    where: { businessId: businessId(), active: true },
  });
  for (const [manager, ids] of Object.entries(raw.teams ?? {})) {
    if (
      !members.some((m) => m.userId === manager) ||
      !Array.isArray(ids) ||
      ids.some((id) => id === manager || !members.some((m) => m.userId === id))
    )
      throw new HttpError(
        400,
        "Choose active business members for reporting teams",
      );
    config.teams![manager] = [...new Set(ids)];
  }
  for (const [id, rules] of Object.entries(raw.permissions ?? {})) {
    if (!members.some((m) => m.userId === id) || id === previous.ownerId)
      throw new HttpError(400, "Select an active business member");
    config.permissions![id] = {};
    for (const [center, rule] of Object.entries(rules)) {
      if (
        !(centers as readonly string[]).includes(center) ||
        !rule ||
        typeof rule !== "object"
      )
        throw new HttpError(400, "Invalid permission center");
      const clean: CenterPermission = {};
      for (const action of [
        "view",
        "create",
        "edit",
        "approve",
        "administer",
      ] as const) {
        if (rule[action] !== undefined) {
          if (typeof rule[action] !== "boolean")
            throw new HttpError(400, "Permissions must be true or false");
          clean[action] = rule[action];
        }
      }
      if (rule.scope) {
        if (!["own", "assigned", "team", "business"].includes(rule.scope))
          throw new HttpError(400, "Invalid record scope");
        clean.scope = rule.scope;
      }
      config.permissions![id][center] = clean;
    }
  }
  const oldConfig = workspaceConfig(previous.workspaceConfig);
  const newRestrictions =
    config.disabled!.some((key) => !oldConfig.disabled?.includes(key)) ||
    Object.entries(config.permissions ?? {}).some(([id, rules]) =>
      Object.entries(rules).some(([center, rule]) =>
        Object.entries(rule).some(
          ([key, value]) =>
            (value === false || (key === "scope" && value !== "business")) &&
            oldConfig.permissions?.[id]?.[center]?.[
              key as keyof CenterPermission
            ] !== value,
        ),
      ),
    );
  if (
    newRestrictions &&
    (typeof b.reason !== "string" || !b.reason.trim() || b.reason.length > 2000)
  )
    throw new HttpError(
      400,
      "Explain the reason for new restrictions (maximum 2000 characters)",
    );
  config.restrictionReason =
    typeof b.reason === "string" && b.reason.trim()
      ? b.reason.trim()
      : oldConfig.restrictionReason;
  return db.$transaction(async (tx) => {
    // Record creation and configuration changes share this lock, preventing a disable/create race.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":workspace"}))::text`;
    const records = await tx.record.findMany({
      where: {
        businessId: businessId(),
        archived: false,
        status: { notIn: ["Completed", "Rejected"] },
      },
    });
    const added = config.disabled!.filter(
      (key) =>
        !workspaceConfig(previous.workspaceConfig).disabled?.includes(key),
    );
    if (
      added.includes("attendance") &&
      (await tx.attendance.count({
        where: { businessId: businessId(), endedAt: null },
      }))
    )
      throw new HttpError(
        409,
        "Clock out outstanding attendance entries before disabling tracking",
      );
    if (
      added.includes("email") &&
      (await tx.marketingDelivery.count({
        where: {
          businessId: businessId(),
          status: { in: ["Queued", "Sending"] },
        },
      }))
    )
      throw new HttpError(
        409,
        "Finish or cancel queued email deliveries before disabling email marketing",
      );
    const outstanding = records.filter(
      (r) =>
        !(
          r.module === "Talent Management" &&
          ["Hired", "Rejected"].includes(
            String((r.fields as Record<string, unknown>).stage),
          )
        ) &&
        added.some((key) =>
          (
            optionalCapabilities[key as keyof typeof optionalCapabilities]
              .modules as readonly string[]
          ).includes(r.module),
        ),
    );
    if (outstanding.length)
      throw new HttpError(
        409,
        `Resolve or delete outstanding work before disabling: ${outstanding
          .slice(0, 5)
          .map((r) => r.title)
          .join(", ")}`,
      );
    const changed = await tx.business.updateMany({
      where: { id: businessId(), workspaceVersion: Number(b.version) },
      data: {
        workspaceConfig: config as Prisma.InputJsonValue,
        workspaceVersion: { increment: 1 },
      },
    });
    if (!changed.count)
      throw new HttpError(
        409,
        "Workspace configuration changed; reload before saving",
      );
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: u.id,
        action: "Workspace configuration updated",
        entityId: businessId(),
        center: "Executive",
        details: JSON.stringify({
          before: previous.workspaceConfig,
          after: config,
          reason: b.reason,
        }),
      },
    });
    return tx.business.findUniqueOrThrow({ where: { id: businessId() } });
  });
}
export async function enforceWorkspaceAction(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  if (["read", "messages"].includes(action)) return;
  let center = String(b.center || u.center),
    module = String(b.module || "");
  let edit = !!b.id;
  if (action === "attendance") module = "Attendance Tracking";
  const recordActions = [
    "hire-candidate",
    "records",
    "operations-records",
    "goals",
    "goal-progress",
    "executive-decisions",
    "content-schedule",
    "content-publication",
    "content-next-stage",
    "content-reopen-plan",
  ];
  if (recordActions.includes(action) && b.id) {
    const r = await db.record.findUnique({ where: { id: String(b.id) } });
    if (r) {
      center = r.center;
      module = r.module;
    }
  }
  if (
    [
      "tasks",
      "process-check",
      "comments",
      "task-comment",
      "task-attachment-remove",
      "time",
      "task-archive",
      "task-breakdown",
      "task-review",
    ].includes(action)
  ) {
    const id = String(b.taskId || b.id || "");
    const task = await db.task.findUnique({ where: { id } });
    if (task) center = task.center;
    if (b.processRecordId) {
      const source = await db.record.findUnique({
        where: { id: String(b.processRecordId) },
      });
      if (source) module = source.module;
    }
  }
  if (["invoices", "reconcile-invoice", "commission-paid"].includes(action))
    center = "Finance";
  if (
    ["contacts", "communications", "lead-update", "lead-convert"].includes(
      action,
    )
  ) {
    center = u.center === "Marketing" ? "Marketing" : "Operations";
  }
  if (
    ["contacts", "communications", "lead-update", "lead-convert"].includes(
      action,
    )
  ) {
    const id = String(b.contactId || b.id || "");
    const contact = id ? await db.contact.findUnique({ where: { id } }) : null;
    if (contact && !scopeAllows(u, center, contact))
      throw new HttpError(403, "This contact is outside your record scope");
    if (
      b.ownerId &&
      !scopeAllows(u, center, { ownerId: String(b.ownerId), creatorId: u.id })
    )
      throw new HttpError(403, "Choose an owner within your record scope");
  }
  if (
    ["invoices", "reconcile-invoice", "commission-paid"].includes(action) &&
    !scopeAllows(u, "Finance", {})
  )
    throw new HttpError(403, "Invoice workflows require business record scope");
  if (
    [
      "service-cases",
      "service-progress",
      "workflow-templates",
      "weekly-reports",
    ].includes(action)
  ) {
    center = "Operations";
    if (action === "service-progress") {
      const service = await db.serviceCase.findUnique({
        where: { id: String(b.caseId || b.id || "") },
      });
      if (service && !scopeAllows(u, center, service))
        throw new HttpError(
          403,
          "This service case is outside your record scope",
        );
    }
  }
  if (action === "approvals") {
    if (b.recordId) {
      const source = await db.record.findUnique({
        where: { id: String(b.recordId) },
      });
      if (source) {
        center = source.center;
        module = source.module;
      }
    }
    if (b.taskId) {
      const source = await db.task.findUnique({
        where: { id: String(b.taskId) },
      });
      if (source) center = source.center;
    }
  }
  if (action.startsWith("email-")) {
    center = "Marketing";
    module = "Email Marketing";
    edit = action !== "email-audience-import";
  }
  if (["decisions"].includes(action)) {
    const approval = await db.approval.findUnique({
      where: { id: String(b.id) },
    });
    if (approval) {
      center = approval.center || "Executive";
      if (approval.recordId) {
        const source = await db.record.findUnique({
          where: { id: approval.recordId },
        });
        if (source) center = source.center;
      }
    }
  }
  if (["users", "memberships", "businesses"].includes(action))
    center = u.center;
  const permission =
    action === "decisions" || action === "task-review"
      ? "approve"
      : ["users", "memberships", "businesses"].includes(action)
        ? "administer"
        : edit
          ? "edit"
          : "create";
  if (!canAction(u, center, permission))
    throw new HttpError(
      403,
      `Your ${center} permissions do not allow this action`,
    );
  if (module && !moduleEnabled(currentBusiness().workspaceConfig, module))
    throw new HttpError(
      409,
      "This capability is disabled. Historical records remain available; ask the owner to re-enable it before making changes.",
    );
}
