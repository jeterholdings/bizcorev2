import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const dir = "test-results/atd-pagination";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_EXECUTABLE ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  }),
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  page = await context.newPage();
const stamp = new Date().toISOString(),
  rows = (prefix) =>
    Array.from({ length: 57 }, (_, i) => ({
      id: `${prefix}-${i}`,
      name: `${prefix} ${i + 1}`,
      status: "Active",
      createdAt: stamp,
      updatedAt: stamp,
    }));
try {
  await page.route("**/api/atd/status", async (route) => {
    const businessId = route.request().headers()["x-bizcore-business"];
    await route.fulfill({
      json: {
        businessId,
        businessName: "Synthetic pagination preview",
        configuration: {
          allowed: true,
          origin: "https://www.americastaxdr.com",
        },
        connection: {
          state: "Connected",
          lastCheckedAt: stamp,
          lastSyncedAt: stamp,
        },
        data: {
          version: 1,
          totals: {
            clients: 1000,
            onboarding: 1000,
            onboardingComplete: 0,
            applications: 1000,
          },
          clientMetrics: { registeredClients: 1000, inProgress: 1000 },
          clients: rows("Client"),
          onboarding: rows("Doctor"),
          applications: rows("Applicant"),
          returnActivity: [
            {
              id: "client",
              name: "Multi-year client",
              status: "SUBMITTED",
              updatedAt: stamp,
              returns: Array.from({ length: 57 }, (_, i) => ({
                id: `return-${i}`,
                taxYear: 2000 + i,
                status: "IN_PREP",
                updatedAt: stamp,
              })),
            },
          ],
        },
      },
    });
  });
  await page.goto(process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100");
  await page.getByLabel("Work email").fill("executive@bizcore.local");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.SEED_PASSWORD ?? "BizCore-Test-2026!");
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await page
    .getByRole("button", { name: "ATD Operations", exact: true })
    .click();
  for (const tab of [
    "Clients",
    "Onboarding",
    "Applications",
    "Return activity",
  ]) {
    const console = page.getByRole("region", {
      name: "ATD operations connection",
    });
    await console.getByRole("button", { name: tab, exact: true }).click();
    const nav = page.getByRole("navigation", { name: `${tab} pagination` });
    await nav.getByText("Page 1 of 3", { exact: true }).waitFor();
    assert.equal(await console.getByRole("row").count(), 26);
    await nav.getByRole("button", { name: "Next", exact: true }).click();
    await nav.getByText("Page 2 of 3", { exact: true }).waitFor();
    await page.screenshot({
      path: `${dir}/${tab.replaceAll(" ", "-").toLowerCase()}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/mobile.png`, fullPage: true });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  console.log(
    "All four ATD tabs paginate correctly; mobile page has no horizontal overflow. Synthetic snapshot used.",
  );
} finally {
  await context.close();
  await browser.close();
}
