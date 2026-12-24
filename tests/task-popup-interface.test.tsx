import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { navigationWorkspace } from "./fixtures/navigation-workspace";
import type { Task } from "../lib/types";

test("Task popup edits in place, preserves independent drafts, handles conflicts and supports discussion/layout/actions", async () => {
  const dom = new JSDOM(
    "<!doctype html><html><body><button id='trigger'>Open</button></body></html>",
    { url: "http://localhost/?task=task" },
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
    "localStorage",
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
  const data = navigationWorkspace("EXECUTIVE", "Executive");
  let task: Task = {
    ...data.tasks[0],
    id: "task",
    title: "Ship customer portal",
    description: "Existing **requirements**",
    taskType: "Task",
    checklist: [
      { id: "step", title: "Verify delivery", done: false, dueDate: "" },
    ],
    comments: [
      {
        id: "comment",
        authorId: "other",
        body: "Please check the preview",
        createdAt: "2026-12-21T12:00:00Z",
        version: 1,
      },
    ],
  };
  data.tasks = [task];
  const writes: { action: string; body: Record<string, unknown> }[] = [];
  let shouldFail = false,
    closed = false,
    opened = "";
  const save = async (action: string, body: unknown) => {
    writes.push({ action, body: body as Record<string, unknown> });
    if (shouldFail) throw new Error("Connection lost; retry your change");
    return {};
  };
  const props = () => ({
    task,
    data: { ...data, tasks: [task] },
    save,
    close: () => {
      closed = true;
    },
    openTask: (id: string) => {
      opened = id;
    },
  });
  try {
    const mounted = render(createElement(TaskDetailPopup, props()));
    assert.ok(screen.getByRole("dialog", { name: "Task details" }));
    assert.ok(screen.getByRole("complementary", { name: "Task comments" }));
    assert.equal(
      screen.queryByRole("button", { name: "Update assignment" }),
      null,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Description" }));
    fireEvent.keyDown(screen.getByLabelText("Description", { exact: true }), {
      key: "Escape",
    });
    assert.ok(
      !screen.queryByRole("button", { name: "Keep editing" }),
      "Escape cancels a field editor before closing the popup",
    );
    assert.ok(!screen.queryByLabelText("Description", { exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Description" }));
    fireEvent.change(screen.getByLabelText("Description", { exact: true }), {
      target: { value: "Unsaved description" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit Title" }));
    fireEvent.change(screen.getByLabelText("Title", { exact: true }), {
      target: { value: "New title" },
    });
    const titleForm = screen
      .getByLabelText("Title", { exact: true })
      .closest("form")!;
    fireEvent.submit(titleForm);
    await waitFor(() =>
      assert.ok(
        !screen.queryByLabelText("Title", { exact: true }),
        "Title editor should close",
      ),
    );
    assert.deepEqual(writes[0].body.patch, { title: "New title" });
    assert.equal(writes[0].body.version, 1);
    task = { ...task, title: "New title", version: 2 };
    mounted.rerender(createElement(TaskDetailPopup, props()));
    assert.equal(
      (
        screen.getByLabelText("Description", {
          exact: true,
        }) as HTMLTextAreaElement
      ).value,
      "Unsaved description",
    );
    const composer = screen.getByLabelText("Comment", {
      exact: true,
    }) as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: "Ready now" } });
    composer.setSelectionRange(6, 6);
    fireEvent.click(
      screen.getByRole("button", { name: "Add emoji to Comment" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Launch 🚀" }));
    assert.equal(composer.value, "Ready 🚀now");
    assert.ok(!screen.queryByRole("group", { name: "Emojis for Comment" }));
    fireEvent.change(screen.getByLabelText("Comment", { exact: true }), {
      target: { value: "@Other" },
    });
    fireEvent.click(
      within(screen.getByLabelText("Mention suggestions")).getByRole("button", {
        name: "Other Person",
      }),
    );
    assert.match(
      (screen.getByLabelText("Comment", { exact: true }) as HTMLTextAreaElement)
        .value,
      /@Other Person/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      assert.equal(
        (
          screen.getByLabelText("Comment", {
            exact: true,
          }) as HTMLTextAreaElement
        ).value,
        "",
      ),
    );
    assert.deepEqual(
      writes.find((write) => write.action === "comments")!.body.mentionIds,
      ["other"],
    );
    assert.equal(
      (
        screen.getByLabelText("Description", {
          exact: true,
        }) as HTMLTextAreaElement
      ).value,
      "Unsaved description",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    fireEvent.change(screen.getByLabelText("Reply", { exact: true }), {
      target: { value: "Preview looks good" },
    });
    fireEvent.change(screen.getByLabelText("Assign new comment"), {
      target: { value: "other" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      assert.equal(
        writes.filter((write) => write.action === "comments").length,
        2,
      ),
    );
    assert.equal(
      writes.filter((write) => write.action === "comments")[1].body.parentId,
      "comment",
    );
    assert.equal(
      writes.filter((write) => write.action === "comments")[1].body.assigneeId,
      "other",
    );
    await waitFor(() =>
      assert.ok(screen.getByLabelText("Comment", { exact: true })),
    );
    task = {
      ...task,
      description: "Someone else updated the requirements",
      version: 3,
    };
    mounted.rerender(createElement(TaskDetailPopup, props()));
    assert.ok(screen.getByText(/This field changed while you were editing/));
    const descriptionForm = screen
      .getByLabelText("Description", { exact: true })
      .closest("form")!;
    assert.equal(
      (
        within(descriptionForm).getByRole("button", {
          name: "Save",
        }) as HTMLButtonElement
      ).disabled,
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep my edit" }));
    shouldFail = true;
    fireEvent.submit(descriptionForm);
    await screen.findByText("Connection lost; retry your change");
    assert.equal(
      (
        screen.getByLabelText("Description", {
          exact: true,
        }) as HTMLTextAreaElement
      ).value,
      "Unsaved description",
    );
    shouldFail = false;
    fireEvent.submit(descriptionForm);
    await waitFor(() =>
      assert.ok(
        !screen.queryByLabelText("Description", { exact: true }),
        "Description editor should close",
      ),
    );
    assert.equal(writes.at(-1)!.body.version, 3);
    fireEvent.click(screen.getByRole("button", { name: "Task layout" }));
    fireEvent.click(
      screen.getByRole("menuitemradio", { name: "Docked sidebar" }),
    );
    assert.equal(screen.getByRole("dialog").getAttribute("aria-modal"), null);
    assert.match(localStorage.getItem("bizcore:task-popup:me")!, /sidebar/);
    fireEvent.click(screen.getByRole("button", { name: "Task layout" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Full screen" }));
    assert.equal(screen.getByRole("dialog").getAttribute("aria-modal"), "true");
    fireEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    await waitFor(() =>
      assert.deepEqual(writes.at(-1)!.body.patch, { status: "Done" }),
    );
    await waitFor(() =>
      assert.equal(
        (
          screen.getByRole("button", {
            name: "Submit for CEO review",
          }) as HTMLButtonElement
        ).disabled,
        false,
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Submit for CEO review" }),
    );
    await waitFor(() =>
      assert.deepEqual(writes.at(-1)!.body.patch, { status: "In review" }),
    );
    await waitFor(() =>
      assert.equal(
        (
          screen.getByRole("button", {
            name: "Follow task",
          }) as HTMLButtonElement
        ).disabled,
        false,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Follow task" }));
    await waitFor(() => assert.equal(writes.at(-1)!.body.following, true));
    await waitFor(() =>
      assert.equal(
        (
          screen.getByRole("button", {
            name: "Task actions",
          }) as HTMLButtonElement
        ).disabled,
        false,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete task" }));
    await waitFor(() => assert.equal(writes.at(-1)!.action, "task-archive"));
    assert.equal(writes.at(-1)!.body.archived, true);
    await screen.findByText("Task deleted");
    assert.ok(!screen.queryByRole("menuitem", { name: "Archive task" }));
    fireEvent.change(screen.getByLabelText("Comment", { exact: true }), {
      target: { value: "A draft to keep" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close task" }));
    assert.equal(closed, false);
    assert.ok(screen.getByRole("button", { name: "Keep editing" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    assert.equal(
      (screen.getByLabelText("Comment", { exact: true }) as HTMLTextAreaElement)
        .value,
      "A draft to keep",
    );
    // Switching tasks retains drafts and restores them when returning.
    const original = task;
    task = {
      ...task,
      id: "child",
      parentTaskId: original.id,
      title: "Child task",
      comments: [],
    };
    mounted.rerender(
      createElement(TaskDetailPopup, {
        ...props(),
        data: { ...data, tasks: [original, task] },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open parent task" }));
    assert.equal(opened, original.id);
    task = original;
    mounted.rerender(createElement(TaskDetailPopup, props()));
    assert.equal(
      (screen.getByLabelText("Comment", { exact: true }) as HTMLTextAreaElement)
        .value,
      "A draft to keep",
    );
    fireEvent.click(screen.getByRole("button", { name: "Close task" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Discard drafts and close" }),
    );
    assert.equal(closed, true);
    cleanup();
    const executive = data.user;
    data.user = {
      ...executive,
      role: "TEAM_MEMBER",
      center: "HR",
      centerAccess: [],
    };
    task = {
      ...task,
      center: "HR",
      creatorId: data.user.id,
      assigneeId: data.user.id,
      assigneeIds: [data.user.id],
    };
    render(createElement(TaskDetailPopup, props()));
    assert.equal(
      (screen.getByRole("button", { name: "Edit Title" }) as HTMLButtonElement)
        .disabled,
      false,
    );
    assert.equal(
      (
        screen.getByRole("button", {
          name: "Edit Due date",
        }) as HTMLButtonElement
      ).disabled,
      false,
    );
    assert.equal(
      (
        screen.getByRole("button", {
          name: "Edit Assignees",
        }) as HTMLButtonElement
      ).disabled,
      true,
    );
    cleanup();
    task = { ...task, creatorId: "other" };
    render(createElement(TaskDetailPopup, props()));
    assert.equal(
      (screen.getByRole("button", { name: "Edit Title" }) as HTMLButtonElement)
        .disabled,
      true,
    );
    assert.equal(
      (
        screen.getByRole("button", {
          name: "Edit Due date",
        }) as HTMLButtonElement
      ).disabled,
      true,
    );
    cleanup();
    data.user = executive;
    task = {
      ...task,
      archived: true,
      history: [
        {
          id: "legacy-delete",
          actorId: "me",
          action: "Task archived",
          details: "Previous removal",
          createdAt: "2026-12-21T12:00:00Z",
        },
      ],
    };
    render(createElement(TaskDetailPopup, props()));
    assert.equal(screen.queryByRole("button", { name: "Mark complete" }), null);
    assert.equal(screen.queryByLabelText("Comment", { exact: true }), null);
    assert.ok(screen.getByText("Deleted · read only"));
    fireEvent.click(screen.getByRole("button", { name: "Activity" }));
    assert.ok(screen.getByText("Task deleted"));
    fireEvent.click(screen.getByRole("button", { name: "Restore task" }));
    await waitFor(() => assert.equal(writes.at(-1)!.body.archived, false));
    assert.equal(
      (screen.getByRole("button", { name: "Edit Title" }) as HTMLButtonElement)
        .disabled,
      true,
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
