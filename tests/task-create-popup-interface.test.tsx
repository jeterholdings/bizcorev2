import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";

test("Task creation uses the task shell, preserves failed drafts, and submits task properties without changing permission rules", async () => {
  const dom = new JSDOM(
    "<!doctype html><html><body><button id='open'>Open</button></body></html>",
    { url: "http://localhost" },
  );
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "HTMLInputElement",
    "MutationObserver",
    "Event",
    "MouseEvent",
    "FormData",
    "getComputedStyle",
  ]) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value: (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
    });
  }
  const { render, screen, fireEvent, within, cleanup, waitFor } =
    await import("@testing-library/react");
  const { TaskCreatePopup } = await import("../app/task-create-popup");
  const data = navigationWorkspace("EXECUTIVE", "Executive");
  data.taskCustomization = {
    types: ["Task", "Bug"],
    fields: [
      {
        id: "impact",
        name: "Impact",
        type: "text",
        options: [],
        required: false,
        formula: "",
        color: "#123456",
        description: "Customer impact",
      },
    ],
    templates: [],
  };
  const writes: { action: string; body: Record<string, unknown> }[] = [];
  let fail = true,
    closed = false;
  const save = async (action: string, body: unknown) => {
    writes.push({ action, body: body as Record<string, unknown> });
    return fail ? null : { id: "created" };
  };
  try {
    render(
      createElement(TaskCreatePopup, {
        data,
        center: "Executive",
        save,
        close: () => {
          closed = true;
        },
        busy: false,
        error: "",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Create task" });
    assert.ok(dialog.classList.contains("task-popup"));
    assert.equal(
      document.activeElement,
      within(dialog).getByLabelText("Task title"),
    );
    fireEvent.change(within(dialog).getByLabelText("Task title"), {
      target: { value: "Prepare the launch" },
    });
    fireEvent.change(
      within(dialog).getByLabelText("Description", { exact: true }),
      { target: { value: "**Launch checklist**" } },
    );
    assert.ok(
      within(dialog).getByRole("button", { name: "Add emoji to Description" }),
    );
    fireEvent.change(within(dialog).getByLabelText("Impact"), {
      target: { value: "Customers" },
    });
    fireEvent.change(within(dialog).getByLabelText("Priority"), {
      target: { value: "High" },
    });
    fireEvent.change(within(dialog).getByLabelText("Estimate (hours)"), {
      target: { value: "3.5" },
    });
    fireEvent.change(within(dialog).getByLabelText("Task type"), {
      target: { value: "Bug" },
    });
    fireEvent.change(within(dialog).getByLabelText("Tags"), {
      target: { value: "Launch" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    assert.equal(closed, false);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Keep editing" }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Create task" }),
    );
    await screen.findByText(/Unable to create the task/);
    assert.equal(
      (within(dialog).getByLabelText("Task title") as HTMLInputElement).value,
      "Prepare the launch",
    );
    assert.equal(closed, false);
    fireEvent.change(within(dialog).getByLabelText("Repeat"), {
      target: { value: "Weekly" },
    });
    fireEvent.change(within(dialog).getByLabelText("Start date"), {
      target: { value: "2027-01-04" },
    });
    fail = false;
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Create task" }),
    );
    await waitFor(() => assert.equal(closed, true));
    const body = writes.at(-1)!.body;
    assert.equal(body.recurrence, "Weekly");
    assert.equal(body.startDate, "2027-01-04");
    assert.equal(body.title, "Prepare the launch");
    assert.equal(body.description, "**Launch checklist**");
    assert.deepEqual(body.customFields, { impact: "Customers" });
    assert.deepEqual(body.tags, ["Launch"]);
    assert.equal(body.estimatedHours, 3.5);
    assert.equal(body.taskType, "Bug");
    assert.equal(body.businessId, "business");
    assert.equal(writes.at(-1)!.action, "tasks");
    cleanup();
    const member = navigationWorkspace("TEAM_MEMBER", "Technology");
    render(
      createElement(TaskCreatePopup, {
        data: member,
        center: "Technology",
        save,
        close: () => {},
        busy: false,
        error: "",
      }),
    );
    const assignees = within(screen.getByLabelText("Assigned to"));
    assert.equal(assignees.getAllByRole("option").length, 1);
    assert.equal(
      (screen.getByLabelText("Assigned to") as HTMLSelectElement).value,
      member.user.id,
    );
    assert.equal(
      (screen.getByLabelText("Center") as HTMLSelectElement).value,
      "Technology",
    );
  } finally {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
