import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  navigationWorkspace,
  navigationDashboard,
} from "../tests/fixtures/navigation-workspace.ts";
const directory = "test-results/refined-centers";
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
let currentPage;
const errors = [],
  writes = [];
try {
  for (const [role, center, links] of [
    [
      "MARKETING_LEAD",
      "Marketing",
      ["Audience & offer", "Growth activities", "Results"],
    ],
    ["HR_MANAGER", "HR", ["People", "Hiring", "Availability", "Compensation"]],
    [
      "TECHNOLOGY_LEAD",
      "Technology",
      ["Tools & systems", "Access & security", "Support & maintenance"],
    ],
    [
      "FINANCE_MANAGER",
      "Finance",
      [
        "Income & expenses",
        "Receivables & payables",
        "Cash & budgets",
        "Reports",
      ],
    ],
    ["EXECUTIVE", "Executive", []],
  ]) {
    const data = navigationWorkspace(role, center);
    data.businesses[0].workspaceVersion = 1;
    if (center === "Marketing")
      data.contacts.push({
        id: "followup",
        businessId: "business",
        name: "Follow-up prospect",
        email: "prospect@example.test",
        phone: "",
        stage: "Lead",
        marketingOptIn: false,
        taxcoreAudience: false,
        source: "Event",
        ownerId: "me",
        followUpAt: "2027-01-15T12:00:00Z",
        notes: "Original contact",
        version: 1,
        archived: false,
        communications: [],
      });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      let result = {};
      if (path === "/api/workspace") result = data;
      else if (path === "/api/operations/dashboard")
        result = navigationDashboard;
      else if (route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        writes.push({ role, path, body });
        if (path === "/api/records") {
          result = {
            ...body,
            id: `record-${writes.length}`,
            creatorId: "me",
            version: 1,
            archived: false,
            updatedAt: new Date().toISOString(),
          };
          data.records.push(result);
        }
        if (path === "/api/workspace-policy") {
          data.businesses[0].workspaceConfig = body.config;
          data.businesses[0].workspaceVersion++;
          result = data.businesses[0];
        }
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(result),
      });
    });
    const page = await context.newPage();
    currentPage = page;
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.TEST_BASE_URL ?? "http://127.0.0.1:3103");
    await page
      .getByRole("heading", {
        name:
          role === "EXECUTIVE" ? "Needs your attention" : "Your day, in focus.",
        exact: true,
      })
      .waitFor();
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const link of links) {
      await nav.getByRole("button", { name: link, exact: true }).click();
      await page
        .getByRole("heading", { name: link, exact: true })
        .first()
        .waitFor();
      await page.screenshot({
        path: `${directory}/${center}-${link.replaceAll(/[^a-z]+/gi, "-")}.png`,
      });
    }
    if (center === "Marketing") {
      await nav.getByRole("button", { name: "My work", exact: true }).click();
      await page
        .getByRole("button", { name: /Follow up: Follow-up prospect/ })
        .click();
      await page
        .getByRole("dialog", { name: "Follow-up prospect", exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await nav.getByRole("button", { name: "Calendar", exact: true }).click();
      await page.getByLabel("Month", { exact: true }).fill("2027-01");
      await page
        .getByLabel("Calendar layer", { exact: true })
        .selectOption("Customer follow-ups");
      await page
        .getByRole("button", {
          name: "Follow up: Follow-up prospect",
          exact: true,
        })
        .click();
      await page
        .getByRole("dialog", { name: "Follow-up prospect", exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
    }
    if (center === "HR") {
      await nav.getByRole("button", { name: "People", exact: true }).click();
      await page
        .getByRole("button", { name: "New person", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("Title", { exact: true })
        .fill("Contractor without a login");
      await dialog
        .getByLabel("Relationship", { exact: true })
        .selectOption("Contractor");
      await dialog
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      if (await dialog.count()) {
        const invalid = await dialog.locator(":invalid").evaluateAll((nodes) =>
          nodes.map((n) => ({
            name: n.name,
            type: n.type,
            message: n.validationMessage,
          })),
        );
        if (invalid.length) throw new Error(JSON.stringify(invalid));
      }
      await dialog.waitFor({ state: "hidden" });
      assert.ok(
        writes.some(
          (w) =>
            w.body.module === "People Directory" &&
            w.body.fields.relationship === "Contractor",
        ),
      );
    }
    if (role === "EXECUTIVE") {
      await page.getByText("Profile & settings", { exact: true }).click();
      await page
        .getByRole("button", { name: "Account settings", exact: true })
        .click();
      await page
        .getByRole("heading", {
          name: "Workspace capabilities & permissions",
          exact: true,
        })
        .waitFor();
      await page.getByLabel("Team size", { exact: true }).selectOption("Solo");
      await page
        .getByRole("button", {
          name: "Save workspace configuration",
          exact: true,
        })
        .click();
      await page.waitForFunction(
        () => !document.querySelector("button:disabled"),
      );
      assert.ok(writes.some((w) => w.path === "/api/workspace-policy"));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      viewport: innerWidth,
    }));
    if(width.page>width.viewport+1) console.log(await page.evaluate(()=>[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&e.getBoundingClientRect().width>0).slice(0,18).map(e=>({tag:e.tagName,cls:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right}))));
    assert.ok(
      width.page <= width.viewport + 1,
      `${center} overflow ${JSON.stringify(width)}`,
    );
    await page.screenshot({
      path: `${directory}/${center}-mobile.png`,
      fullPage: true,
    });
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    `${directory}/verification.json`,
    JSON.stringify({ roles: 5, writes, errors }, null, 2),
  );
  console.log("Refined center desktop/mobile checks passed.");
} catch (error) {
  if (currentPage && !currentPage.isClosed()) {
    await currentPage.screenshot({
      path: `${directory}/failure.png`,
      fullPage: true,
    });
    console.log((await currentPage.locator("body").innerText()).slice(-3000));
  }
  throw error;
} finally {
  await browser.close();
}
