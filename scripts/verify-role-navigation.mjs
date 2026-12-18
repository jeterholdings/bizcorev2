import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  navigationWorkspace,
  navigationDashboard,
} from "../tests/fixtures/navigation-workspace.ts";

// Deterministic presentation checks; API authorization remains covered by business/API suites.
const directory = "test-results/role-navigation";
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
let workspace = navigationWorkspace();
await context.route("**/api/**", async (route) => {
  const path = new URL(route.request().url()).pathname;
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(
      path === "/api/workspace"
        ? workspace
        : path === "/api/operations/dashboard"
          ? navigationDashboard
          : {},
    ),
  });
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const nav = page.getByRole("navigation", { name: "Main navigation" });
const url = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100";
const checkWidth = async () =>
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
    "Page must not overflow horizontally",
  );
try {
  await page.goto(url);
  await page.getByRole("heading", { name: "Your day, in focus." }).waitFor();
  assert.equal(
    await nav.getByRole("button", { name: "Hiring", exact: true }).count(),
    1,
  );
  assert.equal(
    await nav.getByRole("button", { name: "Finance", exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByLabel("Workspace view", { exact: true }).count(),
    0,
  );
  assert.equal(await page.getByLabel("Center", { exact: true }).count(), 0);
  await page.screenshot({
    path: `${directory}/hr-home-desktop.png`,
    fullPage: true,
  });
  await nav.getByRole("button", { name: "Availability", exact: true }).click();
  await page
    .getByRole("heading", { name: "Availability", exact: true })
    .waitFor();
  assert.equal(await page.locator(".workspace-tabs").count(), 0);
  await nav.getByRole("button", { name: "My work", exact: true }).click();
  await page
    .getByRole("row", { name: "Open My cross-center assignment", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("row", {
        name: "Open Another person's assignment",
        exact: true,
      })
      .count(),
    0,
  );
  await nav.getByRole("button", { name: "Calendar", exact: true }).click();
  await page.getByLabel("Month", { exact: true }).fill("2026-12");
  await page
    .getByRole("button", { name: "My cross-center assignment", exact: true })
    .waitFor();
  await page.getByLabel("Calendar center", { exact: true }).selectOption("HR");
  assert.equal(
    await page
      .getByRole("button", { name: "My cross-center assignment", exact: true })
      .count(),
    0,
  );
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await checkWidth();
  await page
    .getByRole("button", { name: "Toggle navigation", exact: true })
    .click();
  await page.screenshot({
    path: `${directory}/hr-sidebar-mobile.png`,
    fullPage: true,
  });
  await nav.getByRole("button", { name: "Availability", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "Toggle navigation", exact: true })
      .getAttribute("aria-expanded"),
    "false",
  );
  await checkWidth();
  await page.screenshot({
    path: `${directory}/hr-availability-mobile.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Toggle navigation", exact: true })
    .click();
  await page.getByRole("button", { name: "Close menu", exact: true }).click();
  await page
    .getByRole("button", { name: "Toggle navigation", exact: true })
    .click();
  await nav.getByRole("button", { name: "My work", exact: true }).focus();
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .getByRole("button", { name: "Toggle navigation", exact: true })
      .getAttribute("aria-expanded"),
    "false",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  workspace = navigationWorkspace("EXECUTIVE", "Executive");
  await page.reload();
  await page
    .getByRole("heading", { name: "Business health", exact: true })
    .waitFor();
  assert.equal(
    await nav.getByRole("button", { name: "Dashboard", exact: true }).count(),
    0,
  );
  await page.screenshot({
    path: `${directory}/executive-home-desktop.png`,
    fullPage: true,
  });
  await nav.getByRole("button", { name: "Finance", exact: true }).click();
  await page
    .getByRole("heading", { name: "Finance overview", exact: true })
    .waitFor();
  await page
    .getByText("Inspect Finance records & tools", { exact: true })
    .click();
  await page
    .getByRole("button", { name: "Finance Register", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Income & expenses", exact: true })
    .waitFor();
  assert.equal(
    await nav
      .getByRole("button", { name: "Finance Register", exact: true })
      .count(),
    0,
  );
  workspace = navigationWorkspace("HR_MANAGER", "HR", ["Marketing"]);
  await page.reload();
  await page.getByRole("heading", { name: "Your day, in focus." }).waitFor();
  await nav
    .locator("summary")
    .filter({ hasText: /^Marketing$/ })
    .click();
  await nav
    .getByRole("button", { name: "Growth activities", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Growth activities", exact: true })
    .waitFor();
  assert.equal(
    await nav
      .getByRole("button", { name: "Growth activities", exact: true })
      .getAttribute("aria-current"),
    "page",
  );
  await page.screenshot({
    path: `${directory}/multi-center-desktop.png`,
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  await writeFile(
    `${directory}/verification.json`,
    JSON.stringify(
      {
        source: "mocked business-scoped API fixtures",
        checks: [
          "HR-only navigation",
          "executive summaries and drill-down",
          "multi-center grouping",
          "My work ownership across centers",
          "calendar filters",
          "mobile close and Escape",
          "desktop/mobile overflow",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Role navigation checks passed on desktop and mobile; screenshots saved in test-results/role-navigation/.",
  );
} finally {
  await context.close();
  await browser.close();
}
