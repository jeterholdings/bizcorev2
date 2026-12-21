"use client";
import { useState, useEffect, useRef, type SelectHTMLAttributes } from "react";
import type { Workspace } from "../lib/types";
import { taskStatuses } from "../lib/config";
import {
  canManageTaskStatuses,
  defaultStatusOptions,
  validateStatusOptions,
  taskStatusLimit,
  taskStatusLabel,
  taskStatusOptionLabel,
  type StatusOption,
} from "../lib/task-collaboration";
import { SidePanel } from "./side-panel";
export type TaskStatusSave = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
type Save = TaskStatusSave;

export function TaskStatusManager({
  data,
  busy,
  save,
  close,
  editingTaskId,
}: {
  data: Workspace;
  busy: boolean;
  save: Save;
  close: () => void;
  editingTaskId?: string;
}) {
  const persist: Save = (action, body, message) =>
    save(
      action,
      {
        ...(body as Record<string, unknown>),
        ...(editingTaskId ? { editingTaskId } : {}),
      },
      message,
    );
  return (
    <SidePanel title="Task statuses" close={close}>
      <div className="customization-drawer">
        <TaskStatusSettings
          key={data.taskStatusVersion}
          expanded
          data={data}
          busy={busy}
          save={persist}
        />
        <div className="drawer-footer">
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
      </div>
    </SidePanel>
  );
}

type PickerProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "children" | "value" | "defaultValue" | "onChange"
> & {
  data: Workspace;
  busy: boolean;
  save: Save;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onManage?: () => void;
  editingTaskId?: string;
  placeholder?: string;
};
export function TaskStatusPicker({
  data,
  busy,
  save,
  value,
  defaultValue,
  onChange,
  onManage,
  editingTaskId,
  disabled,
  placeholder,
  ...props
}: PickerProps) {
  const options = data.taskStatusOptions?.length
    ? data.taskStatusOptions
    : defaultStatusOptions;
  const [selected, setSelected] = useState(
    defaultValue ??
      options.find((option) => option.state === "To do")?.name ??
      options[0].name,
  );
  const [managing, setManaging] = useState(false);
  const previous = useRef(options);
  const current = useRef(selected);
  current.current = selected;
  useEffect(() => {
    const old = previous.current;
    if (value === undefined)
      setSelected((choice) =>
        options.some((option) => option.name === choice)
          ? choice
          : (options.find(
              (option) =>
                option.state ===
                (old.find((item) => item.name === choice)?.state ?? choice),
            )?.name ??
            options.find((option) => option.state === "To do")?.name ??
            options[0].name),
      );
    previous.current = options;
  }, [options, value]);
  const persist: Save = async (action, body, message) => {
    const choice = current.current;
    const result = await save(action, body, message);
    const renamed = (body as { renames?: Record<string, string> }).renames?.[
      choice
    ];
    if (result && renamed && value === undefined) setSelected(renamed);
    return result;
  };
  return (
    <>
      <select
        {...props}
        value={value ?? selected}
        disabled={busy || disabled}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "__manage-statuses") {
            if (onManage) onManage();
            else setManaging(true);
            return;
          }
          if (value === undefined) setSelected(next);
          onChange?.(next);
        }}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.name} value={option.name}>
            {taskStatusOptionLabel(option)}
          </option>
        ))}
        {canManageTaskStatuses(data.user) && (
          <option value="__manage-statuses">+ Add / manage statuses</option>
        )}
      </select>
      {managing && (
        <TaskStatusManager
          data={data}
          busy={busy}
          save={persist}
          editingTaskId={editingTaskId}
          close={() => setManaging(false)}
        />
      )}
    </>
  );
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
          event.stopPropagation();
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
