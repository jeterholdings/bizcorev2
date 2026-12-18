import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100",
  dir = "test-results/sidebar-audit";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const checked = [];
try {
  for (const role of [
    "executive",
    "operations",
    "technology",
    "marketing",
    "hr",
    "member",
    "finance",
  ]) {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      }),
      page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      const login = await context.request.post(`${base}/api/login`, {
        headers: { Origin: base },
        data: {
          email: `${role}@bizcore.local`,
          password: process.env.SEED_PASSWORD,
        },
      });
      assert.equal(login.status(), 200);
      await page.goto(base);
      await page.getByLabel("Center", { exact: true }).waitFor();
      const centers = await page
        .getByLabel("Center", { exact: true })
        .locator("option")
        .evaluateAll((options) => options.map((o) => o.value));
      for (const center of centers) {
        await page.getByLabel("Center", { exact: true }).selectOption(center);
        const nav = page.getByRole("navigation", { name: "Main navigation" });
        await page.getByLabel("Workspace view", { exact: true }).waitFor();
        const destinations = await page
          .getByLabel("Workspace view", { exact: true })
          .locator("option")
          .evaluateAll((options) => options.map((o) => o.value));
        const links = await nav
          .locator("button[data-workspace-view]")
          .evaluateAll((buttons) =>
            buttons.map((b) => b.dataset.workspaceView),
          );
        for (const destination of destinations)
          assert.ok(
            links.includes(destination),
            `${role}/${center}: ${destination} has no sidebar home`,
          );
        if (role !== "executive" || center !== "Executive")
          assert.ok(!links.includes("Integration Controls"));
        checked.push({ role, center, destinations: destinations.length });
      }
      if (role === "executive") {
        await page
          .getByLabel("Center", { exact: true })
          .selectOption("Executive");
        const nav = page.getByRole("navigation", { name: "Main navigation" });
        const crm = nav.getByRole("region", { name: "Tax practice CRM" });
        await crm
          .getByRole("button", { name: "Integration Controls", exact: true })
          .click();
        await page
          .getByRole("heading", { name: "Rollout switches", exact: true })
          .waitFor();
        await page.screenshot({
          path: `${dir}/crm-integration-controls.png`,
          fullPage: true,
        });
        const finance = nav
          .locator("details")
          .filter({ has: page.locator("summary", { hasText: "Finance" }) });
        await finance.locator("summary").click();
        await finance
          .getByRole("button", { name: "Tax Finance", exact: true })
          .click();
        await page
          .getByRole("heading", {
            name: "Tax finance operations",
            exact: false,
          })
          .waitFor();
        await page.screenshot({
          path: `${dir}/finance-group.png`,
          fullPage: true,
        });
        await page
          .getByLabel("Business workspace")
          .selectOption({ label: "JETER Technologies" });
        await nav.getByRole("button", { name: "CRM", exact: true }).waitFor();
        assert.equal(
          await nav.locator('[data-workspace-view="Tax Clients"]').count(),
          0,
        );
        assert.equal(
          await nav.locator('[data-workspace-view="Tax Finance"]').count(),
          0,
        );
        assert.equal(
          await nav.locator('[data-workspace-view="ATD Operations"]').count(),
          0,
        );
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        await page.getByRole("button", { name: "Toggle navigation" }).click();
        await nav
          .getByRole("button", { name: "Integration Controls", exact: true })
          .click();
        await page
          .getByRole("heading", { name: "Rollout switches", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "Toggle navigation" })
            .getAttribute("aria-expanded"),
          "false",
        );
        await page.screenshot({
          path: `${dir}/mobile-integration-controls.png`,
          fullPage: true,
        });
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log(
    `Sidebar coverage passed for ${checked.length} role/center combinations; owner CRM link, general-business exclusions and mobile navigation passed.`,
  );
  await writeFile(
    `${dir}/verification.json`,
    JSON.stringify({ checked, browserErrors: [] }, null, 2),
  );
} finally {
  await browser.close();
}
