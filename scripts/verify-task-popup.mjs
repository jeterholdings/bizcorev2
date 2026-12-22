import "dotenv/config";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { db } from "../lib/db.ts";
import { mutate } from "../lib/service.ts";
import { withBusiness } from "../lib/business-context.ts";
import { hashPassword } from "../lib/password.ts";

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3100";
const prefix = `popup-browser-${Date.now()}`;
const folder = "test-results/task-popup";
const users = [];
let business = "",
  browser,
  context,
  page;
const errors = [];
const checks = [];
await mkdir(folder, { recursive: true });
try {
  const password = "Task-Popup-Local-Verification-2026!";
  for (const [name, role, center] of [
    ["Morgan James", "EXECUTIVE", "Executive"],
    ["Alex Rivera", "TEAM_MEMBER", "Technology"],
    ["Jamie Chen", "TEAM_MEMBER", "Marketing"],
  ]) {
    users.push(
      await db.user.create({
        data: {
          name,
          email: `${prefix}-${users.length}@example.test`,
          passwordHash: hashPassword(password),
          role,
          center,
        },
      }),
    );
  }
  const [owner, teammate, reviewer] = users;
  business = (
    await db.business.create({
      data: {
        name: "Product Studio",
        industry: "General business",
        ownerId: owner.id,
      },
    })
  ).id;
  await db.businessMembership.create({
    data: {
      businessId: business,
      userId: teammate.id,
      role: teammate.role,
      center: teammate.center,
    },
  });
  await db.businessMembership.create({
    data: {
      businessId: business,
      userId: reviewer.id,
      role: reviewer.role,
      center: reviewer.center,
    },
  });
  const call = (user, action, body) =>
    withBusiness(user, business, (actor) => mutate(actor, action, body));
  const task = await call(owner, "tasks", {
    title: "Launch the customer portal",
    description:
      "## Ready for launch\nGive customers one place to track their work.\n\n- Confirm onboarding and account access\n- Review the support handoff\n- Publish the launch notes\n\n**Success:** customers can find their next step without asking for help.",
    center: "Technology",
    businessId: business,
    assigneeId: teammate.id,
    status: "In progress",
    priority: "High",
    estimatedHours: 8,
    dueDate: "2027-01-12",
    tags: ["Customer experience", "Launch"],
    checklist: [
      { id: "copy", title: "Review onboarding copy", done: true, dueDate: "" },
      {
        id: "access",
        title: "Verify role-based access",
        done: false,
        dueDate: "",
      },
    ],
  });
  await call(owner, "tasks", {
    title: "Finish the welcome flow",
    center: "Technology",
    businessId: business,
    assigneeId: teammate.id,
    parentTaskId: task.id,
    priority: "Normal",
    status: "In progress",
    dueDate: "2027-01-09",
  });
  await call(owner, "tasks", {
    title: "Prepare the release checklist",
    center: "Technology",
    businessId: business,
    assigneeId: teammate.id,
    parentTaskId: task.id,
    priority: "Normal",
    status: "To do",
    dueDate: "2027-01-10",
  });
  const comment = await call(teammate, "comments", {
    taskId: task.id,
    body: "The welcome flow is ready for review. Could you check the **first-time experience** before we send the announcement?",
    mentionIds: [owner.id],
    assigneeId: owner.id,
  });
  await call(owner, "comments", {
    taskId: task.id,
    body: "Looks good. Let's keep the support link visible on the home screen.",
    parentId: comment.id,
  });
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_EXECUTABLE ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  const login = await context.request.post(`${base}/api/login`, {
    data: { email: owner.email, password },
  });
  assert.equal(login.status(), 200, await login.text());
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/?business=${business}&task=${task.id}`);
  const popup = page.getByRole("dialog", { name: "Task details", exact: true });
  await popup.waitFor();
  await popup.getByRole("heading", { name: task.title, exact: true }).waitFor();
  assert.equal(
    await popup.getByRole("complementary", { name: "Task comments" }).count(),
    1,
  );
  checks.push(
    "Task deep link loads with split discussion and authorized business",
  );
  await page.screenshot({ path: `${folder}/desktop.png` });
  assert.equal(await popup.getByRole("tabpanel").count(), 1);
  await popup.getByRole("tab", { name: "Milestones 0", exact: true }).click();
  assert.equal(
    await popup
      .getByRole("tab", { name: "Milestones 0", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  assert.equal(
    await popup
      .getByRole("textbox", { name: "New subtask", exact: true })
      .count(),
    0,
  );
  await popup
    .getByRole("tab", { name: "Delivery link 0", exact: true })
    .click();
  await popup
    .getByRole("button", { name: "Edit Delivery link", exact: true })
    .waitFor();
  assert.equal(
    await popup
      .getByRole("button", { name: "Edit Dependencies", exact: true })
      .count(),
    0,
  );
  await popup.getByRole("tab", { name: "Checklist 2", exact: true }).click();
  await page.screenshot({ path: `${folder}/section-tabs.png` });
  checks.push(
    "Section tabs show a single panel with accurate populated/zero counts; delivery link replaces dependencies",
  );

  await popup.getByRole("button", { name: "Edit Title", exact: true }).click();
  await popup
    .getByLabel("Title", { exact: true })
    .fill("Launch the customer portal · ready for review");
  await popup.getByLabel("Title", { exact: true }).press("Enter");
  await popup
    .getByRole("heading", {
      name: "Launch the customer portal · ready for review",
      exact: true,
    })
    .waitFor();
  await popup
    .getByRole("button", { name: "Edit Description", exact: true })
    .click();
  await popup
    .getByLabel("Description", { exact: true })
    .fill("An independent description draft");
  await popup
    .getByRole("button", { name: "Edit Priority", exact: true })
    .click();
  await popup.getByLabel("Priority", { exact: true }).selectOption("Critical");
  await popup
    .getByLabel("Priority", { exact: true })
    .locator("..")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await popup
    .getByRole("button", { name: "Edit Priority", exact: true })
    .waitFor();
  assert.equal(
    await popup.getByLabel("Description", { exact: true }).inputValue(),
    "An independent description draft",
  );
  await popup.getByLabel("Description", { exact: true }).press("Escape");
  checks.push(
    "Inline title and priority persist without losing independent description draft",
  );
  await popup.getByRole("button", { name: "Follow task", exact: true }).click();
  await popup
    .getByRole("button", { name: "Unfollow task", exact: true })
    .waitFor();
  await popup
    .getByRole("button", { name: "Add to favorites", exact: true })
    .click();
  await popup
    .getByRole("button", { name: "Remove from favorites", exact: true })
    .waitFor();
  await popup
    .getByLabel("Comment", { exact: true })
    .fill("Launch review is underway.");
  await popup
    .getByRole("button", { name: "Add emoji to Comment", exact: true })
    .click();
  await popup.getByRole("button", { name: "Launch 🚀", exact: true }).click();
  assert.equal(
    await popup.getByLabel("Comment", { exact: true }).inputValue(),
    "Launch review is underway.🚀",
  );
  await popup.getByRole("button", { name: "Send", exact: true }).click();
  await popup
    .getByText("Launch review is underway.🚀", { exact: true })
    .waitFor();
  await popup.getByRole("button", { name: "Resolve", exact: true }).click();
  await popup.getByRole("button", { name: "Reopen", exact: true }).waitFor();
  checks.push(
    "Comments, assigned comment resolution, follow and favorite persist",
  );
  await popup.getByRole("tab", { name: "Attachments 0", exact: true }).click();
  await popup
    .getByLabel("Upload task attachment", { exact: true })
    .setInputFiles({
      name: "launch-notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Launch handoff notes"),
    });
  await popup
    .getByRole("link", { name: "Download launch-notes.txt", exact: true })
    .waitFor();
  const downloadUrl = await popup
    .getByRole("link", { name: "Download launch-notes.txt", exact: true })
    .getAttribute("href");
  const file = await context.request.get(`${base}${downloadUrl}`);
  assert.equal(file.status(), 200);
  assert.equal(await file.text(), "Launch handoff notes");
  checks.push("Attachment uploads and authorized downloads work");
  await page.reload();
  await popup
    .getByRole("button", { name: "Unfollow task", exact: true })
    .waitFor();
  await popup
    .getByRole("button", { name: "Remove from favorites", exact: true })
    .waitFor();
  await popup.getByRole("tab", { name: "Attachments 1", exact: true }).click();
  await popup
    .getByRole("link", { name: "Download launch-notes.txt", exact: true })
    .waitFor();
  const bounds = await popup.boundingBox();
  assert.ok(bounds.width > 1100 && bounds.width <= 1200);
  await popup.getByRole("button", { name: "Task layout", exact: true }).click();
  await popup
    .getByRole("menuitemradio", { name: "Docked sidebar", exact: true })
    .click();
  assert.equal(await popup.getAttribute("aria-modal"), null);
  await page.screenshot({ path: `${folder}/sidebar.png` });
  await popup.getByRole("button", { name: "Task layout", exact: true }).click();
  await popup
    .getByRole("menuitemradio", { name: "Modal", exact: true })
    .click();
  checks.push("Layout switching works and persisted data survives reload");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${folder}/mobile-details.png` });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  assert.equal(
    await popup.evaluate((el) => el.scrollWidth > el.clientWidth + 1),
    false,
  );
  await popup
    .getByRole("navigation", { name: "Task panels" })
    .getByRole("button", { name: /^Comments/ })
    .click();
  await popup
    .getByLabel("Comment", { exact: true })
    .fill("Mobile draft retained");
  await page.screenshot({ path: `${folder}/mobile-discussion.png` });
  await popup.getByRole("button", { name: "Close task", exact: true }).click();
  await popup
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  assert.equal(
    await popup.getByLabel("Comment", { exact: true }).inputValue(),
    "Mobile draft retained",
  );
  await popup.getByRole("button", { name: "Close task", exact: true }).click();
  await popup
    .getByRole("button", { name: "Discard drafts and close", exact: true })
    .click();
  await popup.waitFor({ state: "detached" });
  checks.push("Mobile tabs, overflow and dirty-close protection work");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  const create = page.getByRole("dialog", { name: "Create task", exact: true });
  await create
    .getByLabel("Task title", { exact: true })
    .fill("Plan the next portal release");
  await create
    .getByLabel("Description", { exact: true })
    .fill("**Next release**\nConfirm the onboarding follow-up.");
  await create.getByLabel("Center", { exact: true }).selectOption("Technology");
  await create
    .getByLabel("Assigned to", { exact: true })
    .selectOption(teammate.id);
  await create.getByLabel("Priority", { exact: true }).selectOption("High");
  await create.getByLabel("Tags", { exact: true }).fill("Release planning");
  await page.screenshot({ path: `${folder}/create-desktop.png` });
  let rejectCreation = true;
  await context.route("**/api/tasks", async (route) => {
    if (
      rejectCreation &&
      route.request().method() === "POST" &&
      route.request().postDataJSON().title === "Plan the next portal release"
    ) {
      rejectCreation = false;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary create failure" }),
      });
    } else await route.continue();
  });
  await create
    .getByRole("button", { name: "Create task", exact: true })
    .click();
  await create.getByText("Temporary create failure", { exact: true }).waitFor();
  assert.equal(
    await create.getByLabel("Task title", { exact: true }).inputValue(),
    "Plan the next portal release",
  );
  assert.match(
    await create.getByLabel("Description", { exact: true }).inputValue(),
    /Next release/,
  );
  await create
    .getByRole("button", { name: "Create task", exact: true })
    .click();
  await create.waitFor({ state: "detached" });
  const created = await db.task.findFirstOrThrow({
    where: { businessId: business, title: "Plan the next portal release" },
  });
  assert.equal(created.priority, "High");
  assert.equal(created.assigneeId, teammate.id);
  assert.deepEqual(created.tags, ["Release planning"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await create
    .getByLabel("Task title", { exact: true })
    .fill("A mobile task draft");
  await page.screenshot({ path: `${folder}/create-mobile.png` });
  await create
    .getByRole("button", { name: "Add emoji to Description", exact: true })
    .click();
  const emojiBounds = await create
    .getByRole("group", { name: "Emojis for Description", exact: true })
    .boundingBox();
  const createBounds = await create.boundingBox();
  assert.ok(
    emojiBounds.y >= createBounds.y &&
      emojiBounds.y + emojiBounds.height <=
        createBounds.y + createBounds.height,
  );
  await page.screenshot({ path: `${folder}/create-mobile-emoji.png` });
  await create.getByRole("button", { name: "Launch 🚀", exact: true }).click();
  assert.equal(
    await create.getByLabel("Description", { exact: true }).inputValue(),
    "🚀",
  );

  assert.equal(
    await create.evaluate((el) => el.scrollWidth > el.clientWidth + 1),
    false,
  );
  await create
    .getByRole("button", { name: "Close create task", exact: true })
    .click();
  await create
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  assert.equal(
    await create.getByLabel("Task title", { exact: true }).inputValue(),
    "A mobile task draft",
  );
  await create
    .getByRole("button", { name: "Close create task", exact: true })
    .click();
  await create
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await create.waitFor({ state: "detached" });
  checks.push(
    "Create task uses the matching desktop/mobile shell, retains failed drafts, saves properties, and guards closing",
  );

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${base}/?business=${business}&task=${task.id}`);
  await popup.waitFor();
  await popup.getByRole("button", { name: "Edit Title", exact: true }).click();
  await popup
    .getByLabel("Title", { exact: true })
    .fill("Portal ready for teammate review");
  await popup
    .getByRole("button", { name: "Edit Description", exact: true })
    .click();
  await popup
    .getByLabel("Description", { exact: true })
    .fill("Summary saved together with the title.");
  await popup.getByRole("button", { name: "Save update", exact: true }).click();
  await popup
    .getByRole("heading", {
      name: "Portal ready for teammate review",
      exact: true,
    })
    .waitFor();
  assert.equal(
    (await db.task.findUniqueOrThrow({ where: { id: task.id } })).description,
    "Summary saved together with the title.",
  );
  await popup
    .getByRole("button", { name: "Request review", exact: true })
    .click();
  await popup
    .getByLabel("Review teammate", { exact: true })
    .selectOption(reviewer.id);
  await popup
    .getByLabel("Review instructions", { exact: true })
    .fill("Open the preview, create an account, and check the welcome screen.");
  await popup
    .getByLabel("Review links", { exact: true })
    .fill(
      "https://preview.example.test/portal\nhttps://docs.example.test/review-checks",
    );
  await page.screenshot({ path: `${folder}/review-request.png` });
  const beforeReview = await db.task.findUniqueOrThrow({
    where: { id: task.id },
  });
  await popup
    .getByRole("button", { name: "Send review request", exact: true })
    .click();
  await popup.getByText("Review from Jamie Chen", { exact: true }).waitFor();
  const peerContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  try {
    const peerLogin = await peerContext.request.post(`${base}/api/login`, {
      data: { email: reviewer.email, password },
    });
    assert.equal(peerLogin.status(), 200, await peerLogin.text());
    const peerPage = await peerContext.newPage();
    peerPage.setDefaultTimeout(15000);
    peerPage.on("pageerror", (error) => errors.push(error.message));
    await peerPage.goto(`${base}/?business=${business}`);
    const inbox = peerPage.getByRole("region", { name: "Teammate reviews" });
    await inbox.waitFor();
    await peerPage.screenshot({ path: `${folder}/review-inbox.png` });
    await inbox
      .getByRole("button", { name: /Portal ready for teammate review/ })
      .click();
    const peerPopup = peerPage.getByRole("dialog", {
      name: "Task details",
      exact: true,
    });
    await peerPopup
      .getByRole("tablist", { name: "Task sections" })
      .getByRole("tab", { name: /^Reviews / })
      .click();
    await peerPopup.getByRole("link", { name: "Review link 1" }).waitFor();
    assert.equal(
      await peerPopup
        .getByRole("button", { name: "Edit Title", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(
      await peerPopup
        .getByRole("button", { name: "Submit for CEO review", exact: true })
        .count(),
      0,
    );
    const notes = peerPopup.getByRole("textbox", { name: /Review notes/ });
    await notes.fill(
      "Checked signup and the welcome screen. Everything works; shorten the welcome copy.",
    );
    await peerPopup
      .getByRole("button", { name: "Submit review", exact: true })
      .click();
    await peerPopup.getByText("Reviewed", { exact: true }).waitFor();
    await peerPage.screenshot({ path: `${folder}/review-response.png` });
    await peerPage.setViewportSize({ width: 390, height: 844 });
    await peerPage.screenshot({ path: `${folder}/review-mobile.png` });
    assert.equal(
      await peerPopup.evaluate((el) => el.scrollWidth > el.clientWidth + 1),
      false,
    );
    const afterReview = await db.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    assert.equal(afterReview.status, beforeReview.status);
    assert.equal(afterReview.version, beforeReview.version);
    assert.equal(afterReview.requiresReview, beforeReview.requiresReview);
  } finally {
    await peerContext.close();
  }
  checks.push(
    "Summary Save update is atomic; cross-center teammate review inbox, links, instructions, response, read-only access, and mobile layout work without changing task status",
  );

  assert.deepEqual(errors, []);
  await writeFile(
    `${folder}/verification.json`,
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(JSON.stringify({ checks, errors }, null, 2));
} catch (error) {
  if (page)
    await page.screenshot({ path: `${folder}/failure.png` }).catch(() => {});
  throw error;
} finally {
  await context?.close();
  await browser?.close();
  if (business) {
    await db.notification.deleteMany({ where: { businessId: business } });
    await db.audit.deleteMany({ where: { businessId: business } });
    await db.timeEntry.deleteMany({
      where: { task: { businessId: business } },
    });
    await db.comment.deleteMany({ where: { task: { businessId: business } } });
    await db.task.updateMany({
      where: { businessId: business },
      data: { parentTaskId: null },
    });
    await db.task.deleteMany({ where: { businessId: business } });
    await db.businessMembership.deleteMany({ where: { businessId: business } });
    await db.business.delete({ where: { id: business } });
  }
  await db.session.deleteMany({
    where: { userId: { in: users.map((user) => user.id) } },
  });
  await db.user.deleteMany({
    where: { id: { in: users.map((user) => user.id) } },
  });
  await db.$disconnect();
}
