import { chromium } from "@playwright/test";
import { Pool } from "pg";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.includes("test"))
  throw new Error("Use an isolated BizCore test database");
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100",
  dir = "test-results/tax-setup";
await mkdir(dir, { recursive: true });
const db = new Pool({ connectionString: url }),
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_EXECUTABLE ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  page = await context.newPage();
let businessId;
try {
  const login = await context.request.post(`${base}/api/login`, {
    headers: { Origin: base },
    data: {
      email: "executive@bizcore.local",
      password: process.env.SEED_PASSWORD,
    },
  });
  assert.equal(login.status(), 200);
  const created = await context.request.post(`${base}/api/businesses`, {
    headers: { Origin: base },
    data: {
      name: `Tax setup verification ${Date.now()}`,
      industry: "Tax services",
      description: "Synthetic setup verification",
    },
  });
  assert.equal(created.status(), 200);
  const business = await created.json();
  businessId = business.id;
  await page.goto(base);
  await page
    .getByRole("heading", { name: "Your business, at a glance." })
    .waitFor();
  await page.getByLabel("Business workspace").selectOption(business.id);
  await page
    .getByLabel("Workspace view", { exact: true })
    .selectOption("Tax Clients");
  await page
    .getByRole("heading", { name: "Set up your tax workspace" })
    .waitFor();
  assert.equal(
    await page.locator(".operations-workspace").getByRole("alert").count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "Load verified snapshot" }).count(),
    0,
  );
  await page.screenshot({ path: `${dir}/owner-setup.png`, fullPage: true });
  await page.getByRole("button", { name: "Open Integration Controls" }).click();
  await page.getByRole("heading", { name: "Rollout switches" }).waitFor();
  assert.equal(
    await page.getByLabel("Business workspace").inputValue(),
    business.id,
  );
  assert.equal(
    await page
      .getByLabel("Enable the tax client workspace preview")
      .isChecked(),
    false,
  );
  await page.getByLabel("Enable the tax client workspace preview").check();
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/operations/settings") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save rollout controls" }).click();
  assert.equal((await saved).status(), 200);
  const status = await context.request.get(`${base}/api/operations/status`, {
    headers: { "X-BizCore-Business": business.id },
  });
  assert.equal((await status.json()).settings.taxPreview, true);
  console.log(
    "Owner setup, direct navigation, business isolation, and explicit activation passed",
  );
} finally {
  await context.close();
  await browser.close();
  if (businessId)
    await db.query('DELETE FROM "Business" WHERE id=$1', [businessId]);
  await db.end();
}
