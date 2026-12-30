"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Circle, Flag, ListTodo, Plus, X } from "lucide-react";
import type { Workspace, WorkRecord } from "../lib/types";
import {
  availableCenters,
  canAction,
  canCenter,
  centers,
  isExecutive,
  manages,
  scopeAllows,
} from "../lib/config";
import {
  defaultStatusOptions,
  submissionStatus,
} from "../lib/task-collaboration";
import {
  readTaskCustomization,
  type FieldValue,
} from "../lib/task-customization";
import { DateInput } from "./date-input";
import { CustomFieldInput } from "./task-properties";
import { TaskStatusPicker, type TaskStatusSave } from "./task-status";
import { TaskDetailShell } from "./task-detail-shell";
import { TaskTextEditor } from "./task-rich-text";

function CreateField({
  label,
  children,
  hint,
}: {
  label: string;
  children: (id: string) => ReactNode;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="tc-field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small>{hint}</small>}
    </div>
  );
}
export function TaskCreatePopup({
  data,
  center,
  sourceProject,
  sourceProcess,
  processRunKey,
  busy,
  error,
  save,
  close,
}: {
  data: Workspace;
  center: string;
  sourceProject?: WorkRecord;
  sourceProcess?: WorkRecord;
  processRunKey?: string;
  busy: boolean;
  error: string;
  save: TaskStatusSave;
  close: () => void;
}) {
  const config = readTaskCustomization(data.taskCustomization),
    user = data.user;
  const initialCenter = sourceProcess?.center ?? center;
  const executive = isExecutive(user);
  const managerFor = (area: string) =>
    executive ||
    (manages(user) &&
      (canCenter(user, area) ||
        (user.role === "OPERATIONS_MANAGER" &&
          !["Executive", "HR", "Finance"].includes(area))));
  const centerOptions = (
    executive
      ? centers
      : user.role === "OPERATIONS_MANAGER"
        ? centers.filter(
            (area) => !["Executive", "HR", "Finance"].includes(area),
          )
        : availableCenters(user)
  ).filter((area) => canAction(user, area, "create"));
  const permitted = (area: string) =>
    data.users.filter(
      (person) =>
        person.active &&
        canAction(person, area, "view") &&
        scopeAllows(person, area, {
          assigneeId: person.id,
          assigneeIds: [person.id],
          creatorId: user.id,
        }) &&
        (managerFor(area)
          ? executive ||
            user.role === "OPERATIONS_MANAGER" ||
            canCenter(person, area)
          : person.id === user.id),
    );
  const initial = useRef({
    title: sourceProcess?.title ?? "",
    description: sourceProject?.description ?? "",
    center: initialCenter,
    assigneeId:
      (managerFor(initialCenter)
        ? permitted(initialCenter).find(
            (person) => person.center === initialCenter,
          )?.id
        : user.id) ??
      permitted(initialCenter)[0]?.id ??
      "",
    assigneeIds: [] as string[],
    priority: "Normal",
    dueDate: "",
    startDate: "",
    recurrence: "None",
    estimatedHours: "0",
    evidence: "",
    delayReason: "",
    taskType: config.types[0] ?? "Task",
    tags: [] as string[],
    customFields: Object.fromEntries(
      config.fields
        .filter((field) => field.defaultValue !== undefined)
        .map((field) => [field.id, field.defaultValue!]),
    ) as Record<string, FieldValue>,
  });
  const [draft, setDraft] = useState(initial.current),
    [tag, setTag] = useState(""),
    [preview, setPreview] = useState(false),
    [statusDirty, setStatusDirty] = useState(false),
    [confirmClose, setConfirmClose] = useState(false),
    [saving, setSaving] = useState(false),
    [localError, setLocalError] = useState("");
  const isSaving = useRef(false);
  const dirty =
      statusDirty ||
      !!tag ||
      JSON.stringify(draft) !== JSON.stringify(initial.current),
    pending = busy || saving;
  const update = <K extends keyof typeof draft>(
    key: K,
    value: (typeof draft)[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));
  const people = permitted(draft.center);
  const collaborators = data.users.filter(
    (person) =>
      person.active &&
      canAction(person, draft.center, "view") &&
      scopeAllows(person, draft.center, {
        assigneeId: draft.assigneeId,
        assigneeIds: [draft.assigneeId, person.id],
        creatorId: user.id,
      }),
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function requestClose() {
    if (dirty || busy || isSaving.current) setConfirmClose(true);
    else close();
  }
  function addTag() {
    const value = tag.trim();
    if (value && !draft.tags.includes(value) && draft.tags.length < 20)
      update("tags", [...draft.tags, value]);
    setTag("");
  }
  return (
    <TaskDetailShell
      layout="modal"
      label="Create task"
      className="task-create-popup"
      initialFocus='[name="title"]'
      close={requestClose}
      header={
        <header className="tp-header">
          <div className="tp-breadcrumb">
            <ListTodo size={16} />
            <span>
              {data.businesses.find(
                (business) => business.id === data.activeBusinessId,
              )?.name ?? "Workspace"}
            </span>
            <span>/</span>
            <span>{draft.center}</span>
            <span>/</span>
            <strong>New task</strong>
          </div>
          <button
            className="tp-icon tp-close"
            aria-label="Close create task"
            onClick={requestClose}
          >
            <X size={18} />
          </button>
        </header>
      }
    >
      {confirmClose && (
        <div className="tp-close-confirm" role="alert">
          <strong>
            {pending ? "Your task is saving." : "Discard this task draft?"}
          </strong>
          <span>
            {pending
              ? "Wait for saving to finish before closing."
              : "Your unsaved task details will be lost."}
          </span>
          <button onClick={() => setConfirmClose(false)}>Keep editing</button>
          <button className="tp-danger" disabled={pending} onClick={close}>
            Discard draft
          </button>
        </div>
      )}
      <form
        className="tc-form"
        onInvalidCapture={(event) => {
          const section = (event.target as HTMLElement).closest("details");
          if (section) section.open = true;
        }}
        onSubmit={async (event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (isSaving.current || busy) return;
          isSaving.current = true;
          setSaving(true);
          setLocalError("");
          const form = new FormData(event.currentTarget);
          try {
            const result = await save(
              "tasks",
              {
                ...draft,
                title: draft.title.trim(),
                estimatedHours: Number(draft.estimatedHours),
                businessId: data.activeBusinessId,
                status: submissionStatus(
                  String(form.get("status")),
                  data.taskStatusOptions ?? defaultStatusOptions,
                  user,
                ),
                assigneeIds: [
                  ...new Set([draft.assigneeId, ...draft.assigneeIds]),
                ],
                tags: [
                  ...new Set([
                    ...draft.tags,
                    ...(tag.trim() ? [tag.trim()] : []),
                  ]),
                ],
                ...(sourceProcess
                  ? {
                      processId: sourceProcess.id,
                      processVersion: sourceProcess.version,
                      processRunKey,
                    }
                  : {}),
                ...(sourceProject
                  ? {
                      projectId: sourceProject.id,
                      projectVersion: sourceProject.version,
                    }
                  : {}),
              },
              "Task created",
            );
            if (result) close();
            else
              setLocalError(
                "Unable to create the task. Your draft is retained; try again.",
              );
          } catch (failure) {
            setLocalError((failure as Error).message);
          } finally {
            isSaving.current = false;
            setSaving(false);
          }
        }}
      >
        <fieldset className="tc-fields" disabled={pending}>
          <div className="tc-body">
            <main className="tc-main" aria-label="New task content">
              <div className="tp-title-meta">
                <span>
                  <Circle size={11} />
                  {draft.taskType}
                </span>
                <span>Created by {user.name}</span>
              </div>
              <input
                className="tc-title-input"
                name="title"
                aria-label="Task title"
                placeholder="Task name"
                value={draft.title}
                maxLength={200}
                required
                onChange={(event) => update("title", event.target.value)}
              />
              {(sourceProcess || sourceProject) && (
                <div className="tc-source">
                  <ListTodo size={16} />
                  <div>
                    <strong>
                      {sourceProcess
                        ? `From process: ${sourceProcess.title}`
                        : `Project: ${sourceProject!.title}`}
                    </strong>
                    <p>
                      {sourceProcess
                        ? `Revision ${sourceProcess.fields.revision ?? sourceProcess.version} · Steps and instructions will be saved with this task.`
                        : "This task will be linked to the project."}
                    </p>
                  </div>
                </div>
              )}
              <section className="tc-description">
                <h2>Description</h2>
                <TaskTextEditor
                  label="Description"
                  value={draft.description}
                  onChange={(value) => update("description", value)}
                  maxLength={10000}
                  preview={preview}
                  onPreview={() => setPreview(!preview)}
                />
              </section>
              <details className="tp-section" open={config.fields.length > 0}>
                <summary>
                  <ChevronDown size={14} />
                  Custom fields<small>{config.fields.length}</small>
                </summary>
                <div className="tp-section-body">
                  {config.fields.length ? (
                    config.fields.map((field) => (
                      <div className="tc-custom-field" key={field.id}>
                        <span>
                          {field.name}
                          {field.required && <small> *</small>}
                        </span>
                        <CustomFieldInput
                          field={field}
                          data={data}
                          value={draft.customFields[field.id]}
                          values={draft.customFields}
                          onChange={(value) =>
                            update("customFields", {
                              ...draft.customFields,
                              [field.id]: value,
                            })
                          }
                        />
                        {field.description && (
                          <small>{field.description}</small>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="tp-empty">
                      No custom fields configured for this business.
                    </p>
                  )}
                </div>
              </details>
              <details className="tp-section">
                <summary>
                  <ChevronDown size={14} />
                  Delivery & blockers
                </summary>
                <div className="tp-section-body tc-extra-fields">
                  <CreateField label="Delivery link (optional)">
                    {(id) => (
                      <input
                        id={id}
                        type="url"
                        name="evidence"
                        placeholder="https://"
                        value={draft.evidence}
                        maxLength={2000}
                        onChange={(event) =>
                          update("evidence", event.target.value)
                        }
                      />
                    )}
                  </CreateField>
                  <CreateField label="Delay / blocker reason">
                    {(id) => (
                      <textarea
                        id={id}
                        name="delayReason"
                        value={draft.delayReason}
                        maxLength={10000}
                        rows={2}
                        onChange={(event) =>
                          update("delayReason", event.target.value)
                        }
                      />
                    )}
                  </CreateField>
                  <p className="tp-empty">
                    Complete work directly or submit it for CEO review. A
                    delivery link is optional.
                  </p>
                </div>
              </details>
            </main>
            <aside className="tc-properties" aria-label="New task properties">
              <h2>Properties</h2>
              <CreateField label="Status">
                {(id) => (
                  <TaskStatusPicker
                    id={id}
                    name="status"
                    data={data}
                    save={save}
                    busy={pending}
                    onChange={() => setStatusDirty(true)}
                  />
                )}
              </CreateField>
              <CreateField label="Center">
                {(id) => (
                  <select
                    id={id}
                    name="center"
                    value={draft.center}
                    onChange={(event) => {
                      const area = event.target.value,
                        candidates = permitted(area);
                      const primary = candidates.some(
                        (person) => person.id === draft.assigneeId,
                      )
                        ? draft.assigneeId
                        : (candidates.find((person) => person.center === area)
                            ?.id ??
                          candidates[0]?.id ??
                          "");
                      setDraft((current) => ({
                        ...current,
                        center: area,
                        assigneeId: primary,
                        assigneeIds: current.assigneeIds.filter((value) => {
                          const person = data.users.find(
                            (user) => user.id === value,
                          );
                          return person && canAction(person, area, "view");
                        }),
                      }));
                    }}
                  >
                    {centerOptions.map((area) => (
                      <option key={area}>{area}</option>
                    ))}
                  </select>
                )}
              </CreateField>
              <CreateField label="Assigned to">
                {(id) => (
                  <select
                    id={id}
                    name="assigneeId"
                    value={draft.assigneeId}
                    required
                    onChange={(event) =>
                      update("assigneeId", event.target.value)
                    }
                  >
                    {!people.length && (
                      <option value="">No eligible assignees</option>
                    )}
                    {people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name} · {person.center}
                      </option>
                    ))}
                  </select>
                )}
              </CreateField>
              <CreateField label="Priority">
                {(id) => (
                  <div className="tc-icon-input">
                    <Flag size={14} />
                    <select
                      id={id}
                      name="priority"
                      value={draft.priority}
                      onChange={(event) =>
                        update("priority", event.target.value)
                      }
                    >
                      {["Low", "Normal", "High", "Critical"].map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </div>
                )}
              </CreateField>
              <CreateField
                label="Repeat"
                hint="The next dated occurrence is created after this task is completed. Choose None to stop repeating."
              >
                {(id) => (
                  <select
                    id={id}
                    value={draft.recurrence}
                    onChange={(event) =>
                      update("recurrence", event.target.value)
                    }
                  >
                    {["None", "Daily", "Weekly", "Monthly"].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                )}
              </CreateField>
              <CreateField label="Start date">
                {(id) => (
                  <DateInput
                    id={id}
                    name="startDate"
                    type="date"
                    value={draft.startDate}
                    onChange={(event) =>
                      update("startDate", event.target.value)
                    }
                  />
                )}
              </CreateField>
              <CreateField label="Due date">
                {(id) => (
                  <DateInput
                    id={id}
                    name="dueDate"
                    type="date"
                    value={draft.dueDate}
                    onChange={(event) => update("dueDate", event.target.value)}
                  />
                )}
              </CreateField>
              <CreateField label="Estimate (hours)">
                {(id) => (
                  <input
                    id={id}
                    name="estimatedHours"
                    type="number"
                    min="0"
                    step="0.25"
                    value={draft.estimatedHours}
                    onChange={(event) =>
                      update("estimatedHours", event.target.value)
                    }
                  />
                )}
              </CreateField>
              <CreateField label="Task type">
                {(id) => (
                  <select
                    id={id}
                    name="taskType"
                    value={draft.taskType}
                    onChange={(event) => update("taskType", event.target.value)}
                  >
                    {config.types.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                )}
              </CreateField>
              <CreateField label="Tags">
                {(id) => (
                  <div className="tc-tags">
                    <div className="tp-tags">
                      {draft.tags.map((value) => (
                        <button
                          type="button"
                          key={value}
                          aria-label={`Remove tag ${value}`}
                          onClick={() =>
                            update(
                              "tags",
                              draft.tags.filter((tag) => tag !== value),
                            )
                          }
                        >
                          {value} ×
                        </button>
                      ))}
                    </div>
                    <div className="tc-tag-input">
                      <input
                        id={id}
                        value={tag}
                        maxLength={200}
                        placeholder="Add a tag…"
                        onChange={(event) => setTag(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            addTag();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="tp-icon"
                        aria-label="Add tag"
                        disabled={!tag.trim() || draft.tags.length >= 20}
                        onClick={addTag}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </CreateField>
              <details className="tp-section tc-collaborators">
                <summary>
                  <ChevronDown size={14} />
                  Additional assignees<small>{draft.assigneeIds.length}</small>
                </summary>
                <div className="tp-section-body">
                  <CreateField
                    label="Additional assignees"
                    hint="Collaborators see this task in their work list."
                  >
                    {(id) => (
                      <select
                        id={id}
                        name="assigneeIds"
                        multiple
                        value={draft.assigneeIds}
                        onChange={(event) =>
                          update(
                            "assigneeIds",
                            [...event.target.selectedOptions].map(
                              (option) => option.value,
                            ),
                          )
                        }
                      >
                        {collaborators
                          .filter((person) => person.id !== draft.assigneeId)
                          .map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.name} · {person.center}
                            </option>
                          ))}
                      </select>
                    )}
                  </CreateField>
                </div>
              </details>
            </aside>
          </div>
        </fieldset>
        {(error || localError) && (
          <div className="tp-errors" role="alert">
            {error || localError}
          </div>
        )}
        <footer className="tc-footer">
          <span>
            {dirty
              ? "Unsaved task draft"
              : "Add the details you need to get started."}
          </span>
          <button type="button" onClick={requestClose} disabled={pending}>
            Cancel
          </button>
          <button
            className="tp-primary"
            type="submit"
            disabled={pending || !draft.title.trim() || !draft.assigneeId}
          >
            {pending ? "Creating…" : "Create task"}
            <Plus size={14} />
          </button>
        </footer>
      </form>
    </TaskDetailShell>
  );
}
