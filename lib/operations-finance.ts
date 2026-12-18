import { randomUUID, createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId, businessMember } from "./business-context";
import { HttpError } from "./errors";
import { atdFinanceRequest } from "./atd-connection";
import { parseFinancePage, object } from "./finance-contract";
import {
  operationalSettings,
  requireCapability,
  source,
  log,
  hash,
  json,
} from "./operations-access";
export async function syncFinance(u: User) {
  if (!(await operationalSettings()).financeSync)
    throw new HttpError(409, "Enable finance integration first");
  await requireCapability(u, "tax.finance.confirm");
  const selected = businessId(),
    c = await source(),
    runId = randomUUID(),
    resource = `finance:${c.tenantId}`;
  await db.integrationSyncState.upsert({
    where: {
      businessId_resource: { businessId: selected, resource },
    },
    create: { businessId: selected, resource },
    update: {},
  });
  const lock = await db.integrationSyncState.updateMany({
    where: {
      businessId: selected,
      resource,
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }],
    },
    data: { leaseUntil: new Date(Date.now() + 60000), runId },
  });
  if (!lock.count) throw new HttpError(409, "Finance sync is already running");
  let count = 0;
  try {
    for (let page = 0; page < 3; page++) {
      const state = await db.integrationSyncState.findUniqueOrThrow({
        where: {
          businessId_resource: { businessId: selected, resource },
        },
      });
      const { result } = await atdFinanceRequest(
        "GET",
        undefined,
        state.cursor ?? undefined,
        c,
        u,
      );
      const parsed = parseFinancePage(result);
      if (
        parsed.nextCursor &&
        (parsed.nextCursor === state.cursor || !parsed.rows.length)
      )
        throw new HttpError(502, "Finance pagination did not advance");
      await db.$transaction(async (tx) => {
        const connection = await tx.atdConnection.findUnique({
          where: { businessId: selected },
        });
        if (!connection || connection.revision !== c.revision)
          throw new HttpError(409, "Connection changed during finance sync");
        for (const row of parsed.rows) {
          const reference = `ATD:${c.tenantId}:${row.returnId}`,
            payloadHash = hash(row);
          let invoice = await tx.invoice.findUnique({
            where: {
              businessId_externalReference: {
                businessId: selected,
                externalReference: reference,
              },
            },
          });
          const previous = await tx.taxFinanceImport.findUnique({
            where: {
              businessId_tenantId_returnId: {
                businessId: selected,
                tenantId: c.tenantId,
                returnId: row.returnId,
              },
            },
          });
          const changed = !!previous && previous.sourceHash !== payloadHash;
          if (!invoice)
            invoice = await tx.invoice.create({
              data: {
                businessId: selected,
                externalReference: reference,
                clientName: `ATD return ${row.returnId}`,
                items: json(row.items),
                expectedCents: row.totalCents,
                commissionCents: row.commission?.netCommissionCents ?? 0,
                paymentMethod: "Source review required",
              },
            });
          else if (changed && invoice.status === "Outstanding")
            invoice = await tx.invoice.update({
              where: { id: invoice.id },
              data: {
                items: json(row.items),
                expectedCents: row.totalCents,
                commissionCents: row.commission?.netCommissionCents ?? 0,
                version: { increment: 1 },
              },
            });
          const data = {
            clientId: row.clientId,
            taxYear: row.taxYear,
            invoiceId: invoice.id,
            totalCents: row.totalCents,
            payload: json(row),
            sourceHash: payloadHash,
            observedAt: new Date(),
            reviewRequired:
              !!previous?.reviewRequired ||
              (changed && invoice.status !== "Outstanding"),
          };
          await tx.taxFinanceImport.upsert({
            where: {
              businessId_tenantId_returnId: {
                businessId: selected,
                tenantId: c.tenantId,
                returnId: row.returnId,
              },
            },
            create: {
              businessId: selected,
              tenantId: c.tenantId,
              returnId: row.returnId,
              ...data,
            },
            update: data,
          });
        }
        const updated = await tx.integrationSyncState.updateMany({
          where: { businessId: selected, resource, runId },
          data: {
            cursor: parsed.nextCursor,
            lastError: "",
            leaseUntil: new Date(Date.now() + 60000),
            ...(!parsed.nextCursor ? { lastCompletedAt: new Date() } : {}),
          },
        });
        if (!updated.count)
          throw new HttpError(409, "Finance sync lease changed");
      });
      count += parsed.rows.length;
      if (!parsed.nextCursor) break;
    }
    await log(
      u,
      "ATD finance page synchronized",
      selected,
      `${count} source records; financial allocations require review`,
    );
    return {
      count,
      remaining: !!(
        await db.integrationSyncState.findUnique({
          where: {
            businessId_resource: { businessId: selected, resource },
          },
        })
      )?.cursor,
    };
  } catch (e) {
    await db.integrationSyncState.updateMany({
      where: { businessId: selected, resource, runId },
      data: {
        lastError: e instanceof HttpError ? e.message : "Finance sync failed",
      },
    });
    throw e;
  } finally {
    await db.integrationSyncState.updateMany({
      where: { businessId: selected, resource, runId },
      data: { leaseUntil: null, runId: null },
    });
  }
}

export async function dispatchCommands(u: User) {
  await requireCapability(u, "tax.finance.confirm");
  if (!(await operationalSettings()).financeSync)
    throw new HttpError(409, "Finance integration is paused");
  const selected = businessId(),
    c = await source();
  // An interrupted send is ambiguous. Never automatically replay financial confirmation.
  await db.integrationCommand.updateMany({
    where: {
      businessId: selected,
      status: "Sending",
      leaseUntil: { lt: new Date() },
    },
    data: {
      status: "Needs review",
      error:
        "Dispatch interrupted. Verify the source before recording an outcome",
      leaseUntil: null,
    },
  });
  const pending = await db.integrationCommand.findMany({
    where: {
      businessId: selected,
      tenantId: c.tenantId,
      status: "Pending",
      type: {
        in: [
          "refund.deposit",
          "refund.reconciliation",
          "commission.paid",
          "referral.paid",
        ],
      },
    },
    orderBy: { createdAt: "asc" },
    take: 3,
  });
  let processed = 0;
  for (const item of pending) {
    const claim = await db.integrationCommand.updateMany({
      where: {
        id: item.id,
        status: "Pending",
        type: {
          in: [
            "refund.deposit",
            "refund.reconciliation",
            "commission.paid",
            "referral.paid",
          ],
        },
      },
      data: {
        status: "Sending",
        attempts: { increment: 1 },
        leaseUntil: new Date(Date.now() + 30000),
      },
    });
    if (!claim.count) continue;
    let attempted = false;
    try {
      const actor = await businessMember(item.actorId);
      await requireCapability(actor, "tax.finance.confirm");
      if (!(await operationalSettings()).financeSync)
        throw new HttpError(409, "Finance integration paused before dispatch");
      attempted = true;
      const { result } = await atdFinanceRequest(
        "POST",
        item.payload,
        undefined,
        c,
        actor,
        (() => {
          const h = createHash("sha256")
            .update(`${selected}:${item.tenantId}:${item.idempotencyKey}`)
            .digest("hex");
          return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
        })(),
      );
      const response = object(result);
      if (response.ok !== true && response.code !== "OK")
        throw new HttpError(502, "Source response did not confirm the action");
      await db.$transaction(async (tx) => {
        await tx.integrationCommand.update({
          where: { id: item.id },
          data: {
            status: "Confirmed",
            resultReference:
              typeof response.id === "string"
                ? response.id
                : "Source acknowledged",
            error: "",
            leaseUntil: null,
          },
        });
        await tx.audit.create({
          data: {
            businessId: selected,
            actorId: u.id,
            action: "Finance confirmation acknowledged",
            entityId: item.id,
            center: "Finance",
            details: `${item.type} · requester ${item.actorId} · ATD integration grant`,
          },
        });
      });
      processed++;
    } catch (e) {
      await db.integrationCommand.update({
        where: { id: item.id },
        data: {
          status: attempted ? "Needs review" : "Blocked",
          error:
            e instanceof HttpError
              ? e.message
              : "Confirmation not acknowledged; verify the source",
          leaseUntil: null,
        },
      });
    }
  }
  return { processed };
}
