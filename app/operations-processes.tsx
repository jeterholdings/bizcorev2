"use client";
import { usePageHeroActions } from "./page-hero";
import { useState } from "react";
import type { Workspace, WorkRecord } from "@/lib/types";
import {
  canManageOperations,
  processModule,
  publishedProcess,
  procedureSteps,
} from "@/lib/operations-center";
import type { ExecutiveSave } from "./executive-goals";
import { SidePanel } from "./side-panel";
import { OperationsRecordEditor } from "./operations-record-editor";
export function OperationsProcesses({
  data,
  busy,
  error,
  save,
  start,
  openTask,
  initialRecordId,
}: {
  data: Workspace;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  start: (record: WorkRecord) => void;
  openTask: (id: string) => void;
  initialRecordId?: string | null;
}) {
  const heroActive = usePageHeroActions({
    primary: canManageOperations(data.user)
      ? { label: "New process", icon: "plus", onClick: () => setEditor("new") }
      : undefined,
    secondary: { label: "Archived processes", onClick: () => setArchive(true) },
  });
  const [query, setQuery] = useState(""),
    [archive, setArchive] = useState(false),
    [editor, setEditor] = useState<WorkRecord | "new" | null>(
      () =>
        data.records.find((record) => record.id === initialRecordId) ?? null,
    );
  const visible = data.records.filter(
    (record) =>
      record.center === "Operations" &&
      record.module === processModule &&
      record.archived === archive &&
      `${record.title} ${record.description}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <section className="panel padded executive-intro">
        <div>
          <h2>Make repeatable work clear.</h2>
          <p>
            Keep instructions, responsible roles, and supporting documents
            together. Starting work preserves the procedure revision and
            checklist.
          </p>
        </div>
        {canManageOperations(data.user) && !heroActive && (
          <button className="primary" onClick={() => setEditor("new")}>
            New process
          </button>
        )}
      </section>
      <section className="panel">
        <div className="toolbar executive-toolbar">
          <label>
            Search processes
            <input
              aria-label="Search processes"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button onClick={() => setArchive(!archive)}>
            {archive ? "Show current processes" : "Show archived processes"}
          </button>
        </div>
        {visible.map((record) => {
          const runs = data.tasks.filter(
            (task) => task.processRecordId === record.id,
          );
          return (
            <article className="executive-goal" key={record.id}>
              <div className="row between">
                <h3>{record.title}</h3>
                <span className="subtle-tag">
                  Revision {record.fields.revision} · {record.status}
                </span>
              </div>
              <p>{record.description}</p>
              {record.fields.roles && (
                <p>Responsible roles: {record.fields.roles}</p>
              )}
              <ol>
                {procedureSteps(record.fields).map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
              {record.fields.documentation && (
                <a
                  href={String(record.fields.documentation)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open supporting document
                </a>
              )}
              <div className="row">
                <button onClick={() => setEditor(record)}>
                  {canManageOperations(data.user)
                    ? "Open process"
                    : "View process"}
                </button>
                {publishedProcess(record) && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => start(record)}
                  >
                    Start work from process
                  </button>
                )}
              </div>
              {runs.length > 0 && (
                <details>
                  <summary>
                    Work started from this process ({runs.length})
                  </summary>
                  <div className="row">
                    {runs.map((task) => (
                      <button key={task.id} onClick={() => openTask(task.id)}>
                        {task.title} · revision {task.processRevision} ·{" "}
                        {task.status}
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </article>
          );
        })}
        {!visible.length && (
          <div className="empty">
            <h3>No processes match this view</h3>
            <p>
              A short checklist is enough to start documenting repeatable work.
            </p>
          </div>
        )}
      </section>
      {editor && (
        <SidePanel
          title={editor === "new" ? "New process" : "Process definition"}
          close={() => setEditor(null)}
        >
          <OperationsRecordEditor
            data={data}
            record={editor === "new" ? undefined : editor}
            module={processModule}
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
