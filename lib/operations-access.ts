import { createHash } from "node:crypto";
import type { User, Prisma } from "@prisma/client";
import { db } from "./db";
import { businessId, currentBusiness } from "./business-context";
import { serviceAccess, financeAccess, manages, canAction } from "./config";
import { HttpError } from "./errors";
import { atdStatus } from "./atd-connection";
import { capabilities, type Capability } from "./operations-policy";
export const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const json = (v: unknown) => v as Prisma.InputJsonValue;
export async function allowedCapabilities(user: User): Promise<Capability[]> {
  if (currentBusiness().ownerId === user.id) return [...capabilities];
  const portal = await db.teamPortalAccess.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: user.id } },
  });
  if (portal && !portal.enabled) return [];
  const grant = await db.capabilityGrant.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: user.id } },
  });
  return capabilities.filter(
    (c) =>
      grant?.capabilities.includes(c) &&
      canAction(
        user,
        c === "tax.finance.confirm" ? "Finance" : "Operations",
        c === "tax.finance.confirm"
          ? "approve"
          : c.endsWith(".read") || c === "tax.read"
            ? "view"
            : c.endsWith(".manage")
              ? "administer"
              : "edit",
      ) &&
      (portal?.enabled
        ? !c.startsWith("communications.")
        : c.startsWith("communications.")
          ? manages(user)
          : c === "tax.finance.confirm"
            ? financeAccess(user)
            : serviceAccess(user)),
  );
}
export async function requireCapability(u: User, capability: Capability) {
  if (!(await allowedCapabilities(u)).includes(capability))
    throw new HttpError(403, `This business has not granted ${capability}`);
}
export async function operationalSettings() {
  return (
    (await db.operationalSettings.findUnique({
      where: { businessId: businessId() },
    })) ?? {
      businessId: businessId(),
      taxPreview: false,
      financeSync: false,
      version: 0,
    }
  );
}
export async function source() {
  const c = await db.atdConnection.findUnique({
    where: { businessId: businessId() },
  });
  if (!c || c.state === "Access denied")
    throw new HttpError(409, "A verified ATD connection is required");
  // Reuse the existing connection validation without granting staff access to the owner-only overview.
  const business = await db.business.findUniqueOrThrow({
    where: { id: businessId() },
    include: { owner: true },
  });
  if (!business.owner?.active)
    throw new HttpError(403, "The source connection owner is unavailable");
  const view = await atdStatus(business.owner);
  if (
    !view.configuration.allowed ||
    view.connection?.state === "Configuration changed"
  )
    throw new HttpError(
      409,
      "ATD source configuration changed; reconnect in Settings",
    );
  return c;
}
export async function log(
  u: User,
  action: string,
  entityId: string,
  details = "",
) {
  await db.audit.create({
    data: {
      businessId: businessId(),
      actorId: u.id,
      action,
      entityId,
      center: "Operations",
      details,
    },
  });
}
