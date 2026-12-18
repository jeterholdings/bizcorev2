import type { User } from "@prisma/client";
import { db } from "./db";
import {
  businessId,
  currentBusiness,
  requireBusinessOwner,
} from "./business-context";
import { HttpError } from "./errors";
import { operationalConnect, operationalRequest } from "./atd-operational";
import { capabilities } from "./operations-policy";
import { requireCapability, log } from "./operations-access";
import { hashPassword } from "./password";
import { text, object } from "./finance-contract";

export const portalReads = new Set([
  "portal",
  "tax",
  "return",
  "source-document",
  "source-upload",
  "source-members",
]);
export const portalWrites = new Set(["remote-command", "reconcile-remote"]);
export async function portalRestriction(
  u: User,
  action: string,
  method: string,
) {
  const access = await db.teamPortalAccess.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: u.id } },
  });
  if (!access || currentBusiness().ownerId === u.id) return;
  if (!access.enabled)
    throw new HttpError(403, "Your team portal access is disabled");
  if (action === "workspace" || action === "portal-context") return;
  const [group, resource, extra] = action.split("/");
  if (
    group !== "operations" ||
    extra ||
    !(method === "GET" ? portalReads : portalWrites).has(resource)
  )
    throw new HttpError(403, "This account has team portal access only");
}
export async function portalContext(u: User) {
  const access = await db.teamPortalAccess.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: u.id } },
  });
  return {
    portalOnly: !!access && currentBusiness().ownerId !== u.id,
    businessId: businessId(),
    businessName: currentBusiness().name,
    user: { id: u.id, name: u.name },
  };
}
export async function readPortal(u: User, query: URLSearchParams) {
  await requireCapability(u, "tax.read");
  const caps = await operationalRequest(u, "capabilities");
  if (
    !Array.isArray(caps.resources) ||
    !caps.resources.includes("staff-portal")
  )
    throw new HttpError(
      409,
      "The connected ATD release needs the staff portal update. Your existing connection has been preserved.",
    );
  const section = query.get("section") ?? "home";
  if (
    ![
      "home",
      "resources",
      "resource",
      "support",
      "ticket",
      "marketing",
      "referrals",
    ].includes(section)
  )
    throw new HttpError(400, "Unknown portal section");
  return operationalRequest(u, "staff-portal", {
    section,
    ...(query.get("page") ? { page: query.get("page")! } : {}),
    ...(query.get("before") ? { before: query.get("before")! } : {}),
    ...(query.get("id") ? { id: query.get("id")! } : {}),
    ...(query.get("year") ? { year: query.get("year")! } : {}),
  });
}
export async function managePortal(u: User, input: Record<string, unknown>) {
  requireBusinessOwner(u);
  if (input.disable !== undefined) {
    const userId = text(input.userId, "Member");
    if (userId === u.id)
      throw new HttpError(400, "The owner retains management access");
    if (typeof input.disable !== "boolean")
      throw new HttpError(400, "Use an access state");
    await db.teamPortalAccess.update({
      where: { businessId_userId: { businessId: businessId(), userId } },
      data: { enabled: !input.disable },
    });
    await log(
      u,
      input.disable
        ? "Team portal access disabled"
        : "Team portal access enabled",
      userId,
    );
    return { ok: true };
  }
  const email = text(input.email, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new HttpError(400, "Use a valid email");
  const name = text(input.name, "Name", 100);
  let member = await db.user.findUnique({ where: { email } });
  if (member?.id === u.id)
    throw new HttpError(
      400,
      "Use a staff account; the owner already has management access",
    );
  if (!member) {
    const password = text(input.password, "Initial password", 200);
    if (password.length < 12)
      throw new HttpError(
        400,
        "Use at least 12 characters for the initial password",
      );
    member = await db.user.create({
      data: {
        email,
        name,
        passwordHash: hashPassword(password),
        role: "TEAM_MEMBER",
        center: "Operations",
      },
    });
  }
  if (!member.active)
    throw new HttpError(
      403,
      "Reactivate this account before linking its portal",
    );
  const membership = await db.businessMembership.findUnique({
    where: {
      businessId_userId: { businessId: businessId(), userId: member.id },
    },
  });
  if (
    membership &&
    !(await db.teamPortalAccess.findUnique({
      where: {
        businessId_userId: { businessId: businessId(), userId: member.id },
      },
    }))
  )
    throw new HttpError(
      409,
      "This member already has internal workspace access. Verify their source actor in Integration Controls instead.",
    );
  // Restricted membership is established before the external exchange; a failed verification cannot expose the workspace.
  await db.$transaction(async (tx) => {
    await tx.businessMembership.upsert({
      where: {
        businessId_userId: { businessId: businessId(), userId: member.id },
      },
      create: {
        businessId: businessId(),
        userId: member.id,
        role: "TEAM_MEMBER",
        center: "Operations",
      },
      update: {},
    });
    await tx.teamPortalAccess.upsert({
      where: {
        businessId_userId: { businessId: businessId(), userId: member.id },
      },
      create: { businessId: businessId(), userId: member.id, enabled: false },
      update: { enabled: false },
    });
  });
  await operationalConnect(
    u,
    { ...input, userId: member.id },
    { preserveLegacy: true },
  );
  const actor = await operationalRequest(member, "capabilities");
  const role = object(actor.actor).role;
  if (!["TAX_LEAD", "TAX_DOCTOR", "TAX_AIDE"].includes(String(role)))
    throw new HttpError(
      403,
      "A portal must map to a Tax Lead, Tax Doctor, or Tax Aide",
    );
  if (
    !Array.isArray(actor.resources) ||
    !actor.resources.includes("staff-portal")
  )
    throw new HttpError(
      409,
      "Deploy the ATD staff portal update before enabling access",
    );
  const scopes = Array.isArray(actor.scopes) ? actor.scopes : [];
  if (!scopes.includes("tax.read"))
    throw new HttpError(403, "The member grant requires tax.read");
  await db.$transaction(async (tx) => {
    await tx.capabilityGrant.upsert({
      where: {
        businessId_userId: { businessId: businessId(), userId: member.id },
      },
      create: {
        businessId: businessId(),
        userId: member.id,
        capabilities: capabilities.filter((c) => scopes.includes(c)),
      },
      update: {
        capabilities: capabilities.filter((c) => scopes.includes(c)),
        version: { increment: 1 },
      },
    });
    await tx.teamPortalAccess.update({
      where: {
        businessId_userId: { businessId: businessId(), userId: member.id },
      },
      data: { enabled: true },
    });
  });
  await log(u, "Team portal source identity verified", member.id, String(role));
  return { ok: true, userId: member.id, role };
}
