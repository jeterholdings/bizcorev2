import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createElement } from "react";
import { parseDateEntry } from "../lib/date-format";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const prefix = `Interface ${Date.now()}`;
let createdBusinessId = "";
test("Interface connects executive assignment, employee delivery, and executive acceptance", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
  });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  for (const key of [
    "window",
    "document",
    "HTMLElement",
    "HTMLInputElement",
    "MutationObserver",
    "Event",
    "MouseEvent",
    "FormData",
    "getComputedStyle",
  ])
    Object.defineProperty(globalThis, key, {
      value: (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
    });
  const originalFetch = globalThis.fetch;
  let cookie = "";
  globalThis.fetch = async (input, init) => {
    const response = await originalFetch(
      new URL(
        String(input),
        process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000",
      ),
      { ...init, headers: { ...init?.headers, Cookie: cookie } },
    );
    const c = response.headers.get("set-cookie");
    if (c) cookie = c.split(";")[0];
    return response;
  };
  const { render, screen, waitFor, within, cleanup, fireEvent } =
    await import("@testing-library/react");
  const user = {
    clear: async (el: HTMLElement) => {
      fireEvent.change(el, { target: { value: "" } });
    },
    type: async (el: HTMLElement, value: string) => {
      fireEvent.change(el, { target: { value } });
    },
    click: async (el: HTMLElement) => {
      fireEvent.click(el);
      await new Promise((resolve) => setTimeout(resolve, 10));
    },
    selectOptions: async (el: HTMLElement, value: string) => {
      fireEvent.change(el, { target: { value } });
    },
  };
  const { default: App } = await import("../app/workspace");
  const { openWorkspace } = await import("./fixtures/open-workspace");
  try {
    render(createElement(App));
    async function signIn(role: string) {
      await screen.findByLabelText("Work email");
      await user.clear(screen.getByLabelText("Work email"));
      await user.type(
        screen.getByLabelText("Work email"),
        `${role}@bizcore.local`,
      );
      await user.type(
        screen.getByLabelText("Password"),
        process.env.SEED_PASSWORD!,
      );
      await user.click(
        screen.getByRole("button", { name: /Sign in to workspace/ }),
      );
      await screen.findByRole("heading", {
        name: /Your business, at a glance|Your day, in focus/,
      });
    }
    async function signOut() {
      await user.click(screen.getByRole("button", { name: "Sign out" }));
      await screen.findByLabelText("Work email");
    }
    await signIn("executive");
    const createButton = screen.getByRole("button", { name: /Create task/ });
    await user.click(createButton);
    let dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByLabelText("Task title"),
      `${prefix} release`,
    );
    await user.type(
      within(dialog).getByLabelText("Description"),
      "Ship and verify the release.",
    );
    await user.selectOptions(
      within(dialog).getByLabelText("Center"),
      "Technology",
    );
    const member = await db.user.findUniqueOrThrow({
      where: { email: "member@bizcore.local" },
    });
    await user.selectOptions(
      within(dialog).getByLabelText("Assigned to"),
      member.id,
    );
    const collaborator = await db.user.findUniqueOrThrow({
      where: { email: "marketing@bizcore.local" },
    });
    const extraAssignees = within(dialog).getByLabelText(
      "Additional assignees",
    ) as HTMLSelectElement;
    for (const option of extraAssignees.options)
      option.selected = option.value === collaborator.id;
    fireEvent.change(extraAssignees);
    await user.click(
      within(dialog).getByRole("button", { name: "Create task" }),
    );
    await waitFor(() =>
      assert.ok(
        !screen.queryByRole("dialog"),
        "Dialog should close after saving",
      ),
    );
    const sharedTask = await db.task.findFirstOrThrow({
      where: { title: `${prefix} release` },
    });
    assert.ok(
      sharedTask.assigneeIds.includes(collaborator.id),
      "Additional assignees must reach the API",
    );
    await signOut();
    await signIn("member");
    await user.click(
      await screen.findByRole("row", { name: `Open ${prefix} release` }),
    );
    dialog = screen.getByRole("dialog");
    assert.ok(within(dialog).getByText("Ship and verify the release."));
    assert.ok(
      (
        within(dialog).getByRole("button", {
          name: "Edit Title",
        }) as HTMLButtonElement
      ).disabled,
    );
    await user.click(
      within(dialog).getByRole("tab", { name: /^Delivery link/ }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Edit Delivery link" }),
    );
    await user.type(
      within(dialog).getByLabelText("Delivery link", { exact: true }),
      "https://example.com/release",
    );
    fireEvent.submit(
      within(dialog)
        .getByLabelText("Delivery link", { exact: true })
        .closest("form")!,
    );
    await waitFor(() =>
      assert.ok(
        !within(dialog).queryByLabelText("Delivery link", { exact: true }),
      ),
    );
    await user.selectOptions(
      within(dialog).getByLabelText("Task status"),
      "In review",
    );
    await waitFor(() =>
      assert.equal(
        (within(dialog).getByLabelText("Task status") as HTMLSelectElement)
          .value,
        "In review",
      ),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Close task" }),
    );
    await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
    assert.equal(
      (await db.task.findUniqueOrThrow({ where: { id: sharedTask.id } }))
        .status,
      "In review",
    );
    await signOut();
    await signIn("executive");
    await openWorkspace("Tasks & Workload");
    await user.click(
      await screen.findByRole("row", { name: `Open ${prefix} release` }),
    );
    dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Mark complete" }),
    );
    await waitFor(() =>
      assert.equal(
        (
          within(screen.getByRole("dialog")).getByLabelText(
            "Task status",
          ) as HTMLSelectElement
        ).selectedOptions[0].textContent,
        "Completed",
      ),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Close task",
      }),
    );
    await openWorkspace("Payroll & Compensation");
    await user.click(screen.getByRole("button", { name: /New record/ }));
    dialog = screen.getByRole("dialog");
    assert.ok(within(dialog).getByLabelText("Team member"));
    assert.ok(within(dialog).getByLabelText("Hourly rate (USD)"));
    await user.click(
      within(dialog).getByRole("button", { name: "Close dialog" }),
    );
    await openWorkspace("Leads");
    await user.click(screen.getByRole("button", { name: "Add lead" }));
    dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), `${prefix} contact`);
    await user.type(
      within(dialog).getByLabelText("Email"),
      `interface-${Date.now()}@example.com`,
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save record" }),
    );
    await waitFor(() =>
      assert.ok(
        !screen.queryByRole("dialog"),
        "Contact editor closes after saving",
      ),
    );
    await screen.findByRole("button", { name: `${prefix} contact` });
    const crmSnapshot = await (await fetch("/api/workspace")).json();
    const workflowResponse = await fetch("/api/workflow-templates", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BizCore-Business": crmSnapshot.activeBusinessId,
      },
      body: JSON.stringify({
        businessId: crmSnapshot.activeBusinessId,
        title: `${prefix} service workflow`,
        steps: [{ title: "Review client submission", requiresEvidence: false }],
      }),
    });
    assert.equal(workflowResponse.status, 200);
    const pipelineWorkflow = await workflowResponse.json();
    await user.click(screen.getByRole("button", { name: `${prefix} contact` }));
    dialog = screen.getByRole("dialog");
    await user.selectOptions(
      within(dialog).getByLabelText("Pipeline stage"),
      "Qualified",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save pipeline" }),
    );
    await waitFor(() =>
      assert.equal(
        (
          within(screen.getByRole("dialog")).getByLabelText(
            "Pipeline stage",
          ) as HTMLSelectElement
        ).value,
        "Qualified",
      ),
    );
    await waitFor(() =>
      assert.equal(
        (
          within(screen.getByRole("dialog")).getByRole("button", {
            name: "Save pipeline",
          }) as HTMLButtonElement
        ).disabled,
        false,
      ),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Convert to client/,
      }),
    );
    dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByLabelText("Service title"),
      `${prefix} client service`,
    );
    await user.selectOptions(
      within(dialog).getByLabelText("Service workflow"),
      pipelineWorkflow.id,
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Convert and start service" }),
    );
    await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
    assert.ok(
      !screen.queryByRole("button", { name: `${prefix} contact` }),
      "Converted relationship leaves Leads",
    );
    await openWorkspace("Clients");
    await screen.findByRole("button", { name: `${prefix} contact` });
    await user.click(screen.getByRole("button", { name: `${prefix} contact` }));
    await screen.findByText((text) =>
      text.startsWith(`${prefix} client service`),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Close dialog",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Home" }));
    await openWorkspace("Content Calendar");
    const week = screen.getByLabelText("Week of") as HTMLInputElement;
    const draftButton = screen.getByRole("button", {
      name: `Draft post for ${parseDateEntry(week.value) ?? week.value}`,
    });
    await user.click(draftButton);
    dialog = screen.getByRole("dialog");
    assert.ok(
      dialog.classList.contains("modal") &&
        dialog.getAttribute("aria-modal") === "true",
    );
    assert.equal(
      (within(dialog).getByLabelText("Planned post date") as HTMLInputElement)
        .value,
      week.value,
    );
    assert.ok(within(dialog).getByLabelText("Content pillar"));
    assert.equal(
      (within(dialog).getByLabelText("Platforms") as HTMLSelectElement)
        .multiple,
      true,
    );
    await user.type(
      within(dialog).getByLabelText("Title"),
      `${prefix} calendar draft`,
    );
    await user.type(
      within(dialog).getByLabelText("Content pillar"),
      "Tax Education",
    );
    await user.type(
      within(dialog).getByLabelText("Content copy"),
      "A draft written directly in the calendar.",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    await screen.findByRole("button", {
      name: new RegExp(`${prefix} calendar draft`),
    });
    await openWorkspace("Email Marketing");
    await user.click(screen.getByRole("button", { name: "Templates" }));
    assert.ok(screen.getByRole("heading", { name: "Reusable templates" }));
    await user.click(screen.getByRole("button", { name: "Create template" }));
    dialog = screen.getByRole("dialog");
    assert.ok(within(dialog).getByLabelText("Email body"));
    await user.click(
      within(dialog).getByRole("button", { name: "Close dialog" }),
    );
    await openWorkspace("Invoices & Reconciliation");
    await user.click(
      screen.getByRole("button", { name: /Record incoming invoice/ }),
    );
    dialog = screen.getByRole("dialog");
    assert.ok(
      within(dialog).getByLabelText("External invoice reference (unique)"),
    );
    assert.ok(
      within(dialog).getByLabelText(
        "Itemized fees: label | USD amount | allocation",
      ),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Close dialog" }),
    );
    await user.click(screen.getByRole("button", { name: "Home" }));
    await user.click(
      within(
        screen.getByRole("navigation", { name: "Main navigation" }),
      ).getByRole("button", { name: "My work" }),
    );
    await user.click(screen.getByRole("button", { name: "Clock in" }));
    await screen.findByRole("button", { name: "Clock out" });
    await user.click(screen.getByRole("button", { name: "Clock out" }));
    await screen.findByRole("button", { name: "Clock in" });
    (document.querySelector(".profile-menu") as HTMLDetailsElement).open = true;
    await user.click(
      screen.getByRole("button", { name: "My profile & attendance" }),
    );
    assert.ok(screen.getByRole("heading", { name: "Attendance history" }));
    await user.click(screen.getByRole("button", { name: "Account settings" }));
    await user.click(screen.getByRole("button", { name: /Add business/ }));
    dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByLabelText("Business name"),
      `${prefix} second workspace`,
    );
    await user.type(
      within(dialog).getByLabelText("Industry"),
      "Acceptance testing",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() =>
      assert.ok(
        !screen.queryByRole("dialog"),
        "Business creation closes its form",
      ),
    );
    createdBusinessId = (
      await db.business.findFirstOrThrow({
        where: { name: `${prefix} second workspace` },
      })
    ).id;
    await waitFor(() =>
      assert.equal(
        (screen.getByLabelText("Business workspace") as HTMLSelectElement)
          .value,
        createdBusinessId,
      ),
    );
    (document.querySelector(".profile-menu") as HTMLDetailsElement).open = true;
    await user.click(
      screen.getByRole("button", { name: "Team & business access" }),
    );
    await user.type(
      screen.getByLabelText("Team member email"),
      "member@bizcore.local",
    );
    await user.selectOptions(
      screen.getByLabelText("Home center in this business"),
      "Technology",
    );
    await user.click(
      screen.getByRole("button", { name: "Grant business access" }),
    );
    await screen.findByRole("heading", { name: "Alex Davis" });
    await signOut();
    await signIn("member");
    await user.selectOptions(
      screen.getByLabelText("Business workspace"),
      createdBusinessId,
    );
    await screen.findByRole("heading", { name: "Your day, in focus." });
    await user.click(
      within(
        screen.getByRole("navigation", { name: "Main navigation" }),
      ).getByRole("button", { name: "My work" }),
    );
    const showOtherCompleted = screen.queryByRole("button", {
      name: "Show completed",
    });
    if (showOtherCompleted) await user.click(showOtherCompleted);
    assert.ok(
      !screen.queryByRole("row", { name: `Open ${prefix} release` }),
      "Other business task must not appear after switching",
    );
    assert.ok(sharedTask.businessId);
    const originalBusiness = await db.business.findUniqueOrThrow({
      where: { id: sharedTask.businessId },
    });
    await user.selectOptions(
      screen.getByLabelText("Business workspace"),
      originalBusiness.id,
    );
    await screen.findByRole("heading", { name: "Your day, in focus." });
    await user.click(
      within(
        screen.getByRole("navigation", { name: "Main navigation" }),
      ).getByRole("button", { name: "My work" }),
    );
    const showOriginalCompleted = screen.queryByRole("button", {
      name: "Show completed",
    });
    if (showOriginalCompleted) await user.click(showOriginalCompleted);
    await screen.findByRole("row", { name: `Open ${prefix} release` });
  } finally {
    cleanup();
    await db.record.deleteMany({
      where: { title: `${prefix} calendar draft` },
    });
    globalThis.fetch = originalFetch;
    dom.window.close();
    const ids = (
      await db.task.findMany({
        where: { title: { startsWith: prefix } },
        select: { id: true },
      })
    ).map((x) => x.id);
    const contacts = await db.contact.findMany({
      where: { name: { startsWith: prefix } },
      select: { id: true },
    });
    await db.audit.deleteMany({
      where: { entityId: { in: contacts.map((c) => c.id) } },
    });
    const leadIds = (
      await db.lead.findMany({
        where: { contactId: { in: contacts.map((c) => c.id) } },
      })
    ).map((l) => l.id);
    await db.audit.deleteMany({ where: { entityId: { in: leadIds } } });
    await db.serviceCase.deleteMany({
      where: { contactId: { in: contacts.map((c) => c.id) } },
    });
    const templates = await db.workflowTemplate.findMany({
      where: { title: `${prefix} service workflow` },
    });
    await db.audit.deleteMany({
      where: { entityId: { in: templates.map((t) => t.id) } },
    });
    await db.workflowTemplate.deleteMany({
      where: { title: `${prefix} service workflow` },
    });
    await db.contact.deleteMany({
      where: { id: { in: contacts.map((c) => c.id) } },
    });
    await db.task.deleteMany({ where: { id: { in: ids } } });
    await db.notification.deleteMany({
      where: { title: { contains: prefix } },
    });
    await db.audit.deleteMany({ where: { entityId: { in: ids } } });
    if (createdBusinessId) {
      await db.audit.deleteMany({ where: { businessId: createdBusinessId } });
      await db.business.delete({ where: { id: createdBusinessId } });
    }
    await db.$disconnect();
  }
});
