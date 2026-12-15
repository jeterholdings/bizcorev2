import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { operationsWorkspace } from "../tests/fixtures/operations-workspace.ts";
import { navigationDashboard } from "../tests/fixtures/navigation-workspace.ts";
const directory = "test-results/operations-center";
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
const data = operationsWorkspace(),
  writes = [],
  errors = [];
let count = 0;
await context.route("**/api/**", async (route) => {
  const path = new URL(route.request().url()).pathname;
  let result = {};
  if (path === "/api/workspace") result = data;
  else if (path === "/api/operations/dashboard") result = navigationDashboard;
  else if (route.request().method() === "POST") {
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (path === "/api/operations-records") {
      const fields = { ...body.fields };
      if (Array.isArray(fields.linkedTaskIds))
        fields.linkedTaskIds = fields.linkedTaskIds.join(",");
      const record = {
        ...body,
        id: body.id ?? `created-record-${++count}`,
        fields,
        center: "Operations",
        businessId: data.activeBusinessId,
        creatorId: "me",
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.records = [
        ...data.records.filter((item) => item.id !== record.id),
        record,
      ];
      result = record;
    } else if (path === "/api/tasks") {
      const source = data.records.find((item) => item.id === body.processId);
      const task = {
        ...data.tasks[0],
        ...body,
        id: body.id ?? `created-work-${++count}`,
        version: 1,
        comments: [],
        ...(source
          ? {
              processRecordId: source.id,
              processRevision: source.fields.revision,
              processContext: {
                instructions: source.description,
                roles: source.fields.roles ?? "",
                documentation: source.fields.documentation ?? "",
              },
              processSteps: source.fields.steps
                .split("\n")
                .map((title, position) => ({
                  id: `created-step-${position}`,
                  title,
                  position,
                  done: false,
                  evidence: "",
                  requiresEvidence: source.fields.evidenceRequired === "Yes",
                })),
            }
          : {}),
      };
      data.tasks = [...data.tasks.filter((item) => item.id !== task.id), task];
      result = task;
    } else if (path === "/api/process-check") {
      const task = data.tasks.find((item) => item.id === body.id),
        step = task.processSteps.find((item) => item.id === body.stepId);
      step.done = body.done;
      step.evidence = body.evidence;
      task.version++;
      result = task;
    } else if (path === "/api/approvals") {
      const request = {
        ...body,
        id: `request-${++count}`,
        requesterId: "me",
        status: "Pending",
        decisionNote: "",
        createdAt: new Date().toISOString(),
      };
      data.approvals.push(request);
      result = request;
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
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  if (dimensions.width > dimensions.viewport + 1) {
    await page.screenshot({ path: `${directory}/overflow.png` });
    assert.fail(`Operations page overflow: ${JSON.stringify(dimensions)}`);
  }
};
try {
  await page.goto(process.env.TEST_BASE_URL ?? "http://127.0.0.1:3103");
  await page
    .getByRole("heading", { name: "Your day, in focus.", exact: true })
    .waitFor();
  for (const name of ["Work & delivery", "Processes", "Issues & risks"])
    assert.equal(
      await nav.getByRole("button", { name, exact: true }).count(),
      1,
    );
  assert.equal(
    await nav
      .getByRole("button", { name: "Projects & Initiatives", exact: true })
      .count(),
    0,
  );
  await nav
    .getByRole("button", { name: "Work & delivery", exact: true })
    .click();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page
    .getByRole("heading", { name: "Launch the new service", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "New project", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog
    .getByLabel("Project title", { exact: true })
    .fill("Improve delivery");
  await dialog
    .getByLabel("Intended outcome", { exact: true })
    .fill("Deliver a reliable result");
  await dialog.getByLabel("Target date", { exact: true }).fill("2027-03-31");
  await dialog
    .getByRole("button", { name: "Add milestone", exact: true })
    .click();
  await dialog.getByLabel("Milestone 1 title", { exact: true }).fill("Plan");
  await dialog
    .getByRole("button", { name: "Add milestone", exact: true })
    .click();
  await dialog.getByLabel("Milestone 2 title", { exact: true }).fill("Launch");
  await dialog
    .getByLabel("Milestone 2 prerequisite", { exact: true })
    .selectOption({ label: "Plan" });
  assert.equal(
    await dialog
      .getByLabel("Milestone 2 completed", { exact: true })
      .isDisabled(),
    true,
  );
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Improve delivery", exact: true })
    .waitFor();
  await width();
  await page.screenshot({
    path: `${directory}/projects-desktop.png`,
    fullPage: true,
  });
  await nav.getByRole("button", { name: "Processes", exact: true }).click();
  await page.getByRole("button", { name: "New process", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "New process", exact: true });
  await dialog
    .getByLabel("Process title", { exact: true })
    .fill("Verify the outcome");
  await dialog
    .getByLabel("Instructions and context", { exact: true })
    .fill("Check the completed work carefully.");
  await dialog
    .getByLabel("Procedure steps", { exact: true })
    .fill("Confirm the request\nCheck the result");
  await dialog
    .getByLabel("Require completion evidence", { exact: true })
    .selectOption("Yes");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  const procedure = page.locator("article").filter({
    has: page.getByRole("heading", {
      name: "Verify the outcome",
      exact: true,
    }),
  });
  await procedure
    .getByRole("button", { name: "Start work from process", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Create assignment", exact: true });
  await dialog.getByLabel("Center", { exact: true }).selectOption("Technology");
  await dialog
    .getByLabel("Accountable person", { exact: true })
    .selectOption("tech");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page.screenshot({
    path: `${directory}/processes-desktop.png`,
    fullPage: true,
  });
  await nav
    .getByRole("button", { name: "Work & delivery", exact: true })
    .click();
  await page
    .getByRole("row", { name: "Open Verify the outcome", exact: true })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Assignment details",
    exact: true,
  });
  assert.equal(
    await dialog
      .getByRole("button", { name: "Complete step 2", exact: true })
      .isDisabled(),
    true,
  );
  await dialog
    .getByLabel("Required evidence for Confirm the request", { exact: true })
    .fill("Request verified");
  await dialog
    .getByRole("button", { name: "Complete step 1", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Complete step 2", exact: true })
    .waitFor();
  await dialog
    .getByLabel("Required evidence for Check the result", { exact: true })
    .fill("Result checked");
  await dialog
    .getByRole("button", { name: "Complete step 2", exact: true })
    .click();
  await dialog.getByText("Evidence: Result checked", { exact: true }).waitFor();
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await nav
    .getByRole("button", { name: "Issues & risks", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New issue or risk", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "New issue or risk", exact: true });
  await dialog
    .getByLabel("Issue or risk title", { exact: true })
    .fill("Customer deadline risk");
  await dialog
    .getByLabel("Issue or risk type", { exact: true })
    .selectOption("Risk");
  await dialog
    .getByLabel("Response or mitigation", { exact: true })
    .fill("Review capacity and arrange backup");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  const risk = page.locator("article").filter({
    has: page.getByRole("heading", {
      name: "Customer deadline risk",
      exact: true,
    }),
  });
  await risk
    .getByRole("button", { name: "Request executive decision", exact: true })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Request executive decision",
    exact: true,
  });
  assert.equal(
    await dialog.getByLabel("Request type", { exact: true }).inputValue(),
    "Escalation",
  );
  await dialog
    .getByRole("button", { name: "Submit request", exact: true })
    .click();
  await risk
    .getByRole("button", {
      name: "View pending executive decision",
      exact: true,
    })
    .waitFor();
  await page.screenshot({
    path: `${directory}/issues-desktop.png`,
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await width();
  await page.screenshot({
    path: `${directory}/issues-mobile.png`,
    fullPage: true,
  });
  await risk.getByRole("button", { name: "Open item", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Issue or risk", exact: true });
  await width();
  const box = await dialog.boundingBox();
  assert.ok(box && box.x >= -1 && box.x + box.width <= 391);
  await page.screenshot({ path: `${directory}/issue-form-mobile.png` });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  assert.ok(
    writes.some((write) => write.path === "/api/tasks" && write.body.processId),
  );
  assert.ok(
    writes.some(
      (write) =>
        write.path === "/api/approvals" && write.body.kind === "Escalation",
    ),
  );
  await writeFile(
    `${directory}/verification.json`,
    JSON.stringify(
      {
        fixtureBased: true,
        writes: writes.map((write) => write.path),
        checks: [
          "role navigation",
          "project milestones and dependencies",
          "process creation and launch",
          "ordered evidence checklist",
          "source-linked escalation",
          "desktop/mobile layout",
          "dialog Escape",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Operations desktop/mobile checks passed; screenshots saved in test-results/operations-center/.",
  );
} finally {
  await context.close();
  await browser.close();
}
