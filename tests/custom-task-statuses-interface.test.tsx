import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";
import type { StatusOption } from "../lib/task-collaboration";

test("Statuses toolbar opens an editor that adds, colors, orders and validates custom stages", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost",
  });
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
  const { TaskWorkspace } = await import("../app/task-workspace");
  const data = navigationWorkspace("OPERATIONS_MANAGER", "Operations");
  data.taskStatusVersion = 1;
  const writes: { action: string; body: Record<string, unknown> }[] = [];
  try {
    render(
      createElement(TaskWorkspace, {
        data,
        center: "Operations",
        tasks: [data.tasks[0]],
        personal: false,
        busy: false,
        save: async (action, body) => {
          writes.push({ action, body: body as Record<string, unknown> });
          return {};
        },
        openTask: () => {},
        newTask: () => {},
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Statuses" }));
    const panel = within(screen.getByRole("dialog", { name: "Task statuses" }));
    fireEvent.click(panel.getByRole("button", { name: "Add status" }));
    assert.equal(
      document.activeElement?.getAttribute("aria-label"),
      "Status name 7",
    );
    fireEvent.change(panel.getByLabelText("Status name 7"), {
      target: { value: "Testing" },
    });
    fireEvent.change(panel.getByLabelText("Status color 7"), {
      target: { value: "#123abc" },
    });
    const move = panel.getByRole("button", { name: "Move Testing up" });
    move.focus();
    fireEvent.click(move);
    assert.equal(
      document.activeElement?.getAttribute("aria-label"),
      "Move Testing up",
    );
    fireEvent.click(panel.getByRole("button", { name: "Save statuses" }));
    await waitFor(() => assert.equal(writes.length, 1));
    assert.equal(writes[0].action, "task-statuses");
    const options = writes[0].body.options as StatusOption[];
    assert.equal(options.length, 7);
    assert.equal(options[5].name, "Testing");
    assert.equal(options[5].state, "In progress");
    assert.equal(options[5].color, "#123abc");
    assert.deepEqual(writes[0].body.renames, { Done: "Completed" });
    fireEvent.change(panel.getByLabelText("Status name 6"), {
      target: { value: "To do" },
    });
    fireEvent.click(panel.getByRole("button", { name: "Save statuses" }));
    assert.match(panel.getByRole("alert").textContent ?? "", /unique/);
    assert.equal(writes.length, 1);
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.change(
      screen.getByRole("combobox", {
        name: `Status for ${data.tasks[0].title}`,
      }),
      { target: { value: "__manage-statuses" } },
    );
    assert.ok(screen.getByRole("dialog", { name: "Task statuses" }));
    assert.equal(
      writes.length,
      1,
      "Opening settings must not mutate a task status",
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
