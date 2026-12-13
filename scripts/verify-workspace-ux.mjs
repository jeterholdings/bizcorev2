import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const dir = "test-results/workspace-ux";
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
  const tabs = page.getByRole("tablist", { name: "Overview views" });
  assert.equal(await tabs.getByRole("tab").count(), 2);
  await page.screenshot({
    path: `${dir}/desktop-overview.png`,
    fullPage: true,
  });
  await page.getByRole("tab", { name: "Overview", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await page
    .getByRole("tab", {
      name: "Management Overview",
      exact: true,
      selected: true,
    })
    .waitFor();
  await page.keyboard.press("Home");
  await page
    .getByRole("tab", { name: "Overview", exact: true, selected: true })
    .waitFor();
  await page
    .getByLabel("Workspace view", { exact: true })
    .selectOption("Clients");
  await page.getByRole("tablist", { name: "CRM views" }).waitFor();
  assert.equal(
    await page.getByRole("tab", { name: "Tax Finance", exact: true }).count(),
    0,
  );
  await page.screenshot({ path: `${dir}/desktop-crm.png`, fullPage: true });
  await page
    .getByLabel("Workspace view", { exact: true })
    .selectOption("Tax Finance");
  await page.getByRole("tablist", { name: "Finance views" }).waitFor();
  await page.screenshot({ path: `${dir}/desktop-finance.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page
    .getByLabel("Workspace view", { exact: true })
    .selectOption("Overview");
  await page.getByRole("tablist", { name: "Overview views" }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/mobile-overview.png`, fullPage: true });
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("button", { name: "Close menu" }).click();
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  assert.equal(overflow, false, "Mobile page must not scroll horizontally");
  await page
    .getByLabel("Workspace view", { exact: true })
    .selectOption("Clients");
  await page.getByRole("tablist", { name: "CRM views" }).waitFor();
  await page.screenshot({ path: `${dir}/mobile-crm.png`, fullPage: true });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel("Center", { exact: true }).selectOption("Marketing");
  await page
    .getByLabel("Workspace view", { exact: true })
    .selectOption("Content Calendar");
  await page.getByRole("tablist", { name: "Marketing views" }).waitFor();
  await page.screenshot({
    path: `${dir}/desktop-marketing.png`,
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    "Desktop, mobile, keyboard, CRM, Finance and Marketing checks passed",
  );
  await writeFile(
    `${dir}/verification.json`,
    JSON.stringify(
      {
        checks: [
          "Overview has two related tabs",
          "Arrow/Home keyboard navigation",
          "Grouped view selector reaches CRM and Finance",
          "No horizontal mobile page overflow",
          "Business workspace permissions preserved",
          "Marketing context navigation",
        ],
        browserErrors: errors,
      },
      null,
      2,
    ),
  );
} finally {
  const video = page.video();
  await context.close();
  if (video) await video.saveAs(`${dir}/workspace-navigation.webm`);
  await browser.close();
}
