import { randomUUID } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId } from "./business-context";
import { requireCapability, source, log } from "./operations-access";
import { operationalRequest } from "./atd-operational";
import { remoteCommand } from "./operations-remote";
import { HttpError } from "./errors";
import { object, text } from "./finance-contract";
export async function routeSubmittedIntake(
  user: User,
  body: Record<string, unknown>,
) {
  await requireCapability(user, "tax.read");
  await requireCapability(user, "tax.assign");
  await requireCapability(user, "tax.team.manage");
  if (!Number.isSafeInteger(Number(body.version)) || Number(body.version) < 1)
    throw new HttpError(400, "Use the current intake routing version");
  const connection = await source();
  const inbox = await db.integrationInbox.findFirst({
    where: {
      id: text(body.id, "Intake event"),
      businessId: businessId(),
      tenantId: connection.tenantId,
    },
  });
  if (!inbox)
    throw new HttpError(404, "Intake event not found in this source workspace");
  const targetId = text(body.returnId, "Source return"),
    memberId = text(body.memberId, "Source professional");
  const mapping = await db.portalMemberLink.findFirst({
    where: {
      businessId: businessId(),
      tenantId: connection.tenantId,
      externalMemberId: memberId,
      active: true,
    },
  });
  if (!mapping) throw new HttpError(400, "Choose a mapped active professional");
  const detail = await operationalRequest(user, "return", {
    returnId: targetId,
  });
  if (detail.intakeId !== inbox.intakeId)
    throw new HttpError(
      400,
      "The return does not belong to this submitted intake",
    );
  if (!Number.isSafeInteger(detail.revision) || Number(detail.revision) < 0)
    throw new HttpError(502, "ATD did not return a valid source revision");
  const commandId =
    typeof body.commandId === "string" ? body.commandId : randomUUID();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      commandId,
    )
  )
    throw new HttpError(400, "Routing command requires a UUID");
  if (inbox.sourceCommandId === commandId) {
    const existing = await db.integrationCommand.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId: businessId(),
          idempotencyKey: commandId,
        },
      },
    });
    if (existing) {
      if (
        existing.actorId !== user.id ||
        existing.targetId !== targetId ||
        object(object(existing.payload).input).preparerMembershipId !== memberId
      )
        throw new HttpError(
          409,
          "This routing identity belongs to another request",
        );
      return { id: existing.id, status: existing.status, commandId };
    }
  }
  if (!["Pending review", "Rejected"].includes(inbox.status))
    throw new HttpError(
      409,
      "This intake is already routed or awaiting source receipt review",
    );
  const claimed = await db.integrationInbox.updateMany({
    where: {
      id: inbox.id,
      version: Number(body.version),
      status: inbox.status,
    },
    data: {
      status: "Routing",
      sourceCommandId: commandId,
      version: { increment: 1 },
    },
  });
  if (!claimed.count)
    throw new HttpError(409, "Intake routing changed; reload before assigning");
  try {
    const receipt = await remoteCommand(
      user,
      {
        operation: "return.assign",
        targetId,
        expectedRevision: detail.revision,
        commandId,
        input: { preparerMembershipId: memberId },
      },
      connection,
    );
    await db.integrationInbox.updateMany({
      where: { id: inbox.id, sourceCommandId: commandId },
      data: {
        status:
          receipt.status === "Confirmed"
            ? "Assigned"
            : receipt.status === "Rejected"
              ? "Rejected"
              : "Needs review",
        version: { increment: 1 },
      },
    });
    await log(
      user,
      "Submitted intake routing recorded",
      inbox.id,
      `${receipt.status} · ${commandId}`,
    );
    return receipt;
  } catch (error) {
    const receipt = await db.integrationCommand.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId: businessId(),
          idempotencyKey: commandId,
        },
      },
    });
    await db.integrationInbox.updateMany({
      where: { id: inbox.id, sourceCommandId: commandId },
      data: {
        status: receipt ? "Needs review" : "Pending review",
        version: { increment: 1 },
      },
    });
    throw error;
  }
}
