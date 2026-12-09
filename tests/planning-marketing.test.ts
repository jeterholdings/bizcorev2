import "dotenv/config";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import test from "node:test";
import { db } from "../lib/db.ts";
import { createHandoffReminders } from "../lib/planning.ts";
import { scheduleOccurrences } from "../lib/schedule.ts";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";
const prefix = `Planning and marketing E2E ${Date.now()}`;
const marker = Date.now().toString(36);
const clientA = `plan-${marker}@example.test`;
const clientB = `no-consent-${marker}@example.test`;
const feedClient = `feed-${marker}@example.test`;
const sessions = new Map<string, string>();
const recordIds: string[] = [],
  approvalIds: string[] = [];
let workspace = "";
let sink: Server | undefined;

async function api(
  role: string,
  path: string,
  body?: object,
  otherHeaders?: Record<string, string>,
) {
  const response = await fetch(`${base}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      cookie: sessions.get(role) ?? "",
      ...(body
        ? { "Content-Type": "application/json", origin: new URL(base).origin }
        : {}),
      ...(workspace && path !== "login"
        ? { "X-BizCore-Business": workspace }
        : {}),
      ...otherHeaders,
    },
    body: body && JSON.stringify(body),
  });
  const cookie = response.headers.get("set-cookie");
  if (cookie && path === "login") sessions.set(role, cookie.split(";")[0]);
  return { status: response.status, data: await response.json() };
}

async function ok(role: string, path: string, body?: object) {
  const result = await api(role, path, body);
  assert.equal(
    result.status,
    200,
    `${role} ${path}: ${JSON.stringify(result.data)}`,
  );
  return result.data;
}

test("Planning, approvals, imports, reminders, and email work across roles", async (t) => {
  try {
    for (const role of ["executive", "operations", "marketing", "technology"])
      await ok(role, "login", {
        email: `${role}@bizcore.local`,
        password: process.env.SEED_PASSWORD,
      });
    const executive = await ok("executive", "workspace");
    workspace = executive.activeBusinessId;
    const marketing = await ok("marketing", "workspace");
    const operations = await ok("operations", "workspace");
    const technology = await ok("technology", "workspace");
    const create = async (module: string, label: string, fields: object) => {
      const record = await ok("marketing", "records", {
        center: "Marketing",
        module,
        title: `${prefix} ${label}`,
        ownerId: marketing.user.id,
        status: "Draft",
        fields,
      });
      recordIds.push(record.id);
      return record;
    };
    const review = async (recordId: string, approverId: string) => {
      const approval = await ok("marketing", "approvals", {
        recordId,
        approverId,
        title: `${prefix} approval`,
        description: "Test review",
      });
      approvalIds.push(approval.id);
      return approval;
    };
    const current = async (id: string) =>
      (await ok("marketing", "workspace")).records.find(
        (item: { id: string }) => item.id === id,
      );

    await t.test(
      "Calendar plan preserves two posts on the same day with pillars and multi-platform drafts",
      async () => {
        const plan = await create("Content Plans", "two-week calendar", {
          start: "2026-12-06",
          end: "2026-12-19",
        });
        const brand = await create("Brand Portfolio", "brand", {
          audience: "Test audience",
          positioning: "Test branding",
          brandKit: "https://example.test/brand",
        });
        const campaign = await create("Campaign Studio", "linked campaign", {
          objective: "Test objective",
          brand: brand.id,
        });
        const post = await create("Content Studio", "first same-day post", {
          plan: plan.id,
          campaign: campaign.id,
          scheduledAt: "2026-12-08T09:00",
          pillar: "Tax Education",
          platforms: ["Instagram", "Facebook", "LinkedIn"],
          reviewStage: "Script",
          copy: "Test script",
        });
        const second = await create("Content Studio", "second same-day post", {
          plan: plan.id,
          scheduledAt: "2026-12-08T17:00",
          pillar: "Money Motivation",
          platforms: ["TikTok"],
          copy: "Second test post",
        });
        assert.equal(
          (await current(post.id)).fields.platforms,
          "Instagram, Facebook, LinkedIn",
        );
        const approval = await review(plan.id, operations.user.id);
        assert.match(approval.description, /first same-day post/);
        assert.match(approval.description, /second same-day post/);
        assert.equal(
          (
            await api("marketing", "records", {
              ...second,
              fields: { ...second.fields, scheduledAt: "2026-12-09T09:00" },
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await api("technology", "decisions", {
              id: approval.id,
              status: "Approved",
              decisionNote: "Unauthorized",
            })
          ).status,
          403,
        );
        await ok("operations", "decisions", {
          id: approval.id,
          status: "Approved",
          decisionNote: "Calendar plan approved",
        });
        const script = await review(post.id, operations.user.id);
        await ok("operations", "decisions", {
          id: script.id,
          status: "Approved",
          decisionNote: "Script approved",
        });
        await ok("marketing", "content-next-stage", {
          id: post.id,
          version: (await current(post.id)).version,
        });
        const next = await current(post.id);
        assert.equal(next.status, "Draft");
        assert.equal(next.fields.reviewStage, "Finished creative");
        const rejectedWithoutCta = await api("marketing", "approvals", {
          recordId: post.id,
          approverId: operations.user.id,
          title: "Missing CTA",
          description: "CTA must be present",
        });
        assert.equal(rejectedWithoutCta.status, 400);
        await ok("marketing", "records", {
          ...next,
          fields: {
            ...next.fields,
            cta: "Get checklist",
            leadMagnet: "https://example.test/checklist",
          },
        });
        const creative = await review(post.id, operations.user.id);
        assert.equal(
          (
            await api("operations", "decisions", {
              id: creative.id,
              status: "Approved",
              decisionNote: "Unchecked CTA",
            })
          ).status,
          400,
        );
        await ok("operations", "decisions", {
          id: creative.id,
          status: "Approved",
          decisionNote: "CTA and link verified",
          ctaVerified: true,
        });
        assert.equal((await current(post.id)).fields.ctaVerified, true);
        await ok("marketing", "content-schedule", {
          id: post.id,
          version: (await current(post.id)).version,
          scheduledAt: "2026-12-08T15:00:00Z",
          providerReference: "local-test-schedule",
        });
        await ok("marketing", "content-publication", {
          id: post.id,
          version: (await current(post.id)).version,
          publishedAt: "2026-12-08T15:00:00Z",
          publishedUrl: "https://example.test/post",
        });
        assert.equal(
          (await current(post.id)).fields.publicationStatus,
          "Posted",
        );
        await ok("marketing", "content-reopen-plan", {
          id: plan.id,
          version: (await current(plan.id)).version,
        });
        assert.equal((await current(plan.id)).status, "Draft");
        assert.equal(
          (await ok("operations", "workspace")).approvals.filter(
            (item: { recordId: string }) => item.recordId === plan.id,
          ).length,
          1,
        );
      },
    );

    await t.test(
      "Creator terms get approved and retain linked deliverables and payment evidence",
      async () => {
        const creator = await create("Influencer Marketing", "creator", {
          deliverables: "Three videos",
          rate: 120,
          perMonth: 3,
          youtube: "https://example.test/channel",
        });
        const approval = await review(creator.id, operations.user.id);
        await ok("operations", "decisions", {
          id: approval.id,
          status: "Approved",
          decisionNote: "Rate confirmed",
        });
        const delivered = await create("Creator Deliverables", "video", {
          creator: creator.id,
          paid: 120,
          paymentReference: "local-test-receipt",
          views: 31,
        });
        assert.equal((await current(creator.id)).status, "Approved");
        assert.equal((await current(delivered.id)).fields.creator, creator.id);
      },
    );

    await t.test(
      "Operations imports assignments and recurring calendar events and generates one Thursday reminder",
      async () => {
        const calendar = await ok("operations", "calendar-series", {
          title: `${prefix} first Tuesday`,
          startsOn: "2026-12-01",
          frequency: "Monthly by weekday",
          preparationDays: 4,
        });
        const weekly = (await ok("marketing", "workspace")).scheduleSeries;
        const January = scheduleOccurrences(
          weekly.filter((entry: { id: string }) => entry.id === calendar.id),
          "2027-01-01",
          "2027-01-31",
        );
        assert.deepEqual(
          January.map(({ day }) => day),
          ["2027-01-01", "2027-01-05", "2027-01-29"],
        );
        const ical = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:${marker}@example.test\nSUMMARY:${prefix} imported date\nDTSTART;VALUE=DATE:20261216\nEND:VEVENT\nEND:VCALENDAR`;
        assert.deepEqual(await ok("operations", "calendar-import", { ical }), {
          imported: 1,
          skipped: 0,
        });
        assert.deepEqual(await ok("operations", "calendar-import", { ical }), {
          imported: 0,
          skipped: 1,
        });

        const imported = {
          source: prefix,
          center: "Technology",
          rows: [
            {
              reference: "test-prototype-row",
              title: `${prefix} technology task`,
              sourceOwner: "Ella",
              sourceStatus: "Verify",
              description: "Original assignment context",
              assigneeId: technology.user.id,
              dueDate: "2026-12-10",
            },
          ],
        };
        assert.deepEqual(await ok("operations", "backlog-import", imported), {
          imported: 1,
          skipped: 0,
        });
        assert.deepEqual(await ok("operations", "backlog-import", imported), {
          imported: 0,
          skipped: 1,
        });
        const task = (await ok("operations", "workspace")).tasks.find(
          (item: { title: string }) => item.title === imported.rows[0].title,
        );
        assert.equal(task.assigneeId, technology.user.id);
        assert.match(task.description, /Original status: Verify/);
        await createHandoffReminders(new Date("2026-12-10T20:00:00Z"));
        await createHandoffReminders(new Date("2026-12-10T20:01:00Z"));
        assert.equal(
          await db.notification.count({
            where: {
              reminderKey: `weekly-handoff/${workspace}/${technology.user.id}/2026-12-07`,
            },
          }),
          1,
        );
        assert.equal((await api("executive", "workspace-jobs")).status, 401);
      },
    );

    await t.test(
      "Email drafts use approved templates and consent-aware audiences with a delivery audit",
      async () => {
        const received: {
          requestId: string;
          body: {
            to: string[];
            subject: string;
            html: string;
            headers?: Record<string, string>;
          };
        }[] = [];
        const sinkUrl = process.env.BIZCORE_EMAIL_TEST_URL;
        if (sinkUrl) {
          const port = Number(new URL(sinkUrl).port);
          sink = createServer(async (req, res) => {
            const data: Buffer[] = [];
            for await (const chunk of req) data.push(Buffer.from(chunk));
            const requestId = String(req.headers["idempotency-key"]);
            received.push({
              requestId,
              body: JSON.parse(Buffer.concat(data).toString("utf8")),
            });
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ id: `sink-${received.length}` }));
          });
          await new Promise<void>((resolve, reject) => {
            sink!.once("error", reject);
            sink!.listen(port, "127.0.0.1", resolve);
          });
        }

        const feedSecret = process.env.BIZCORE_TAXCORE_AUDIENCE_SECRET;
        if (feedSecret) {
          const payload = {
            contacts: [
              {
                name: "Feed recipient",
                email: feedClient,
                marketingOptIn: false,
              },
            ],
          };
          const unauthenticated = await api(
            "anonymous",
            "integrations/taxcore-audience",
            payload,
          );
          assert.equal(unauthenticated.status, 401);
          const imported = await api(
            "anonymous",
            "integrations/taxcore-audience",
            payload,
            { Authorization: `Bearer ${feedSecret}` },
          );
          assert.equal(imported.status, 200);
          const fromFeed = (await ok("marketing", "workspace")).contacts.find(
            (item: { email: string }) => item.email === feedClient,
          );
          assert.equal(fromFeed.taxcoreAudience, true);
          assert.equal(fromFeed.marketingOptIn, false);
        }
        const audience = await ok("marketing", "email-audience-import", {
          csv: `name,email,marketing_opt_in\nTest Recipient,${clientA},yes\nConsent Excluded,${clientB},no`,
        });
        assert.equal(audience.count, 2);
        const contact = (await ok("marketing", "workspace")).contacts.find(
          (item: { email: string }) => item.email === clientA,
        );
        assert.equal(contact.taxcoreAudience, true);
        assert.equal(contact.marketingOptIn, true);
        const template = await create(
          "Email Templates",
          "reusable email template",
          {
            subject: "Calendar update",
            body: "Hi {{firstName}},\n\nHere is your checklist.",
            cta: "Open checklist",
            ctaUrl: "https://example.test/checklist",
          },
        );
        const campaign = await create("Email Campaigns", "email campaign", {
          ...template.fields,
          audience: "Subscribed TaxCore clients",
        });
        assert.equal(
          (await api("marketing", "email-queue", { id: campaign.id })).status,
          403,
        );
        assert.equal(
          (
            await api("marketing", "approvals", {
              recordId: campaign.id,
              approverId: operations.user.id,
              title: "Email approval",
              description: "Executive required",
            })
          ).status,
          400,
        );
        const approval = await review(campaign.id, executive.user.id);
        await ok("executive", "decisions", {
          id: approval.id,
          status: "Approved",
          decisionNote: "Email copy reviewed",
        });

        if (!sinkUrl) {
          if (!marketing.emailConfigured)
            assert.equal(
              (await api("executive", "email-queue", { id: campaign.id }))
                .status,
              503,
            );
          t.diagnostic(
            "Local email sink URL is required to exercise dispatch and unsubscribe",
          );
          return;
        }
        await ok("marketing", "email-preview", { id: campaign.id });
        assert.match(received[0].body.subject, /^\[Preview\]/);
        const scheduledAt = new Date(Date.now() + 60_000).toISOString();
        assert.deepEqual(
          await ok("executive", "email-queue", {
            id: campaign.id,
            scheduledAt,
          }),
          { queued: 1 },
        );
        assert.equal(received.length, 1);
        assert.equal(
          (await api("executive", "email-queue", { id: campaign.id })).status,
          409,
        );
        await db.marketingDelivery.updateMany({
          where: { campaignId: campaign.id },
          data: { scheduledAt: new Date(Date.now() - 1000) },
        });
        const jobsSecret = process.env.CRON_SECRET;
        if (jobsSecret) {
          const result = await api("executive", "workspace-jobs", undefined, {
            Authorization: `Bearer ${jobsSecret}`,
          });
          assert.equal(result.status, 200);
          assert.equal(result.data.email, 1);
        } else
          assert.deepEqual(await ok("executive", "email-run", {}), {
            processed: 1,
          });
        assert.deepEqual(await ok("executive", "email-run", {}), {
          processed: 0,
        });
        assert.deepEqual(received[1].body.to, [clientA]);
        assert.match(received[1].body.html, /Hi Test,/);
        const activity = (
          await ok("marketing", "workspace")
        ).emailDeliveries.find(
          (item: { campaignId: string }) => item.campaignId === campaign.id,
        );
        assert.equal(activity.status, "Accepted");
        assert.equal(activity.providerId, "sink-2");
        assert.equal(
          (await ok("technology", "workspace")).emailDeliveries.length,
          0,
        );

        const unsubscribe = received[1].body.headers?.[
          "List-Unsubscribe"
        ]?.slice(1, -1);
        assert.ok(unsubscribe);
        const page = await fetch(unsubscribe);
        assert.equal(page.status, 200);
        assert.equal(
          (
            await db.contact.findUnique({
              where: {
                businessId_email: { businessId: workspace, email: clientA },
              },
            })
          )?.marketingOptIn,
          true,
        );
        assert.equal(
          (await fetch(unsubscribe, { method: "POST" })).status,
          200,
        );
        assert.equal(
          (
            await db.contact.findUnique({
              where: {
                businessId_email: { businessId: workspace, email: clientA },
              },
            })
          )?.marketingOptIn,
          false,
        );
        const followup = await create("Email Campaigns", "email followup", {
          ...template.fields,
          audience: "Subscribed TaxCore clients",
        });
        const followupReview = await review(followup.id, executive.user.id);
        await ok("executive", "decisions", {
          id: followupReview.id,
          status: "Approved",
          decisionNote: "Approved followup",
        });
        assert.equal(
          (await api("executive", "email-queue", { id: followup.id })).status,
          400,
        );
        assert.equal(received.length, 2);
      },
    );
  } finally {
    if (sink)
      await new Promise<void>((resolve) => sink!.close(() => resolve()));
    if (workspace) {
      await db.marketingSuppression.deleteMany({
        where: {
          businessId: workspace,
          email: { in: [clientA, clientB, feedClient] },
        },
      });
      await db.contact.deleteMany({
        where: {
          businessId: workspace,
          email: { in: [clientA, clientB, feedClient] },
        },
      });
      await db.approval.deleteMany({ where: { id: { in: approvalIds } } });
      await db.record.deleteMany({ where: { id: { in: recordIds } } });
      await db.scheduleSeries.deleteMany({
        where: { businessId: workspace, title: { startsWith: prefix } },
      });
      const tasks = await db.task.findMany({
        where: { businessId: workspace, title: { startsWith: prefix } },
        select: { id: true, assigneeId: true },
      });
      await db.notification.deleteMany({
        where: {
          businessId: workspace,
          OR: [
            { title: { contains: prefix } },
            {
              reminderKey: {
                in: tasks.map(
                  ({ assigneeId }) =>
                    `weekly-handoff/${workspace}/${assigneeId}/2026-12-07`,
                ),
              },
            },
          ],
        },
      });
      await db.task.deleteMany({
        where: { id: { in: tasks.map(({ id }) => id) } },
      });
    }
    await db.$disconnect();
  }
});
