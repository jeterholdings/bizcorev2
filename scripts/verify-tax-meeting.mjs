import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
for (const key of ["DATABASE_URL", "ATD_TEST_DATABASE_URL"])
  if (!process.env[key] || !new URL(process.env[key]).pathname.includes("test"))
    throw new Error("Requires isolated test databases");
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3113",
  directory = "test-results/tax-meeting-completion";
await mkdir(directory, { recursive: true });
const local = new Pool({ connectionString: process.env.DATABASE_URL }),
  source = new Pool({ connectionString: process.env.ATD_TEST_DATABASE_URL });
await source.query(
  `UPDATE "Membership" SET status='ACTIVE' WHERE id='test-member-ceo'`,
);
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.setDefaultTimeout(20000);
try {
  await page.goto(base);
  await page.getByLabel("Work email").fill("executive@bizcore.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.SEED_PASSWORD ?? "BizCore-Test-2026!");
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await page
    .getByRole("heading", { name: "Your business, at a glance.", exact: true })
    .waitFor();
  const api = async (path, body) => {
    const response = await context.request.post(
      `${base}/api/operations/${path}`,
      { data: body, headers: { "X-BizCore-Business": businessId } },
    );
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  };
  const workspace = await (
      await context.request.get(`${base}/api/workspace`)
    ).json(),
    businessId = workspace.activeBusinessId;
  await api("connect-actor", {
    userId: workspace.user.id,
    tenantId: "bizcore-e2e-tenant",
    remoteBusinessId: "11111111-1111-4111-8111-111111111111",
    token: "E".repeat(43),
  });
  const inboxId = `browser-inbox-${randomUUID()}`;
  await local.query(
    `INSERT INTO "IntegrationInbox" (id,"businessId","tenantId","eventId","payloadHash","intakeId","preferredMemberId") VALUES ($1,$2,'bizcore-e2e-tenant',$1,'browser-fixture','test-intake','test-member-doctor')`,
    [inboxId, businessId],
  );
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "Operations", exact: true }).click();
  await page
    .getByText("Inspect Operations records & tools", { exact: true })
    .click();
  await page.getByRole("button", { name: "Team Portals", exact: true }).click();
  await page
    .getByRole("button", { name: "Route submitted intake", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Route submitted intake",
    exact: true,
  });
  await dialog
    .getByLabel("Source return ID for this intake")
    .fill("test-return-2026");
  await dialog.getByLabel("Mapped member").selectOption("test-member-doctor");
  await dialog
    .getByRole("button", { name: "Assign in ATD", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  const inbox = await local.query(
    `SELECT status FROM "IntegrationInbox" WHERE id=$1`,
    [inboxId],
  );
  assert.equal(inbox.rows[0].status, "Assigned");
  await page.screenshot({
    path: `${directory}/team-routing-desktop.png`,
    fullPage: true,
  });
  await nav.getByRole("button", { name: "Inbox", exact: true }).click();
  await page.getByText("Business communication tools", { exact: true }).click();
  await page
    .getByRole("button", { name: "Company email activity", exact: true })
    .click();
  await page.getByLabel("ATD delivery pipeline").selectOption("provider");
  await page
    .getByText("Delivered to recipient mail server", { exact: false })
    .first()
    .waitFor();
  await page
    .getByRole("button", { name: "Pause company email claims", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Resume company email claims", exact: true })
    .waitFor();
  let control = await source.query(
    `SELECT "pausedAt" FROM "EmailDeliveryControl" WHERE scope='tenant:bizcore-e2e-tenant'`,
  );
  assert.ok(control.rows[0].pausedAt);
  await page
    .getByRole("button", { name: "Resume company email claims", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Pause company email claims", exact: true })
    .waitFor();
  control = await source.query(
    `SELECT "pausedAt" FROM "EmailDeliveryControl" WHERE scope='tenant:bizcore-e2e-tenant'`,
  );
  assert.equal(control.rows[0].pausedAt, null);
  await page.screenshot({
    path: `${directory}/company-delivery-desktop.png`,
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const companyWidth = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  assert.ok(
    companyWidth.page <= companyWidth.viewport + 1,
    JSON.stringify(companyWidth),
  );
  await page.screenshot({
    path: `${directory}/company-delivery-mobile.png`,
    fullPage: true,
  });

  await page.reload();
  await page
    .getByRole("heading", { name: "Your business, at a glance.", exact: true })
    .waitFor();
  await page.getByText(/Tax counts are a bounded preview/).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const width = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  assert.ok(width.page <= width.viewport + 1, JSON.stringify(width));
  await page.screenshot({
    path: `${directory}/home-mobile.png`,
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  await writeFile(
    `${directory}/verification.json`,
    JSON.stringify(
      {
        realSource: true,
        syntheticData: true,
        routing: "Assigned",
        companyPauseVerified: true,
        mailSent: false,
        errors,
      },
      null,
      2,
    ),
  );
  console.log("Connected tax meeting browser checks passed.");
} finally {
  await browser.close();
  await local.end();
  await source.end();
}
