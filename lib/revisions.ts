import { moduleEnabled } from "./workspace-capabilities";
import { mutateLead } from "./leads";
import {
  businessId,
  currentBusiness,
  businessMember,
  assertMutationScope,
} from "./business-context";
import { isDeepStrictEqual } from "node:util";
import { db } from "./db";
import { HttpError } from "./errors";
import {
  canCenter,
  scopeAllows,
  crmAccess,
  serviceAccess,
  financeAccess,
  isExecutive,
  manages,
  canTask,
} from "./config";
import type { User, Prisma } from "@prisma/client";
export type Step = { id: string; title: string; requiresEvidence: boolean };
export type StepProgress = Record<
  string,
  { done: boolean; notes: string; at: string; by: string }
>;
const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};
const allow = (condition: unknown, message = "Access denied") => {
  if (!condition) fail(403, message);
};
const str = (v: unknown, label: string, max = 10000) =>
  typeof v === "string" && v.trim() && v.length <= max
    ? v.trim()
    : fail(400, `${label} is required (maximum ${max} characters)`);
const optional = (v: unknown) =>
  v === undefined || v === null || v === "" ? "" : str(v, "Text");
const when = (v: unknown) => {
  const d = new Date(String(v));
  if (!v || isNaN(+d)) fail(400, "A valid date is required");
  return d;
};
const cents = (v: unknown) => {
  if (!Number.isInteger(v) || Number(v) < 0 || Number(v) > 2000000000)
    fail(400, "Amounts must be non-negative integer cents");
  return Number(v);
};
const audit = (
  u: User,
  action: string,
  entityId: string,
  center: string,
  details: string,
) =>
  db.audit.create({
    data: {
      actorId: u.id,
      action,
      entityId,
      center,
      details,
      businessId: businessId(),
    },
  });
const activeUser = async (v: unknown) => {
  const u = await db.user.findUnique({ where: { id: str(v, "Owner") } });
  if (!u?.active) fail(400, "Select an active user");
  return businessMember(u!.id);
};
const validBusiness = async (v: unknown) => {
  const b = await db.business.findUnique({ where: { id: str(v, "Business") } });
  if (!b) fail(400, "Business not found");
  if (b!.id !== businessId()) fail(403, "Switch business workspaces first");
  return b!;
};
export const mayCase = (u: User, c: { ownerId: string }) =>
  serviceAccess(u) &&
  scopeAllows(u, "Operations", c) &&
  (manages(u) || u.id === c.ownerId);
export async function revisionSnapshot(u: User) {
  const selected = businessId();
  const [
    contacts,
    templates,
    cases,
    invoices,
    outbox,
    attendance,
    weeklyReports,
  ] = await Promise.all([
    crmAccess(u)
      ? db.contact.findMany({
          where: { businessId: selected },
          include: {
            lead: true,
            communications: { orderBy: { occurredAt: "desc" } },
          },
          orderBy: { updatedAt: "desc" },
        })
      : [],
    serviceAccess(u)
      ? db.workflowTemplate.findMany({
          where: { businessId: selected },
          orderBy: { createdAt: "desc" },
        })
      : [],
    serviceAccess(u)
      ? db.serviceCase.findMany({
          where: {
            contact: { businessId: selected },
            ...(manages(u) ? {} : { ownerId: u.id }),
          },
          include: { attachments: true },
          orderBy: { updatedAt: "desc" },
        })
      : [],
    financeAccess(u)
      ? db.invoice.findMany({
          where: { businessId: selected },
          orderBy: { updatedAt: "desc" },
        })
      : [],
    isExecutive(u) ||
    financeAccess(u) ||
    u.role === "TECHNOLOGY_LEAD" ||
    serviceAccess(u)
      ? db.integrationOutbox.findMany({
          where: { businessId: selected },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : [],
    db.attendance.findMany({
      where: {
        businessId: selected,
        ...(isExecutive(u) ||
        ["HR_MANAGER", "OPERATIONS_MANAGER"].includes(u.role)
          ? {}
          : { userId: u.id }),
      },
      orderBy: { startedAt: "desc" },
      take: 500,
    }),
    db.weeklyReport.findMany({
      where: {
        businessId: selected,
        ...(isExecutive(u) || u.role === "OPERATIONS_MANAGER"
          ? {}
          : { authorId: u.id }),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  return {
    contacts: contacts
      .filter((c) =>
        scopeAllows(
          u,
          u.center === "Marketing" ? "Marketing" : "Operations",
          c,
        ),
      )
      .map((c) => (serviceAccess(u) ? c : { ...c, notes: "" })),
    workflowTemplates: templates,
    serviceCases: cases.filter((c) => scopeAllows(u, "Operations", c)),
    invoices: scopeAllows(u, "Finance", {}) ? invoices : [],
    outbox: outbox
      .filter((e) =>
        e.topic.startsWith("service.")
          ? serviceAccess(u) || isExecutive(u)
          : financeAccess(u) || isExecutive(u),
      )
      .map((e) => (u.role === "TECHNOLOGY_LEAD" ? { ...e, payload: {} } : e)),
    attendance,
    weeklyReports,
  };
}
export async function revisionMutation(
  u: User,
  action: string,
  b: Record<string, unknown>,
): Promise<unknown> {
  if (["lead-update", "lead-convert"].includes(action))
    return mutateLead(u, action, b);
  await assertMutationScope(u, action, b);
  if (action === "contacts") {
    allow(crmAccess(u));
    const existing = b.id
      ? await db.contact.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !existing) fail(404, "Contact not found");
    const business = await validBusiness(b.businessId),
      owner = await activeUser(b.ownerId);
    allow(crmAccess(owner), "Contact owner needs CRM access");
    const email = str(b.email, "Email", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Invalid email");
    const stage = str(b.stage, "Lifecycle");
    if (!["Lead", "Client", "Closed"].includes(stage))
      fail(400, "Invalid lifecycle");
    if (stage === "Client" && existing?.stage !== "Client")
      allow(
        serviceAccess(u),
        "Service operations access is required to start a client relationship",
      );
    if (existing && existing.businessId !== business.id)
      fail(400, "A contact cannot move between businesses");
    const data = {
      businessId: business.id,
      name: str(b.name, "Name", 200),
      email,
      phone: optional(b.phone),
      source: optional(b.source),
      stage,
      marketingOptIn:
        b.marketingOptIn === undefined
          ? (existing?.marketingOptIn ?? false)
          : [true, "on"].includes(b.marketingOptIn as string | boolean),
      ownerId: owner.id,
      followUpAt: b.followUpAt ? when(b.followUpAt) : null,
      notes: serviceAccess(u) ? optional(b.notes) : (existing?.notes ?? ""),
      archived: Boolean(b.archived),
    };
    const c = await db.$transaction(async (tx) => {
      let result;
      if (existing) {
        const changed = await tx.contact.updateMany({
          where: { id: existing.id, version: Number(b.version) },
          data: { ...data, version: { increment: 1 } },
        });
        if (!changed.count) fail(409, "Contact changed. Refresh and try again");
        result = await tx.contact.findUniqueOrThrow({
          where: { id: existing.id },
        });
      } else result = await tx.contact.create({ data });
      const previousLead = await tx.lead.findUnique({
        where: { contactId: result.id },
      });
      if (stage !== "Client" && previousLead?.stage === "Converted")
        fail(
          409,
          "Converted clients retain their pipeline history. Archive the contact to close the relationship",
        );
      if (stage !== "Client" || previousLead) {
        const pipelineStage =
          stage === "Client"
            ? "Converted"
            : stage === "Closed"
              ? "Lost"
              : previousLead &&
                  !["Lost", "Converted"].includes(previousLead.stage)
                ? previousLead.stage
                : "New";
        if (!previousLead || previousLead.stage !== pipelineStage)
          await tx.lead.upsert({
            where: { contactId: result.id },
            create: { contactId: result.id, stage: pipelineStage },
            update: {
              stage: pipelineStage,
              version: { increment: 1 },
              ...(pipelineStage === "Converted"
                ? { convertedAt: new Date(), convertedById: u.id }
                : {}),
            },
          });
      }
      await tx.audit.create({
        data: {
          actorId: u.id,
          businessId: businessId(),
          action: existing ? "Contact updated" : "Contact created",
          entityId: result.id,
          center: "Operations",
          details: stage,
        },
      });
      return result;
    });
    if (owner.id !== u.id)
      await db.notification.create({
        data: {
          businessId: businessId(),
          userId: owner.id,
          title: `CRM follow-up assigned: ${c.name}`,
        },
      });
    return c;
  }
  if (action === "communications") {
    allow(crmAccess(u));
    const contact = await db.contact.findUnique({
      where: { id: str(b.contactId, "Contact") },
    });
    if (!contact) fail(404, "Contact not found");
    const channel = str(b.channel, "Channel"),
      direction = str(b.direction, "Direction");
    if (
      !["Email", "SMS", "Phone", "Social", "Meeting"].includes(channel) ||
      !["Inbound", "Outbound"].includes(direction)
    )
      fail(400, "Invalid communication type");
    const log = await db.communication.create({
      data: {
        contactId: contact!.id,
        channel,
        direction,
        subject: str(b.subject, "Subject", 200),
        body: str(b.body, "Communication details"),
        occurredAt: when(b.occurredAt),
        providerReference: str(
          b.providerReference,
          "Provider / call reference",
          500,
        ),
        actorId: u.id,
      },
    });
    await audit(
      u,
      "Communication logged",
      log.id,
      "Marketing",
      `${channel} · ${contact!.name}`,
    );
    return log;
  }
  if (action === "workflow-templates") {
    allow(serviceAccess(u) && manages(u));
    await validBusiness(b.businessId);
    if (!Array.isArray(b.steps) || !b.steps.length || b.steps.length > 40)
      fail(400, "Add 1–40 workflow steps");
    const steps = (b.steps as Record<string, unknown>[]).map((s, i) => ({
      id: `step-${i + 1}`,
      title: str(s.title, "Step title", 200),
      requiresEvidence: Boolean(s.requiresEvidence),
    }));
    const existing = b.id
      ? await db.workflowTemplate.findUnique({ where: { id: String(b.id) } })
      : null;
    if (b.id && !existing) fail(404, "Workflow not found");
    const data = {
      businessId: str(b.businessId, "Business"),
      title: str(b.title, "Workflow name", 200),
      steps: steps as Prisma.InputJsonValue,
      archived: Boolean(b.archived),
    };
    let result;
    if (existing) {
      const changed = await db.workflowTemplate.updateMany({
        where: { id: existing.id, version: Number(b.version) },
        data: { ...data, version: { increment: 1 } },
      });
      if (!changed.count) fail(409, "Workflow changed. Refresh and try again");
      result = await db.workflowTemplate.findUniqueOrThrow({
        where: { id: existing.id },
      });
    } else result = await db.workflowTemplate.create({ data });
    await audit(u, "Workflow saved", result.id, "Operations", result.title);
    return result;
  }
  if (action === "service-cases") {
    allow(serviceAccess(u));
    const contact = await db.contact.findUnique({
        where: { id: str(b.contactId, "Client") },
      }),
      template = await db.workflowTemplate.findUnique({
        where: { id: str(b.templateId, "Workflow") },
      }),
      owner = await activeUser(b.ownerId);
    if (
      !contact ||
      contact.archived ||
      !template ||
      template.archived ||
      contact.businessId !== template.businessId
    )
      fail(400, "Choose an active contact and workflow for the same business");
    allow(mayCase(u, { ownerId: owner.id }));
    allow(serviceAccess(owner), "Assign a service operations team member");
    const result = await db.serviceCase.create({
      data: {
        contactId: contact!.id,
        title: str(b.title, "Service title", 200),
        ownerId: owner.id,
        steps: template!.steps as Prisma.InputJsonValue,
      },
    });
    await audit(
      u,
      "Service case opened",
      result.id,
      "Operations",
      result.title,
    );
    if (owner.id !== u.id)
      await db.notification.create({
        data: {
          userId: owner.id,
          businessId: businessId(),
          title: `Service case assigned: ${result.title}`,
        },
      });
    return result;
  }
  if (action === "service-progress") {
    const c = await db.serviceCase.findUnique({
      where: { id: str(b.id, "Case") },
      include: { attachments: true },
    });
    if (!c) fail(404, "Service case not found");
    allow(mayCase(u, c!));
    if (c!.status === "Completed") fail(409, "Completed cases are locked");
    const steps = c!.steps as Step[],
      step = steps.find((s) => s.id === b.stepId);
    if (!step) fail(400, "Workflow step not found");
    const progress = c!.progress as StepProgress;
    const index = steps.findIndex((s) => s.id === step!.id);
    if (b.done && steps.slice(0, index).some((s) => !progress[s.id]?.done))
      fail(400, "Complete earlier workflow steps first");
    if (!b.done && steps.slice(index + 1).some((s) => progress[s.id]?.done))
      fail(400, "Reopen later steps first");
    if (
      b.done &&
      step!.requiresEvidence &&
      !c!.attachments.some((a) => a.stepId === step!.id)
    )
      fail(400, "Upload completion evidence for this step first");
    const next = {
      ...progress,
      [step!.id]: {
        done: Boolean(b.done),
        notes: optional(b.notes),
        at: new Date().toISOString(),
        by: u.id,
      },
    };
    const complete = steps.every((s) => next[s.id]?.done);
    await db.$transaction(async (tx) => {
      const changed = await tx.serviceCase.updateMany({
        where: { id: c!.id, version: Number(b.version), status: "Open" },
        data: {
          progress: next as Prisma.InputJsonValue,
          status: complete ? "Completed" : "Open",
          version: { increment: 1 },
        },
      });
      if (!changed.count)
        fail(409, "Service case changed. Refresh and try again");
      if (complete)
        await tx.integrationOutbox.create({
          data: {
            topic: "service.completed",
            businessId: businessId(),
            entityId: c!.id,
            payload: {
              caseId: c!.id,
              contactId: c!.contactId,
              status: "Completed",
              proofIds: c!.attachments.map((a) => a.id),
            },
          },
        });
    });
    await audit(
      u,
      complete ? "Service completed" : "Workflow step updated",
      c!.id,
      "Operations",
      `${c!.title} · ${step!.title}`,
    );
    return {};
  }
  if (action === "invoices") {
    allow(financeAccess(u));
    await validBusiness(b.businessId);
    const reference = str(
      b.externalReference,
      "External invoice reference",
      200,
    );
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50)
      fail(400, "Add 1–50 fee line items");
    const items = (b.items as Record<string, unknown>[]).map((i) => ({
      label: str(i.label, "Fee label", 200),
      amountCents: cents(i.amountCents),
      allocation: str(i.allocation, "Allocation"),
    }));
    if (
      items.some(
        (i) =>
          !["Company", "Backend", "Commission", "Referral", "Other"].includes(
            i.allocation,
          ),
      )
    )
      fail(400, "Invalid fee allocation");
    const total = items.reduce((s, i) => s + i.amountCents, 0);
    if (total < 1 || total > 2000000000)
      fail(400, "Invoice total must be greater than zero");
    const method = str(b.paymentMethod, "Payment method");
    if (!["Refund", "Up front", "Payment plan"].includes(method))
      fail(400, "Invalid payment method");
    const data = {
      businessId: str(b.businessId, "Business"),
      externalReference: reference,
      clientName: str(b.clientName, "Client / account reference", 200),
      paymentMethod: method,
      items: items as Prisma.InputJsonValue,
      expectedCents: total,
      commissionCents: items
        .filter((i) => i.allocation === "Commission")
        .reduce((s, i) => s + i.amountCents, 0),
    };
    const existing = await db.invoice.findUnique({
      where: {
        businessId_externalReference: {
          businessId: businessId(),
          externalReference: reference,
        },
      },
    });
    if (existing) {
      if (
        !isDeepStrictEqual(existing.items, items) ||
        existing.businessId !== data.businessId ||
        existing.clientName !== data.clientName ||
        existing.paymentMethod !== method
      )
        fail(409, "This invoice reference already has different details");
      return existing;
    }
    const invoice = await db.invoice.create({ data });
    await audit(u, "Invoice received", invoice.id, "Finance", reference);
    return invoice;
  }
  if (action === "reconcile-invoice") {
    allow(financeAccess(u));
    const i = await db.invoice.findUnique({
      where: { id: str(b.id, "Invoice") },
    });
    if (!i) fail(404, "Invoice not found");
    if (i!.status !== "Outstanding") fail(409, "Invoice already reconciled");
    const received = cents(b.receivedCents),
      offset = cents(b.offsetCents ?? 0);
    if (received + offset !== i!.expectedCents)
      fail(
        400,
        "Received amount plus documented offset must match the invoice total",
      );
    const depositDate = when(b.depositDate);
    if (depositDate > new Date())
      fail(400, "Deposit date cannot be in the future");
    const reference = str(
      b.trackingReference,
      "Bank deposit tracking reference",
      500,
    );
    if (offset && !optional(b.offsetReason))
      fail(400, "An offset reason is required");
    await db.$transaction(async (tx) => {
      const updated = await tx.invoice.updateMany({
        where: { id: i!.id, version: Number(b.version), status: "Outstanding" },
        data: {
          receivedCents: received,
          offsetCents: offset,
          depositDate,
          trackingReference: reference,
          status: "Funded",
          version: { increment: 1 },
        },
      });
      if (!updated.count) fail(409, "Invoice changed. Refresh and try again");
      await tx.integrationOutbox.create({
        data: {
          topic: "invoice.funded",
          businessId: businessId(),
          entityId: i!.id,
          payload: {
            invoiceReference: i!.externalReference,
            receivedCents: received,
            offsetCents: offset,
            offsetReason: optional(b.offsetReason),
            depositDate: depositDate.toISOString(),
            trackingReference: reference,
          },
        },
      });
    });
    await audit(
      u,
      "Deposit reconciled",
      i!.id,
      "Finance",
      `${i!.externalReference} · ${received} cents received`,
    );
    const executives = await db.user.findMany({
      where: { id: currentBusiness().ownerId!, active: true },
    });
    await db.notification.createMany({
      data: executives.map((e) => ({
        userId: e.id,
        businessId: businessId(),
        title: `Deposit reconciled: ${i!.externalReference}. Commission due: $${(i!.commissionCents / 100).toFixed(2)}`,
      })),
    });
    return {};
  }
  if (action === "commission-paid") {
    allow(financeAccess(u));
    const i = await db.invoice.findUnique({
      where: { id: str(b.id, "Invoice") },
    });
    if (!i) fail(404, "Invoice not found");
    if (i!.status !== "Funded")
      fail(409, "Reconcile the deposit before recording commission payment");
    if (!i!.commissionCents || i!.commissionCents > i!.receivedCents)
      fail(400, "Commission must be positive and cannot exceed received funds");
    const reference = str(
        b.commissionReference,
        "Actual payment reference",
        500,
      ),
      paidAt = when(b.paidAt);
    if (paidAt > new Date()) fail(400, "Payment date cannot be in the future");
    await db.$transaction(async (tx) => {
      const changed = await tx.invoice.updateMany({
        where: { id: i!.id, version: Number(b.version), status: "Funded" },
        data: {
          status: "Commission paid",
          commissionReference: reference,
          commissionPaidAt: paidAt,
          version: { increment: 1 },
        },
      });
      if (!changed.count) fail(409, "Invoice changed. Refresh and try again");
      await tx.integrationOutbox.create({
        data: {
          topic: "commission.paid",
          businessId: businessId(),
          entityId: i!.id,
          payload: {
            invoiceReference: i!.externalReference,
            commissionCents: i!.commissionCents,
            paidAt: paidAt.toISOString(),
            paymentReference: reference,
          },
        },
      });
    });
    await audit(
      u,
      "Commission payment recorded",
      i!.id,
      "Finance",
      i!.externalReference,
    );
    return {};
  }
  if (action === "attendance")
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":workspace"}))::text`;
      const workspace = await tx.business.findUniqueOrThrow({
        where: { id: businessId() },
      });
      if (!moduleEnabled(workspace.workspaceConfig, "Attendance Tracking"))
        fail(409, "Clocked attendance is disabled");
      if (b.stop) {
        const changed = await tx.attendance.updateMany({
          where: { id: str(b.id, "Clock entry"), userId: u.id, endedAt: null },
          data: {
            endedAt: new Date(),
            ...(b.note === undefined ? {} : { note: optional(b.note) }),
          },
        });
        if (!changed.count) fail(409, "You are not clocked in on this entry");
        return {};
      }
      if (
        await tx.attendance.findFirst({
          where: { userId: u.id, businessId: businessId(), endedAt: null },
        })
      )
        fail(409, "You are already clocked in");
      return tx.attendance.create({
        data: {
          userId: u.id,
          businessId: businessId(),
          note: optional(b.note),
        },
      });
    });
  if (action === "weekly-reports") {
    allow(isExecutive(u) || u.role === "OPERATIONS_MANAGER");
    const start = when(b.weekStart),
      end = new Date(start.getTime() + 7 * 86400000);
    if (start.getUTCDay() !== 1) fail(400, "Select a Monday as the week start");
    const tasks = (
      await db.task.findMany({
        where: { businessId: businessId(), archived: false },
      })
    ).filter(
      (t) =>
        canTask(u, t) && t.dueDate && t.dueDate >= start && t.dueDate < end,
    );
    const snapshot = tasks.map((t) => ({
      id: t.id,
      title: t.title,
      ownerId: t.assigneeId,
      center: t.center,
      status: t.status,
      dueDate: t.dueDate?.toISOString(),
      evidence: t.evidence,
      delayReason: t.delayReason,
    }));
    const r = await db.weeklyReport.create({
      data: {
        authorId: u.id,
        businessId: businessId(),
        weekStart: start,
        summary: str(b.summary, "Weekly summary"),
        snapshot: snapshot as Prisma.InputJsonValue,
      },
    });
    await audit(
      u,
      "Weekly report saved",
      r.id,
      "Operations",
      "Weekly delivery and exceptions report",
    );
    return r;
  }
  if (action === "content-next-stage" || action === "content-reopen-plan") {
    const script = action === "content-next-stage";
    const record = await db.record.findFirst({
      where: {
        id: str(b.id, "Record"),
        businessId: businessId(),
        module: script ? "Content Studio" : "Content Plans",
        archived: false,
      },
    });
    if (!record) return fail(404, "Record not found");
    allow(
      canCenter(u, "Marketing") &&
        (manages(u) || record.ownerId === u.id || record.creatorId === u.id),
    );
    const fields = record.fields as Record<string, string | number>;
    if (
      record.status !== "Approved" ||
      (script && fields.reviewStage !== "Script")
    )
      fail(409, "The previous stage must be approved first");
    const result = await db.record.updateMany({
      where: { id: record.id, status: "Approved", version: Number(b.version) },
      data: {
        status: "Draft",
        version: { increment: 1 },
        ...(script
          ? { fields: { ...fields, reviewStage: "Finished creative" } }
          : {}),
      },
    });
    if (!result.count) fail(409, "Record changed. Refresh and try again");
    await audit(
      u,
      script
        ? "Approved script moved to creative draft"
        : "Content plan reopened",
      record.id,
      "Marketing",
      record.title,
    );
    return { id: record.id };
  }
  if (action === "content-schedule") {
    const r = await db.record.findUnique({
      where: { id: str(b.id, "Content record") },
    });
    if (!r || r.module !== "Content Studio")
      fail(404, "Content record not found");
    allow(canCenter(u, "Marketing"));
    if (r!.status !== "Approved")
      fail(409, "Approve the finished creative before recording a schedule");
    const fields = r!.fields as Record<string, string | number>;
    if (fields.reviewStage === "Script")
      fail(400, "Approve the finished creative first");
    const scheduledAt = when(b.scheduledAt),
      reference = str(b.providerReference, "External scheduling reference");
    const changed = await db.record.updateMany({
      where: { id: r!.id, status: "Approved", version: Number(b.version) },
      data: {
        fields: {
          ...fields,
          plannedAt: fields.plannedAt ?? fields.scheduledAt ?? "",
          scheduledAt: scheduledAt.toISOString(),
          publicationStatus: "Scheduled",
          scheduleReference: reference,
        },
        version: { increment: 1 },
      },
    });
    if (!changed.count) fail(409, "Content changed. Refresh and try again");
    await audit(
      u,
      "External content schedule recorded",
      r!.id,
      "Marketing",
      r!.title,
    );
    return {};
  }
  if (action === "content-publication") {
    const r = await db.record.findUnique({
      where: { id: str(b.id, "Content record") },
    });
    if (!r || r.module !== "Content Studio")
      fail(404, "Content record not found");
    allow(canCenter(u, "Marketing"));
    if (r!.status !== "Approved")
      fail(409, "Content must be approved before recording publication");
    const url = str(b.publishedUrl, "Published URL", 2000);
    if (!/^https?:\/\//.test(url)) fail(400, "Use an HTTP or HTTPS URL");
    const publishedAt = when(b.publishedAt);
    if (publishedAt > new Date())
      fail(400, "Publication time cannot be in the future");
    const fields = r!.fields as Record<string, string | number>;
    if (fields.reviewStage === "Script")
      fail(400, "Approve the finished creative before publication");
    if (
      fields.expiresOn &&
      publishedAt.toISOString().slice(0, 10) > String(fields.expiresOn)
    )
      fail(400, "The publication date is after this content expires");
    const changed = await db.record.updateMany({
      where: { id: r!.id, status: "Approved", version: Number(b.version) },
      data: {
        fields: {
          ...fields,
          publicationStatus: "Posted",
          published: url,
          publishedAt: publishedAt.toISOString(),
        },
        status: "Completed",
        version: { increment: 1 },
      },
    });
    if (!changed.count) fail(409, "Content changed. Refresh and try again");
    await audit(
      u,
      "External publication recorded",
      r!.id,
      "Marketing",
      r!.title,
    );
    return {};
  }
  fail(404, "Unknown action");
}
