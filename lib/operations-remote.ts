import { randomUUID } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId } from "./business-context";
import { HttpError } from "./errors";
import { operationalRequest } from "./atd-operational";
import { object, text } from "./finance-contract";
import { commandContracts } from "./operations-policy";
import {
  operationalSettings,
  requireCapability,
  source,
  hash,
  json,
} from "./operations-access";

export async function remoteCommand(
  u: User,
  b: Record<string, unknown>,
  expectedSource?: { tenantId: string; revision: number; origin: string },
) {
  const operation = text(b.operation, "Operation", 80),
    contract = commandContracts[operation as keyof typeof commandContracts];
  if (!contract) throw new HttpError(400, "Unknown source operation");
  if (contract.capability === "tax.finance.confirm")
    throw new HttpError(400, "Use the Tax Finance confirmation workflow");
  await requireCapability(u, contract.capability);
  if (!(await operationalSettings()).taxPreview)
    throw new HttpError(409, "Enable the tax workspace first");
  const c = await source(),
    targetId = text(b.targetId, "Source target", 100),
    input = object(b.input ?? {});
  if (
    expectedSource &&
    (c.tenantId !== expectedSource.tenantId ||
      c.revision !== expectedSource.revision ||
      c.origin !== expectedSource.origin)
  )
    throw new HttpError(
      409,
      "Source connection changed during intake review; no assignment was sent",
    );
  const requestId =
    typeof b.commandId === "string" ? b.commandId : randomUUID();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      requestId,
    )
  )
    throw new HttpError(400, "Command identity must be a UUID");
  const expectedRevision =
    b.expectedRevision === undefined ? undefined : Number(b.expectedRevision);
  if (
    expectedRevision !== undefined &&
    (!Number.isInteger(expectedRevision) || expectedRevision < 0)
  )
    throw new HttpError(400, "Use the source revision");
  const caps = await operationalRequest(u, "capabilities");
  if (
    !Array.isArray(caps.operations) ||
    !caps.operations.some((v) => {
      const o = object(v);
      return o.operation === operation && o.supported === true;
    })
  )
    throw new HttpError(
      403,
      "Your mapped ATD member cannot perform this operation",
    );
  const payloadHash = hash({
    commandId: requestId,
    operation,
    targetId,
    input,
    expectedRevision: expectedRevision ?? null,
    mapping: caps.actorMappingId,
  });
  const prior = await db.integrationCommand.findUnique({
    where: {
      businessId_idempotencyKey: {
        businessId: businessId(),
        idempotencyKey: requestId,
      },
    },
  });
  if (prior) {
    if (
      prior.actorId !== u.id ||
      prior.payloadHash !== payloadHash ||
      prior.tenantId !== c.tenantId
    )
      throw new HttpError(409, "Command identity has different details");
    return { id: prior.id, status: prior.status, commandId: requestId };
  }
  const duplicate = await db.integrationCommand.findFirst({
    where: {
      businessId: businessId(),
      tenantId: c.tenantId,
      type: operation,
      targetId,
      payloadHash,
    },
  });
  if (duplicate) {
    if (duplicate.actorId !== u.id)
      throw new HttpError(409, "An equivalent intent already exists");
    return {
      id: duplicate.id,
      status: duplicate.status,
      commandId: duplicate.idempotencyKey,
      error: duplicate.error,
    };
  }
  const created = await db.integrationCommand.createMany({
    data: {
      businessId: businessId(),
      tenantId: c.tenantId,
      actorId: u.id,
      type: operation,
      targetId,
      expectedRevision,
      idempotencyKey: requestId,
      payloadHash,
      payload: json({ input, mapping: caps.actorMappingId }),
      status: "Sending",
      attempts: 1,
      leaseUntil: new Date(Date.now() + 330000),
    },
    skipDuplicates: true,
  });
  if (!created.count)
    throw new HttpError(
      409,
      "Command already exists; refresh its recorded outcome",
    );
  const item = await db.integrationCommand.findUniqueOrThrow({
    where: {
      businessId_idempotencyKey: {
        businessId: businessId(),
        idempotencyKey: requestId,
      },
    },
  });
  let ephemeral: Record<string, unknown> = {};
  let status = "Needs review",
    resultReference = requestId,
    error =
      "Source outcome is unconfirmed; inspect source before issuing a new intent";
  try {
    const receipt = await operationalRequest(
      u,
      "command",
      {},
      { commandId: requestId, operation, targetId, expectedRevision, input },
      { ...c, actorMappingId: String(caps.actorMappingId) },
    );
    ephemeral = {
      result: receipt.result,
      ...(receipt.uploadUrl ? { uploadUrl: receipt.uploadUrl } : {}),
      ...(typeof receipt.portalUrl === "string"
        ? { portalUrl: receipt.portalUrl }
        : {}),
    };
    status =
      receipt.state === "COMPLETED"
        ? "Confirmed"
        : receipt.state === "REJECTED"
          ? "Rejected"
          : "Needs review";
    error =
      status === "Confirmed"
        ? ""
        : `Source ${String(receipt.state)}: ${String(object(receipt.result ?? {}).code ?? "inspect source")}`;
  } catch (e) {
    error = e instanceof HttpError ? e.message : error;
  }
  await db.$transaction(async (tx) => {
    await tx.integrationCommand.update({
      where: { id: item.id },
      data: { status, resultReference, error, leaseUntil: null },
    });
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: u.id,
        action: "ATD operation recorded",
        entityId: item.id,
        center: "Operations",
        details: `${operation} · ${status} · ${requestId}`,
      },
    });
  });
  return { id: item.id, status, commandId: requestId, error, ...ephemeral };
}
