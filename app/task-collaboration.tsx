"use client";
import { DateInput } from "./date-input";
import { formatDate, formatDateText, formatDateTime } from "../lib/date-format";
import { useState, useRef, useEffect } from "react";
import type { Task, Workspace } from "../lib/types";
import { canTask, isExecutive, manages, taskStatuses } from "../lib/config";
import {
  canAcceptTask,
  canManageTaskStatuses,
  validateStatusOptions,
  taskStatusLimit,
  defaultStatusOptions,
  taskAssignees,
  taskStatusLabel,
  type TaskItem,
  type StatusOption,
} from "../lib/task-collaboration";

type Save = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
export function TaskCollaboration({
  task,
  data,
  busy,
  save,
  openTask,
}: {
  task: Task;
  data: Workspace;
  busy: boolean;
  save: Save;
  openTask: (id: string) => void;
}) {
  const [checklist, setChecklist] = useState<TaskItem[]>(task.checklist ?? []);
  const [milestones, setMilestones] = useState<TaskItem[]>(
    task.milestones ?? [],
  );
  const [outcome, setOutcome] = useState("Accepted");
  const locked =
    task.archived || ["Done", "In review", "Cancelled"].includes(task.status);
  const name = (id: string) =>
    data.users.find((person) => person.id === id)?.name ?? "Former team member";
  const manager =
    isExecutive(data.user) ||
    manages(data.user) ||
    task.creatorId === data.user.id;
  const subtasks = data.tasks.filter((item) => item.parentTaskId === task.id);
  const available = data.users.filter(
    (person) => person.active && canTask(person, task),
  );
  function items(
    title: string,
    list: TaskItem[],
    set: (items: TaskItem[]) => void,
    dated = false,
  ) {
    return (
      <section className="panel padded">
        <h3>{title}</h3>
        {list.map((item, index) => (
          <div className="task-breakdown-row" key={item.id}>
            <input
              type="checkbox"
              aria-label={`Complete ${item.title || title}`}
              checked={item.done}
              disabled={busy || locked}
              onChange={(event) =>
                set(
                  list.map((entry) =>
                    entry.id === item.id
                      ? { ...entry, done: event.target.checked }
                      : entry,
                  ),
                )
              }
            />
            <input
              aria-label={`${title} ${index + 1}`}
              value={item.title}
              maxLength={500}
              disabled={busy || locked}
              onChange={(event) =>
                set(
                  list.map((entry) =>
                    entry.id === item.id
                      ? { ...entry, title: event.target.value }
                      : entry,
                  ),
                )
              }
            />
            {dated && (
              <DateInput
                type="date"
                aria-label={`Date for milestone ${index + 1}`}
                value={item.dueDate}
                disabled={busy || locked}
                onChange={(event) =>
                  set(
                    list.map((entry) =>
                      entry.id === item.id
                        ? { ...entry, dueDate: event.target.value }
                        : entry,
                    ),
                  )
                }
              />
            )}
            {!locked && (
              <button
                type="button"
                aria-label={`Remove ${item.title || title}`}
                disabled={busy}
                onClick={() =>
                  set(list.filter((entry) => entry.id !== item.id))
                }
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {!list.length && <p className="muted">No {title.toLowerCase()} yet.</p>}
        {!locked && (
          <button
            type="button"
            disabled={busy || list.length >= 50}
            onClick={() =>
              set([
                ...list,
                {
                  id: crypto.randomUUID(),
                  title: "",
                  done: false,
                  dueDate: "",
                },
              ])
            }
          >
            Add {dated ? "milestone" : "checklist item"}
          </button>
        )}
      </section>
    );
  }
  return (
    <div className="task-collaboration">
      <p className="info">
        {task.status === "Done"
          ? "Task completed."
          : task.status === "In review"
            ? "Submitted to the CEO, who can complete this task. You can also mark it complete yourself."
            : "Complete the task now, or submit it to the CEO for review. A delivery link is optional."}
      </p>
      {!task.archived &&
        !["Done", "Cancelled"].includes(task.status) &&
        (taskAssignees(task).includes(data.user.id) || manager) && (
          <div className="row">
            {!(
              task.status === "In review" && canAcceptTask(data.user, task)
            ) && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  save("tasks", { ...task, status: "Done" }, "Task completed")
                }
              >
                Mark complete
              </button>
            )}
            {task.status !== "In review" && (
              <button
                disabled={busy}
                onClick={() =>
                  save(
                    "tasks",
                    { ...task, status: "In review" },
                    "Submitted for CEO review",
                  )
                }
              >
                Submit for CEO review
              </button>
            )}
          </div>
        )}
      {task.parentTaskId && (
        <button onClick={() => openTask(task.parentTaskId!)}>
          Open parent assignment
        </button>
      )}
      {items("Checklist", checklist, setChecklist)}
      {items("Milestones", milestones, setMilestones, true)}
      {!locked && (
        <button
          disabled={busy}
          onClick={() =>
            save(
              "task-breakdown",
              { id: task.id, version: task.version, checklist, milestones },
              "Task breakdown saved",
            )
          }
        >
          Save checklist and milestones
        </button>
      )}
      {!task.parentTaskId && (
        <section className="panel padded">
          <h3>Subtasks</h3>
          {subtasks.map((item) => (
            <p key={item.id}>
              <button onClick={() => openTask(item.id)}>{item.title}</button> ·{" "}
              {item.statusLabel || item.status} ·{" "}
              {taskAssignees(item).map(name).join(", ")}
            </p>
          ))}
          {!subtasks.length && <p className="muted">No subtasks yet.</p>}
          {!locked && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const values = new FormData(form);
                const id = String(values.get("assigneeId"));
                const result = await save(
                  "tasks",
                  {
                    title: values.get("title"),
                    description: "",
                    center: task.center,
                    businessId: task.businessId,
                    assigneeId: id,
                    assigneeIds: [id],
                    parentTaskId: task.id,
                    status: "To do",
                    priority: task.priority,
                    estimatedHours: 0,
                  },
                  "Subtask created",
                );
                if (result) form.reset();
              }}
            >
              <label>
                Subtask title
                <input name="title" required maxLength={200} />
              </label>
              <label>
                Assigned to
                <select name="assigneeId" defaultValue={data.user.id}>
                  {available.map((person) => (
                    <option value={person.id} key={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy}>Create subtask</button>
            </form>
          )}
        </section>
      )}
      {!task.archived &&
        task.status === "In review" &&
        canAcceptTask(data.user, task) && (
          <section className="panel padded">
            <h3>Review delivery</h3>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                return void save(
                  "task-review",
                  {
                    id: task.id,
                    version: task.version,
                    outcome,
                    note: form.get("note"),
                  },
                  "Review recorded",
                );
              }}
            >
              <label>
                Review outcome
                <select
                  value={outcome}
                  onChange={(event) => setOutcome(event.target.value)}
                >
                  {["Accepted", "Changes requested", "Rejected"].map(
                    (value) => (
                      <option key={value}>{value}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Review feedback
                <textarea
                  name="note"
                  required={outcome !== "Accepted"}
                  maxLength={5000}
                  placeholder="Explain revisions or confirm acceptance"
                />
              </label>
              <button disabled={busy}>Record review</button>
            </form>
          </section>
        )}
      {manager && (
        <button
          disabled={busy}
          onClick={() =>
            save(
              "task-archive",
              { id: task.id, version: task.version, archived: !task.archived },
              task.archived
                ? "Task restored"
                : "Task archived; history retained",
            )
          }
        >
          {task.archived ? "Restore task" : "Delete / archive task"}
        </button>
      )}
      <section className="panel padded">
        <h3>Task history</h3>
        {(task.history ?? []).map((entry) => (
          <article className="task-history-entry" key={entry.id}>
            <b>{entry.action}</b>
            <small>
              {name(entry.actorId)} ·{" "}
              {formatDateTime(new Date(entry.createdAt))}
            </small>
            <HistoryDetails details={entry.details} personName={name} />
          </article>
        ))}
        {!task.history?.length && (
          <p className="muted">No recorded changes yet.</p>
        )}
      </section>
    </div>
  );
}
function HistoryDetails({
  details,
  personName,
}: {
  details: string;
  personName: (id: string) => string;
}) {
  const labels: Record<string, string> = {
    requiresReview: "CEO review required",
    reviewerId: "Reviewer",
    title: "Title",
    description: "Delivery details",
    center: "Center",
    assigneeIds: "Assigned to",
    statusLabel: "Status",
    dueDate: "Target date",
    evidence: "Delivery evidence",
    priority: "Priority",
    estimatedHours: "Estimated hours",
    delayReason: "Blocker",
    reviewOutcome: "Review outcome",
    checklist: "Checklist",
    milestones: "Milestones",
  };
  const display = (value: unknown, field: string): string => {
    if (value == null || value === "") return "None";
    if (Array.isArray(value))
      return (
        value
          .map((item) =>
            field === "assigneeIds"
              ? personName(String(item))
              : item && typeof item === "object" && "title" in item
                ? `${item.title}${item.done ? " (complete)" : " (open)"}${item.dueDate ? ` · ${formatDate(item.dueDate)}` : ""}`
                : String(item),
          )
          .join(", ") || "None"
      );
    if (field === "statusLabel") return taskStatusLabel(String(value));
    if (field === "requiresReview") return value ? "Yes" : "No";
    if (field === "reviewerId") return personName(String(value));
    if (field === "dueDate") return formatDate(String(value));
    return formatDateText(value);
  };
  try {
    const value = JSON.parse(details);
    if (value.before && value.after) {
      const changed = Object.keys(labels).filter(
        (key) =>
          JSON.stringify(value.before[key]) !==
            JSON.stringify(value.after[key]) &&
          (key in value.before || key in value.after),
      );
      return (
        <details>
          <summary>View changes</summary>
          <dl className="task-history-changes">
            {changed.map((key) => (
              <div key={key}>
                <dt>{labels[key]}</dt>
                <dd>
                  {display(value.before[key], key)} →{" "}
                  {display(value.after[key], key)}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      );
    }
  } catch {
    /* Plain text activity. */
  }
  return <p className="preserve">{details}</p>;
}
export function TaskStatusSettings({
  data,
  busy,
  save,
  expanded = false,
}: {
  data: Workspace;
  busy: boolean;
  save: Save;
  expanded?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const focusNewStatus = useRef(false);
  const newStatusId = useRef(0);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const used = [...data.tasks, ...(data.archivedTasks ?? [])];
  const usage = (option: StatusOption & { original?: string }) =>
    used.filter(
      (task) =>
        (task.statusLabel || task.status) === (option.original ?? option.name),
    ).length;
  const [options, setOptions] = useState<
    (StatusOption & { original?: string; localId?: number })[]
  >(
    (data.taskStatusOptions ?? defaultStatusOptions).map((option) => ({
      ...option,
      original: option.name,
      name: option.name === "Done" ? "Completed" : option.name,
    })),
  );
  useEffect(() => {
    if (focusNewStatus.current) {
      focusNewStatus.current = false;
      formRef.current
        ?.querySelector<HTMLInputElement>(
          `input[aria-label="Status name ${options.length}"]`,
        )
        ?.focus();
    }
  }, [options.length]);
  if (!canManageTaskStatuses(data.user)) return null;
  const move = (index: number, direction: number) => {
    const next = [...options],
      target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setOptions(next);
    setSaved(false);
  };
  return (
    <details open={expanded} className="panel padded task-status-editor">
      <summary>Manage task statuses</summary>
      <p>
        Add your own stages, such as Testing or Waiting on client. Choose a
        category and color, then arrange the order.
      </p>
      <small>
        {options.length} of {taskStatusLimit} statuses · Shared with this
        business
      </small>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {saved && <p role="status">Statuses saved</p>}
      <form
        ref={formRef}
        onChange={() => {
          setSaved(false);
          setError("");
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          setSaved(false);
          try {
            const checked = validateStatusOptions(options);
            const result = await save(
              "task-statuses",
              {
                version: data.taskStatusVersion,
                options: checked,
                renames: Object.fromEntries(
                  options
                    .filter(
                      (option) =>
                        option.original &&
                        option.original !== option.name.trim(),
                    )
                    .map((option) => [option.original, option.name.trim()]),
                ),
              },
              "Task statuses updated",
            );
            if (result) setSaved(true);
            else
              setError(
                "Could not save statuses. Refresh and check statuses already in use.",
              );
          } catch (reason) {
            setError((reason as Error).message);
          }
        }}
      >
        <button
          type="button"
          disabled={busy || options.length >= taskStatusLimit}
          onClick={() => {
            focusNewStatus.current = true;
            setOptions([
              ...options,
              {
                name: "",
                state: "In progress",
                color: "#087e72",
                localId: newStatusId.current++,
              },
            ]);
          }}
        >
          Add status
        </button>
        {options.map((option, index) => (
          <div
            className="task-status-row"
            key={
              option.original
                ? `saved:${option.original}`
                : `new:${option.localId}`
            }
          >
            <input
              type="color"
              aria-label={`Status color ${index + 1}`}
              disabled={busy}
              value={option.color ?? "#087e72"}
              onChange={(event) =>
                setOptions(
                  options.map((item, i) =>
                    i === index ? { ...item, color: event.target.value } : item,
                  ),
                )
              }
            />
            <input
              aria-label={`Status name ${index + 1}`}
              required
              maxLength={60}
              disabled={busy}
              value={option.name}
              onChange={(event) =>
                setOptions(
                  options.map((item, i) =>
                    i === index ? { ...item, name: event.target.value } : item,
                  ),
                )
              }
            />
            <select
              aria-label={`Workflow stage ${index + 1}`}
              disabled={busy || usage(option) > 0}
              title={
                usage(option)
                  ? "Move tasks before changing this category"
                  : "Status category"
              }
              value={option.state}
              onChange={(event) =>
                setOptions(
                  options.map((item, i) =>
                    i === index ? { ...item, state: event.target.value } : item,
                  ),
                )
              }
            >
              {taskStatuses.map((state) => (
                <option key={state} value={state}>
                  {taskStatusLabel(state)}
                </option>
              ))}
            </select>
            <span className="status-usage">{usage(option)} tasks</span>
            <button
              type="button"
              aria-label={`Move ${option.name || "new status"} up`}
              disabled={busy || index === 0}
              onClick={() => move(index, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`Move ${option.name || "new status"} down`}
              disabled={busy || index === options.length - 1}
              onClick={() => move(index, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              disabled={busy || usage(option) > 0}
              title={
                usage(option)
                  ? "Move tasks before removing this status"
                  : "Remove status"
              }
              aria-label={`Remove ${option.name || "new status"}`}
              onClick={() => {
                setOptions(options.filter((_, i) => i !== index));
                setSaved(false);
              }}
            >
              Remove
            </button>
          </div>
        ))}
        <button className="primary" disabled={busy}>
          Save statuses
        </button>
        <small>
          Completed always finishes a task. CEO review happens only when
          explicitly selected.
        </small>
      </form>
    </details>
  );
}
