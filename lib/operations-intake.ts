import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { HttpError } from "./errors";
import { text, object } from "./finance-contract";
import { hash } from "./operations-access";
import { syncFinance, dispatchCommands } from "./operations-finance";
export async function receiveLifeIntake(req: Request) {
  const secret = process.env.BIZCORE_LIFE_INTAKE_SECRET,
    selected = process.env.BIZCORE_LIFE_INTAKE_BUSINESS_ID,
    supplied = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || secret.length < 32 || !selected)
    throw new HttpError(503, "Life intake receiver is not configured");
  const a = Buffer.from(secret),
    b = Buffer.from(supplied);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new HttpError(401, "Invalid intake credentials");
  const body = object(await req.json()),
    eventId = text(body.eventId, "Event identity", 100),
    intakeId = text(body.intakeId, "Intake ID", 160),
    preferredMemberId =
      typeof body.preferredMemberId === "string"
        ? text(body.preferredMemberId, "Preferred member", 100)
        : "";
  if (
    Object.keys(body).some(
      (key) => !["eventId", "intakeId", "preferredMemberId"].includes(key),
    )
  )
    throw new HttpError(
      400,
      "Only intake references may be submitted; profile data stays in Life",
    );
  const business = await db.business.findUnique({
    where: { id: selected },
    include: { owner: true, atdConnection: true },
  });
  if (
    !business?.owner?.active ||
    !business.atdConnection ||
    business.atdConnection.state === "Access denied"
  )
    throw new HttpError(403, "Intake destination is unavailable");
  const payloadHash = hash({ intakeId, preferredMemberId }),
    existing = await db.integrationInbox.findUnique({
      where: {
        businessId_tenantId_eventId: {
          businessId: selected,
          tenantId: business.atdConnection.tenantId,
          eventId,
        },
      },
    });
  if (existing) {
    if (existing.payloadHash !== payloadHash)
      throw new HttpError(409, "Intake event identity has different details");
    return { id: existing.id, status: existing.status };
  }
  await db.integrationInbox.createMany({
    skipDuplicates: true,
    data: {
      businessId: selected,
      tenantId: business.atdConnection.tenantId,
      eventId,
      intakeId,
      preferredMemberId,
      payloadHash,
    },
  });
  const entry = await db.integrationInbox.findUniqueOrThrow({
    where: {
      businessId_tenantId_eventId: {
        businessId: selected,
        tenantId: business.atdConnection.tenantId,
        eventId,
      },
    },
  });
  if (entry.payloadHash !== payloadHash)
    throw new HttpError(409, "Intake event identity has different details");
  return { id: entry.id, status: entry.status };
}

export async function operationsJob(req: Request) {
  const secret = process.env.OPERATIONS_JOB_SECRET,
    supplied = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || secret.length < 32)
    throw new HttpError(503, "Operations scheduler is not configured");
  const a = Buffer.from(secret),
    b = Buffer.from(supplied);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new HttpError(401, "Invalid scheduler credentials");
  const body = object(await req.json()),
    selected = text(body.businessId, "Explicit business workspace", 160);
  const business = await db.business.findUnique({
    where: { id: selected },
    include: { owner: true },
  });
  if (!business?.owner?.active)
    throw new HttpError(403, "Business owner is unavailable");
  const { withBusiness } = await import("./business-context");
  return withBusiness(business.owner, selected, async (actor) => ({
    sync: await syncFinance(actor),
    dispatch: await dispatchCommands(actor),
  }));
}
