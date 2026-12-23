import { routeSubmittedIntake } from "./intake-routing";
import type { User } from "@prisma/client";
import { db } from "./db";
import {
  businessId,
  businessMember,
  requireBusinessOwner,
} from "./business-context";
import { serviceAccess, financeAccess, manages } from "./config";
import { HttpError } from "./errors";
import { marketingMutation } from "./marketing-email";
import {
  capabilities,
  commandContracts,
  type Capability,
} from "./operations-policy";
import { text, object, financeCommand } from "./finance-contract";
import {
  operationalSettings,
  requireCapability,
  source,
  log,
  hash,
  json,
} from "./operations-access";
import { syncFinance, dispatchCommands } from "./operations-finance";
import { operationsRead } from "./operations-read";
import { operationalRequest, operationalConnect } from "./atd-operational";
import { remoteCommand } from "./operations-remote";
export async function operationsMutation(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  if (action === "portal-access")
    return (await import("./team-portal")).managePortal(u, b);
  const selected = businessId();
  if (b.businessId && b.businessId !== selected)
    throw new HttpError(403, "Switch business workspaces first");
  if (action === "route-intake") return routeSubmittedIntake(u, b);
  if (action === "ceo-command")
    return (await import("./atd-workspace")).ceoWorkspaceCommand(u, b);
  if (action === "ceo-reconcile")
    return (await import("./atd-workspace")).reconcileCeoWorkspaceCommand(u, b);
  if (action === "connect-actor") return operationalConnect(u, b);
  if (action === "connect-ceo")
    return operationalConnect(
      u,
      { ...b, userId: u.id },
      { preserveLegacy: true, requireCeo: true },
    );
  if (action === "remote-command") return remoteCommand(u, b);
  if (action === "reconcile-remote") {
    const item = await db.integrationCommand.findFirst({
      where: {
        businessId: selected,
        actorId: u.id,
        id: text(b.id, "Command"),
        status: { in: ["Needs review", "Sending", "Confirmed", "Rejected"] },
      },
    });
    if (!item)
      throw new HttpError(404, "Select your unresolved source command");
    const contract =
      commandContracts[item.type as keyof typeof commandContracts];
    if (!contract || contract.capability === "tax.finance.confirm")
      throw new HttpError(400, "Use the finance reconciliation workflow");
    await requireCapability(u, contract.capability);
    const c = await source();
    if (c.tenantId !== item.tenantId)
      throw new HttpError(409, "Command belongs to another source connection");
    const caps = await operationalRequest(u, "capabilities");
    if (object(item.payload).mapping !== caps.actorMappingId)
      throw new HttpError(
        409,
        "The source actor mapping changed; verify this command externally",
      );
    const receipt = await operationalRequest(u, "command", {
      commandId: item.idempotencyKey,
    });
    const status =
      receipt.state === "COMPLETED"
        ? "Confirmed"
        : receipt.state === "REJECTED"
          ? "Rejected"
          : "Needs review";
    await db.$transaction(async (tx) => {
      await tx.integrationCommand.update({
        where: { id: item.id },
        data: {
          status,
          resultReference: item.idempotencyKey,
          error:
            status === "Confirmed" ? "" : `Source ${String(receipt.state)}`,
          leaseUntil: null,
        },
      });
      if (item.type === "return.assign")
        await tx.integrationInbox.updateMany({
          where: {
            businessId: selected,
            tenantId: c.tenantId,
            sourceCommandId: item.idempotencyKey,
            status: { in: ["Routing", "Needs review"] },
          },
          data: {
            status:
              status === "Confirmed"
                ? "Assigned"
                : status === "Rejected"
                  ? "Rejected"
                  : "Needs review",
            version: { increment: 1 },
          },
        });
    });
    await log(
      u,
      "Source command receipt reconciled",
      item.id,
      `${item.type} · ${status}`,
    );
    return { status };
  }
  if (action === "revoke-actor") {
    requireBusinessOwner(u);
    await db.atdActorGrant.deleteMany({
      where: { businessId: selected, userId: text(b.userId, "Member") },
    });
    await log(u, "ATD actor mapping revoked", String(b.userId));
    return { ok: true };
  }
  if (action === "cancel-email") {
    requireBusinessOwner(u);
    return marketingMutation(u, "email-cancel", {
      id: text(b.campaignId, "Campaign"),
    });
  }
  if (action === "settings") {
    requireBusinessOwner(u);
    if (
      typeof b.taxPreview !== "boolean" ||
      typeof b.financeSync !== "boolean" ||
      !Number.isInteger(b.version)
    )
      throw new HttpError(
        400,
        "Supply current settings version and feature switches",
      );
    if (b.version === 0) {
      const result = await db.operationalSettings.createMany({
        data: {
          businessId: selected,
          taxPreview: b.taxPreview,
          financeSync: b.financeSync,
        },
        skipDuplicates: true,
      });
      if (!result.count)
        throw new HttpError(409, "Settings changed. Refresh first");
      await log(u, "Integration controls updated", selected);
      return operationalSettings();
    }
    const changed = await db.operationalSettings.updateMany({
      where: { businessId: selected, version: Number(b.version) },
      data: {
        taxPreview: b.taxPreview,
        financeSync: b.financeSync,
        version: { increment: 1 },
      },
    });
    if (!changed.count)
      throw new HttpError(409, "Settings changed. Refresh first");
    await log(u, "Integration controls updated", selected);
    return operationalSettings();
  }
  if (action === "grant") {
    requireBusinessOwner(u);
    const member = await businessMember(text(b.userId, "Team member"));
    if (
      !Array.isArray(b.capabilities) ||
      b.capabilities.some((v) => !capabilities.includes(v as Capability))
    )
      throw new HttpError(400, "Choose supported capabilities");
    const chosen = [...new Set(b.capabilities as string[])];
    if (
      chosen.some((v) =>
        v.startsWith("communications.")
          ? !manages(member)
          : v === "tax.finance.confirm"
            ? !financeAccess(member)
            : !serviceAccess(member),
      )
    )
      throw new HttpError(
        400,
        "Capabilities must match this member’s authorized center",
      );
    const result = await db.$transaction(async (tx) => {
      const previous = await tx.capabilityGrant.findUnique({
        where: {
          businessId_userId: { businessId: selected, userId: member.id },
        },
      });
      if (previous) {
        const changed = await tx.capabilityGrant.updateMany({
          where: { id: previous.id, version: Number(b.version) },
          data: { capabilities: chosen, version: { increment: 1 } },
        });
        if (!changed.count)
          throw new HttpError(
            409,
            "Capability grants changed. Refresh before saving",
          );
      } else {
        if (b.version !== 0)
          throw new HttpError(409, "Refresh capability grants first");
        await tx.capabilityGrant.create({
          data: {
            businessId: selected,
            userId: member.id,
            capabilities: chosen,
          },
        });
      }
      await tx.audit.create({
        data: {
          businessId: selected,
          actorId: u.id,
          action: "Operational access updated",
          entityId: member.id,
          center: "Executive",
          details: chosen.join(", "),
        },
      });
      return tx.capabilityGrant.findUniqueOrThrow({
        where: {
          businessId_userId: { businessId: selected, userId: member.id },
        },
      });
    });
    return result;
  }
  if (action === "project-tax") {
    await requireCapability(u, "tax.read");
    if (!(await operationalSettings()).taxPreview)
      throw new HttpError(409, "Enable tax workspace preview first");
    const c = await source();
    if (c.protocolVersion === 2) return { count: 0, limited: false };
    const snapshot = c.data as unknown as {
      returnActivity?: {
        id: string;
        name: string;
        returns: {
          id: string;
          taxYear: number;
          status: string;
          updatedAt: string;
        }[];
      }[];
    } | null;
    const rows = (snapshot?.returnActivity ?? []).flatMap((client) =>
      client.returns.map((r) => ({
        businessId: selected,
        tenantId: c.tenantId,
        intakeId: client.id,
        externalId: r.id,
        clientName: client.name,
        taxYear: String(r.taxYear),
        status: r.status,
        sourceUpdatedAt: new Date(r.updatedAt),
        observedAt: new Date(),
      })),
    );
    await db.$transaction(async (tx) => {
      const current = await tx.atdConnection.findUnique({
        where: { businessId: selected },
      });
      if (
        !current ||
        current.revision !== c.revision ||
        current.lastSyncedAt?.getTime() !== c.lastSyncedAt?.getTime()
      )
        throw new HttpError(409, "Snapshot changed during projection");
      for (const row of rows)
        await tx.taxReturnProjection.upsert({
          where: {
            businessId_tenantId_externalId: {
              businessId: selected,
              tenantId: c.tenantId,
              externalId: row.externalId,
            },
          },
          create: row,
          update: row,
        });
    });
    await log(
      u,
      "Tax snapshot projected",
      selected,
      `${rows.length} bounded summary records`,
    );
    return { count: rows.length, limited: true };
  }
  if (action === "link-contact") {
    requireBusinessOwner(u);
    const c = await source(),
      intakeId = text(b.intakeId, "Intake ID"),
      contactId = text(b.contactId, "Contact");
    const known =
      c.protocolVersion === 2
        ? (
            await operationalRequest(u, "return", {
              returnId: text(b.returnId, "Source return", 100),
            })
          ).intakeId === intakeId
        : !!(await db.taxReturnProjection.findFirst({
            where: { businessId: selected, tenantId: c.tenantId, intakeId },
          }));
    if (
      !known ||
      !(await db.contact.findFirst({
        where: { id: contactId, businessId: selected, archived: false },
      }))
    )
      throw new HttpError(
        400,
        "Select a known intake and a contact in this business",
      );
    const result = await db.externalEntityLink.upsert({
      where: {
        businessId_tenantId_kind_externalId: {
          businessId: selected,
          tenantId: c.tenantId,
          kind: "intake-contact",
          externalId: intakeId,
        },
      },
      create: {
        businessId: selected,
        tenantId: c.tenantId,
        kind: "intake-contact",
        externalId: intakeId,
        localId: contactId,
      },
      update: { localId: contactId },
    });
    await log(u, "Tax identity linked", result.id);
    return result;
  }
  if (action === "sync-finance") {
    await requireCapability(u, "tax.finance.confirm");
    return syncFinance(u);
  }
  if (action === "command") {
    const type = text(b.type, "Operation", 80),
      contract = commandContracts[type as keyof typeof commandContracts];
    if (!contract) throw new HttpError(400, "Unknown operation");
    await requireCapability(u, contract.capability);
    if (
      !type.startsWith("refund.") &&
      !["commission.paid", "referral.paid"].includes(type)
    )
      throw new HttpError(
        501,
        "ATD main does not expose this operation. Continue in ATD; no return was changed",
      );
    if (!(await operationalSettings()).financeSync)
      throw new HttpError(409, "Enable finance integration first");
    const c = await source(),
      payload = financeCommand(type, b.payload),
      payloadHash = hash(payload),
      idempotencyKey = text(b.idempotencyKey, "Request identity", 100);
    const targetId = text(
      "returnId" in payload
        ? payload.returnId
        : "payoutId" in payload
          ? payload.payoutId
          : payload.payment.entryId,
      "External target",
      100,
    );
    const known = await db.taxFinanceImport.findFirst({
      where: {
        businessId: selected,
        tenantId: c.tenantId,
        ...("returnId" in payload
          ? { returnId: targetId }
          : "payoutId" in payload
            ? {
                payload: {
                  path: ["commission", "payoutItems"],
                  array_contains: [{ payoutId: targetId }],
                },
              }
            : {
                payload: {
                  path: ["referrals"],
                  array_contains: [{ id: targetId }],
                },
              }),
      },
      select: { id: true },
    });
    if (!known)
      throw new HttpError(
        400,
        "Import the verified return or payout before confirming it",
      );
    const existing = await db.integrationCommand.findUnique({
      where: {
        businessId_idempotencyKey: { businessId: selected, idempotencyKey },
      },
    });
    if (existing) {
      if (
        existing.payloadHash !== payloadHash ||
        existing.tenantId !== c.tenantId
      )
        throw new HttpError(
          409,
          "Request identity already has different details",
        );
      return { id: existing.id, status: existing.status };
    }
    // Business meaning is also deduplicated independently of browser request IDs.
    const duplicate = await db.integrationCommand.findFirst({
      where: {
        businessId: selected,
        tenantId: c.tenantId,
        type,
        targetId,
        payloadHash,
      },
    });
    if (duplicate) return { id: duplicate.id, status: duplicate.status };
    try {
      const command = await db.$transaction(async (tx) => {
        const item = await tx.integrationCommand.create({
          data: {
            businessId: selected,
            tenantId: c.tenantId,
            actorId: u.id,
            type,
            targetId,
            idempotencyKey,
            payloadHash,
            payload: json(payload),
          },
        });
        await tx.audit.create({
          data: {
            businessId: selected,
            actorId: u.id,
            action: "Finance confirmation queued",
            entityId: item.id,
            center: "Finance",
            details: type,
          },
        });
        return item;
      });
      return { id: command.id, status: command.status };
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") throw error;
      const existing = await db.integrationCommand.findFirst({
        where: {
          businessId: selected,
          OR: [
            { idempotencyKey },
            { tenantId: c.tenantId, type, targetId, payloadHash },
          ],
        },
      });
      if (
        !existing ||
        existing.payloadHash !== payloadHash ||
        existing.tenantId !== c.tenantId
      )
        throw new HttpError(
          409,
          "Request identity already contains different confirmation details",
        );
      return { id: existing.id, status: existing.status };
    }
  }
  if (action === "dispatch") {
    await requireCapability(u, "tax.finance.confirm");
    return dispatchCommands(u);
  }
  if (action === "resolve-command") {
    requireBusinessOwner(u);
    const command = await db.integrationCommand.findFirst({
      where: {
        id: text(b.id, "Command"),
        businessId: selected,
        status: "Needs review",
      },
    });
    if (!command) throw new HttpError(409, "Select a command awaiting review");
    const reference = text(b.reference, "Source verification reference", 300);
    const result = await db.integrationCommand.updateMany({
      where: { id: command.id, status: "Needs review" },
      data: {
        status: "Verified externally",
        resultReference: reference,
        error: "",
      },
    });
    if (!result.count) throw new HttpError(409, "Command changed");
    await log(
      u,
      "Finance confirmation verified externally",
      command.id,
      reference,
    );
    return { ok: true };
  }
  if (action === "portal-member") {
    await requireCapability(u, "tax.team.manage");
    const c = await source(),
      externalMemberId = text(b.externalMemberId, "Source membership ID", 100),
      name = text(b.name, "Name", 200),
      leader = typeof b.leaderMemberId === "string" ? b.leaderMemberId : "";
    if (leader === externalMemberId)
      throw new HttpError(400, "A member cannot lead themselves");
    return db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${selected + ":portal-hierarchy"}))`;
      const roster = await tx.portalMemberLink.findMany({
        where: { businessId: selected, tenantId: c.tenantId },
      });
      let current = leader;
      const seen = new Set([externalMemberId]);
      while (current) {
        if (seen.has(current))
          throw new HttpError(400, "Team hierarchy cannot contain a cycle");
        seen.add(current);
        const parent = roster.find(
          (m) => m.externalMemberId === current && m.active,
        );
        if (!parent) throw new HttpError(400, "Map the active leader first");
        current = parent.leaderMemberId;
      }
      const previous = roster.find(
        (m) => m.externalMemberId === externalMemberId,
      );
      if (
        b.active === false &&
        roster.some((m) => m.active && m.leaderMemberId === externalMemberId)
      )
        throw new HttpError(
          409,
          "Reassign or deactivate this leader’s active members first",
        );
      const data = {
        name,
        leaderMemberId: leader,
        teamId: typeof b.teamId === "string" ? b.teamId.slice(0, 100) : "",
        active: b.active !== false,
      };
      if (previous) {
        const changed = await tx.portalMemberLink.updateMany({
          where: { id: previous.id, version: Number(b.version) },
          data: { ...data, version: { increment: 1 } },
        });
        if (!changed.count) throw new HttpError(409, "Member mapping changed");
      } else
        await tx.portalMemberLink.create({
          data: {
            businessId: selected,
            tenantId: c.tenantId,
            externalMemberId,
            ...data,
          },
        });
      await tx.audit.create({
        data: {
          businessId: selected,
          actorId: u.id,
          action: "Portal identity mapping updated",
          entityId: externalMemberId,
          center: "Operations",
          details: "Local mapping; source access unchanged",
        },
      });
      return { ok: true };
    });
  }
  if (action === "portal-request") {
    await requireCapability(u, "tax.team.manage");
    const c = await source(),
      type = text(b.type, "Request type", 40),
      targetId = text(b.targetId, "Target", 160),
      memberId = typeof b.memberId === "string" ? b.memberId : "";
    if (!["assignment", "invitation", "access"].includes(type))
      throw new HttpError(400, "Unknown portal request");
    const member = await db.portalMemberLink.findFirst({
      where: {
        businessId: selected,
        tenantId: c.tenantId,
        externalMemberId: memberId,
        active: true,
      },
    });
    if (
      type === "assignment" &&
      (!member ||
        !(await db.taxReturnProjection.findFirst({
          where: {
            businessId: selected,
            tenantId: c.tenantId,
            externalId: targetId,
          },
        })))
    )
      throw new HttpError(
        400,
        "Choose a mapped active member and verified return",
      );
    const result = await db.portalRequest.upsert({
      where: {
        businessId_tenantId_type_targetId_memberId: {
          businessId: selected,
          tenantId: c.tenantId,
          type,
          targetId,
          memberId,
        },
      },
      create: {
        businessId: selected,
        tenantId: c.tenantId,
        actorId: u.id,
        type,
        targetId,
        memberId,
        leaderMemberId: member?.leaderMemberId ?? "",
      },
      update: {},
    });
    await log(
      u,
      "Portal request recorded",
      result.id,
      "Awaiting source integration; no invitation sent or assignment changed",
    );
    return result;
  }
  if (action === "dashboard") {
    const dashboard = "management",
      read = (await operationsRead(u, "dashboard", new URLSearchParams())) as {
        permitted: readonly string[];
      };
    if (
      !Array.isArray(b.widgets) ||
      b.widgets.length > 5 ||
      b.widgets.some((w) => !read.permitted.includes(String(w))) ||
      new Set(b.widgets).size !== b.widgets.length
    )
      throw new HttpError(400, "Choose unique authorized widgets");
    const layout = object(b.layout ?? {}),
      filters = object(b.filters ?? {});
    if (
      Object.entries(layout).some(
        ([key, size]) =>
          !(b.widgets as string[]).includes(key) ||
          !["full", "half"].includes(String(size)),
      ) ||
      Object.keys(filters).some((key) => key !== "taskView") ||
      (filters.taskView !== undefined &&
        !["all", "open", "exceptions"].includes(String(filters.taskView)))
    )
      throw new HttpError(
        400,
        "Choose supported widget sizes and task filters",
      );
    const previous = await db.dashboardPreference.findUnique({
      where: {
        businessId_userId_dashboard: {
          businessId: selected,
          userId: u.id,
          dashboard,
        },
      },
    });
    if (previous) {
      const changed = await db.dashboardPreference.updateMany({
        where: { id: previous.id, version: Number(b.version) },
        data: {
          widgets: b.widgets as string[],
          layout: json(layout),
          filters: json(filters),
          version: { increment: 1 },
        },
      });
      if (!changed.count)
        throw new HttpError(409, "Dashboard changed. Refresh first");
    } else {
      if (b.version !== 0)
        throw new HttpError(409, "Refresh dashboard preferences");
      await db.dashboardPreference.create({
        data: {
          businessId: selected,
          userId: u.id,
          dashboard,
          widgets: b.widgets as string[],
          layout: json(layout),
          filters: json(filters),
        },
      });
    }
    return { ok: true };
  }
  throw new HttpError(404, "Unknown operational action");
}
