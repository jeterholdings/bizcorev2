import { moduleEnabled } from "./workspace-capabilities";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { MarketingDelivery, Prisma, User } from "@prisma/client";
import { businessId } from "./business-context";
import { canCenter, isExecutive, manages } from "./config";
import { parseCsv } from "./csv";
import { db } from "./db";
import { HttpError } from "./errors";

const isEmail = (value: string) =>
  value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const emailAccess = (user: User) =>
  canCenter(user, "Marketing") && manages(user);
const marketingScope = () => ({
  businessId: businessId(),
  center: "Marketing",
  module: "Email Campaigns",
  archived: false,
});
const token = () => randomBytes(32).toString("base64url");
const personalize = (copy: unknown, name: string) =>
  String(copy ?? "").replaceAll(
    "{{firstName}}",
    name.trim().split(/\s+/)[0] || "there",
  );
const escapeHtml = (copy: string) =>
  copy.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char]!,
  );

function provider() {
  const sink = process.env.BIZCORE_EMAIL_TEST_URL;
  const localTest = Boolean(
    sink &&
    process.env.APP_ENV !== "production" &&
    /^http:\/\/127\.0\.0\.1:\d+\/emails$/.test(sink),
  );
  const key = process.env.BIZCORE_EMAIL_API_KEY;
  const from = process.env.BIZCORE_EMAIL_FROM;
  const footer = process.env.BIZCORE_EMAIL_FOOTER;
  const rawOrigin =
    process.env.BIZCORE_EMAIL_ORIGIN ??
    (localTest ? "http://127.0.0.1:3000" : "");
  const origin = URL.canParse(rawOrigin) ? new URL(rawOrigin).origin : "";
  if (
    !origin ||
    (!localTest && (!key || !from || !footer || !origin.startsWith("https://")))
  )
    return;
  return {
    endpoint: localTest ? sink! : "https://api.resend.com/emails",
    key,
    from: from ?? "BizCore Test <sender@example.test>",
    footer: footer ?? "Local test only",
    origin,
  };
}

export async function marketingEmailSnapshot(user: User) {
  if (!emailAccess(user))
    return { emailDeliveries: [], emailConfigured: false };
  return {
    emailDeliveries: await db.marketingDelivery.findMany({
      where: { businessId: businessId() },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 200,
      select: {
        id: true,
        campaignId: true,
        email: true,
        subject: true,
        body: true,
        status: true,
        scheduledAt: true,
        providerId: true,
        sentAt: true,
        error: true,
      },
    }),
    emailConfigured: Boolean(provider()),
  };
}

function audienceWhere(audience: string): Prisma.ContactWhereInput {
  const stage =
    audience === "Subscribed leads"
      ? "Lead"
      : ["Subscribed clients", "Subscribed TaxCore clients"].includes(audience)
        ? "Client"
        : undefined;
  return {
    businessId: businessId(),
    archived: false,
    marketingOptIn: true,
    stage: stage ?? { in: ["Lead", "Client"] },
    ...(audience === "Subscribed TaxCore clients"
      ? { taxcoreAudience: true }
      : {}),
  };
}

async function importAudience(user: User, source: unknown) {
  if (typeof source !== "string" || source.length > 80000)
    throw new HttpError(400, "Select a TaxCore contacts CSV under 80 KB");
  let rows: Record<string, string>[];
  try {
    rows = parseCsv(source);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  if (!rows.length || rows.length > 500)
    throw new HttpError(400, "Import between one and 500 contacts per file");
  const contacts = new Map<
    string,
    { name: string; email: string; optIn: boolean }
  >();
  for (const row of rows) {
    const email = row.email?.toLowerCase();
    const name = row.name || row.full_name || row["full name"];
    if (!email || !isEmail(email) || !name || name.length > 200)
      throw new HttpError(400, "Every row needs a valid email and name");
    const optIn = ["yes", "true", "1"].includes(
      (row.marketing_opt_in ?? "").toLowerCase(),
    );
    contacts.set(email, {
      name,
      email,
      optIn: (contacts.get(email)?.optIn ?? true) && optIn,
    });
  }
  return saveTaxCoreAudience(user.id, businessId(), [...contacts.values()]);
}

type ImportedContact = { name: string; email: string; optIn: boolean };

async function saveTaxCoreAudience(
  actorId: string,
  selected: string,
  contacts: ImportedContact[],
) {
  await db.$transaction(
    async (tx) => {
      const optOuts = await tx.marketingSuppression.findMany({
        where: {
          businessId: selected,
          email: { in: contacts.map((contact) => contact.email) },
        },
        select: { email: true },
      });
      const suppressed = new Set(optOuts.map((entry) => entry.email));
      for (const { email, name, optIn } of contacts) {
        const subscribed = optIn && !suppressed.has(email);
        await tx.contact.upsert({
          where: { businessId_email: { businessId: selected, email } },
          update: {
            taxcoreAudience: true,
            stage: "Client",
            marketingOptIn: subscribed,
            version: { increment: 1 },
          },
          create: {
            businessId: selected,
            email,
            name,
            ownerId: actorId,
            stage: "Client",
            source: "TaxCore audience import",
            taxcoreAudience: true,
            marketingOptIn: subscribed,
          },
        });
      }
      await tx.audit.create({
        data: {
          businessId: selected,
          actorId,
          action: "TaxCore audience imported",
          entityId: selected,
          center: "Marketing",
          details: `${contacts.length} contact records processed`,
        },
      });
    },
    { timeout: 20_000 },
  );
  return { count: contacts.length };
}

export async function receiveTaxCoreAudience(request: Request) {
  const secret = process.env.BIZCORE_TAXCORE_AUDIENCE_SECRET ?? "";
  const selected = process.env.BIZCORE_TAXCORE_AUDIENCE_BUSINESS_ID;
  if (!selected || secret.length < 32)
    throw new HttpError(503, "TaxCore audience connection is unavailable");
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    throw new HttpError(401, "Invalid audience credentials");
  const body = await request.json();
  if (
    !Array.isArray(body?.contacts) ||
    !body.contacts.length ||
    body.contacts.length > 500
  )
    throw new HttpError(400, "Provide between one and 500 TaxCore contacts");
  const owner = await db.business.findFirst({
    where: { id: selected, owner: { active: true } },
    select: { ownerId: true },
  });
  if (!owner?.ownerId)
    throw new HttpError(
      503,
      "The configured audience workspace is unavailable",
    );
  const contacts = new Map<string, ImportedContact>();
  for (const row of body.contacts) {
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    const email =
      typeof row?.email === "string" ? row.email.toLowerCase().trim() : "";
    if (
      !name ||
      name.length > 200 ||
      !isEmail(email) ||
      typeof row?.marketingOptIn !== "boolean"
    )
      throw new HttpError(
        400,
        "Provide name, email, and explicit marketing consent for each contact",
      );
    contacts.set(email, {
      name,
      email,
      optIn: row.marketingOptIn && (contacts.get(email)?.optIn ?? true),
    });
  }
  return saveTaxCoreAudience(owner.ownerId, selected, [...contacts.values()]);
}

async function queueCampaign(
  user: User,
  campaignId: string,
  scheduledAt: Date,
) {
  const configured = provider();
  if (!configured)
    throw new HttpError(503, "Configure campaign email delivery first");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":workspace"}))::text`;
    const workspace = await tx.business.findUniqueOrThrow({
      where: { id: businessId() },
    });
    if (!moduleEnabled(workspace.workspaceConfig, "Email Marketing"))
      throw new HttpError(409, "Email marketing is disabled");
    const campaign = await tx.record.findFirst({
      where: { ...marketingScope(), id: campaignId },
    });
    if (!campaign || campaign.status !== "Approved")
      throw new HttpError(409, "Only an approved campaign can be queued");
    const fields = campaign.fields as Record<string, unknown>;
    const contacts = await tx.contact.findMany({
      where: audienceWhere(String(fields.audience)),
      orderBy: { id: "asc" },
      take: 2001,
    });
    const suppressions = await tx.marketingSuppression.findMany({
      where: {
        businessId: businessId(),
        email: { in: contacts.map((contact) => contact.email) },
      },
      select: { email: true },
    });
    const suppressed = new Set(suppressions.map(({ email }) => email));
    const eligible = contacts.filter(({ email }) => !suppressed.has(email));
    if (!eligible.length)
      throw new HttpError(400, "There are no eligible subscribed recipients");
    if (contacts.length > 2000)
      throw new HttpError(400, "Use an audience with at most 2,000 contacts");
    const locked = await tx.record.updateMany({
      where: { id: campaign.id, version: campaign.version, status: "Approved" },
      data: {
        version: { increment: 1 },
        fields: {
          ...(campaign.fields as Prisma.InputJsonObject),
          queuedAt: scheduledAt.toISOString(),
        },
      },
    });
    if (
      !locked.count ||
      (await tx.marketingDelivery.count({ where: { campaignId } }))
    )
      throw new HttpError(409, "This campaign already has a delivery run");
    const queued = await tx.marketingDelivery.createMany({
      data: eligible.map(({ id, email, name }) => ({
        businessId: businessId(),
        campaignId,
        contactId: id,
        email,
        scheduledAt,
        subject: personalize(fields.subject, name),
        body: personalize(fields.body, name),
        previewText: personalize(fields.preview, name),
        cta: String(fields.cta ?? ""),
        ctaUrl: String(fields.ctaUrl ?? ""),
        unsubscribeToken: token(),
      })),
    });
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: user.id,
        action: "Email campaign queued",
        entityId: campaignId,
        center: "Marketing",
        details: `${queued.count} queued recipients`,
      },
    });
    return { queued: queued.count };
  });
}

type DeliveryContent = Pick<
  MarketingDelivery,
  "email" | "subject" | "body" | "previewText" | "cta" | "ctaUrl"
>;
async function sendEmail(
  settings: NonNullable<ReturnType<typeof provider>>,
  content: DeliveryContent,
  id: string,
  unsubscribe?: string,
) {
  const safeUrl = /^https?:\/\//i.test(content.ctaUrl) ? content.ctaUrl : "";
  const html = [
    content.previewText &&
      `<div style="display:none">${escapeHtml(content.previewText)}</div>`,
    ...content.body
      .split(/\n\s*\n/)
      .map(
        (paragraph) =>
          `<p>${escapeHtml(paragraph).replaceAll("\n", "<br>")}</p>`,
      ),
    safeUrl &&
      `<p><a href="${escapeHtml(safeUrl)}">${escapeHtml(content.cta)}</a></p>`,
    `<p>${escapeHtml(settings.footer)}${unsubscribe ? ` · <a href="${escapeHtml(unsubscribe)}">Unsubscribe</a>` : ""}</p>`,
  ]
    .filter(Boolean)
    .join("");
  const response = await fetch(settings.endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(4500),
    headers: {
      ...(settings.key ? { Authorization: `Bearer ${settings.key}` } : {}),
      "Content-Type": "application/json",
      "Idempotency-Key": id,
    },
    body: JSON.stringify({
      from: settings.from,
      to: [content.email],
      subject: content.subject,
      html,
      text: [
        content.body,
        safeUrl && `${content.cta}: ${safeUrl}`,
        settings.footer,
        unsubscribe && `Unsubscribe: ${unsubscribe}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      ...(unsubscribe
        ? {
            headers: {
              "List-Unsubscribe": `<${unsubscribe}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          }
        : {}),
    }),
  });
  if (!response.ok)
    throw new HttpError(
      response.status,
      `Email provider returned HTTP ${response.status}`,
    );
  const result = await response.json();
  if (typeof result.id !== "string" || !result.id)
    throw new Error("Provider response did not include a delivery reference");
  return result.id;
}

export async function processMarketingQueue(
  now = new Date(),
  workspace?: string,
) {
  const settings = provider();
  if (!settings) return { processed: 0 };
  const eligible: Prisma.MarketingDeliveryWhereInput = {
    ...(workspace ? { businessId: workspace } : {}),
    scheduledAt: { lte: now },
    OR: [{ status: "Queued" }, { status: "Sending", leaseUntil: { lte: now } }],
  };
  const deliveries = await db.marketingDelivery.findMany({
    where: eligible,
    orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
    take: 10,
  });
  let processed = 0;
  for (const delivery of deliveries) {
    const claimed = await db.marketingDelivery.updateMany({
      where: { ...eligible, id: delivery.id },
      data: {
        status: "Sending",
        attemptedAt: delivery.attemptedAt ?? now,
        leaseUntil: new Date(+now + 120_000),
      },
    });
    if (!claimed.count) continue;
    const [contact, suppressed] = await Promise.all([
      db.contact.findFirst({
        where: {
          id: delivery.contactId ?? "",
          businessId: delivery.businessId,
          email: delivery.email,
          marketingOptIn: true,
          archived: false,
          stage: { in: ["Lead", "Client"] },
        },
        select: { id: true },
      }),
      db.marketingSuppression.findUnique({
        where: {
          businessId_email: {
            businessId: delivery.businessId,
            email: delivery.email,
          },
        },
      }),
    ]);
    let result: Prisma.MarketingDeliveryUpdateInput;
    if (!contact || suppressed) {
      result = {
        status: "Skipped",
        error: "Subscription withdrawn or contact unavailable",
      };
    } else if (
      delivery.attemptedAt &&
      +now - +delivery.attemptedAt > 23 * 60 * 60 * 1000
    ) {
      result = {
        status: "Needs review",
        error: "Confirm prior delivery with the provider before sending again",
      };
    } else {
      try {
        const url = `${settings.origin}/api/marketing-unsubscribe/${delivery.unsubscribeToken}`;
        const providerId = await sendEmail(
          settings,
          delivery,
          `bizcore-campaign/${delivery.id}`,
          url,
        );
        result = {
          status: "Accepted",
          providerId,
          sentAt: new Date(),
          error: "",
        };
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 0;
        const retry =
          !status || [408, 409, 429].includes(status) || status >= 500;
        result = retry
          ? {
              status: "Queued",
              scheduledAt: new Date(+now + 5 * 60 * 1000),
              error: "Delivery will retry",
            }
          : { status: "Failed", error: (error as Error).message };
      }
    }
    await db.marketingDelivery.update({
      where: { id: delivery.id },
      data: { ...result, leaseUntil: null },
    });
    processed++;
  }
  return { processed };
}

export async function marketingMutation(
  user: User,
  action: string,
  body: Record<string, unknown>,
) {
  if (!emailAccess(user)) throw new HttpError(403, "Marketing access required");
  if (action === "email-audience-import") return importAudience(user, body.csv);
  if (action === "email-preview") {
    const settings = provider();
    if (!settings)
      throw new HttpError(503, "Configure campaign email delivery first");
    const record = await db.record.findFirst({
      where: { ...marketingScope(), id: String(body.id) },
    });
    if (!record) throw new HttpError(404, "Campaign not found");
    const fields = record.fields as Record<string, unknown>;
    const id = await sendEmail(
      settings,
      {
        email: user.email,
        subject: `[Preview] ${personalize(fields.subject, user.name)}`,
        body: personalize(fields.body, user.name),
        previewText: personalize(fields.preview, user.name),
        cta: String(fields.cta ?? ""),
        ctaUrl: String(fields.ctaUrl ?? ""),
      },
      `bizcore-preview/${record.id}/${token()}`,
    );
    return { id };
  }
  if (!isExecutive(user))
    throw new HttpError(403, "Only an executive can dispatch email campaigns");
  if (action === "email-run")
    return processMarketingQueue(new Date(), businessId());
  if (action === "email-cancel") {
    const result = await db.marketingDelivery.updateMany({
      where: {
        businessId: businessId(),
        campaignId: String(body.id),
        status: "Queued",
        attemptedAt: null,
      },
      data: { status: "Canceled" },
    });
    return { canceled: result.count };
  }
  if (action === "email-queue") {
    const date = body.scheduledAt
      ? new Date(String(body.scheduledAt))
      : new Date();
    if (Number.isNaN(+date))
      throw new HttpError(400, "Choose a valid delivery date");
    const result = await queueCampaign(user, String(body.id), date);
    if (+date <= Date.now())
      await processMarketingQueue(new Date(), businessId());
    return result;
  }
  throw new HttpError(404, "Unknown email operation");
}

export async function marketingUnsubscribe(value: string) {
  if (!/^[\w-]{43}$/.test(value))
    throw new HttpError(404, "Unsubscribe link is invalid");
  const delivery = await db.marketingDelivery.findUnique({
    where: { unsubscribeToken: value },
    select: { businessId: true, email: true },
  });
  if (!delivery) throw new HttpError(404, "Unsubscribe link is invalid");
  await db.$transaction([
    db.marketingSuppression.upsert({
      where: { businessId_email: delivery },
      create: delivery,
      update: {},
    }),
    db.contact.updateMany({
      where: delivery,
      data: { marketingOptIn: false, version: { increment: 1 } },
    }),
  ]);
}
