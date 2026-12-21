"use client";
import { DateInput } from "./date-input";
import { useState, type FormEvent } from "react";
import type { Workspace, WorkRecord } from "@/lib/types";
import { canCenter, isExecutive, manages } from "@/lib/config";
import {
  canManageOperations,
  issueModule,
  milestones,
  processModule,
  projectModule,
  procedureSteps,
  type Milestone,
} from "@/lib/operations-center";
import { linkedIds } from "@/lib/executive";
import type { ExecutiveSave } from "./executive-goals";
export function OperationsRecordEditor({
  data,
  record,
  module: initialModule,
  save,
  busy,
  error,
  close,
}: {
  data: Workspace;
  record?: WorkRecord;
  module: string;
  save: ExecutiveSave;
  busy: boolean;
  error: string;
  close: () => void;
}) {
  const [module, setModule] = useState(record?.module ?? initialModule),
    [plan, setPlan] = useState<Milestone[]>(milestones(record?.fields ?? {}));
  const fields = record?.fields ?? {},
    project = module === projectModule,
    process = module === processModule,
    issue = module === issueModule;
  const locked =
    (!!record && ["In review", "Approved"].includes(record.status)) ||
    ([projectModule, processModule].includes(module)
      ? !canManageOperations(data.user)
      : !canCenter(data.user, "Operations"));
  const people = data.users.filter(
    (user) =>
      user.id === record?.ownerId ||
      (user.active &&
        canCenter(user, "Operations") &&
        (manages(data.user) ||
          isExecutive(data.user) ||
          user.id === data.user.id)),
  );
  const changeMilestone = (index: number, changes: Partial<Milestone>) =>
    setPlan((current) =>
      current.map((item, i) => (i === index ? { ...item, ...changes } : item)),
    );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details: Record<string, unknown> = { ...fields };
    for (const [key, value] of form.entries())
      if (key.startsWith("field:")) details[key.slice(6)] = value;
    if (
      [
        projectModule,
        issueModule,
        "Business Operations",
        "Service Delivery",
      ].includes(module)
    )
      details.linkedTaskIds = form.getAll("field:linkedTaskIds");
    if (project) details.milestones = JSON.stringify(plan);
    if (module === "Service Delivery")
      details.client =
        data.contacts.find((contact) => contact.id === details.contactId)
          ?.name ??
        fields.client ??
        "";
    if (
      await save(
        "operations-records",
        {
          id: record?.id,
          version: record?.version,
          module,
          title: form.get("title"),
          description: form.get("description"),
          ownerId: form.get("ownerId"),
          dueDate: form.get("dueDate"),
          status: form.get("status"),
          archived: record?.archived ?? false,
          fields: details,
        },
        `${project ? "Project" : process ? "Process" : issue ? "Issue or risk" : "Delivery"} saved`,
      )
    )
      close();
  }
  return (
    <form className="edit-form" onSubmit={submit}>
      {locked && (
        <p className="info">
          {record && ["In review", "Approved"].includes(record.status)
            ? "This record is locked by its approval history."
            : "You can view this plan. An authorized Operations manager maintains it."}
        </p>
      )}
      <fieldset disabled={busy || locked} className="executive-form">
        {!project && !process && !issue && !record && (
          <label>
            Delivery type
            <select
              aria-label="Delivery type"
              value={module}
              onChange={(event) => setModule(event.target.value)}
            >
              <option value="Business Operations">General delivery</option>
              <option value="Service Delivery">Customer service</option>
            </select>
          </label>
        )}
        <label>
          {project
            ? "Project"
            : process
              ? "Process"
              : issue
                ? "Issue or risk"
                : "Delivery"}{" "}
          title
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={record?.title}
            autoFocus
          />
        </label>
        <label>
          {project
            ? "Intended outcome"
            : process
              ? "Instructions and context"
              : "Context"}
          <textarea
            name="description"
            required={project}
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
              {people.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {issue ? "Response target date" : "Target date"}
            <DateInput
              name="dueDate"
              type="date"
              required={project}
              defaultValue={record?.dueDate?.slice(0, 10) ?? ""}
            />
          </label>
        </div>
        {project && (
          <>
            <div className="form-grid">
              <label>
                Budget (USD)
                <input
                  type="number"
                  min={0}
                  step="any"
                  name="field:budget"
                  defaultValue={fields.budget ?? ""}
                />
              </label>
              <label>
                Reported progress (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  name="field:progress"
                  defaultValue={fields.progress ?? 0}
                />
              </label>
            </div>
            <h3>Milestones & dependencies</h3>
            <p>
              A milestone can depend on an earlier milestone. Complete that
              prerequisite before marking it done.
            </p>
            {plan.map((item, index) => (
              <fieldset className="milestone-editor" key={item.id}>
                <legend>Milestone {index + 1}</legend>
                <label>
                  Milestone {index + 1} title
                  <input
                    required
                    maxLength={200}
                    value={item.title}
                    onChange={(event) =>
                      changeMilestone(index, { title: event.target.value })
                    }
                  />
                </label>
                <div className="form-grid">
                  <label>
                    Milestone {index + 1} date
                    <DateInput
                      type="date"
                      value={item.dueDate}
                      onChange={(event) =>
                        changeMilestone(index, { dueDate: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Milestone {index + 1} prerequisite
                    <select
                      aria-label={`Milestone ${index + 1} prerequisite`}
                      value={item.dependsOn}
                      onChange={(event) =>
                        changeMilestone(index, {
                          dependsOn: event.target.value,
                        })
                      }
                    >
                      <option value="">No prerequisite</option>
                      {plan.slice(0, index).map((before) => (
                        <option key={before.id} value={before.id}>
                          {before.title || "Untitled milestone"}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={
                      !item.done &&
                      !!item.dependsOn &&
                      !plan.find((before) => before.id === item.dependsOn)?.done
                    }
                    onChange={(event) =>
                      changeMilestone(index, { done: event.target.checked })
                    }
                  />
                  Milestone {index + 1} completed
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setPlan((current) =>
                      current
                        .filter((entry) => entry.id !== item.id)
                        .map((entry) =>
                          entry.dependsOn === item.id
                            ? { ...entry, dependsOn: "", done: false }
                            : entry,
                        ),
                    )
                  }
                >
                  Remove milestone {index + 1}
                </button>
              </fieldset>
            ))}
            <button
              type="button"
              disabled={plan.length >= 40}
              onClick={() =>
                setPlan((current) => [
                  ...current,
                  {
                    id: crypto.randomUUID(),
                    title: "",
                    dueDate: "",
                    done: false,
                    dependsOn: "",
                  },
                ])
              }
            >
              Add milestone
            </button>
          </>
        )}
        {process && (
          <>
            <label>
              Procedure steps
              <textarea
                name="field:steps"
                required
                rows={7}
                defaultValue={String(fields.steps ?? "")}
                placeholder={
                  "Confirm the request\nPrepare the work\nCheck the result"
                }
              />
            </label>
            <p>
              Enter one step per line. New runs use a snapshot of these steps.
            </p>
            <div className="form-grid">
              <label>
                Revision
                <input
                  name="field:revision"
                  required
                  defaultValue={fields.revision ?? "1"}
                />
              </label>
              <label>
                Require completion evidence
                <select
                  aria-label="Require completion evidence"
                  name="field:evidenceRequired"
                  defaultValue={String(fields.evidenceRequired ?? "No")}
                >
                  <option>No</option>
                  <option>Yes</option>
                </select>
              </label>
            </div>
            <label>
              Responsible roles
              <input name="field:roles" defaultValue={fields.roles ?? ""} />
            </label>
            <label>
              Supporting document URL
              <input
                type="url"
                name="field:documentation"
                defaultValue={fields.documentation ?? ""}
              />
            </label>
          </>
        )}
        {issue && (
          <>
            <div className="form-grid">
              <label>
                Type
                <select
                  aria-label="Issue or risk type"
                  name="field:kind"
                  defaultValue={String(fields.kind ?? "Issue")}
                >
                  <option>Issue</option>
                  <option>Risk</option>
                </select>
              </label>
              <label>
                Severity
                <select
                  aria-label="Severity"
                  name="field:severity"
                  defaultValue={String(fields.severity ?? "Medium")}
                >
                  {["Low", "Medium", "High", "Critical"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Response or mitigation
              <textarea
                name="field:mitigation"
                rows={4}
                required
                defaultValue={fields.mitigation ?? ""}
              />
            </label>
            <label>
              Next review
              <DateInput
                type="date"
                name="field:reviewOn"
                defaultValue={String(fields.reviewOn ?? "").slice(0, 10)}
              />
            </label>
            <label>
              Affected project
              <select
                aria-label="Affected project"
                name="field:projectId"
                defaultValue={String(fields.projectId ?? "")}
              >
                <option value="">No linked project</option>
                {data.records
                  .filter(
                    (item) =>
                      item.module === projectModule &&
                      (!item.archived || item.id === fields.projectId),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Resolution or closure rationale
              <textarea
                name="field:resolution"
                rows={3}
                defaultValue={fields.resolution ?? ""}
              />
            </label>
            <p>
              Add the resolution or accepted risk response before marking this
              item completed.
            </p>
          </>
        )}
        {module === "Business Operations" && (
          <label>
            Delivery outcome
            <input
              name="field:outcome"
              required
              defaultValue={fields.outcome ?? ""}
            />
          </label>
        )}
        {module === "Service Delivery" && (
          <>
            <label>
              Customer
              <select
                aria-label="Customer"
                name="field:contactId"
                required={!record || !!fields.contactId}
                defaultValue={String(fields.contactId ?? "")}
              >
                <option value="">
                  {fields.client
                    ? `Existing customer: ${fields.client}`
                    : "Choose a customer"}
                </option>
                {data.contacts
                  .filter(
                    (contact) =>
                      contact.stage === "Client" && !contact.archived,
                  )
                  .map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Service
              <input
                name="field:service"
                required
                defaultValue={fields.service ?? ""}
              />
            </label>
            <label>
              Reference
              <input
                name="field:reference"
                defaultValue={fields.reference ?? ""}
              />
            </label>
          </>
        )}
        {!process && (
          <label>
            {issue ? "Affected assignments" : "Supporting assignments"}
            <select
              aria-label={
                issue ? "Affected assignments" : "Supporting assignments"
              }
              name="field:linkedTaskIds"
              multiple
              size={4}
              defaultValue={linkedIds(fields.linkedTaskIds)}
            >
              {data.tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title} · {task.center}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Status
          <select
            aria-label="Record status"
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
                  record.archived ? "Record restored" : "Record archived",
                )
              )
                close();
            }}
          >
            {record.archived ? "Restore" : "Archive"}
          </button>
        )}
        <button type="button" onClick={close}>
          Close
        </button>
        {!locked && (
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        )}
      </div>
    </form>
  );
}
