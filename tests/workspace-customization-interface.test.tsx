import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";
import { emptyPersonalWorkspace } from "../lib/personal-workspace";
import {
  defaultTaskViews,
  emptyTaskCustomization,
  type TaskViewPreferences,
} from "../lib/task-customization";
test("Task views save renamed layouts, keyboard column sizes and deliberate custom field edits", async () => {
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
  const { render, screen, fireEvent, cleanup, waitFor, within } =
    await import("@testing-library/react");
  const { TaskWorkspace } = await import("../app/task-workspace");
  const data = navigationWorkspace("EXECUTIVE", "Executive");
  data.taskCustomization = {
    ...emptyTaskCustomization(),
    fields: [
      {
        id: "effort",
        name: "Effort",
        type: "number",
        options: [],
        required: false,
        formula: "",
        color: "teal",
        description: "",
      },
    ],
  };
  data.tasks = [data.tasks[0]];
  data.tasks[0].customFields = { effort: 2 };
  const views = defaultTaskViews();
  views.views[0].columns.push("custom:effort");
  data.personalWorkspace = {
    version: 1,
    config: {
      ...emptyPersonalWorkspace(),
      taskViews: { "Executive:work": views },
    },
  };
  const writes: { action: string; body: Record<string, unknown> }[] = [];
  try {
    render(
      createElement(TaskWorkspace, {
        data,
        center: "Executive",
        tasks: data.tasks,
        busy: false,
        personal: false,
        save: async (action, body) => {
          writes.push({ action, body: body as Record<string, unknown> });
          return {};
        },
        openTask: () => {},
        newTask: () => {},
      }),
    );
    fireEvent.keyDown(
      screen.getByRole("separator", { name: "Resize Task column" }),
      { key: "ArrowRight" },
    );
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    const editor = screen.getByRole("spinbutton", { name: "Effort" });
    fireEvent.change(editor, { target: { value: "23" } });
    assert.equal(
      writes.length,
      0,
      "Typing must not submit halfway through a value",
    );
    fireEvent.click(screen.getByRole("button", { name: "Save field value" }));
    await waitFor(() => assert.equal(writes.length, 1));
    assert.equal(writes[0].action, "task-properties");
    assert.deepEqual(writes[0].body.customFields, { effort: 23 });
    fireEvent.click(screen.getByRole("button", { name: "Customize" }));
    fireEvent.change(screen.getByLabelText("View name"), {
      target: { value: "Launch work" },
    });
    fireEvent.change(screen.getByLabelText("Task density"), {
      target: { value: "compact" },
    });
    const panel = within(screen.getByRole("dialog", { name: "Customize" }));
    fireEvent.click(panel.getByRole("button", { name: "Board" }));
    fireEvent.click(panel.getByRole("button", { name: "Save view" }));
    await waitFor(() => assert.equal(writes.length, 2));
    const saved = (
      writes[1].body.config as {
        taskViews: Record<string, TaskViewPreferences>;
      }
    ).taskViews["Executive:work"].views[0];
    assert.equal(saved.name, "Launch work");
    assert.equal(saved.layout, "Board");
    assert.equal(saved.groupBy, "status");
    assert.equal(saved.density, "compact");
    assert.equal(saved.columnWidths.title, 320);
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
