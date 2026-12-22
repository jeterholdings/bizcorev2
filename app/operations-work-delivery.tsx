"use client";
import { formatDate } from "../lib/date-format";
import { usePageHeroActions } from "./page-hero";
import { useState } from "react";
import type { Workspace, WorkRecord } from "@/lib/types";
import { canCenter } from "@/lib/config";
import {
  canManageOperations,
  deliveryModules,
  isProject,
  milestones,
  projectModule,
} from "@/lib/operations-center";
import { linkedIds } from "@/lib/executive";
import type { ExecutiveSave } from "./executive-goals";
import { SidePanel } from "./side-panel";
import { OperationsRecordEditor } from "./operations-record-editor";
export type DeliveryView = "Assignments" | "Projects" | "Delivery";
export function OperationsWorkDelivery({
  data,
  view,
  setView,
  busy,
  error,
  save,
  newTask,
  openTask,
  openRecord,
  tool,
  initialRecordId,
}: {
  data: Workspace;
  view: DeliveryView;
  setView: (view: DeliveryView) => void;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  newTask: (project?: WorkRecord) => void;
  openTask: (id: string) => void;
  openRecord: (record: WorkRecord) => void;
  tool: (page: string, caseId?: string) => void;
  initialRecordId?: string | null;
}) {
  const heroActive = usePageHeroActions({
    primary: canManageOperations(data.user)
      ? {
          label: "New project",
          icon: "plus",
          onClick: () => {
            setView("Projects");
            setEditor(projectModule);
          },
        }
      : { label: "New assignment", icon: "plus", onClick: () => newTask() },
    secondary: { label: "New assignment", onClick: () => newTask() },
  });
  const [editor, setEditor] = useState<WorkRecord | string | null>(
      () =>
        data.records.find((record) => record.id === initialRecordId) ?? null,
    ),
    [query, setQuery] = useState(""),
    [scope, setScope] = useState("Current");
  const records = data.records.filter((record) =>
    view === "Projects"
      ? isProject(record)
      : view === "Delivery" &&
        record.center === "Operations" &&
        deliveryModules.includes(record.module),
  );
  const visible = records.filter(
    (record) =>
      (scope === "Archived"
        ? record.archived
        : !record.archived &&
          (scope === "All" ||
            (scope === "Completed"
              ? record.status === "Completed"
              : record.status !== "Completed"))) &&
      `${record.title} ${record.description}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const person = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former team member";
  return (
    <>
      <section className="panel padded executive-intro">
        <div>
          <h2>Plan work. Deliver outcomes.</h2>
          <p>
            Assignments, projects, and delivery records share owners, deadlines,
            and the same supporting work.
          </p>
        </div>
        <div className="row">
          {!heroActive && (
            <button onClick={() => newTask()}>New assignment</button>
          )}
          {canManageOperations(data.user) && !heroActive && (
            <button
              className="primary"
              onClick={() => {
                setView("Projects");
                setEditor(projectModule);
              }}
            >
              New project
            </button>
          )}
          {canCenter(data.user, "Operations") && (
            <button
              onClick={() => {
                setView("Delivery");
                setEditor("Business Operations");
              }}
            >
              New delivery
            </button>
          )}
        </div>
      </section>
      <div className="tabs" aria-label="Work and delivery views">
        {(["Assignments", "Projects", "Delivery"] as const).map((value) => (
          <button
            key={value}
            aria-pressed={view === value}
            className={view === value ? "active" : ""}
            onClick={() => setView(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <details className="function-tools">
        <summary>Planning & service tools</summary>
        <div className="row">
          {canManageOperations(data.user) &&
            ["Import Assignments", "Weekly Delivery", "Planning Horizon"].map(
              (page) => (
                <button key={page} onClick={() => tool(page)}>
                  {page}
                </button>
              ),
            )}
          <button onClick={() => tool("Service Workflows")}>
            Service cases & templates
          </button>
        </div>
      </details>
      {view !== "Assignments" && (
        <section className="panel">
          <div className="toolbar executive-toolbar">
            <label>
              Search {view.toLowerCase()}
              <input
                aria-label={`Search ${view.toLowerCase()}`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label>
              Show
              <select
                aria-label="Work record status"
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
          </div>
          {visible.map((record) => {
            const work = data.tasks.filter((task) =>
                linkedIds(record.fields.linkedTaskIds).includes(task.id),
              ),
              plan = milestones(record.fields);
            return (
              <article className="executive-goal" key={record.id}>
                <div className="row between">
                  <h3>{record.title}</h3>
                  <span className="subtle-tag">{record.status}</span>
                </div>
                <p>{record.description}</p>
                <p>
                  {person(record.ownerId)} · Target:{" "}
                  {formatDate(record.dueDate)}
                </p>
                {view === "Projects" && (
                  <>
                    <p>
                      {record.fields.budget !== undefined
                        ? `Budget: $${Number(record.fields.budget).toFixed(2)} · `
                        : ""}
                      {record.fields.progress !== undefined
                        ? `Reported progress: ${record.fields.progress}%`
                        : ""}
                    </p>
                    {plan.length > 0 && (
                      <ol className="project-milestones">
                        {plan.map((item) => (
                          <li key={item.id}>
                            <span>
                              {item.done ? "✓" : "○"} {item.title}
                            </span>
                            {item.dueDate && (
                              <small>{formatDate(item.dueDate)}</small>
                            )}
                            {item.dependsOn && (
                              <small>
                                After:{" "}
                                {
                                  plan.find(
                                    (before) => before.id === item.dependsOn,
                                  )?.title
                                }
                              </small>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </>
                )}
                {view === "Delivery" && (
                  <p>
                    {record.module === "Service Delivery"
                      ? `${record.fields.client ?? "Customer"} · ${record.fields.service ?? "Service"}`
                      : String(record.fields.outcome ?? "")}
                  </p>
                )}
                <details>
                  <summary>
                    Supporting work ·{" "}
                    {work.filter((task) => task.status === "Done").length}/
                    {work.length} visible assignments completed
                  </summary>
                  <div className="row">
                    {work.map((task) => (
                      <button key={task.id} onClick={() => openTask(task.id)}>
                        {task.title} · {task.status}
                      </button>
                    ))}
                  </div>
                </details>
                {record.status === "Completed" &&
                  work.some(
                    (task) => !["Done", "Cancelled"].includes(task.status),
                  ) && (
                    <p className="info">
                      Supporting work has changed and needs review.
                    </p>
                  )}
                <div className="row">
                  <button onClick={() => setEditor(record)}>
                    Open {view === "Projects" ? "project" : "delivery"}
                  </button>
                  {view === "Projects" &&
                    canManageOperations(data.user) &&
                    !record.archived &&
                    ["Draft", "Active"].includes(record.status) && (
                      <button onClick={() => newTask(record)}>
                        Add assignment
                      </button>
                    )}
                </div>
              </article>
            );
          })}
          {!visible.length && (
            <div className="empty">
              <h3>No {view.toLowerCase()} match this view</h3>
              <p>
                Create an outcome with an accountable owner and connect its
                delivery work.
              </p>
            </div>
          )}
        </section>
      )}
      {view === "Delivery" && (
        <section className="panel padded">
          <h2>Customer service cases</h2>
          <p>
            These cases retain their existing customer records, steps, and
            evidence.
          </p>
          {data.serviceCases.map((item) => (
            <article className="business-line" key={item.id}>
              <div>
                <b>{item.title}</b>
                <small>
                  {person(item.ownerId)} · {item.status} ·{" "}
                  {
                    Object.values(item.progress).filter((step) => step.done)
                      .length
                  }
                  /{item.steps.length} steps
                </small>
              </div>
              <button onClick={() => tool("Service Workflows", item.id)}>
                Open service case
              </button>
            </article>
          ))}
          {!data.serviceCases.length && <p>No service cases yet.</p>}
          <button onClick={() => tool("Service Workflows")}>
            Manage service cases & templates
          </button>
        </section>
      )}
      {editor && (
        <SidePanel
          title={
            typeof editor === "string"
              ? `New ${editor === projectModule ? "project" : "delivery"}`
              : editor.title
          }
          close={() => setEditor(null)}
        >
          <OperationsRecordEditor
            data={data}
            record={typeof editor === "string" ? undefined : editor}
            module={typeof editor === "string" ? editor : editor.module}
            save={save}
            busy={busy}
            error={error}
            close={() => setEditor(null)}
          />
        </SidePanel>
      )}
    </>
  );
}
