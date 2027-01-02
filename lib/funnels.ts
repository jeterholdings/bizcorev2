import { randomBytes } from "node:crypto";
import { Prisma, type User } from "@prisma/client";
import { db } from "./db";
import { businessId, currentBusiness } from "./business-context";
import { canAction, canCenter, scopeAllows } from "./config";
import { moduleEnabled } from "./workspace-capabilities";
import { HttpError } from "./errors";
import { provider, sendEmail } from "./marketing-email";
import { validateFunnel, type FunnelConfig } from "./funnel-policy";
// All published-state mutations and dispatches acquire the funnel lock first.
// The enrollment lock also serializes booking and unsubscribe with dispatch.
async function lockFunnel(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"funnel:" + id}))::text`;
}
const json = (c: FunnelConfig) => c as unknown as Prisma.InputJsonValue;
export async function funnelAdmin(
  user: User,
  method: string,
  b: Record<string, unknown>,
) {
  if (
    !canCenter(user, "Marketing") ||
    !canAction(
      user,
      "Marketing",
      method === "GET" ? "view" : b.id ? "edit" : "create",
    ) ||
    !moduleEnabled(currentBusiness().workspaceConfig, "Email Marketing")
  )
    throw new HttpError(403, "Marketing access required");
  if (method === "GET")
    return {
      configured: Boolean(provider()),
      funnels: (
        await db.funnel.findMany({
          where: { businessId: businessId() },
          orderBy: { createdAt: "desc" },
          include: {
            enrollments: {
              orderBy: { createdAt: "desc" },
              take: 100,
              select: {
                id: true,
                name: true,
                email: true,
                status: true,
                createdAt: true,
                booking: true,
                messages: {
                  select: {
                    id: true,
                    subject: true,
                    kind: true,
                    status: true,
                    error: true,
                    dueAt: true,
                  },
                },
              },
            },
          },
        })
      ).filter((f) => scopeAllows(user, "Marketing", f)),
    };
  const existing = b.id
    ? await db.funnel.findFirst({
        where: { id: String(b.id), businessId: businessId() },
      })
    : null;
  if (existing && !scopeAllows(user, "Marketing", existing))
    throw new HttpError(403, "Funnel outside your assigned scope");
  if (b.id && !existing) throw new HttpError(404, "Funnel not found");
  if (existing && b.version !== existing.version)
    throw new HttpError(409, "Funnel changed. Reload before saving");
  if (b.action === "pause" && existing) {
    return db.$transaction(async (tx) => {
      await lockFunnel(tx, existing.id);
      const updated = await tx.funnel.updateMany({
        where: { id: existing.id, version: existing.version },
        data: { published: Prisma.DbNull, version: { increment: 1 } },
      });
      if (!updated.count) throw new HttpError(409, "Funnel changed. Reload");
      await tx.funnelMessage.updateMany({
        where: { enrollment: { funnelId: existing.id }, status: "Queued" },
        data: { status: "Canceled" },
      });
      return { paused: true };
    });
  }
  let config: FunnelConfig;
  try {
    config = validateFunnel(b.config, b.action === "publish");
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  const name = String(b.name ?? "").trim();
  if (!name || name.length > 200)
    throw new HttpError(400, "Add a funnel name under 200 characters");
  if (
    b.action === "publish" &&
    (!provider() || !config.slots.some((s) => Date.parse(s) > Date.now()))
  )
    throw new HttpError(
      400,
      "Configure email delivery and add a future booking slot before publishing",
    );
  return db.$transaction(async (tx) => {
    if (existing) await lockFunnel(tx, existing.id);
    let id = existing?.id;
    const data = {
      name,
      draft: json(config),
      ...(b.action === "publish" ? { published: json(config) } : {}),
    };
    if (existing) {
      const updated = await tx.funnel.updateMany({
        where: { id: existing.id, version: existing.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count) throw new HttpError(409, "Funnel changed. Reload");
    } else
      id = (
        await tx.funnel.create({
          data: { ...data, businessId: businessId(), ownerId: user.id },
        })
      ).id;
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: user.id,
        entityId: id!,
        center: "Marketing",
        action:
          b.action === "publish" ? "Funnel published" : "Funnel draft saved",
        details: name,
      },
    });
    return { id };
  });
}
export async function captureFunnel(id: string, b: Record<string, unknown>) {
  const email = String(b.email ?? "")
      .trim()
      .toLowerCase(),
    name = String(b.name ?? "").trim(),
    phone = String(b.phone ?? "").trim();
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !name ||
    name.length > 200 ||
    phone.length > 50 ||
    b.consent !== true ||
    b.website
  )
    throw new HttpError(400, "Add your name, valid email, and consent");
  return db.$transaction(async (tx) => {
    await lockFunnel(tx, id);
    const funnel = await tx.funnel.findUnique({ where: { id } });
    if (!funnel?.published)
      throw new HttpError(404, "This funnel is unavailable");
    const workspace = await tx.business.findUnique({
      where: { id: funnel.businessId },
    });
    if (
      !workspace ||
      !moduleEnabled(workspace.workspaceConfig, "Email Marketing")
    )
      throw new HttpError(404, "This funnel is unavailable");
    const c = funnel.published as unknown as FunnelConfig;
    const existing = await tx.funnelEnrollment.findUnique({
      where: { funnelId_email: { funnelId: id, email } },
    });
    // A repeated opt-in never re-enrolls a lead or discloses an existing booking token.
    if (existing)
      return { message: "If eligible, your resource will arrive by email." };
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"contact:" + funnel.businessId + ":" + email}))::text`;
    const suppressed = await tx.marketingSuppression.findUnique({
      where: { businessId_email: { businessId: funnel.businessId, email } },
    });
    if (suppressed)
      return { message: "If eligible, your resource will arrive by email." };
    const recent = await tx.funnelEnrollment.count({
      where: {
        funnelId: id,
        createdAt: { gte: new Date(Date.now() - 3600000) },
      },
    });
    if (recent >= 100) throw new HttpError(429, "Please try again later");
    const prior = await tx.contact.findUnique({
      where: { businessId_email: { businessId: funnel.businessId, email } },
    });
    if (prior?.archived || prior?.stage === "Closed")
      return { message: "If eligible, your resource will arrive by email." };
    const contact = await tx.contact.upsert({
      where: { businessId_email: { businessId: funnel.businessId, email } },
      create: {
        businessId: funnel.businessId,
        ownerId: funnel.ownerId,
        name,
        email,
        phone: c.phone ? phone : "",
        source: c.source,
        marketingOptIn: true,
        tags: [c.tag],
      },
      update: {
        marketingOptIn: true,
        tags: [...new Set([...(prior?.tags ?? []), c.tag])],
        version: { increment: 1 },
      },
    });
    if (contact.archived || contact.stage === "Closed")
      return { message: "If eligible, your resource will arrive by email." };
    await tx.lead.upsert({
      where: { contactId: contact.id },
      create: { contactId: contact.id },
      update: {},
    });
    const enrollment = await tx.funnelEnrollment.create({
      data: {
        funnelId: id,
        contactId: contact.id,
        email,
        name,
        token: randomBytes(32).toString("base64url"),
        config: json(c),
      },
    });
    const origin = provider()?.origin;
    if (!origin) throw new HttpError(503, "Email delivery is unavailable");
    const booking = `${origin}/funnels/booking/${enrollment.token}`;
    let day = 0;
    const personalize = (s: string) =>
      s
        .replaceAll("{{first_name}}", name.split(/\s+/)[0])
        .replaceAll("{{firstName}}", name.split(/\s+/)[0]);
    await tx.funnelMessage.createMany({
      data: [
        {
          enrollmentId: enrollment.id,
          step: 0,
          kind: "Magnet",
          subject: `Your resource: ${funnel.name}`,
          body: `Hi ${name.split(/\s+/)[0]},\n\nHere is your requested resource:\n${c.magnetUrl}`,
          ctaUrl: c.magnetUrl,
          dueAt: new Date(),
        },
        ...c.emails.map((e, i) => {
          day += e.delayDays;
          return {
            enrollmentId: enrollment.id,
            step: i + 1,
            kind: "Nurture",
            subject: personalize(e.subject),
            body: personalize(e.body),
            ctaUrl: booking,
            dueAt: new Date(Date.now() + day * 86400000),
          };
        }),
      ],
    });
    return {
      message: "Your resource is on its way. Choose a consultation time below.",
      booking,
    };
  });
}
export async function confirmFunnelBooking(token: string, slot: string) {
  const lead = await db.funnelEnrollment.findUnique({
    where: { token },
    select: { id: true, funnelId: true },
  });
  if (!lead) throw new HttpError(404, "Booking link unavailable");
  return db.$transaction(async (tx) => {
    await lockFunnel(tx, lead.funnelId);
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"enrollment:" + lead.id}))::text`;
    const e = await tx.funnelEnrollment.findUnique({
      where: { id: lead.id },
      include: { funnel: { include: { business: true } } },
    });
    if (
      !e ||
      !moduleEnabled(e.funnel.business.workspaceConfig, "Email Marketing")
    )
      throw new HttpError(404, "Booking link unavailable");
    const previous = await tx.funnelBooking.findUnique({
      where: { enrollmentId: e.id },
    });
    if (previous) return { booked: true, slot: previous.slot.toISOString() };
    const c = e.funnel.published as unknown as FunnelConfig | null;
    if (!c || !c.slots.includes(slot) || Date.parse(slot) <= Date.now())
      throw new HttpError(400, "Choose an available future time");
    await tx.funnelBooking.create({
      data: { funnelId: e.funnelId, enrollmentId: e.id, slot: new Date(slot) },
    });
    await tx.funnelEnrollment.update({
      where: { id: e.id },
      data: { status: "Booked" },
    });
    await tx.funnelMessage.updateMany({
      where: { enrollmentId: e.id, kind: "Nurture", status: "Queued" },
      data: { status: "Canceled" },
    });
    await tx.contact.update({
      where: { id: e.contactId },
      data: { followUpAt: null, version: { increment: 1 } },
    });
    await tx.notification.create({
      data: {
        businessId: e.funnel.businessId,
        userId: e.funnel.ownerId,
        title: `Consultation booked: ${e.name} · ${slot}`,
      },
    });
    return { booked: true, slot: new Date(slot).toISOString() };
  });
}
export async function processFunnelQueue(workspace?: string) {
  const settings = provider();
  if (!settings) return { processed: 0 };
  const pending = await db.funnelMessage.findMany({
    where: {
      status: "Queued",
      dueAt: { lte: new Date() },
      ...(workspace
        ? { enrollment: { funnel: { businessId: workspace } } }
        : {}),
    },
    orderBy: [{ dueAt: "asc" }, { step: "asc" }, { id: "asc" }],
    include: { enrollment: { select: { funnelId: true } } },
    take: 10,
  });
  let processed = 0;
  for (const message of pending) {
    await db.$transaction(
      async (tx) => {
        await lockFunnel(tx, message.enrollment.funnelId);
        // Once booking commits, no nurture can start sending.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"enrollment:" + message.enrollmentId}))::text`;
        const m = await tx.funnelMessage.findUniqueOrThrow({
          where: { id: message.id },
          include: { enrollment: { include: { funnel: true } } },
        });
        if (m.status !== "Queued" || m.dueAt > new Date()) return;
        const e = m.enrollment;
        const workspace = await tx.business.findUnique({
          where: { id: e.funnel.businessId },
        });
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"contact:" + e.funnel.businessId + ":" + e.email}))::text`;
        const contact = await tx.contact.findFirst({
          where: {
            id: e.contactId,
            businessId: e.funnel.businessId,
            email: e.email,
            marketingOptIn: true,
            archived: false,
            stage: { in: ["Lead", "Client"] },
          },
        });
        const suppression = await tx.marketingSuppression.findUnique({
          where: {
            businessId_email: {
              businessId: e.funnel.businessId,
              email: e.email,
            },
          },
        });
        if (
          !e.funnel.published ||
          !workspace ||
          !moduleEnabled(workspace.workspaceConfig, "Email Marketing") ||
          !contact ||
          suppression ||
          (m.kind === "Nurture" && e.status !== "Active")
        ) {
          await tx.funnelMessage.update({
            where: { id: m.id },
            data: { status: "Skipped" },
          });
          return;
        }
        const previous = await tx.funnelMessage.findFirst({
          where: {
            enrollmentId: e.id,
            step: { lt: m.step },
            status: { not: "Accepted" },
          },
          orderBy: { step: "asc" },
          select: { status: true },
        });
        if (previous) {
          await tx.funnelMessage.update({
            where: { id: m.id },
            data: {
              dueAt: new Date(Date.now() + 300000),
              status: ["Failed", "Needs review"].includes(previous.status)
                ? "Needs review"
                : "Queued",
              error: "Waiting for the preceding email to be accepted",
            },
          });
          return;
        }
        if (m.attemptedAt && Date.now() - +m.attemptedAt > 23 * 3600000) {
          await tx.funnelMessage.update({
            where: { id: m.id },
            data: {
              status: "Needs review",
              error: "Check provider delivery before retrying",
            },
          });
          return;
        }
        // Persist the first attempt outside the transaction before contacting the
        // provider, so a lost commit cannot reset its idempotency-window clock.
        const attemptedAt = m.attemptedAt ?? new Date();
        const started = await db.funnelMessage.updateMany({
          where: { id: m.id, status: "Queued" },
          data: { attemptedAt },
        });
        if (!started.count) return;
        try {
          const providerId = await sendEmail(
            settings,
            {
              email: e.email,
              subject: m.subject,
              body: m.body,
              previewText: "",
              cta:
                m.kind === "Magnet"
                  ? "Download your resource"
                  : "Book a consultation",
              ctaUrl: m.ctaUrl,
            },
            `bizcore-funnel/${m.id}`,
            `${settings.origin}/api/funnel-public/unsubscribe/${e.token}`,
          );
          await tx.funnelMessage.update({
            where: { id: m.id },
            data: {
              status: "Accepted",
              providerId,
              error: "",
              attemptedAt,
            },
          });
        } catch (error) {
          const status = error instanceof HttpError ? error.status : 0;
          await tx.funnelMessage.update({
            where: { id: m.id },
            data: {
              attemptedAt,
              status:
                !status || status >= 500 || [408, 409, 429].includes(status)
                  ? "Queued"
                  : "Failed",
              dueAt: new Date(Date.now() + 300000),
              error: "Email delivery failed",
            },
          });
        }
        processed++;
      },
      { timeout: 15000 },
    );
  }
  return { processed };
}
export async function unsubscribeFunnel(token: string) {
  const e = await db.funnelEnrollment.findUnique({
    where: { token },
    include: { funnel: true },
  });
  if (!e) throw new HttpError(404, "Link unavailable");
  await db.$transaction(async (tx) => {
    await lockFunnel(tx, e.funnelId);
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"enrollment:" + e.id}))::text`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"contact:" + e.funnel.businessId + ":" + e.email}))::text`;
    await tx.marketingSuppression.upsert({
      where: {
        businessId_email: { businessId: e.funnel.businessId, email: e.email },
      },
      create: { businessId: e.funnel.businessId, email: e.email },
      update: {},
    });
    await tx.contact.updateMany({
      where: { businessId: e.funnel.businessId, email: e.email },
      data: { marketingOptIn: false, version: { increment: 1 } },
    });
    await tx.funnelEnrollment.update({
      where: { id: e.id },
      data: { status: "Unsubscribed" },
    });
    await tx.funnelMessage.updateMany({
      where: { enrollmentId: e.id, status: "Queued" },
      data: { status: "Canceled" },
    });
  });
}
