import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";
import type { Task, TaskReviewRequest } from "../lib/types";

test("Popup summary saves atomically, section tabs show one panel and retain drafts, and teammate review is independent of CEO review", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/?task=task",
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
  originals.set(
    "requestAnimationFrame",
    Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame"),
  );
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    value: (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0),
    configurable: true,
  });
  const { render, screen, fireEvent, within, cleanup, waitFor } =
    await import("@testing-library/react");
  const { TaskDetailPopup } = await import("../app/task-detail-popup");
  const { TaskReviewInbox } = await import("../app/task-review-panel");
  const data = navigationWorkspace("EXECUTIVE", "Executive");
  data.users[1] = {
    ...data.users[1],
    role: "TEAM_MEMBER",
    center: "Marketing",
    name: "Alex Reviewer",
  };
  let task: Task = {
    ...data.tasks[0],
    id: "task",
    center: "Technology",
    title: "Check onboarding",
    description: "Original notes",
    history: [
      {
        id: "update",
        actorId: "me",
        action: "Priority changed",
        details: "Normal → High",
        createdAt: "2026-12-21T10:00:00Z",
      },
    ],
  };
  const writes: { action: string; body: Record<string, unknown> }[] = [];
  let fail = false;
  const save = async (action: string, body: unknown) => {
    writes.push({ action, body: body as Record<string, unknown> });
    if (fail) throw new Error("Connection failed; drafts retained");
    return {};
  };
  const props = () => ({
    task,
    data: { ...data, tasks: [task] },
    save,
    close: () => {},
    openTask: () => {},
  });
  try {
    const mounted = render(createElement(TaskDetailPopup, props()));
    const summary = screen.getByRole("region", { name: "Task summary" });
    assert.equal(
      summary.querySelector("details.tp-summary-more")?.hasAttribute("open"),
      false,
    );
    fireEvent.click(within(summary).getByText("See more").closest("summary")!);
    assert.ok(within(summary).getByRole("button", { name: "Edit Estimate" }));
    const sections = screen.getByRole("tablist", { name: "Task sections" });
    assert.equal(
      within(sections)
        .getByRole("tab", { name: "Checklist 0" })
        .getAttribute("aria-selected"),
      "true",
    );
    assert.equal(screen.getAllByRole("tabpanel").length, 1);
    fireEvent.click(
      within(sections).getByRole("tab", { name: "Milestones 0" }),
    );
    assert.equal(
      within(sections)
        .getByRole("tab", { name: "Milestones 0" })
        .getAttribute("aria-selected"),
      "true",
    );
    assert.equal(
      screen.getByRole("tabpanel").getAttribute("aria-labelledby"),
      within(sections).getByRole("tab", { name: "Milestones 0" }).id,
    );
    assert.equal(screen.queryByRole("textbox", { name: "New subtask" }), null);
    fireEvent.keyDown(
      within(sections).getByRole("tab", { name: "Milestones 0" }),
      { key: "ArrowRight" },
    );
    assert.equal(
      within(sections)
        .getByRole("tab", { name: "Subtasks 0" })
        .getAttribute("aria-selected"),
      "true",
    );
    fireEvent.change(screen.getByLabelText("New subtask"), {
      target: { value: "Keep this draft" },
    });
    fireEvent.click(
      within(sections).getByRole("tab", { name: "Delivery link 0" }),
    );
    assert.ok(screen.getByRole("button", { name: "Edit Delivery link" }));
    assert.equal(
      screen.queryByRole("button", { name: "Edit Dependencies" }),
      null,
    );
    fireEvent.click(within(sections).getByRole("tab", { name: "Subtasks 0" }));
    assert.equal(
      (screen.getByLabelText("New subtask") as HTMLInputElement).value,
      "Keep this draft",
    );
    fireEvent.change(screen.getByLabelText("New subtask"), {
      target: { value: "" },
    });
    assert.ok(
      within(
        screen.getByRole("complementary", { name: "Task comments" }),
      ).getByText("Priority changed"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Title" }));
    fireEvent.change(screen.getByLabelText("Title", { exact: true }), {
      target: { value: "Updated onboarding" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit Description" }));
    fireEvent.change(screen.getByLabelText("Description", { exact: true }), {
      target: { value: "Updated instructions" },
    });
    fail = true;
    fireEvent.click(screen.getByRole("button", { name: "Save update" }));
    await screen.findByText("Connection failed; drafts retained");
    assert.equal(
      (screen.getByLabelText("Title", { exact: true }) as HTMLInputElement)
        .value,
      "Updated onboarding",
    );
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Save update" }));
    await waitFor(() =>
      assert.ok(!screen.queryByLabelText("Title", { exact: true })),
    );
    assert.equal(writes.at(-1)!.action, "task-summary");
    assert.deepEqual(writes.at(-1)!.body.patch, {
      title: "Updated onboarding",
      description: "Updated instructions",
    });
    assert.equal(writes.at(-1)!.body.version, 1);
    task = {
      ...task,
      title: "Updated onboarding",
      description: "Updated instructions",
      version: 2,
    };
    mounted.rerender(createElement(TaskDetailPopup, props()));
    const footer = screen
      .getByRole("button", { name: "Save update" })
      .closest("footer")!;
    assert.equal(
      within(footer).getAllByRole("button")[0].textContent,
      "Delete task",
    );
    fireEvent.click(screen.getByRole("button", { name: "Request review" }));
    const reviewerPicker = await screen.findByLabelText("Review teammate");
    assert.ok(
      !within(reviewerPicker).queryByRole("option", { name: /Morgan Example/ }),
    );
    fireEvent.change(reviewerPicker, { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText("Review instructions"), {
      target: { value: "Try signing up, then check the welcome screen." },
    });
    fireEvent.change(screen.getByLabelText("Review links"), {
      target: {
        value: "https://preview.example.test\nhttps://docs.example.test/checks",
      },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Send review request" }),
    );
    await waitFor(() =>
      assert.equal(writes.at(-1)!.action, "task-review-request"),
    );
    assert.deepEqual(writes.at(-1)!.body.links, [
      "https://preview.example.test",
      "https://docs.example.test/checks",
    ]);
    assert.equal(writes.at(-1)!.body.reviewerId, "other");
    await waitFor(() => assert.ok(!screen.queryByLabelText("Review teammate")));
    const request: TaskReviewRequest = {
      id: "review",
      taskId: task.id,
      requesterId: "me",
      reviewerId: "other",
      instructions: "Check the welcome screen",
      links: ["https://preview.example.test"],
      dueDate: null,
      status: "Pending",
      response: "",
      respondedAt: null,
      createdAt: "2026-12-21T10:00:00Z",
      updatedAt: "2026-12-21T10:00:00Z",
      version: 1,
    };
    cleanup();
    const reviewerData = {
      ...data,
      user: data.users[1],
      tasks: [{ ...task, reviewAccessOnly: true, reviewRequests: [request] }],
    };
    render(
      createElement(TaskDetailPopup, {
        ...props(),
        data: reviewerData,
        task: reviewerData.tasks[0],
      }),
    );
    assert.equal(
      (screen.getByRole("button", { name: "Edit Title" }) as HTMLButtonElement)
        .disabled,
      true,
    );
    assert.ok(!screen.queryByRole("button", { name: "Mark complete" }));
    assert.ok(!screen.queryByRole("button", { name: "Submit for CEO review" }));
    fireEvent.click(screen.getByRole("tab", { name: "Reviews 1" }));
    fireEvent.change(screen.getByLabelText("Review notes review"), {
      target: {
        value: "Checked signup. Please make the support link clearer.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));
    await waitFor(() =>
      assert.equal(writes.at(-1)!.action, "task-review-respond"),
    );
    assert.equal(writes.at(-1)!.body.status, "Reviewed");
    assert.ok(
      !writes.some(
        (write) => write.action === "tasks" || write.action === "task-review",
      ),
    );
    cleanup();
    let opened = "";
    render(
      createElement(TaskReviewInbox, {
        data: reviewerData,
        openTask: (id) => {
          opened = id;
        },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Updated onboarding/ }));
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
