import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import type { Task, Workspace, Person } from "../lib/types";
import { defaultStatusOptions } from "../lib/task-collaboration";

test("Task breakdown, review, archive, and status configuration controls send complete mutations", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost",
  });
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
  ])
    Object.defineProperty(globalThis, key, {
      value: (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
    });
  const { render, screen, fireEvent, cleanup } =
    await import("@testing-library/react");
  const { TaskCollaboration, TaskStatusSettings } =
    await import("../app/task-collaboration");
  const member = {
    id: "member",
    name: "Marketing teammate",
    active: true,
    role: "TEAM_MEMBER",
    center: "Marketing",
  } as Person;
  const executive = {
    id: "owner",
    name: "Owner",
    active: true,
    role: "EXECUTIVE",
    center: "Executive",
  } as Person;
  const task = {
    id: "task",
    title: "Launch",
    center: "Technology",
    creatorId: "owner",
    assigneeId: "member",
    assigneeIds: ["member"],
    businessId: "business",
    version: 3,
    status: "To do",
    priority: "Normal",
    checklist: [],
    milestones: [],
    comments: [],
    history: [
      {
        id: "history",
        actorId: "owner",
        action: "Task assigned",
        details: "Launch: To do",
        createdAt: "2026-12-20T10:00:00Z",
      },
    ],
  } as unknown as Task;
  const data = {
    user: member,
    users: [member, executive],
    tasks: [task],
    taskStatusOptions: defaultStatusOptions,
    taskStatusVersion: 1,
  } as Workspace;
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
    assert.ok(screen.getByText(/Mark this task complete/));
    assert.equal(
      screen.queryByRole("button", { name: "Delete / archive task" }),
      null,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add checklist item" }));
    fireEvent.change(screen.getByLabelText("Checklist 1"), {
      target: { value: "Draft copy" },
    });
    fireEvent.click(screen.getByLabelText("Complete Draft copy"));
    fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
    fireEvent.change(screen.getByLabelText("Milestones 1"), {
      target: { value: "Launch date" },
    });
    fireEvent.change(screen.getByLabelText("Date for milestone 1"), {
      target: { value: "2026-12-24" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save checklist and milestones" }),
    );
    assert.equal(calls[0].action, "task-breakdown");
    assert.equal(
      (calls[0].body.checklist as { done: boolean }[])[0].done,
      true,
    );
    assert.equal(
      (calls[0].body.milestones as { dueDate: string }[])[0].dueDate,
      "2026-12-24",
    );
    fireEvent.change(screen.getByLabelText("Subtask title"), {
      target: { value: "Publish the copy" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create subtask" }));
    assert.equal(calls[1].body.parentTaskId, task.id);
    assert.equal(calls[1].body.assigneeId, member.id);
    cleanup();
    render(
      createElement(TaskCollaboration, {
        task: { ...task, status: "In review" },
        data: { ...data, user: executive },
        busy: false,
        save,
        openTask: () => {},
      }),
    );
    fireEvent.change(screen.getByLabelText("Review outcome"), {
      target: { value: "Changes requested" },
    });
    fireEvent.change(screen.getByLabelText("Review feedback"), {
      target: { value: "Revise the headline" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record review" }));
    assert.equal(calls[2].body.outcome, "Changes requested");
    assert.equal(calls[2].body.note, "Revise the headline");
    assert.equal(
      (screen.getByLabelText("Review feedback") as HTMLTextAreaElement)
        .required,
      true,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Delete / archive task" }),
    );
    assert.equal(calls[3].body.archived, true);
    cleanup();
    render(
      createElement(TaskCollaboration, {
        task: { ...task, archived: true },
        data: { ...data, user: executive },
        busy: false,
        save,
        openTask: () => {},
      }),
    );
    assert.equal(
      screen.queryByRole("button", { name: "Create subtask" }),
      null,
    );
    assert.ok(screen.getByRole("heading", { name: "Task history" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore task" }));
    assert.equal(calls[4].body.archived, false);
    cleanup();
    render(
      createElement(TaskStatusSettings, {
        data: { ...data, user: executive },
        busy: false,
        save,
      }),
    );
    fireEvent.change(screen.getByLabelText("Status name 5"), {
      target: { value: "Completed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save statuses" }));
    assert.deepEqual(calls[5].body.renames, { Done: "Completed" });
    assert.equal(calls[5].body.version, 1);
  } finally {
    cleanup();
    dom.window.close();
  }
});
