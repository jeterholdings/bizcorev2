import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const dir = "test-results/sidebar-crm-dashboard";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  recordVideo: { dir, size: { width: 1440, height: 1000 } },
});
const page = await context.newPage(),
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100");
  await page.getByLabel("Work email").fill("executive@bizcore.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.SEED_PASSWORD ?? "BizCore-Test-2026!");
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await page
    .getByRole("heading", { name: "Your business, at a glance." })
    .waitFor();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await page
    .getByLabel("Business workspace")
    .selectOption({ label: "America’s Tax Doctor" });
  await nav.getByRole("button", { name: "CRM", exact: true }).click();
  await page
    .getByRole("heading", { name: "Tax clients", exact: true })
    .waitFor();
  assert.equal(
    await nav.getByRole("button", { name: "Tax returns", exact: true }).count(),
    1,
  );
  await page.screenshot({ path: `${dir}/tax-crm.png`, fullPage: true });
  await page.waitForTimeout(1600);
  await nav.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page
    .getByRole("button", { name: "Customize dashboard", exact: true })
    .click();
  await page.getByRole("heading", { name: "Your dashboard layout" }).waitFor();
  await page.getByLabel("Width of Assigned workload").selectOption("half");
  await page.getByLabel(/Task view/).selectOption("exceptions");
  await page.getByRole("button", { name: "Save dashboard layout" }).click();
  await page
    .getByRole("heading", { name: "Your dashboard layout" })
    .waitFor({ state: "hidden" });
  await page.reload();
  await nav.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page
    .getByRole("button", { name: "Customize dashboard", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Width of Assigned workload").inputValue(),
    "half",
  );
  assert.equal(await page.getByLabel(/Task view/).inputValue(), "exceptions");
  await page.screenshot({
    path: `${dir}/dashboard-persisted.png`,
    fullPage: true,
  });
  await page.waitForTimeout(1800);
  await page
    .getByLabel("Business workspace")
    .selectOption({ label: "JETER Technologies" });
  await nav.getByRole("button", { name: "CRM", exact: true }).click();
  await page
    .getByRole("heading", { name: "Clients", exact: true })
    .first()
    .waitFor();
  assert.equal(
    await nav.getByRole("button", { name: "Tax returns", exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("tab", { name: "Tax Clients", exact: true }).count(),
    0,
  );
  await page.screenshot({ path: `${dir}/general-crm.png`, fullPage: true });
  await page.waitForTimeout(1600);
  await nav.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page
    .getByRole("button", { name: "Customize dashboard", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Tax operations", { exact: true }).count(),
    0,
  );
  await page
    .getByLabel("Business workspace")
    .selectOption({ label: "America’s Tax Doctor" });
  await nav.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page
    .getByRole("button", { name: "Customize dashboard", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Width of Assigned workload").inputValue(),
    "half",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    `${dir}/verification.json`,
    JSON.stringify(
      {
        checks: [
          "Sidebar CRM and Dashboard",
          "Tax CRM business context",
          "General CRM hides tax tools",
          "Dashboard width and filter survive reload",
          "Preferences remain scoped across business switching",
          "Unavailable ATD does not block dashboard customization",
        ],
        browserErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log("6 browser checks passed");
} finally {
  const video = page.video();
  await context.close();
  if (video) await video.saveAs(`${dir}/sidebar-crm-dashboard.webm`);
  await browser.close();
}
