import type { Prisma, User } from "@prisma/client";
import { db } from "./db";
import { businessId, businessMember } from "./business-context";
import { crmAccess, serviceAccess, manages } from "./config";
import { HttpError } from "./errors";
import { isLeadStage } from "./lead-policy";

/** All predicates include the business, even when a globally unique ID is supplied. */
export async function mutateLead(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  if (!crmAccess(u)) throw new HttpError(403, "CRM access required");
  const selected = businessId();
  if (b.businessId && b.businessId !== selected)
    throw new HttpError(403, "Switch business workspaces first");
  if (
    typeof b.contactId !== "string" ||
    !Number.isInteger(b.version) ||
    Number(b.version) < 1
  )
    throw new HttpError(
      400,
      "Contact and current pipeline version are required",
    );
  const contactId = b.contactId;
  const owner =
    action === "lead-convert"
      ? await businessMember(String(b.ownerId ?? u.id))
      : null;
  if (
    action === "lead-convert" &&
    (!serviceAccess(u) ||
      !owner ||
      !serviceAccess(owner) ||
      (!manages(u) && owner.id !== u.id))
  )
    throw new HttpError(
      403,
      "Service operations access is required to convert and assign a client",
    );
  return db.$transaction(async (tx) => {
    const contact = await tx.contact.findFirst({
      where: { id: contactId, businessId: selected },
      include: { lead: true },
    });
    if (!contact)
      throw new HttpError(404, "Contact not found in this business");
    if (contact.archived)
      throw new HttpError(
        409,
        "Restore this contact before changing the pipeline",
      );
    const lead = contact.lead;
    if (!lead) throw new HttpError(409, "This contact has no lead pipeline");
    // Safe retry: the conversion is immutable; a repeated request cannot open another case.
    if (action === "lead-convert" && lead.stage === "Converted") return lead;
    if (lead.version !== b.version || lead.stage === "Converted")
      throw new HttpError(409, "Pipeline changed. Refresh and try again");
    let stage: string,
      outcome = "",
      serviceCaseId: string | null = null;
    let steps: Prisma.InputJsonValue | undefined;
    if (action === "lead-convert") {
      if (lead.stage === "Lost")
        throw new HttpError(409, "Reopen this lead before converting it");
      if (
        typeof b.title !== "string" ||
        !b.title.trim() ||
        b.title.length > 200
      )
        throw new HttpError(
          400,
          "Add a service title (maximum 200 characters)",
        );
      const template = await tx.workflowTemplate.findFirst({
        where: {
          id: String(b.templateId),
          businessId: selected,
          archived: false,
        },
      });
      if (!template)
        throw new HttpError(400, "Choose an active workflow in this business");
      steps = template.steps as Prisma.InputJsonValue;
      stage = "Converted";
    } else {
      if (!isLeadStage(b.stage) || b.stage === "Converted")
        throw new HttpError(
          400,
          "Choose a valid pipeline stage; use conversion to start service",
        );
      stage = b.stage;
      outcome = typeof b.outcome === "string" ? b.outcome.trim() : "";
      if (outcome.length > 1000 || (stage === "Lost" && !outcome))
        throw new HttpError(
          400,
          "Add an outcome reason (maximum 1,000 characters)",
        );
    }
    // Lock contact before pipeline, matching profile edits to avoid lock-order deadlocks.
    const changed = await tx.contact.updateMany({
      where: { id: contact.id, businessId: selected, version: contact.version },
      data: {
        stage:
          stage === "Converted"
            ? "Client"
            : stage === "Lost"
              ? "Closed"
              : "Lead",
        version: { increment: 1 },
        ...(stage === "Converted" ? { followUpAt: null } : {}),
      },
    });
    if (!changed.count)
      throw new HttpError(409, "Contact changed. Refresh and try again");
    const claim = await tx.lead.updateMany({
      where: { id: lead.id, version: Number(b.version) },
      data: {
        stage,
        outcome,
        version: { increment: 1 },
        ...(stage === "Converted"
          ? { convertedAt: new Date(), convertedById: u.id }
          : {}),
      },
    });
    if (!claim.count)
      throw new HttpError(409, "Pipeline changed. Refresh and try again");
    if (stage === "Converted") {
      const service = await tx.serviceCase.create({
        data: {
          contactId,
          ownerId: owner!.id,
          title: String(b.title).trim(),
          steps: steps!,
        },
      });
      serviceCaseId = service.id;
      await tx.lead.update({ where: { id: lead.id }, data: { serviceCaseId } });
      if (owner!.id !== u.id)
        await tx.notification.create({
          data: {
            businessId: selected,
            userId: owner!.id,
            title: `Service case assigned: ${service.title}`,
          },
        });
    }
    await tx.audit.create({
      data: {
        businessId: selected,
        actorId: u.id,
        action:
          stage === "Converted" ? "Lead converted" : "Lead pipeline updated",
        entityId: lead.id,
        center: "Operations",
        details:
          stage === "Converted" ? `Service case ${serviceCaseId}` : stage,
      },
    });
    return tx.lead.findUniqueOrThrow({ where: { id: lead.id } });
  });
}
