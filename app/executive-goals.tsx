"use client";
import { formatDate } from "../lib/date-format";
import { DateInput } from "./date-input";
import { usePageHeroActions } from "./page-hero";
import { useState, type FormEvent } from "react";
import type { Workspace, WorkRecord } from "@/lib/types";
import { goalValues, isGoal, executivePriorities } from "@/lib/executive";
import { isExecutive } from "@/lib/config";
import { SidePanel } from "./side-panel";

const day = (value: string | null | undefined) => value?.slice(0, 10) ?? "";
const finished = (record: WorkRecord) => record.status === "Completed";
const late = (record: WorkRecord) =>
  !!record.dueDate &&
  !finished(record) &&
  +new Date(record.dueDate) < Date.now();
export type ExecutiveSave = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;

export function ExecutiveGoals({
  data,
  busy,
  error,
  save,
  openTask,
  openRecord,
  initialGoalId,
}: {
  data: Workspace;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  openTask: (id: string) => void;
  openRecord: (record: WorkRecord) => void;
  initialGoalId?: string | null;
}) {
  const heroActive = usePageHeroActions({
    primary: isExecutive(data.user)
      ? { label: "New goal", icon: "plus", onClick: () => setEditor("new") }
      : undefined,
    secondary: {
      label: "Completed goals",
      onClick: () => setScope("Completed"),
    },
  });
  const [query, setQuery] = useState(""),
    [scope, setScope] = useState("Current"),
    [priority, setPriority] = useState(""),
    [owner, setOwner] = useState(""),
    [editor, setEditor] = useState<WorkRecord | "new" | null>(
      () =>
        data.records.find(
          (record) => record.id === initialGoalId && isGoal(record),
        ) ?? null,
    );
  const goals = data.records.filter(isGoal);
  const visible = goals
    .filter((record) => {
      const values = goalValues(record);
      return (
        (scope === "Archived"
          ? record.archived
          : !record.archived &&
            (scope === "All" ||
              (scope === "Completed"
                ? finished(record)
                : !finished(record)))) &&
        (!priority || values.priority === priority) &&
        (!owner || record.ownerId === owner) &&
        `${record.title} ${record.description} ${values.target} ${values.metric}`
          .toLowerCase()
          .includes(query.toLowerCase())
      );
    })
    .sort(
      (a, b) =>
        executivePriorities.indexOf(goalValues(b).priority) -
          executivePriorities.indexOf(goalValues(a).priority) ||
        (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
    );
  const person = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former team member";
  return (
    <>
      <section className="panel padded executive-intro">
        <div>
          <h2>Set outcomes. Keep ownership clear.</h2>
          <p>
            Define success, assign an accountable owner, and connect the
            delivery work that supports each goal.
          </p>
        </div>
        {isExecutive(data.user) && !heroActive && (
          <button className="primary" onClick={() => setEditor("new")}>
            New goal
          </button>
        )}
      </section>
      <div className="stats">
        {[
          [
            "Current goals",
            goals.filter((goal) => !goal.archived && !finished(goal)).length,
          ],
          [
            "Overdue",
            goals.filter((goal) => !goal.archived && late(goal)).length,
          ],
          [
            "Completed",
            goals.filter((goal) => !goal.archived && finished(goal)).length,
          ],
          [
            "Need definition",
            goals.filter(
              (goal) =>
                !goal.archived &&
                !finished(goal) &&
                (!goalValues(goal).target ||
                  !goalValues(goal).metric ||
                  !goal.dueDate),
            ).length,
          ],
        ].map(([label, count]) => (
          <div className="stat" key={label}>
            <span>{label}</span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="toolbar executive-toolbar">
          <label>
            Search goals
            <input
              aria-label="Search goals"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Outcome or measure…"
            />
          </label>
          <div className="filters">
            <label>
              Show
              <select
                aria-label="Goal status"
                value={scope}
                onChange={(event) => setScope(event.target.value)}
              >
                {["Current", "Completed", "All", "Archived"].map((value) => (
                  <option key={value} value={value}>
                    {value === "Archived" ? "Deleted" : value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select
                aria-label="Goal priority filter"
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
              >
                <option value="">All priorities</option>
                {executivePriorities.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Owner
              <select
                aria-label="Goal owner filter"
                value={owner}
                onChange={(event) => setOwner(event.target.value)}
              >
                <option value="">All owners</option>
                {data.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="record-list">
          {visible.map((record) => {
            const values = goalValues(record),
              tasks = data.tasks.filter((task) =>
                values.taskIds.includes(task.id),
              ),
              initiatives = data.records.filter((item) =>
                values.initiativeIds.includes(item.id),
              );
            return (
              <article className="executive-goal" key={record.id}>
                <div className="row between">
                  <div>
                    <button
                      className="text-button title-button"
                      onClick={() => setEditor(record)}
                    >
                      {record.title}
                    </button>
                    <p>{record.description}</p>
                  </div>
                  <span className="subtle-tag">
                    {values.priority} · {record.status}
                  </span>
                </div>
                <dl className="executive-facts">
                  <div>
                    <dt>Accountable owner</dt>
                    <dd>{person(record.ownerId)}</dd>
                  </div>
                  <div>
                    <dt>Target date</dt>
                    <dd className={late(record) ? "danger" : ""}>
                      {formatDate(record.dueDate)}
                    </dd>
                  </div>
                  <div>
                    <dt>Target</dt>
                    <dd>{values.target || "Define the intended outcome"}</dd>
                  </div>
                  <div>
                    <dt>Success measure</dt>
                    <dd>{values.metric || "Define how success is measured"}</dd>
                  </div>
                </dl>
                {values.progress !== "" && (
                  <div className="goal-progress">
                    <label>
                      Reported progress: {values.progress}%
                      <progress max={100} value={Number(values.progress)} />
                    </label>
                  </div>
                )}
                {(tasks.length > 0 || initiatives.length > 0) && (
                  <details>
                    <summary>
                      Supporting work ·{" "}
                      {tasks.filter((task) => task.status === "Done").length}/
                      {tasks.length} assignments completed
                      {initiatives.length
                        ? ` · ${initiatives.length} initiatives`
                        : ""}
                    </summary>
                    <div className="row">
                      {tasks.map((task) => (
                        <button key={task.id} onClick={() => openTask(task.id)}>
                          {task.title} · {task.status}
                        </button>
                      ))}
                      {initiatives.map((item) => (
                        <button key={item.id} onClick={() => openRecord(item)}>
                          {item.title} · {item.status}
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                <div className="row">
                  <button onClick={() => setEditor(record)}>
                    {isExecutive(data.user) ? "Open goal" : "View goal"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {!visible.length && (
          <div className="empty">
            <h3>
              {goals.length
                ? "No goals match these filters"
                : "Set your first business goal"}
            </h3>
            <p>Give the outcome a measure, an owner, and a target date.</p>
          </div>
        )}
      </section>
      {editor && (
        <SidePanel
          title={editor === "new" ? "New business goal" : "Goal details"}
          close={() => setEditor(null)}
        >
          <GoalForm
            key={editor === "new" ? "new" : editor.id}
            data={data}
            record={editor === "new" ? undefined : editor}
            busy={busy}
            error={error}
            save={save}
            close={() => setEditor(null)}
          />
        </SidePanel>
      )}
    </>
  );
}
function GoalForm({
  data,
  record,
  busy,
  error,
  save,
  close,
}: {
  data: Workspace;
  record?: WorkRecord;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  close: () => void;
}) {
  const values = goalValues(record),
    locked =
      !isExecutive(data.user) ||
      (!!record && ["In review", "Approved"].includes(record.status));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await save(
      "goals",
      {
        id: record?.id,
        version: record?.version,
        title: form.get("title"),
        description: form.get("description"),
        ownerId: form.get("ownerId"),
        dueDate: form.get("dueDate"),
        status: form.get("status"),
        archived: record?.archived ?? false,
        fields: {
          ...record?.fields,
          kind: record?.fields.kind ?? "Objective",
          target: form.get("target"),
          metric: form.get("metric"),
          priority: form.get("priority"),
          progress: form.get("progress"),
          linkedTaskIds: form.getAll("linkedTaskIds"),
          linkedInitiativeIds: form.getAll("linkedInitiativeIds"),
        },
      },
      "Goal saved",
    );
    if (result) close();
  };
  return (
    <form onSubmit={submit} className="edit-form">
      {locked && (
        <p className="info">
          {isExecutive(data.user)
            ? "This goal is locked by its approval history. Its supporting work remains available from the goal list."
            : "You can view this goal. An executive manages its definition."}
        </p>
      )}
      <fieldset disabled={locked || busy} className="executive-form">
        <label>
          Goal
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={record?.title}
            autoFocus
          />
        </label>
        <label>
          Why it matters
          <textarea
            name="description"
            rows={3}
            defaultValue={record?.description}
          />
        </label>
        <div className="form-grid">
          <label>
            Accountable owner
            <select
              aria-label="Accountable owner"
              name="ownerId"
              required
              defaultValue={record?.ownerId ?? data.user.id}
            >
              {data.users
                .filter((user) => user.active || user.id === record?.ownerId)
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                    {user.active ? "" : " (inactive)"}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Target date
            <DateInput
              name="dueDate"
              type="date"
              required
              defaultValue={day(record?.dueDate)}
            />
          </label>
        </div>
        <label>
          Measurable target
          <input
            name="target"
            required
            defaultValue={values.target}
            placeholder="Reduce overdue payments by 20%"
          />
        </label>
        <label>
          Success measure
          <input
            name="metric"
            required
            defaultValue={values.metric}
            placeholder="Overdue balance compared with the start of the quarter"
          />
        </label>
        <div className="form-grid">
          <label>
            Priority
            <select
              aria-label="Priority"
              name="priority"
              defaultValue={values.priority}
            >
              {executivePriorities.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Reported progress (%)
            <input
              name="progress"
              type="number"
              min={0}
              max={100}
              step="any"
              required
              defaultValue={values.progress || 0}
            />
          </label>
        </div>
        <label>
          Status
          <select
            aria-label="Status"
            name="status"
            defaultValue={
              record?.status === "Rejected"
                ? "Draft"
                : (record?.status ?? "Active")
            }
          >
            {["Draft", "Active", "Completed"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Linked assignments
          <select
            aria-label="Linked assignments"
            name="linkedTaskIds"
            multiple
            size={5}
            defaultValue={values.taskIds}
          >
            {data.tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title} · {task.center}
              </option>
            ))}
          </select>
        </label>
        <label>
          Linked initiatives
          <select
            aria-label="Linked initiatives"
            name="linkedInitiativeIds"
            multiple
            size={3}
            defaultValue={values.initiativeIds}
          >
            {data.records
              .filter(
                (item) =>
                  item.module === "Projects & Initiatives" &&
                  (!item.archived || values.initiativeIds.includes(item.id)),
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                  {item.archived ? " (deleted)" : ""}
                </option>
              ))}
          </select>
        </label>
        <p>
          Linked work supports the outcome. Reported goal progress is reviewed
          separately.
        </p>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        {record && !locked && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (
                await save(
                  "records",
                  {
                    ...record,
                    status:
                      record.status === "Rejected" ? "Draft" : record.status,
                    archived: !record.archived,
                  },
                  record.archived ? "Goal restored" : "Goal deleted",
                )
              )
                close();
            }}
          >
            {record.archived ? "Restore goal" : "Delete goal"}
          </button>
        )}
        <button type="button" onClick={close}>
          Close
        </button>
        {!locked && (
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save goal"}
          </button>
        )}
      </div>
    </form>
  );
}
