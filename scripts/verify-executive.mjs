import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { executiveWorkspace } from "../tests/fixtures/executive-workspace.ts";
import { navigationDashboard } from "../tests/fixtures/navigation-workspace.ts";

const directory = "test-results/executive";
await mkdir(directory, { recursive: true });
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
const workspace = executiveWorkspace(),
  writes = [],
  errors = [];
await context.route("**/api/**", async (route) => {
  const path = new URL(route.request().url()).pathname;
  let result = {};
  if (path === "/api/workspace") result = workspace;
  else if (path === "/api/operations/dashboard") result = navigationDashboard;
  else if (route.request().method() === "POST") {
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (path === "/api/goals") {
      const record = {
        ...body,
        id: body.id ?? "new-goal",
        center: "Executive",
        module: "Business Strategy",
        businessId: workspace.activeBusinessId,
        creatorId: "me",
        version: 1,
        updatedAt: new Date().toISOString(),
        fields: {
          ...body.fields,
          linkedTaskIds: body.fields.linkedTaskIds.join(","),
          linkedInitiativeIds: body.fields.linkedInitiativeIds.join(","),
        },
      };
      workspace.records.push(record);
      result = record;
    } else if (path === "/api/executive-decisions") {
      const record = {
        ...body,
        id: "new-decision",
        center: "Executive",
        module: "Executive Affairs",
        businessId: workspace.activeBusinessId,
        creatorId: "me",
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      workspace.records.push(record);
      result = record;
    }
  }
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(result),
  });
});
const page = await context.newPage();
page.on("pageerror", (error) => errors.push(error.message));
const nav = page.getByRole("navigation", { name: "Main navigation" });
const width = async () => {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  const overflow = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: innerWidth,
    scrollLeft: document.documentElement.scrollLeft,
    bodyWidth: document.body.scrollWidth,
    elements: [...document.querySelectorAll("body *")]
      .filter(
        (element) => element.getBoundingClientRect().right > innerWidth + 1,
      )
      .slice(0, 8)
      .map((element) => ({
        tag: element.tagName,
        class: element.className,
        text: element.textContent?.slice(0, 70),
        right: Math.round(element.getBoundingClientRect().right),
      })),
  }));
  if (overflow.width > overflow.viewport + 1) {
    await page.screenshot({ path: `${directory}/overflow.png` });
    assert.fail(`Executive page overflow: ${JSON.stringify(overflow)}`);
  }
};

try {
  await page.goto(process.env.TEST_BASE_URL ?? "http://127.0.0.1:3102");
  await page
    .getByRole("heading", { name: "Needs your attention", exact: true })
    .waitFor();
  await nav
    .getByRole("button", { name: "Goals & priorities", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Increase retention", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByText("Goals & priorities views & tools", { exact: true })
      .count(),
    0,
  );
  await width();
  await page.screenshot({
    path: `${directory}/goals-desktop.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "New goal", exact: true }).click();
  let dialog = page.getByRole("dialog", {
    name: "New business goal",
    exact: true,
  });
  await dialog
    .getByLabel("Goal", { exact: true })
    .fill("Reduce late deliveries");
  await dialog
    .getByLabel("Measurable target", { exact: true })
    .fill("Reduce late deliveries by 20%");
  await dialog
    .getByLabel("Success measure", { exact: true })
    .fill("Late deliveries as a share of completed deliveries");
  await dialog.getByLabel("Target date", { exact: true }).fill("2027-03-31");
  await dialog
    .getByLabel("Linked assignments", { exact: true })
    .selectOption("My cross-center assignment");
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await page
    .getByRole("button", { name: "Reduce late deliveries", exact: true })
    .waitFor();
  assert.equal(
    writes.find((write) => write.path === "/api/goals").body.fields
      .linkedTaskIds[0],
    "My cross-center assignment",
  );
  await nav.getByRole("button", { name: "Decisions", exact: true }).click();
  await page
    .getByRole("article", {
      name: "Decision: Resolve a delivery delay",
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page
      .getByRole("article", {
        name: "Decision: Approval source brief",
        exact: true,
      })
      .count(),
    0,
  );
  await page.screenshot({
    path: `${directory}/decisions-desktop.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Record decision", exact: true })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Record business decision",
    exact: true,
  });
  await dialog
    .getByLabel("Decision title", { exact: true })
    .fill("Fund retention work");
  await dialog
    .getByLabel("Outcome", { exact: true })
    .fill("Prioritize the customer retention initiative");
  await dialog
    .getByLabel("Decision rationale", { exact: true })
    .fill("Retention is the most important current constraint");
  await dialog
    .getByLabel("Supporting source", { exact: true })
    .selectOption("record:goal");
  await dialog
    .getByRole("button", { name: "Save decision", exact: true })
    .click();
  await page
    .getByLabel("Decision status", { exact: true })
    .selectOption("Recorded");
  await page
    .getByRole("article", {
      name: "Decision: Fund retention work",
      exact: true,
    })
    .waitFor();
  await nav.getByRole("button", { name: "Inbox", exact: true }).click();
  await page
    .getByRole("main")
    .getByRole("button", { name: "Notifications", exact: true })
    .click();
  await page
    .getByText("Escalation requested: Resolve a delivery delay", {
      exact: true,
    })
    .click();
  await page.locator(".focused-decision").waitFor();
  assert.equal(
    await page.locator(".focused-decision").getAttribute("id"),
    "decision-request:escalation",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await width();
  await page.screenshot({
    path: `${directory}/decisions-mobile.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Toggle navigation", exact: true })
    .click();
  await nav
    .getByRole("button", { name: "Goals & priorities", exact: true })
    .click();
  await page.getByRole("button", { name: "New goal", exact: true }).click();
  await width();
  const panelBox = await page.getByRole("dialog").boundingBox();
  assert.ok(
    panelBox && panelBox.x >= -1 && panelBox.x + panelBox.width <= 391,
    "Mobile dialog must be fully on screen",
  );
  await page.screenshot({ path: `${directory}/goal-form-mobile.png` });
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  await writeFile(
    `${directory}/verification.json`,
    JSON.stringify(
      {
        fixtureBased: true,
        writes: writes.map((write) => write.path),
        checks: [
          "consolidated goals",
          "goal creation with source work",
          "decisions deduplication",
          "record outcome",
          "Inbox source navigation",
          "desktop/mobile overflow",
          "dialog Escape",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Executive desktop/mobile checks passed; screenshots saved in test-results/executive/.",
  );
} finally {
  await context.close();
  await browser.close();
}
