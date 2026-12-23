import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId, requireBusinessOwner } from "./business-context";
import { HttpError } from "./errors";
import { operationalRequest } from "./atd-operational";
import { parseCeoDashboard, verifyCeoIdentity } from "./atd-ceo-contract";

export async function ceoContext(user: User) {
  requireBusinessOwner(user);
  if (process.env.ATD_CEO_DASHBOARD_ENABLED === "false")
    throw new HttpError(
      503,
      "The native CEO dashboard is disabled. Continue in ATD.",
    );
  const [connection, grant] = await Promise.all([
    db.atdConnection.findUnique({ where: { businessId: businessId() } }),
    db.atdActorGrant.findUnique({
      where: {
        businessId_userId: { businessId: businessId(), userId: user.id },
      },
    }),
  ]);
  if (!connection || !grant)
    throw new HttpError(
      409,
      "Verify your CEO member connection in Executive → Integration Controls, with tax.ceo.read access.",
    );
  const expected = {
    tenantId: connection.tenantId,
    businessId: connection.remoteBusinessId,
    actorMappingId: grant.actorMappingId,
    membershipId: grant.sourceMembershipId,
  };
  const revision = {
    tenantId: connection.tenantId,
    revision: connection.revision,
    actorMappingId: grant.actorMappingId,
  };
  const caps = verifyCeoIdentity(
    await operationalRequest(user, "capabilities", {}, undefined, revision),
    expected,
  );
  return { connection, expected, revision, caps };
}
export async function readCeoDashboard(user: User, query: URLSearchParams) {
  const year = query.get("year");
  if (year !== null && !/^\d{4}$/.test(year))
    throw new HttpError(400, "Choose a valid business year");
  const { connection, expected, revision, caps } = await ceoContext(user);
  if (
    !Array.isArray(caps.scopes) ||
    !caps.scopes.includes("tax.ceo.read") ||
    !Array.isArray(caps.resources) ||
    !caps.resources.includes("ceo-dashboard")
  )
    throw new HttpError(
      409,
      "The connected ATD release or CEO grant does not provide the CEO dashboard. Open ATD or update the scoped connection.",
    );
  const result = await operationalRequest(
    user,
    "ceo-dashboard",
    year ? { year } : {},
    undefined,
    revision,
  );
  return {
    ...parseCeoDashboard(result, expected),
    sourceOrigin: connection.origin,
  };
}
