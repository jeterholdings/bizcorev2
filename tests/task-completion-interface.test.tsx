import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";

test("Member completion and CEO review controls show the two completion paths", async () => {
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
  const { render, screen, fireEvent, cleanup } =
    await import("@testing-library/react");
  const { TaskCollaboration } = await import("../app/task-collaboration");
  const { ExecutiveAttention } = await import("../app/executive-attention");
  const data = navigationWorkspace("TEAM_MEMBER", "Technology");
  const task = {
    ...data.tasks[0],
    center: "Technology",
    creatorId: "manager",
    assigneeId: data.user.id,
    assigneeIds: [data.user.id],
    description: "",
    evidence: "",
    requiresReview: false,
    reviewerId: null,
    checklist: [],
    milestones: [],
  };
  const calls: { action: string; body: Record<string, unknown> }[] = [];
  const save = async (action: string, body: unknown) => {
    calls.push({ action, body: body as Record<string, unknown> });
    return {};
  };
  try {
    render(
      createElement(TaskCollaboration, {
        task,
        data,
        busy: false,
        save,
        openTask: () => {},
      }),
    );
    assert.ok(screen.getByText(/delivery link is optional/i));
    fireEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    assert.equal(calls[0].action, "tasks");
    assert.equal(calls[0].body.status, "Done");
    assert.equal(calls[0].body.evidence, "");
    assert.equal(calls[0].body.version, task.version);
    cleanup();
    const flagged = { ...task, requiresReview: true, reviewerId: "ceo" };
    render(
      createElement(TaskCollaboration, {
        task: flagged,
        data,
        busy: false,
        save,
        openTask: () => {},
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Submit for CEO review" }),
    );
    assert.equal(calls[1].body.status, "In review");
    cleanup();
    render(
      createElement(TaskCollaboration, {
        task: { ...flagged, status: "In review" },
        data: {
          ...data,
          user: { ...data.user, id: "manager", role: "TECHNOLOGY_LEAD" },
        },
        busy: false,
        save,
        openTask: () => {},
      }),
    );
    assert.equal(screen.queryByLabelText("Review outcome"), null);
    cleanup();
    let opened = "";
    render(
      createElement(ExecutiveAttention, {
        data: {
          ...data,
          user: {
            ...data.user,
            id: "ceo",
            role: "EXECUTIVE",
            center: "Executive",
          },
          tasks: [{ ...flagged, status: "In review" }],
        },
        decisions: () => {},
        goal: () => {},
        review: () => {},
        task: (id) => {
          opened = id;
        },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Review task" }));
    assert.equal(opened, task.id);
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
