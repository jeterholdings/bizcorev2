"use client";
import { usePageHeroActions } from "./page-hero";
import { useEffect, useState, type FormEvent } from "react";
import type { Approval, Workspace, WorkRecord } from "@/lib/types";
import {
  executiveDecisions,
  executivePriorities,
  decisionKinds,
} from "@/lib/executive";
import { isExecutive } from "@/lib/config";
import { SidePanel } from "./side-panel";
import type { ExecutiveSave } from "./executive-goals";

export function ExecutiveDecisions({
  data,
  busy,
  error,
  save,
  request,
  review,
  openRecord,
  openTask,
  focusId,
}: {
  data: Workspace;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  request: () => void;
  review: (approval: Approval) => void;
  openRecord: (record: WorkRecord) => void;
  openTask: (id: string) => void;
  focusId?: string | null;
}) {
  const heroActive = usePageHeroActions({
    primary: isExecutive(data.user)
      ? {
          label: "Record decision",
          icon: "plus",
          onClick: () => setEditor("new"),
        }
      : { label: "Request decision", icon: "plus", onClick: request },
    secondary: {
      label: isExecutive(data.user) ? "Request decision" : "All decisions",
      onClick: isExecutive(data.user) ? request : () => setStatus("All"),
    },
  });
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(focusId ? "All" : "Needs a decision"),
    [kind, setKind] = useState(""),
    [center, setCenter] = useState(""),
    [mine, setMine] = useState(false),
    [editor, setEditor] = useState<WorkRecord | "new" | null>(null);
  const items = executiveDecisions(data);
  const visible = items.filter(
    (item) =>
      (!query ||
        `${item.title} ${item.description}`
          .toLowerCase()
          .includes(query.toLowerCase())) &&
      (status === "All" ||
        (status === "Needs a decision"
          ? ["Pending", "Open"].includes(item.status)
          : item.status === status)) &&
      (!kind || item.kind === kind) &&
      (!center || item.center === center) &&
      (!mine || item.responsibleId === data.user.id),
  );
  useEffect(() => {
    if (!focusId) return;
    setStatus("All");
    setQuery("");
    setKind("");
    setCenter("");
    setMine(false);
  }, [focusId]);
  useEffect(() => {
    if (!focusId) return;
    const element = document.getElementById(`decision-${focusId}`);
    element?.focus();
    element?.scrollIntoView?.({ block: "nearest" });
  }, [focusId, status]);
  const person = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former team member";
  return (
    <>
      <section className="panel padded executive-intro">
        <div>
          <h2>Decisions, with their context.</h2>
          <p>
            Review requests and escalations, record outcomes, and keep each
            decision connected to its source.
          </p>
        </div>
        <div className="row">
          {!heroActive && <button onClick={request}>Request decision</button>}
          {isExecutive(data.user) && !heroActive && (
            <button className="primary" onClick={() => setEditor("new")}>
              Record decision
            </button>
          )}
        </div>
      </section>
      <section className="panel">
        <div className="toolbar executive-toolbar">
          <label>
            Search decisions
            <input
              aria-label="Search decisions"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="filters">
            <label>
              Show
              <select
                aria-label="Decision status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                {[
                  "Needs a decision",
                  "All",
                  "Pending",
                  "Open",
                  "Approved",
                  "Rejected",
                  "Recorded",
                ].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Type
              <select
                aria-label="Decision type filter"
                value={kind}
                onChange={(event) => setKind(event.target.value)}
              >
                <option value="">All types</option>
                {[
                  ...new Set([
                    ...decisionKinds,
                    ...items.map((item) => item.kind),
                  ]),
                ].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Center
              <select
                aria-label="Decision center filter"
                value={center}
                onChange={(event) => setCenter(event.target.value)}
              >
                <option value="">All centers</option>
                {[...new Set(items.map((item) => item.center))].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={mine}
                onChange={(event) => setMine(event.target.checked)}
              />
              Assigned to me
            </label>
          </div>
        </div>
        <div className="approval-list">
          {visible.map((item) => {
            const source = data.records.find(
                (record) => record.id === item.sourceRecordId,
              ),
              task = data.tasks.find(
                (record) => record.id === item.sourceTaskId,
              );
            return (
              <article
                className={`executive-decision ${focusId === item.id ? "focused-decision" : ""}`}
                id={`decision-${item.id}`}
                key={item.id}
                tabIndex={-1}
                aria-label={`Decision: ${item.title}`}
              >
                <div className="row between">
                  <h3>{item.title}</h3>
                  <span className="subtle-tag">
                    {item.kind} · {item.status} · {item.priority}
                  </span>
                </div>
                <p className="preserve">{item.description}</p>
                <p>
                  {item.center} ·{" "}
                  {item.approval ? "Reviewer" : "Accountable owner"}:{" "}
                  {person(item.responsibleId)}
                  {item.approval
                    ? ` · Requested by ${person(item.approval.requesterId)}`
                    : ""}
                </p>
                <small>
                  {item.approval ? "Requested" : "Updated"}{" "}
                  {new Date(item.date).toLocaleDateString(undefined, {
                    dateStyle: "medium",
                  })}
                </small>
                <div className="row">
                  {source && (
                    <button onClick={() => openRecord(source)}>
                      Open source: {source.title}
                    </button>
                  )}
                  {task && (
                    <button onClick={() => openTask(task.id)}>
                      Open assignment: {task.title}
                    </button>
                  )}
                  {item.approval?.status === "Pending" &&
                    item.approval.approverId === data.user.id &&
                    (isExecutive(data.user) ||
                      data.user.role === "OPERATIONS_MANAGER") && (
                      <button
                        className="primary"
                        onClick={() => review(item.approval!)}
                      >
                        Review request
                      </button>
                    )}
                  {item.record && isExecutive(data.user) && (
                    <button onClick={() => setEditor(item.record!)}>
                      {item.status === "Open"
                        ? "Record outcome"
                        : "View recorded decision"}
                    </button>
                  )}
                </div>
                {item.approval?.decisionNote && (
                  <div className="decision-note">
                    <strong>Decision rationale</strong>
                    <p>{item.approval.decisionNote}</p>
                    {item.approval.decidedAt && (
                      <small>
                        Decided{" "}
                        {new Date(item.approval.decidedAt).toLocaleString()}
                      </small>
                    )}
                  </div>
                )}
                {item.record?.fields.outcome && (
                  <div className="decision-note">
                    <strong>Outcome</strong>
                    <p>{item.record.fields.outcome}</p>
                  </div>
                )}
                {item.record?.fields.rationale && (
                  <p>
                    <strong>Rationale:</strong> {item.record.fields.rationale}
                  </p>
                )}
              </article>
            );
          })}
        </div>
        {!visible.length && (
          <div className="empty">
            <h3>No decisions match this view</h3>
            <p>
              Incoming requests and escalations appear here. Change the filters
              to review past outcomes.
            </p>
          </div>
        )}
      </section>
      {editor && (
        <SidePanel
          title={
            editor === "new" ? "Record business decision" : "Business decision"
          }
          close={() => setEditor(null)}
        >
          <RecordedDecisionForm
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
function RecordedDecisionForm({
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
  const fields = record?.fields ?? {},
    locked = !!record && ["In review", "Approved"].includes(record.status);
  const source = fields.sourceRecordId
    ? `record:${fields.sourceRecordId}`
    : fields.sourceTaskId
      ? `task:${fields.sourceTaskId}`
      : "";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget),
      [type, id] = String(form.get("source") ?? "").split(":");
    if (
      await save(
        "executive-decisions",
        {
          id: record?.id,
          version: record?.version,
          title: form.get("title"),
          description: form.get("description"),
          ownerId: form.get("ownerId"),
          status: "Completed",
          dueDate: record?.dueDate,
          archived: false,
          fields: {
            ...fields,
            kind: form.get("kind"),
            rationale: form.get("rationale"),
            outcome: form.get("outcome"),
            priority: form.get("priority"),
            sourceRecordId: type === "record" ? id : "",
            sourceTaskId: type === "task" ? id : "",
          },
        },
        "Decision recorded",
      )
    )
      close();
  }
  return (
    <form onSubmit={submit} className="edit-form">
      <fieldset disabled={busy || locked} className="executive-form">
        <label>
          Decision title
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={record?.title}
            autoFocus
          />
        </label>
        <label>
          Context
          <textarea
            name="description"
            rows={3}
            defaultValue={record?.description}
          />
        </label>
        <div className="form-grid">
          <label>
            Type
            <select
              aria-label="Type"
              name="kind"
              defaultValue={String(fields.kind ?? "Decision")}
            >
              {[
                ...new Set([
                  "Decision",
                  "Escalation",
                  ...(fields.kind ? [String(fields.kind)] : []),
                ]),
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              aria-label="Priority"
              name="priority"
              defaultValue={String(fields.priority ?? "Normal")}
            >
              {executivePriorities.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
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
                </option>
              ))}
          </select>
        </label>
        <label>
          Supporting source
          <select
            aria-label="Supporting source"
            name="source"
            defaultValue={source}
          >
            <option value="">No linked source</option>
            <optgroup label="Assignments">
              {data.tasks.map((task) => (
                <option key={task.id} value={`task:${task.id}`}>
                  {task.title}
                </option>
              ))}
            </optgroup>
            <optgroup label="Goals and business records">
              {data.records
                .filter(
                  (item) =>
                    item.id !== record?.id &&
                    (!item.archived || item.id === fields.sourceRecordId),
                )
                .map((item) => (
                  <option key={item.id} value={`record:${item.id}`}>
                    {item.title} · {item.center}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
        <label>
          Outcome
          <textarea
            name="outcome"
            required
            rows={3}
            defaultValue={String(fields.outcome ?? "")}
          />
        </label>
        <label>
          Decision rationale
          <textarea
            name="rationale"
            required
            rows={4}
            defaultValue={String(fields.rationale ?? "")}
          />
        </label>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" onClick={close}>
          Close
        </button>
        {!locked && (
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save decision"}
          </button>
        )}
      </div>
    </form>
  );
}
