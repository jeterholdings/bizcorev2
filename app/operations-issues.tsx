"use client";
import { formatDate } from "../lib/date-format";
import { usePageHeroActions } from "./page-hero";
import { useState } from "react";
import type { Workspace, WorkRecord } from "@/lib/types";
import { issueModule } from "@/lib/operations-center";
import { linkedIds } from "@/lib/executive";
import type { ExecutiveSave } from "./executive-goals";
import { SidePanel } from "./side-panel";
import { OperationsRecordEditor } from "./operations-record-editor";
export function OperationsIssues({
  data,
  busy,
  error,
  save,
  escalate,
  decision,
  openTask,
  openRecord,
  initialRecordId,
}: {
  data: Workspace;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  escalate: (record: WorkRecord) => void;
  decision: (id: string) => void;
  openTask: (id: string) => void;
  openRecord: (record: WorkRecord) => void;
  initialRecordId?: string | null;
}) {
  const heroActive = usePageHeroActions({
    primary: {
      label: "New issue",
      icon: "plus",
      onClick: () => setEditor("new"),
    },
    secondary: { label: "All issues", onClick: () => setScope("All") },
  });
  const [query, setQuery] = useState(""),
    [kind, setKind] = useState(""),
    [scope, setScope] = useState("Open"),
    [editor, setEditor] = useState<WorkRecord | "new" | null>(
      () =>
        data.records.find((record) => record.id === initialRecordId) ?? null,
    );
  const visible = data.records.filter(
    (record) =>
      record.center === "Operations" &&
      record.module === issueModule &&
      (scope === "Archived"
        ? record.archived
        : !record.archived &&
          (scope === "All" ||
            (scope === "Closed"
              ? record.status === "Completed"
              : record.status !== "Completed"))) &&
      (!kind || String(record.fields.kind ?? "Issue") === kind) &&
      `${record.title} ${record.description} ${record.fields.mitigation ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <section className="panel padded executive-intro">
        <div>
          <h2>Resolve problems. Prepare for risks.</h2>
          <p>
            An issue has happened; a risk may happen. Give each an owner, a
            response, and a review date. Escalate decisions without duplicating
            the underlying record.
          </p>
        </div>
        <button
          hidden={heroActive}
          className="primary"
          onClick={() => setEditor("new")}
        >
          New issue or risk
        </button>
      </section>
      <section className="panel">
        <div className="toolbar executive-toolbar">
          <label>
            Search issues and risks
            <input
              aria-label="Search issues and risks"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="filters">
            <label>
              Type
              <select
                aria-label="Issue type filter"
                value={kind}
                onChange={(event) => setKind(event.target.value)}
              >
                <option value="">Issues & risks</option>
                <option>Issue</option>
                <option>Risk</option>
              </select>
            </label>
            <label>
              Show
              <select
                aria-label="Issue status filter"
                value={scope}
                onChange={(event) => setScope(event.target.value)}
              >
                {["Open", "Closed", "All", "Archived"].map((value) => (
                  <option key={value} value={value}>
                    {value === "Archived" ? "Deleted" : value}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {visible.map((record) => {
          const requests = data.approvals.filter(
              (item) =>
                item.recordId === record.id && item.kind === "Escalation",
            ),
            pending = requests.find((item) => item.status === "Pending"),
            work = data.tasks.filter((task) =>
              linkedIds(record.fields.linkedTaskIds).includes(task.id),
            ),
            project = data.records.find(
              (item) => item.id === record.fields.projectId,
            );
          return (
            <article className="executive-decision" key={record.id}>
              <div className="row between">
                <h3>{record.title}</h3>
                <span className="subtle-tag">
                  {record.fields.kind ?? "Issue"} ·{" "}
                  {record.fields.severity ?? "Unrated"} ·{" "}
                  {record.status === "Completed" ? "Closed" : record.status}
                </span>
              </div>
              <p>{record.description}</p>
              <p>
                Owner:{" "}
                {data.users.find((person) => person.id === record.ownerId)
                  ?.name ?? "Former team member"}{" "}
                · Next review:{" "}
                {formatDate(String(record.fields.reviewOn ?? ""))}
              </p>
              <p>
                <strong>Response:</strong> {record.fields.mitigation}
              </p>
              {record.fields.resolution && (
                <p>
                  <strong>Closure rationale:</strong> {record.fields.resolution}
                </p>
              )}
              <div className="row">
                {work.map((task) => (
                  <button key={task.id} onClick={() => openTask(task.id)}>
                    {task.title} · {task.status}
                  </button>
                ))}
                {project && (
                  <button onClick={() => openRecord(project)}>
                    Project: {project.title}
                  </button>
                )}
              </div>
              <div className="row">
                <button onClick={() => setEditor(record)}>Open item</button>
                {pending ? (
                  <button onClick={() => decision(pending.id)}>
                    View pending executive decision
                  </button>
                ) : (
                  !record.archived &&
                  record.status !== "Completed" && (
                    <button disabled={busy} onClick={() => escalate(record)}>
                      Request executive decision
                    </button>
                  )
                )}
              </div>
              {requests.length > 0 && (
                <details>
                  <summary>
                    Executive decision history ({requests.length})
                  </summary>
                  {requests.map((item) => (
                    <div className="decision-note" key={item.id}>
                      <button onClick={() => decision(item.id)}>
                        {item.title} · {item.status}
                      </button>
                      {item.decisionNote && <p>{item.decisionNote}</p>}
                    </div>
                  ))}
                </details>
              )}
            </article>
          );
        })}
        {!visible.length && (
          <div className="empty">
            <h3>No issues or risks match this view</h3>
            <p>
              Record a problem or potential risk with its response and
              accountable owner.
            </p>
          </div>
        )}
      </section>
      {editor && (
        <SidePanel
          title={editor === "new" ? "New issue or risk" : "Issue or risk"}
          close={() => setEditor(null)}
        >
          <OperationsRecordEditor
            data={data}
            record={editor === "new" ? undefined : editor}
            module={issueModule}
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
