import "dotenv/config";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { db } from "../lib/db";
import { sessionHash } from "../lib/password";
import { processFunnelQueue } from "../lib/funnels";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3199";
const dir = "test-results/funnels";
await mkdir(dir, { recursive: true });
const sink = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const b = JSON.parse(body);
  assert.match(b.to[0], /(?:\.test|@bizcore\.local)$/);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ id: "local-funnel-email" }));
});
await new Promise<void>((resolve) => sink.listen(3198, "127.0.0.1", resolve));
process.env.BIZCORE_EMAIL_TEST_URL = "http://127.0.0.1:3198/emails";
process.env.BIZCORE_EMAIL_ORIGIN = base;
process.env.APP_ENV = "test";
const marker = `funnel-walkthrough-${Date.now()}`;
const owner = await db.user.create({
  data: {
    name: "Walkthrough Owner",
    email: `owner-${marker}@example.test`,
    passwordHash: "disabled",
    role: "EXECUTIVE",
    center: "Executive",
  },
});
const user = await db.user.create({
  data: {
    name: "Marketing Specialist",
    email: `${marker}@example.test`,
    passwordHash: "disabled",
    role: "TEAM_MEMBER",
    center: "Marketing",
  },
});
const business = await db.business.create({
  data: { name: "BizCore Training", ownerId: owner.id, industry: "General" },
});
await db.businessMembership.create({
  data: {
    businessId: business.id,
    userId: user.id,
    role: "TEAM_MEMBER",
    center: "Marketing",
  },
});
const token = randomBytes(32).toString("base64url");
await db.session.create({
  data: {
    id: sessionHash(token),
    userId: user.id,
    expiresAt: new Date(Date.now() + 3600000),
  },
});
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  recordVideo: { dir, size: { width: 1440, height: 1000 } },
  timezoneId: "Africa/Lagos",
});
await context.addCookies([
  { name: "bizcore_session", value: token, url: base },
]);
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
async function caption(title: string, detail: string) {
  await page.evaluate(
    ({ title, detail }) => {
      document.querySelector("#training-caption")?.remove();
      const box = document.createElement("div");
      box.id = "training-caption";
      Object.assign(box.style, {
        position: "fixed",
        bottom: "16px",
        left: "260px",
        right: "24px",
        zIndex: "2147483647",
        background: "#102b43",
        color: "white",
        borderRadius: "12px",
        padding: "18px 24px",
        boxShadow: "0 8px 32px #0004",
        pointerEvents: "none",
        fontFamily: "Arial,sans-serif",
      });
      const h = document.createElement("strong");
      h.textContent = title;
      h.style.fontSize = "21px";
      const p = document.createElement("div");
      p.textContent = detail;
      p.style.marginTop = "7px";
      p.style.fontSize = "16px";
      box.append(h, p);
      document.body.append(box);
    },
    { title, detail },
  );
  await page.waitForTimeout(3800);
}
async function openBuilder() {
  await page
    .getByRole("button", { name: "Growth activities", exact: true })
    .click();
  await page
    .getByText("Materials, channels & scheduling", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Email Marketing", exact: true })
    .click();
  if (await page.getByRole("button", { name: "Funnels", exact: true }).count())
    await page.getByRole("button", { name: "Funnels", exact: true }).click();
  await page.getByRole("heading", { name: "Funnels & automation" }).waitFor();
}
try {
  await page.goto(base);
  await openBuilder();
  await caption(
    "1. Open Marketing → Email Marketing → Funnels",
    "Marketing specialists can create and manage funnels inside BizCore.",
  );
  await page
    .getByLabel("Funnel name", { exact: true })
    .fill("Free business growth guide");
  await page
    .getByRole("button", { name: "Landing & capture", exact: true })
    .click();
  await page
    .getByLabel("Headline", { exact: true })
    .fill("Your next stage of business growth starts here");
  await page
    .getByLabel("Page copy", { exact: true })
    .fill("Get a practical guide and book a consultation with our team.");
  await page
    .getByLabel("Lead magnet HTTPS URL")
    .fill("https://example.test/business-growth-guide.pdf");
  await page.getByLabel("CRM tag", { exact: true }).fill("Growth guide lead");
  await page
    .getByLabel("CRM source", { exact: true })
    .fill("Growth guide funnel");
  await caption(
    "2. Create the landing page and lead form",
    "Set page copy, resource URL, CRM tag, source, and consent. Name and email are required.",
  );
  await page.screenshot({ path: `${dir}/landing-builder.png`, fullPage: true });
  await page
    .getByRole("button", { name: "Email sequence", exact: true })
    .click();
  await page
    .getByLabel("Subject", { exact: true })
    .first()
    .fill("Your growth guide: first steps");
  await page
    .getByLabel("Body", { exact: true })
    .first()
    .fill(
      "Hi {{first_name}},\n\nTry one idea from the guide today. Book a consultation below if you would like help.",
    );
  await caption(
    "3. Configure automated nurture emails",
    "Edit subjects, body copy, and delays. Every nurture email includes booking and unsubscribe links.",
  );
  await page.getByRole("button", { name: "Booking", exact: true }).click();
  const slot = new Date(Date.now() + 7 * 86400000);
  slot.setUTCHours(10, 0, 0, 0);
  // The recording browser is in Lagos (UTC+1).
  const localSlot = new Date(+slot + 3600000).toISOString().slice(0, 16);
  await page.getByLabel("Consultation time", { exact: true }).fill(localSlot);
  await page.getByRole("button", { name: "Add time", exact: true }).click();
  await caption(
    "4. Add your available consultation times",
    "BizCore accepts one lead per slot. Confirmed bookings stop further nurture follow-ups.",
  );
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Draft saved" }).waitFor();
  await page.getByRole("button", { name: "Test run", exact: true }).click();
  await page.getByLabel("Simulated booking").selectOption("0");
  await caption(
    "5. Test the sequence before publishing",
    "The synthetic test shows which emails are suppressed after booking. No test emails are sent here.",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Funnel published" })
    .waitFor();
  const link = await page
    .getByRole("link", { name: "Open published page" })
    .getAttribute("href");
  assert.ok(link);
  const id = link.split("/").at(-1)!;
  await caption(
    "6. Publish and share your landing page",
    "Publishing makes the form live. Draft edits stay separate until you publish them.",
  );
  const response = await page.request.get(`${base}/api/funnels`, {
    headers: { "X-BizCore-Business": business.id },
  });
  assert.equal(response.status(), 200);
  const anon = await browser.newContext();
  assert.equal((await anon.request.get(`${base}/api/funnels`)).status(), 401);
  assert.equal(
    (
      await anon.request.post(`${base}/api/funnel-public/capture/${id}`, {
        headers: { Origin: "https://untrusted.example" },
        data: { name: "Blocked", email: "blocked@example.test", consent: true },
      })
    ).status(),
    403,
  );
  assert.equal(
    (
      await anon.request.post(`${base}/api/funnel-public/capture/${id}`, {
        data: {
          name: "No consent",
          email: "no-consent@example.test",
          consent: false,
        },
      })
    ).status(),
    400,
  );
  assert.equal(
    (
      await anon.request.post(`${base}/api/funnel-public/capture/${id}`, {
        headers: { "Content-Type": "application/json" },
        data: "{",
      })
    ).status(),
    400,
  );
  assert.equal(
    (
      await anon.request.post(`${base}/api/funnel-public/capture/${id}`, {
        data: {
          name: "Oversized",
          email: "oversized@example.test",
          consent: true,
          extra: "x".repeat(11000),
        },
      })
    ).status(),
    413,
  );
  await anon.close();
  await page.goto(base + link);
  await page.getByLabel("Your name").fill("Jordan Example");
  await page.getByLabel("Email", { exact: true }).fill("jordan@example.test");
  await page.getByRole("checkbox").check();
  await caption(
    "7. The lead submits the form with consent",
    "BizCore creates the CRM contact, applies the tag, and queues the requested lead magnet immediately.",
  );
  await page
    .getByRole("button", { name: "Send me the guide", exact: true })
    .click();
  await page.getByRole("link", { name: "Book a consultation" }).waitFor();
  await processFunnelQueue(business.id);
  const enrollment = await db.funnelEnrollment.findUniqueOrThrow({
    where: { funnelId_email: { funnelId: id, email: "jordan@example.test" } },
  });
  assert.equal(
    (
      await db.funnelMessage.findFirstOrThrow({
        where: { enrollmentId: enrollment.id, kind: "Magnet" },
      })
    ).status,
    "Accepted",
  );
  const unsubscribePage = await page.request.get(
    `${base}/api/funnel-public/unsubscribe/${enrollment.token}`,
  );
  assert.equal(unsubscribePage.status(), 200);
  assert.equal(
    (
      await db.funnelEnrollment.findUniqueOrThrow({
        where: { id: enrollment.id },
      })
    ).status,
    "Active",
    "opening unsubscribe confirmation must not opt out the lead",
  );
  await page.getByRole("link", { name: "Book a consultation" }).click();
  await page
    .getByLabel("Consultation time", { exact: true })
    .selectOption(slot.toISOString());
  await caption(
    "8. The lead chooses a consultation time",
    "The booking link is also available in nurture emails. Following the link alone does not stop the sequence.",
  );
  await page
    .getByRole("button", { name: "Confirm booking", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "Your consultation is booked" })
    .waitFor();
  await caption(
    "9. Confirmed booking cancels remaining follow-ups",
    "BizCore records the booking, notifies the funnel owner, and cancels all pending nurture emails.",
  );
  await page.screenshot({
    path: `${dir}/booking-confirmation.png`,
    fullPage: true,
  });
  await page.goto(base);
  await openBuilder();
  await page.getByLabel("Funnel", { exact: true }).selectOption(id);
  await page
    .getByRole("button", { name: "Leads & delivery", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Jordan Example · jordan@example.test" })
    .waitFor();
  await page
    .getByRole("heading", { name: "Jordan Example · jordan@example.test" })
    .scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 220));
  await caption(
    "10. Review leads and delivery history",
    "The resource is Accepted by the test sender. The booking is recorded and both nurture emails are Canceled.",
  );
  await page.screenshot({
    path: `${dir}/delivery-history.png`,
    fullPage: true,
  });
  assert.equal(
    await db.funnelMessage.count({
      where: {
        enrollmentId: enrollment.id,
        kind: "Nurture",
        status: "Canceled",
      },
    }),
    2,
  );
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "Customers", exact: true }).click();
  await page.getByText("Customers views & tools", { exact: true }).click();
  await page.getByRole("button", { name: "Leads", exact: true }).click();
  await page.getByText("Jordan Example", { exact: true }).first().click();
  await page.getByText("Growth guide lead", { exact: true }).waitFor();
  await caption(
    "11. Find the tagged lead in CRM → Leads",
    "The CRM source and tag connect this contact to the funnel. The full workflow runs inside BizCore.",
  );
  await page.screenshot({ path: `${dir}/crm-tag.png`, fullPage: true });
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(base + link);
  assert.ok(
    await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    "mobile landing page fits the viewport",
  );
  const consentBox = await mobilePage
    .locator("label")
    .filter({ has: mobilePage.getByRole("checkbox") })
    .boundingBox();
  const submitBox = await mobilePage
    .getByRole("button", { name: "Send me the guide", exact: true })
    .boundingBox();
  assert.ok(
    consentBox && submitBox && submitBox.y >= consentBox.y + consentBox.height,
    "submit button stays below consent text",
  );
  await mobilePage.screenshot({
    path: `${dir}/mobile-landing.png`,
    fullPage: true,
  });
  await mobile.close();
  assert.deepEqual(errors, []);
  await writeFile(
    `${dir}/verification.json`,
    JSON.stringify(
      {
        passed: true,
        emailSink: "local only",
        screenshots: 5,
        uiErrors: errors,
        checks: [
          "marketing specialist publishes",
          "unauthenticated admin blocked",
          "public consent form",
          "resource email accepted",
          "native booking",
          "pending nurture canceled",
          "CRM tag visible",
        ],
      },
      null,
      2,
    ),
  );
  console.log("Funnel browser verification passed");
} catch (error) {
  await page.screenshot({ path: `${dir}/failure.png`, fullPage: true });
  console.error((await page.locator("body").innerText()).slice(-6000));
  throw error;
} finally {
  const video = page.video();
  await context.close();
  if (video)
    await rename(await video.path(), `${dir}/bizcore-funnel-training.webm`);
  await browser.close();
  await db.funnel.deleteMany({ where: { businessId: business.id } });
  await db.contact.deleteMany({ where: { businessId: business.id } });
  await db.notification.deleteMany({ where: { businessId: business.id } });
  await db.audit.deleteMany({ where: { businessId: business.id } });
  await db.session.deleteMany({ where: { userId: user.id } });
  await db.business.delete({ where: { id: business.id } });
  await db.user.deleteMany({ where: { id: { in: [owner.id, user.id] } } });
  await db.$disconnect();
  await new Promise<void>((resolve) => sink.close(() => resolve()));
}
