import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { HttpError } from "./errors";

const maxBodyBytes = 1024;
const referenceId = /^[A-Za-z0-9_-]{1,100}$/;

function receiverBusiness(request: Request) {
  const secret = process.env.BIZCORE_INTAKE_SECRET;
  const businessId = process.env.BIZCORE_INTAKE_BUSINESS_ID;
  if (!secret || secret.length < 32 || !businessId)
    throw new HttpError(503, "ATD intake receiver is not configured");

  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  )
    throw new HttpError(401, "Invalid ATD intake credentials");

  return businessId;
}

async function readReference(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new HttpError(415, "JSON content type required");

  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Missing intake reference");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413, "Intake reference is too large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Invalid intake reference");
  } finally {
    reader.releaseLock();
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new HttpError(400, "Invalid intake reference");

  const { eventId, intakeId, preferredMemberId, ...extra } = raw as Record<
    string,
    unknown
  >;
  if (
    Object.keys(extra).length ||
    typeof eventId !== "string" ||
    !referenceId.test(eventId) ||
    typeof intakeId !== "string" ||
    !referenceId.test(intakeId) ||
    (preferredMemberId !== undefined &&
      (typeof preferredMemberId !== "string" ||
        !referenceId.test(preferredMemberId))) ||
    request.headers.get("idempotency-key") !== eventId
  )
    throw new HttpError(400, "Invalid intake reference or idempotency key");

  return { eventId, intakeId, preferredMemberId: preferredMemberId ?? null };
}

export async function receiveAtdIntake(request: Request) {
  const businessId = receiverBusiness(request);
  const reference = await readReference(request);

  return db.$transaction(async (transaction) => {
    const business = await transaction.business.findUnique({
      where: { id: businessId },
      select: { owner: { select: { id: true, active: true } } },
    });
    if (!business?.owner?.active)
      throw new HttpError(503, "ATD intake destination has no active owner");

    const created = await transaction.atdIntakeReceipt.createMany({
      data: { businessId, ...reference },
      skipDuplicates: true,
    });
    const receipt = await transaction.atdIntakeReceipt.findUniqueOrThrow({
      where: { businessId_eventId: { businessId, eventId: reference.eventId } },
    });
    if (
      receipt.intakeId !== reference.intakeId ||
      receipt.preferredMemberId !== reference.preferredMemberId
    )
      throw new HttpError(
        409,
        "Intake event conflicts with its existing receipt",
      );

    if (created.count === 1)
      await transaction.notification.create({
        data: {
          businessId,
          userId: business.owner.id,
          title: "New ATD intake ready for review",
          reminderKey: `atd-intake:${receipt.id}`,
        },
      });
    return { id: receipt.id, status: receipt.status };
  });
}
