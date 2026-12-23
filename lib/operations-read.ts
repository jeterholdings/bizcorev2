import { object } from "./finance-contract";
import { industryProfile } from "./industries";
import type { User, Prisma } from "@prisma/client";
import { db } from "./db";
import {
  businessId,
  currentBusiness,
  requireBusinessOwner,
} from "./business-context";
import {
  financeAccess,
  isExecutive,
  manages,
  centers,
  canCenter,
  canTask,
} from "./config";
import { HttpError } from "./errors";
import { commandContracts, dashboardWidgets } from "./operations-policy";
import {
  allowedCapabilities,
  operationalSettings,
  requireCapability,
  source,
} from "./operations-access";
import { operationalRequest } from "./atd-operational";
import { readCeoDashboard } from "./atd-ceo";
import { readCeoReport, readCeoAccess } from "./atd-ceo-reports";
export async function operationsRead(
  u: User,
  resource: string,
  query: URLSearchParams,
) {
  if (resource === "ceo-receipts")
    return (await import("./atd-workspace")).ceoWorkspaceReceipts(u);
  if (resource === "ceo-workspace")
    return (await import("./atd-workspace")).readCeoWorkspace(u, query);
  if (resource === "ceo-dashboard") return readCeoDashboard(u, query);
  if (resource === "ceo-report") return readCeoReport(u, query);
  if (resource === "ceo-access") return readCeoAccess(u);
  if (resource === "portal")
    return (await import("./team-portal")).readPortal(u, query);
  const selected = businessId(),
    grants = await allowedCapabilities(u),
    settings = await operationalSettings();
  if (
    [
      "return",
      "source-members",
      "source-deliveries",
      "source-document",
      "source-upload",
    ].includes(resource)
  ) {
    const scope =
      resource === "source-members"
        ? "tax.team.manage"
        : resource === "source-deliveries"
          ? "communications.company.read"
          : resource === "source-document"
            ? "tax.documents.read"
            : resource === "source-upload"
              ? "tax.documents.write"
              : "tax.read";
    await requireCapability(u, scope);
    let target = resource.replace("source-", "");
    const sourceCapabilities =
      resource === "source-deliveries"
        ? await operationalRequest(u, "capabilities")
        : undefined;
    if (
      resource === "source-deliveries" &&
      Array.isArray(sourceCapabilities?.resources) &&
      sourceCapabilities.resources.includes("communication-history")
    )
      target = "communication-history";
    else if (
      resource === "source-deliveries" &&
      query.get("pipeline") &&
      query.get("pipeline") !== "notifications"
    )
      throw new HttpError(
        501,
        "This ATD release exposes notification history only",
      );
    const params = Object.fromEntries(
      [...query.entries()].filter(
        ([k, v]) =>
          v !== "" &&
          [
            "returnId",
            "documentId",
            "after",
            "limit",
            "q",
            ...(target === "communication-history" ? ["pipeline"] : []),
          ].includes(k),
      ),
    );
    const result = await operationalRequest(u, target, params);
    if (resource === "return") {
      if (!grants.includes("tax.documents.read"))
        delete result.documentPlacements;
      if (!grants.includes("tax.compliance.request"))
        delete result.smartCompliance;
      return {
        detail: result,
        capabilities: grants,
        source: await operationalRequest(u, "capabilities"),
        commands: await db.integrationCommand.findMany({
          where: {
            businessId: selected,
            actorId: u.id,
            targetId: query.get("returnId") ?? "",
          },
          select: {
            id: true,
            type: true,
            status: true,
            error: true,
            resultReference: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      };
    }
    if (["source-deliveries", "source-members"].includes(resource)) {
      const caps =
        sourceCapabilities ?? (await operationalRequest(u, "capabilities"));
      const operations = Array.isArray(caps.operations)
        ? caps.operations
            .filter((raw) => {
              const op = raw as { operation: string };
              const c =
                commandContracts[op.operation as keyof typeof commandContracts];
              return c && grants.includes(c.capability);
            })
            .map((raw) => (raw as { operation: string }).operation)
        : [];
      return {
        ...result,
        operations,
        ...(resource === "source-deliveries"
          ? { tenantId: (await source()).tenantId }
          : {}),
      };
    }
    return result;
  }
  if (resource === "status")
    return {
      settings,
      capabilities: grants,
      contracts: commandContracts,
      owner: currentBusiness().ownerId === u.id,
    };
  if (resource === "tax") {
    await requireCapability(u, "tax.read");
    if (!settings.taxPreview)
      return {
        setup: {
          required: true,
          canManage: currentBusiness().ownerId === u.id,
        },
        rows: [],
        total: 0,
        page: 0,
        pageSize: 30,
        links: [],
        source: {
          state: "Setup required",
          lastSyncedAt: null,
          tenantId: "",
          limited: true,
        },
      };
    const c = await source();
    const actor = await db.atdActorGrant.findUnique({
      where: { businessId_userId: { businessId: selected, userId: u.id } },
    });
    if (actor || c.protocolVersion === 2) {
      const result = await operationalRequest(u, "returns", {
        limit: "30",
        q: (query.get("q") ?? "").slice(0, 200),
        ...(query.get("after") ? { after: query.get("after")! } : {}),
      });
      if (!Array.isArray(result.rows))
        throw new HttpError(502, "Invalid source return list");
      const rows = result.rows.map((raw) => {
        const r = raw as Record<string, unknown>,
          i = r.intake as Record<string, unknown>;
        return {
          id: r.id,
          externalId: r.id,
          intakeId: r.intakeId,
          clientName: [i.firstName, i.lastName].filter(Boolean).join(" "),
          taxYear: String(r.taxYear),
          status: r.status,
          sourceUpdatedAt: r.updatedAt,
          observedAt: new Date().toISOString(),
        };
      });
      const filtered = query.get("status")
        ? rows.filter((r) => r.status === query.get("status"))
        : rows;
      return {
        rows: filtered,
        total: filtered.length,
        page: 0,
        pageSize: 30,
        nextCursor: result.nextCursor,
        links: await db.externalEntityLink.findMany({
          where: {
            businessId: selected,
            tenantId: c.tenantId,
            kind: "intake-contact",
          },
        }),
        source: {
          state: "Connected · live actor scope",
          lastSyncedAt: new Date(),
          tenantId: c.tenantId,
          limited: false,
        },
      };
    }
    const page = Math.max(
      0,
      Math.min(10000, Math.floor(Number(query.get("page") ?? 0) || 0)),
    );
    const search = (query.get("q") ?? "").slice(0, 200),
      status = (query.get("status") ?? "").slice(0, 80);
    const where: Prisma.TaxReturnProjectionWhereInput = {
      businessId: selected,
      tenantId: c.tenantId,
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { clientName: { contains: search, mode: "insensitive" } },
              { externalId: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total, links] = await Promise.all([
      db.taxReturnProjection.findMany({
        where,
        orderBy: [{ sourceUpdatedAt: "desc" }, { id: "asc" }],
        skip: page * 30,
        take: 30,
      }),
      db.taxReturnProjection.count({ where }),
      db.externalEntityLink.findMany({
        where: {
          businessId: selected,
          tenantId: c.tenantId,
          kind: "intake-contact",
        },
      }),
    ]);
    return {
      rows,
      total,
      page,
      pageSize: 30,
      links,
      source: {
        state: c.state,
        lastSyncedAt: c.lastSyncedAt,
        tenantId: c.tenantId,
        limited: true,
      },
      contracts: commandContracts,
    };
  }
  if (resource === "finance") {
    await requireCapability(u, "tax.finance.confirm");
    const c = await source();
    const page = Math.max(
      0,
      Math.min(10000, Math.floor(Number(query.get("page") ?? 0) || 0)),
    );
    const commandPage = Math.max(
      0,
      Math.min(10000, Math.floor(Number(query.get("commandPage") ?? 0) || 0)),
    );
    return {
      page,
      commandPage,
      total: await db.taxFinanceImport.count({
        where: { businessId: selected, tenantId: c.tenantId },
      }),
      commandTotal: await db.integrationCommand.count({
        where: { businessId: selected, tenantId: c.tenantId },
      }),
      rows: await db.taxFinanceImport.findMany({
        where: { businessId: selected, tenantId: c.tenantId },
        orderBy: [{ observedAt: "desc" }, { id: "asc" }],
        skip: page * 30,
        take: 30,
      }),
      commands: await db.integrationCommand.findMany({
        where: { businessId: selected, tenantId: c.tenantId },
        select: {
          id: true,
          type: true,
          targetId: true,
          status: true,
          error: true,
          resultReference: true,
          createdAt: true,
          attempts: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: commandPage * 30,
        take: 30,
      }),
      sync: await db.integrationSyncState.findUnique({
        where: {
          businessId_resource: {
            businessId: selected,
            resource: `finance:${c.tenantId}`,
          },
        },
      }),
      settings,
    };
  }
  if (resource === "team") {
    await requireCapability(u, "tax.team.manage");
    const c = await source();
    const actorGrant = await db.atdActorGrant.findUnique({
      where: { businessId_userId: { businessId: selected, userId: u.id } },
    });
    const sourceCaps = actorGrant
      ? await operationalRequest(u, "capabilities").catch(() => null)
      : null;
    const snapshot = c.data as unknown as {
      onboarding?: unknown[];
      applications?: unknown[];
    } | null;
    const inbox = await db.integrationInbox.findMany({
      where: { businessId: selected, tenantId: c.tenantId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const receipts = await db.integrationCommand.findMany({
      where: {
        businessId: selected,
        tenantId: c.tenantId,
        actorId: u.id,
        idempotencyKey: {
          in: inbox.flatMap((item) =>
            item.sourceCommandId ? [item.sourceCommandId] : [],
          ),
        },
      },
      select: { id: true, idempotencyKey: true },
    });
    return {
      members: await db.portalMemberLink.findMany({
        where: { businessId: selected, tenantId: c.tenantId },
        orderBy: { name: "asc" },
      }),
      requests: await db.portalRequest.findMany({
        where: { businessId: selected, tenantId: c.tenantId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      inbox: inbox.map((item) => ({
        ...item,
        localCommandId: receipts.find(
          (receipt) => receipt.idempotencyKey === item.sourceCommandId,
        )?.id,
      })),
      onboarding: snapshot?.onboarding ?? [],
      applications: snapshot?.applications ?? [],
      rosterAvailable: !!sourceCaps,
      liveAssignments:
        grants.includes("tax.read") &&
        grants.includes("tax.assign") &&
        Array.isArray(sourceCaps?.operations) &&
        sourceCaps.operations.some(
          (op) =>
            object(op).operation === "return.assign" &&
            object(op).supported === true,
        ),
    };
  }
  if (resource === "access") {
    requireBusinessOwner(u);
    return {
      connection: await db.atdConnection.findUnique({
        where: { businessId: selected },
        select: { state: true, protocolVersion: true },
      }),
      grants: await db.capabilityGrant.findMany({
        where: { businessId: selected },
      }),
      settings,
      portalAccounts: await db.teamPortalAccess.findMany({
        where: { businessId: selected },
        select: {
          userId: true,
          enabled: true,
          user: { select: { name: true, email: true } },
        },
      }),
      actorGrants: await db.atdActorGrant.findMany({
        where: { businessId: selected },
        select: {
          userId: true,
          sourceMembershipId: true,
          actorMappingId: true,
          scopes: true,
          verifiedAt: true,
        },
      }),
    };
  }
  if (resource === "communications") {
    await requireCapability(u, "communications.company.read");
    const page = Math.max(
      0,
      Math.min(1000, Math.floor(Number(query.get("page") ?? 0) || 0)),
    );
    const [deliveries, notifications, logs] = await Promise.all([
      db.marketingDelivery.findMany({
        where: { businessId: selected },
        select: {
          id: true,
          campaignId: true,
          email: true,
          subject: true,
          status: true,
          providerId: true,
          scheduledAt: true,
          sentAt: true,
          error: true,
        },
        orderBy: { createdAt: "desc" },
        skip: page * 30,
        take: 30,
      }),
      db.notification.findMany({
        where: { businessId: selected },
        select: {
          id: true,
          title: true,
          userId: true,
          createdAt: true,
          readAt: true,
        },
        orderBy: { createdAt: "desc" },
        skip: page * 30,
        take: 30,
      }),
      db.communication.findMany({
        where: { contact: { businessId: selected } },
        select: {
          id: true,
          channel: true,
          direction: true,
          subject: true,
          occurredAt: true,
          providerReference: true,
        },
        orderBy: { occurredAt: "desc" },
        skip: page * 30,
        take: 30,
      }),
    ]);
    return { deliveries, notifications, logs, page, remoteAvailable: false };
  }
  if (resource === "dashboard") {
    const preference = await db.dashboardPreference.findUnique({
      where: {
        businessId_userId_dashboard: {
          businessId: selected,
          userId: u.id,
          dashboard: "management",
        },
      },
    });
    const permitted = dashboardWidgets.filter(
      (w) =>
        w === "delivery" ||
        w === "capacity" ||
        (w === "tax-queue" &&
          industryProfile(currentBusiness()).key === "tax" &&
          grants.includes("tax.read")) ||
        (w === "finance" && financeAccess(u)) ||
        (w === "communication" &&
          grants.includes("communications.company.read")),
    );
    const taskWhere: Prisma.TaskWhereInput = {
      businessId: selected,
      archived: false,
      ...(isExecutive(u)
        ? {}
        : {
            OR: [
              { assigneeId: u.id },
              { assigneeIds: { has: u.id } },
              ...(manages(u)
                ? [
                    {
                      assigneeId: {
                        in: (u as User & { teamIds?: string[] }).teamIds ?? [],
                      },
                    },
                    {
                      assigneeIds: {
                        hasSome:
                          (u as User & { teamIds?: string[] }).teamIds ?? [],
                      },
                    },
                  ]
                : []),
              { creatorId: u.id },
              ...(manages(u)
                ? [
                    {
                      center: {
                        in: centers.filter(
                          (c) =>
                            canCenter(u, c) ||
                            (u.role === "OPERATIONS_MANAGER" &&
                              !["Executive", "HR", "Finance"].includes(c)),
                        ),
                      },
                    },
                  ]
                : []),
            ],
          }),
    };
    const savedLayout = (
      preference?.layout &&
      typeof preference.layout === "object" &&
      !Array.isArray(preference.layout)
        ? preference.layout
        : {}
    ) as Record<string, unknown>;
    const layout = Object.fromEntries(
      permitted.map((w) => [w, savedLayout[w] === "half" ? "half" : "full"]),
    );
    const savedFilters = (
      preference?.filters &&
      typeof preference.filters === "object" &&
      !Array.isArray(preference.filters)
        ? preference.filters
        : {}
    ) as Record<string, unknown>;
    const taskView = ["open", "exceptions"].includes(
      String(savedFilters.taskView),
    )
      ? String(savedFilters.taskView)
      : "all";
    const filter: Prisma.TaskWhereInput =
      taskView === "open"
        ? { status: { notIn: ["Done", "Cancelled"] } }
        : taskView === "exceptions"
          ? {
              OR: [
                { status: "Blocked" },
                {
                  status: { notIn: ["Done", "Cancelled"] },
                  dueDate: { lt: new Date() },
                },
              ],
            }
          : {};
    const tasks = await db.task.findMany({
      where: { AND: [taskWhere, filter] },
      select: {
        id: true,
        title: true,
        status: true,
        assigneeId: true,
        assigneeIds: true,
        center: true,
        creatorId: true,
        statusLabel: true,
        dueDate: true,
        delayReason: true,
        evidence: true,
        estimatedHours: true,
      },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: 100,
    });
    const connection = grants.includes("tax.read")
      ? await source().catch(() => null)
      : null;
    let taxError = "";
    let liveTax: { status: string; _count: number }[] | null = null;
    if (connection?.protocolVersion === 2 && settings.taxPreview) {
      const page = await operationalRequest(u, "returns", {
        limit: "100",
      }).catch(() => {
        taxError =
          "ATD tax data is unavailable. Other dashboard widgets and customization remain available.";
        return { rows: [] };
      });
      const counts = new Map<string, number>();
      for (const row of Array.isArray(page.rows) ? page.rows : []) {
        const status = String((row as { status: string }).status);
        counts.set(status, (counts.get(status) ?? 0) + 1);
      }
      liveTax = [...counts].map(([status, _count]) => ({ status, _count }));
    }
    return {
      preference,
      layout,
      filters: { taskView },
      taxError,
      permitted,
      widgets: (preference?.widgets ?? permitted).filter((w) =>
        permitted.includes(w as (typeof permitted)[number]),
      ),
      tasks: tasks.filter((task) => canTask(u, task)),
      tax:
        liveTax ??
        (connection && settings.taxPreview
          ? await db.taxReturnProjection.groupBy({
              by: ["status"],
              where: { businessId: selected, tenantId: connection.tenantId },
              _count: true,
            })
          : []),
      finance: financeAccess(u)
        ? await db.invoice.groupBy({
            by: ["status"],
            where: { businessId: selected },
            _count: true,
            _sum: { expectedCents: true, receivedCents: true },
          })
        : [],
      communication: grants.includes("communications.company.read")
        ? await db.marketingDelivery.groupBy({
            by: ["status"],
            where: { businessId: selected },
            _count: true,
          })
        : [],
      taxPreviewLimit: connection?.protocolVersion === 2 ? 100 : null,
      freshness: connection?.lastSyncedAt ?? null,
      limited: true,
    };
  }
  throw new HttpError(404, "Operational resource not found");
}
