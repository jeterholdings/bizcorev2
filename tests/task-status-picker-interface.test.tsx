import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";
import { defaultStatusOptions } from "../lib/task-collaboration";

test("Creating a task can manage shared statuses without submitting or losing the draft", async () => {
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
  const { render, screen, within, fireEvent, cleanup, waitFor } =
    await import("@testing-library/react");
  const { default: App } = await import("../app/workspace");
  const workspace = navigationWorkspace("TEAM_MEMBER", "Technology");
  workspace.taskStatusOptions = defaultStatusOptions;
  workspace.taskStatusVersion = 1;
  const writes: { path: string; body: any }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (init?.method === "POST") writes.push({ path, body });
    if (path.endsWith("/task-statuses")) {
      workspace.taskStatusOptions = body.options;
      workspace.taskStatusVersion = (workspace.taskStatusVersion ?? 1) + 1;
    }
    return new Response(
      JSON.stringify(path.endsWith("/workspace") ? workspace : {}),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  try {
    render(createElement(App));
    const homePicker = await screen.findByRole("combobox", {
      name: "Status for My HR assignment",
    });
    homePicker.focus();
    fireEvent.change(homePicker, { target: { value: "__manage-statuses" } });
    const homeManager = screen.getByRole("dialog", { name: "Task statuses" });
    fireEvent.click(
      within(homeManager).getByRole("button", { name: "Add status" }),
    );
    assert.ok(within(homeManager).getByLabelText("Status name 7"));
    assert.equal(
      screen.queryByRole("dialog", { name: "Update assignment" }),
      null,
    );
    fireEvent.keyDown(homeManager, { key: "Escape" });
    assert.equal(document.activeElement, homePicker);
    assert.equal(writes.length, 0);
    fireEvent.click(await screen.findByRole("button", { name: "Create task" }));
    const draft = within(
      screen.getByRole("dialog", { name: "Create assignment" }),
    );
    fireEvent.change(draft.getByLabelText("Assignment title"), {
      target: { value: "Prepare launch" },
    });
    fireEvent.change(draft.getByLabelText("Outcome and delivery details"), {
      target: { value: "Keep this draft" },
    });
    const picker = draft.getByLabelText("Status");
    picker.focus();
    fireEvent.change(picker, { target: { value: "__manage-statuses" } });
    const manager = within(
      screen.getByRole("dialog", { name: "Task statuses" }),
    );
    fireEvent.click(manager.getByRole("button", { name: "Add status" }));
    fireEvent.change(manager.getByLabelText("Status name 7"), {
      target: { value: "Quality check" },
    });
    fireEvent.click(manager.getByRole("button", { name: "Save statuses" }));
    await waitFor(() =>
      assert.ok(draft.getByRole("option", { name: "Quality check" })),
    );
    assert.equal(writes.length, 1);
    assert.ok(writes[0].path.endsWith("/task-statuses"));
    assert.equal(
      (draft.getByLabelText("Assignment title") as HTMLInputElement).value,
      "Prepare launch",
    );
    assert.equal(
      (
        draft.getByLabelText(
          "Outcome and delivery details",
        ) as HTMLTextAreaElement
      ).value,
      "Keep this draft",
    );
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Task statuses" }), {
      key: "Escape",
    });
    assert.equal(screen.queryByRole("dialog", { name: "Task statuses" }), null);
    assert.equal(document.activeElement, picker);
    fireEvent.change(picker, { target: { value: "Quality check" } });
    fireEvent.submit(picker.closest("form")!);
    await waitFor(() => assert.equal(writes.length, 2));
    await waitFor(() =>
      assert.equal(
        screen.queryByRole("dialog", { name: "Create assignment" }),
        null,
      ),
    );
    assert.ok(writes[1].path.endsWith("/tasks"));
    assert.equal(writes[1].body.status, "Quality check");
    assert.equal(writes[1].body.title, "Prepare launch");
    assert.equal(writes[1].body.description, "Keep this draft");
    const statusOnHome = screen.getByRole("combobox", {
      name: "Status for My HR assignment",
    });
    fireEvent.change(statusOnHome, { target: { value: "Quality check" } });
    await waitFor(() => assert.equal(writes.length, 3));
    assert.equal(writes[2].body.id, "My HR assignment");
    assert.equal(writes[2].body.version, 1);
    assert.equal(writes[2].body.status, "Quality check");
  } finally {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
