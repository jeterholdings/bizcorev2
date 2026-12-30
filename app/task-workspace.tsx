"use client";
import { deletionLabel } from "../lib/deletion-label";
import { DateInput } from "./date-input";
import {
  formatDateText,
  formatDate,
  formatMonth,
  formatDateTime,
} from "../lib/date-format";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  SlidersHorizontal,
  ListFilter,
  ArrowUpDown,
  LayoutList,
  Columns3,
  CalendarDays,
  MoreHorizontal,
  ChevronDown,
  ChevronRight,
  Copy,
  Star,
  Save,
  X,
  Check,
  ArrowLeft,
  ArrowRight,
  Settings2,
  Trash2,
  GripVertical,
  Link2,
  Tag,
} from "lucide-react";
import type { Task, Workspace } from "../lib/types";
import { isExecutive, manages } from "../lib/config";
import {
  defaultTaskViews,
  newTaskView,
  taskColumns,
  tasksForView,
  taskValue,
  readTaskCustomization,
  type TaskView,
  type TaskViewPreferences,
  type FieldValue,
  type TaskTemplate,
} from "../lib/task-customization";
import {
  taskAssignees,
  canManageTaskStatuses,
  taskStatusLabel,
  defaultStatusOptions,
  submissionStatus,
} from "../lib/task-collaboration";
import { emptyPersonalWorkspace } from "../lib/personal-workspace";
import { SidePanel } from "./side-panel";
import { FilterBuilder } from "./filter-builder";
import { CustomFieldInput, TaskFieldManager } from "./task-properties";
import { TaskStatusPicker, TaskStatusManager } from "./task-status";
import { usePageHeroActions } from "./page-hero";
type SaveFn = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
export function TaskWorkspace({
  data,
  center,
  tasks,
  personal = false,
  busy,
  save,
  openTask,
  newTask,
  customizeRequest = 0,
  focusStatus,
}: {
  data: Workspace;
  center: string;
  tasks: Task[];
  personal?: boolean;
  busy: boolean;
  save: SaveFn;
  openTask: (id: string) => void;
  newTask: () => void;
  customizeRequest?: number;
  focusStatus?: { status: string; request: number } | null;
}) {
  const preferenceKey = `${center}:${personal ? "personal" : "work"}`;
  const [preferences, setPreferences] = useState<TaskViewPreferences>(
    () =>
      data.personalWorkspace?.config.taskViews?.[preferenceKey] ??
      defaultTaskViews(),
  );
  const [search, setSearch] = useState(""),
    [panel, setPanel] = useState<string | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [dirty, setDirty] = useState(false),
    [archived, setArchived] = useState(false),
    [quickTitle, setQuickTitle] = useState(""),
    [dragged, setDragged] = useState<string | null>(null),
    [showNewView, setShowNewView] = useState(false),
    [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7)),
    [editingCell, setEditingCell] = useState<string | null>(null),
    [cellDraft, setCellDraft] = useState<FieldValue>(null),
    [autoSave, setAutoSave] = useState(preferences.autoSave ?? false);
  const view =
    preferences.views.find((view) => view.id === preferences.activeId) ??
    preferences.views[0];
  const config = readTaskCustomization(data.taskCustomization),
    statuses = data.taskStatusOptions ?? defaultStatusOptions;
  const latest = useRef({ data, save, preferences });
  latest.current = { data, save, preferences };
  const setPrefs = (next: TaskViewPreferences) => {
    setPreferences(next);
    setDirty(true);
  };
  const updateView = (patch: Partial<TaskView>) =>
    setPrefs({
      ...preferences,
      views: preferences.views.map((item) =>
        item.id === view.id ? { ...item, ...patch } : item,
      ),
    });
  const saveViews = async () => {
    const current = latest.current;
    const base =
      current.data.personalWorkspace?.config ?? emptyPersonalWorkspace();
    const result = await current.save(
      "personal-workspace",
      {
        version: current.data.personalWorkspace?.version ?? 0,
        config: {
          ...base,
          onboardingComplete: true,
          taskViews: {
            ...base.taskViews,
            [preferenceKey]: current.preferences,
          },
        },
      },
      "Task views saved",
    );
    if (result) setDirty(false);
    return result;
  };
  const saveRef = useRef(saveViews);
  saveRef.current = saveViews;
  useEffect(() => {
    if (!dirty || !autoSave || busy) return;
    const timer = setTimeout(() => void saveRef.current(), 1200);
    return () => clearTimeout(timer);
  }, [dirty, preferences, autoSave, busy]);
  useEffect(() => {
    if (customizeRequest) setPanel("Customize");
  }, [customizeRequest]);
  useEffect(() => {
    if (!focusStatus) return;
    setSearch("");
    setArchived(false);
    const names = statuses
      .filter((option) =>
        focusStatus.status === "Open"
          ? !["Done", "Cancelled"].includes(option.state)
          : option.state === focusStatus.status,
      )
      .map((option) => option.name);
    setPreferences((current) => ({
      ...current,
      views: current.views.map((item) =>
        item.id === current.activeId
          ? {
              ...item,
              layout: "List",
              meMode: false,
              showSubtasks: true,
              groupBy: "none",
              collapsedGroups: [],
              showClosed: ["Done", "Cancelled"].includes(focusStatus.status),
              filters: {
                match: "all",
                rules: [
                  {
                    id: "hero-status",
                    field: "status",
                    operator: "is",
                    value: names.join(","),
                  },
                ],
              },
            }
          : item,
      ),
    }));
    setDirty(true);
  }, [focusStatus?.request]);
  usePageHeroActions({
    primary: {
      label: personal ? "Create task" : "Assign work",
      icon: "plus",
      onClick: newTask,
    },
    secondary: {
      label: "Customize view",
      icon: "grid",
      onClick: () => setPanel("Customize"),
    },
  });
  const fields = [
    {
      id: "status",
      name: "Status",
      options: statuses.map((option) => ({
        id: option.name,
        name: taskStatusLabel(option.name),
      })),
    },
    {
      id: "assignee",
      name: "Assignee",
      options: data.users
        .filter((user) => user.active)
        .map((user) => ({ id: user.id, name: user.name })),
    },
    {
      id: "priority",
      name: "Priority",
      options: ["Low", "Normal", "High", "Critical"].map((value) => ({
        id: value,
        name: value,
      })),
    },
    {
      id: "center",
      name: "Center",
      options: [...new Set(data.tasks.map((task) => task.center))].map(
        (value) => ({ id: value, name: value }),
      ),
    },
    { id: "tags", name: "Tags" },
    {
      id: "taskType",
      name: "Task type",
      options: config.types.map((value) => ({ id: value, name: value })),
    },
    { id: "dueDate", name: "Due date" },
    { id: "startDate", name: "Start date" },
    { id: "estimatedHours", name: "Estimate" },
    ...config.fields.map((field) => ({
      id: `custom:${field.id}`,
      name: field.name,
      type: field.type,
      options: ["dropdown", "labels"].includes(field.type)
        ? field.options.map((option) => ({ id: option, name: option }))
        : undefined,
    })),
  ];
  const base = (archived ? (data.archivedTasks ?? []) : tasks).filter(
    (task) => !personal || taskAssignees(task).includes(data.user.id),
  );
  const visible = tasksForView(
    base,
    archived ? { ...view, showClosed: true } : view,
    data,
    search,
  );
  const selectedTasks = visible.filter(
    (task) => selected.includes(task.id) && !task.reviewAccessOnly,
  );
  const person = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former member";
  const columnName = (id: string) =>
    view.columnLabels[id] ||
    taskColumns[id] ||
    config.fields.find((field) => `custom:${field.id}` === id)?.name ||
    id;
  const canEditPlanning = (task: Task) =>
    task.creatorId === data.user.id ||
    isExecutive(data.user) ||
    (manages(data.user) &&
      (task.center === data.user.center ||
        data.user.centerAccess.includes(task.center) ||
        data.user.role === "OPERATIONS_MANAGER"));
  const fieldText = (task: Task, field: string) => {
    const value = taskValue(task, field, data);
    if (field === "assignee") return taskAssignees(task).map(person).join(", ");
    if (field === "dependencies")
      return String(task.dependencyIds?.length ?? 0);
    if (["dueDate", "startDate", "createdAt", "updatedAt"].includes(field))
      return value ? formatDate(new Date(String(value))) : "—";
    if (field === "estimatedHours" || field === "trackedTime")
      return `${Number(value ?? 0).toFixed(field === "trackedTime" ? 1 : 0)}h`;
    if (typeof value === "boolean") return value ? "✓" : "—";
    if (Array.isArray(value)) return value.join(", ") || "—";
    return value == null || value === "" ? "—" : formatDateText(value);
  };
  const updateTask = async (task: Task, field: string, value: FieldValue) => {
    if (task.reviewAccessOnly) return null;
    let result;
    if (
      field.startsWith("custom:") ||
      ["tags", "taskType", "startDate"].includes(field)
    )
      result = await save(
        "task-properties",
        {
          id: task.id,
          version: task.version,
          ...(field.startsWith("custom:")
            ? {
                customFields: { ...task.customFields, [field.slice(7)]: value },
              }
            : { [field]: value }),
        },
        "Task updated",
      );
    else
      result = await save(
        "tasks",
        {
          ...task,
          [field === "assignee" ? "assigneeId" : field]:
            field === "status"
              ? submissionStatus(String(value), statuses, data.user, task)
              : value,
        },
        "Task updated",
      );
    if (result) setEditingCell(null);
    return result;
  };
  const applyBulk = async (patch: Record<string, unknown>) => {
    if (
      await save(
        "tasks-bulk",
        {
          tasks: selectedTasks.map(({ id, version }) => ({ id, version })),
          patch,
        },
        `${selectedTasks.length} tasks updated`,
      )
    )
      setSelected([]);
  };
  const quickCreate = async (event: React.FormEvent, group?: string) => {
    event.preventDefault();
    if (!quickTitle.trim()) return;
    const inherited = view.filters.rules.filter(
      (rule) => rule.operator === "is",
    );
    const preset = (field: string) =>
      inherited.find((rule) => rule.field === field)?.value;
    const result = await save(
      "tasks",
      {
        title: quickTitle,
        description: "",
        center,
        businessId: data.activeBusinessId,
        assigneeId: data.user.id,
        status:
          view.groupBy === "status" && group
            ? group
            : preset("status") || "To do",
        priority:
          view.groupBy === "priority" && group
            ? group
            : preset("priority") || "Normal",
        tags: preset("tags") ? [preset("tags")] : [],
      },
      "Task created",
    );
    if (result) setQuickTitle("");
  };
  const createFromTemplate = async (template: TaskTemplate) => {
    const result = await save(
      "tasks",
      {
        title: template.name,
        description: template.description,
        center,
        businessId: data.activeBusinessId,
        assigneeId: data.user.id,
        priority: template.priority,
        estimatedHours: template.estimatedHours,
        taskType: template.taskType,
        tags: template.tags,
        customFields: template.customFields,
        checklist: template.checklist.map((title) => ({
          id: crypto.randomUUID(),
          title,
          done: false,
          dueDate: "",
        })),
        status: "To do",
      },
      "Task created from template",
    );
    if (result) setPanel(null);
  };
  const groups = useMemo(() => {
    const values = new Map<string, Task[]>();
    if (view.groupBy === "none") values.set("All tasks", visible);
    else {
      if (view.groupBy === "status")
        for (const option of statuses)
          if (view.showClosed || !["Done", "Cancelled"].includes(option.state))
            values.set(option.name, []);
      for (const task of visible) {
        const raw = taskValue(task, view.groupBy, data);
        const key =
          view.groupBy === "assignee"
            ? taskAssignees(task).map(person).join(", ")
            : Array.isArray(raw)
              ? raw.join(", ")
              : String(raw ?? "Unassigned");
        values.set(key || "Unassigned", [
          ...(values.get(key || "Unassigned") ?? []),
          task,
        ]);
      }
    }
    return [...values].filter(([, tasks]) => view.showEmpty || tasks.length);
  }, [visible, view.groupBy, view.showEmpty, view.showClosed, statuses]);
  function cell(task: Task, field: string) {
    const key = `${task.id}:${field}`,
      custom = config.fields.find(
        (definition) => `custom:${definition.id}` === field,
      );
    if (field === "title")
      return (
        <div className="task-title-cell">
          {task.parentTaskId && <Link2 size={12} />}
          <button
            className="task-title-button"
            onClick={() => openTask(task.id)}
          >
            {task.title}
          </button>
          {task.taskType && task.taskType !== "Task" && (
            <span className="task-type-label">{task.taskType}</span>
          )}
          {task.status === "In review" && (
            <span className="task-type-label">Awaiting CEO review</span>
          )}
          {!!task.dependencyIds?.length && <Link2 size={12} />}
        </div>
      );
    if (field === "status")
      return (
        <TaskStatusPicker
          data={data}
          busy={busy}
          save={save}
          className="task-inline-select status-select"
          style={{
            color: statuses.find(
              (option) => option.name === (task.statusLabel || task.status),
            )?.color,
          }}
          aria-label={`Status for ${task.title}`}
          value={task.statusLabel || task.status}
          disabled={archived || task.reviewAccessOnly}
          onChange={(next) => void updateTask(task, "status", next)}
          onManage={() => setPanel("Task statuses")}
        />
      );
    if (field === "priority")
      return (
        <select
          className={`task-inline-select priority-${task.priority.toLowerCase()}`}
          aria-label={`Priority for ${task.title}`}
          value={task.priority}
          disabled={
            busy || archived || task.reviewAccessOnly || !canEditPlanning(task)
          }
          onChange={(e) => void updateTask(task, "priority", e.target.value)}
        >
          {["Low", "Normal", "High", "Critical"].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      );
    if (field === "assignee")
      return (
        <div
          className="task-assignees"
          title={taskAssignees(task).map(person).join(", ")}
        >
          {taskAssignees(task)
            .slice(0, 3)
            .map((id) => (
              <span key={id} className="mini-avatar">
                {person(id)
                  .split(" ")
                  .map((part) => part[0])
                  .slice(0, 2)
                  .join("")}
              </span>
            ))}
          <span>
            {taskAssignees(task).length === 1
              ? person(task.assigneeId).split(" ")[0]
              : `${taskAssignees(task).length} people`}
          </span>
        </div>
      );
    if (["dueDate", "startDate"].includes(field))
      return (
        <DateInput
          className="task-inline-input"
          type="date"
          aria-label={`${columnName(field)} for ${task.title}`}
          value={String(taskValue(task, field, data) ?? "").slice(0, 10)}
          disabled={
            busy || archived || task.reviewAccessOnly || !canEditPlanning(task)
          }
          onChange={(e) => void updateTask(task, field, e.target.value)}
        />
      );
    if (field === "tags")
      return (
        <div className="tag-stack">
          {(task.tags ?? []).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
          {!task.tags?.length && <span className="subtle">—</span>}
        </div>
      );
    if (custom && custom.type !== "formula" && editingCell === key)
      return (
        <div className="inline-field-editor">
          <CustomFieldInput
            field={custom}
            value={cellDraft}
            values={task.customFields}
            data={data}
            disabled={busy || archived || task.reviewAccessOnly}
            onChange={setCellDraft}
          />
          <button
            aria-label="Save field value"
            className="icon-button"
            disabled={busy}
            onClick={() => void updateTask(task, field, cellDraft)}
          >
            <Check size={12} />
          </button>
        </div>
      );
    return (
      <button
        className="cell-value"
        disabled={
          !custom ||
          archived ||
          task.reviewAccessOnly ||
          custom.type === "formula"
        }
        onClick={() => {
          setCellDraft(
            custom ? (task.customFields?.[custom.id] ?? null) : null,
          );
          setEditingCell(key);
        }}
      >
        {fieldText(task, field)}
      </button>
    );
  }
  function taskTable(rows: Task[]) {
    return (
      <div className="table-wrap task-grid-wrap">
        <table className={`custom-task-table density-${view.density}`}>
          <colgroup>
            <col style={{ width: 40 }} />
            {view.columns.map((field) => (
              <col
                key={field}
                style={{
                  width:
                    view.columnWidths[field] ?? (field === "title" ? 310 : 150),
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Select all visible tasks"
                  checked={
                    !!rows.length &&
                    rows.every((task) => selected.includes(task.id))
                  }
                  disabled={rows.length > 100}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? rows.slice(0, 100).map((task) => task.id)
                        : [],
                    )
                  }
                />
              </th>
              {view.columns.map((field) => (
                <th
                  key={field}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("column", field)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const from = e.dataTransfer.getData("column");
                    if (!from) return;
                    const columns = view.columns.filter(
                      (column) => column !== from,
                    );
                    columns.splice(columns.indexOf(field), 0, from);
                    updateView({ columns });
                  }}
                >
                  <button
                    onClick={() =>
                      updateView({
                        sortBy: field,
                        sortDirection:
                          view.sortBy === field && view.sortDirection === "asc"
                            ? "desc"
                            : "asc",
                      })
                    }
                  >
                    {columnName(field)}
                    {view.sortBy === field && <ArrowUpDown size={11} />}
                  </button>
                  <span
                    className="column-resize"
                    role="separator"
                    aria-label={`Resize ${columnName(field)} column`}
                    aria-orientation="vertical"
                    aria-valuenow={
                      view.columnWidths[field] ??
                      (field === "title" ? 310 : 150)
                    }
                    aria-valuemin={70}
                    aria-valuemax={1000}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (!["ArrowLeft", "ArrowRight"].includes(event.key))
                        return;
                      event.preventDefault();
                      const width =
                        view.columnWidths[field] ??
                        (field === "title" ? 310 : 150);
                      updateView({
                        columnWidths: {
                          ...view.columnWidths,
                          [field]: Math.max(
                            70,
                            Math.min(
                              1000,
                              width + (event.key === "ArrowRight" ? 10 : -10),
                            ),
                          ),
                        },
                      });
                    }}
                    onPointerDown={(event) => {
                      const start = event.clientX,
                        width =
                          view.columnWidths[field] ??
                          (field === "title" ? 310 : 150);
                      const move = (e: PointerEvent) => {
                        const next = Math.max(
                          70,
                          Math.min(1000, width + e.clientX - start),
                        );
                        updateView({
                          columnWidths: { ...view.columnWidths, [field]: next },
                        });
                      };
                      const up = () => {
                        window.removeEventListener("pointermove", move);
                        window.removeEventListener("pointerup", up);
                      };
                      window.addEventListener("pointermove", move);
                      window.addEventListener("pointerup", up);
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((task) => (
              <tr
                key={task.id}
                draggable={!archived && !task.reviewAccessOnly}
                onDragStart={(event) => {
                  event.dataTransfer.setData(
                    "application/bizcore-task",
                    task.id,
                  );
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  const from = event.dataTransfer.getData(
                    "application/bizcore-task",
                  );
                  if (!from || from === task.id) return;
                  const order = visible
                    .map((item) => item.id)
                    .filter((id) => id !== from);
                  order.splice(order.indexOf(task.id), 0, from);
                  updateView({ manualOrder: order, sortBy: "manual" });
                }}
                aria-label={`Open ${task.title}`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.target === e.currentTarget)
                    openTask(task.id);
                }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) openTask(task.id);
                }}
                className={selected.includes(task.id) ? "selected" : ""}
              >
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${task.title}`}
                    disabled={task.reviewAccessOnly}
                    checked={selected.includes(task.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, task.id].slice(0, 100)
                          : selected.filter((id) => id !== task.id),
                      )
                    }
                  />
                </td>
                {view.columns.map((field) => (
                  <td key={field}>{cell(task, field)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const monthStart = new Date(`${month}-01T00:00:00Z`),
    days = new Date(
      Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0),
    ).getUTCDate();
  return (
    <section className="task-workspace" aria-label="Task workspace">
      <div className="task-view-bar">
        <div className="task-view-tabs">
          {[...preferences.views]
            .sort((a, b) => Number(b.pinned) - Number(a.pinned))
            .map((item) => (
              <button
                key={item.id}
                className={view.id === item.id && !archived ? "active" : ""}
                onClick={() => {
                  setPrefs({ ...preferences, activeId: item.id });
                  setArchived(false);
                  setSelected([]);
                }}
              >
                <span>{item.icon}</span>
                {item.name}
                {item.pinned && <Star size={11} />}
              </button>
            ))}
          <div className="view-add-menu">
            <button
              className="text-button"
              onClick={() => setShowNewView(!showNewView)}
            >
              <Plus size={14} />
              View
            </button>
            {showNewView && (
              <div className="floating-menu">
                {[
                  "List",
                  "Board",
                  "Calendar",
                  "Timeline",
                  "Workload",
                  "Activity",
                ].map((layout) => (
                  <button
                    key={layout}
                    onClick={() => {
                      const next = newTaskView(
                        layout as TaskView["layout"],
                        crypto.randomUUID(),
                      );
                      setPrefs({
                        ...preferences,
                        views: [...preferences.views, next],
                        activeId: next.id,
                      });
                      setShowNewView(false);
                      setArchived(false);
                    }}
                  >
                    {layout}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="task-view-tools">
          {dirty && (
            <button
              className="text-button save-view"
              disabled={busy}
              onClick={saveViews}
            >
              <Save size={13} />
              Save view
            </button>
          )}
          <button
            className="icon-button"
            aria-label="View options"
            onClick={() => setPanel("View options")}
          >
            <MoreHorizontal size={18} />
          </button>
        </div>
      </div>
      <div className="task-command-bar">
        <label className="task-search">
          <Search size={15} />
          <input
            aria-label="Search tasks"
            placeholder="Search tasks…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              className="icon-button"
              onClick={() => setSearch("")}
              aria-label="Clear task search"
            >
              <X size={12} />
            </button>
          )}
        </label>
        <div className="task-commands">
          <button
            className={view.meMode ? "active" : ""}
            aria-pressed={view.meMode}
            onClick={() => updateView({ meMode: !view.meMode })}
          >
            <span className="mini-avatar">{data.user.name[0]}</span>Me
          </button>
          <button
            className={view.filters.rules.length ? "active" : ""}
            onClick={() => setPanel("Filters")}
          >
            <ListFilter size={14} />
            Filter
            {view.filters.rules.length > 0 && (
              <span className="count-badge">{view.filters.rules.length}</span>
            )}
          </button>
          <button
            aria-pressed={view.showClosed}
            className={view.showClosed ? "active" : ""}
            onClick={() => updateView({ showClosed: !view.showClosed })}
          >
            <Check size={14} />
            {view.showClosed ? "Hide completed" : "Show completed"}
          </button>
          <button onClick={() => setPanel("Sort & group")}>
            <ArrowUpDown size={14} />
            Sort
          </button>
          <button onClick={() => setPanel("Columns")}>
            <Columns3 size={14} />
            Fields
          </button>
          {canManageTaskStatuses(data.user) && (
            <button onClick={() => setPanel("Task statuses")}>
              <Settings2 size={14} />
              Statuses
            </button>
          )}
          <button onClick={() => setPanel("Customize")}>
            <SlidersHorizontal size={14} />
            Customize
          </button>
        </div>
      </div>
      <div className="task-context-row">
        <span>
          {visible.length} tasks{personal ? " assigned to you" : ""}
        </span>
        {archived && <span className="archive-label">Deleted</span>}
        {view.filters.rules.length > 0 && (
          <button
            className="text-button"
            onClick={() => updateView({ filters: { match: "all", rules: [] } })}
          >
            Clear filters
          </button>
        )}
        <div className="task-context-right">
          <button
            className="text-button"
            onClick={() => {
              setArchived(!archived);
              setSelected([]);
            }}
          >
            {archived ? "Back to tasks" : "Deleted"}
          </button>
          <button className="text-button" onClick={() => setPanel("Templates")}>
            Templates
          </button>
        </div>
      </div>
      {!!selectedTasks.length && (
        <div className="bulk-task-bar">
          <button
            className="icon-button"
            aria-label="Clear selection"
            onClick={() => setSelected([])}
          >
            <X size={14} />
          </button>
          <b>{selectedTasks.length} selected</b>
          <TaskStatusPicker
            aria-label="Bulk status"
            data={data}
            busy={busy}
            save={save}
            value=""
            placeholder="Set status…"
            onManage={() => setPanel("Task statuses")}
            onChange={(status) => {
              if (status) void applyBulk({ status });
            }}
          />
          <select
            aria-label="Bulk priority"
            value=""
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) void applyBulk({ priority: e.target.value });
            }}
          >
            <option value="">Priority…</option>
            {["Low", "Normal", "High", "Critical"].map((priority) => (
              <option key={priority}>{priority}</option>
            ))}
          </select>
          <select
            aria-label="Bulk assignee"
            value=""
            disabled={busy}
            onChange={(e) => {
              if (e.target.value)
                void applyBulk({ assigneeIds: [e.target.value] });
            }}
          >
            <option value="">Assign to…</option>
            {data.users
              .filter((user) => user.active)
              .map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
          </select>
          <DateInput
            type="date"
            aria-label="Bulk due date"
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) void applyBulk({ dueDate: e.target.value });
            }}
          />
          <button disabled={busy} onClick={() => setPanel("Bulk tags")}>
            <Tag size={13} />
            Tags
          </button>
          <button
            disabled={busy}
            onClick={() => void applyBulk({ archived: true })}
          >
            <Trash2 size={13} />
            Delete
          </button>
        </div>
      )}
      <div className="task-view-content">
        {view.layout === "List" &&
          groups.map(([group, rows]) => (
            <section className="task-group" key={group}>
              {view.groupBy !== "none" && (
                <button
                  className="task-group-heading"
                  onClick={() =>
                    updateView({
                      collapsedGroups: view.collapsedGroups.includes(group)
                        ? view.collapsedGroups.filter((item) => item !== group)
                        : [...view.collapsedGroups, group],
                    })
                  }
                >
                  {view.collapsedGroups.includes(group) ? (
                    <ChevronRight size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                  <span
                    className="status-dot"
                    style={{
                      background: statuses.find(
                        (option) => option.name === group,
                      )?.color,
                    }}
                  />
                  {view.groupBy === "status" ? taskStatusLabel(group) : group}
                  <small>{rows.length}</small>
                </button>
              )}
              {!view.collapsedGroups.includes(group) && taskTable(rows)}
            </section>
          ))}
        {view.layout === "Board" && (
          <div className={`custom-task-board density-${view.density}`}>
            {groups.map(([group, rows], index) => (
              <section
                className={`task-board-column ${view.colorColumns ? `tone-${index % 6}` : ""}`}
                key={group}
                onDragOver={(e) => {
                  if (!archived) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const task = visible.find((item) => item.id === dragged);
                  if (task && !archived) {
                    const target = view.groupBy;
                    if (target === "status" || target === "priority")
                      void updateTask(task, target, group);
                    else if (target === "assignee") {
                      const user = data.users.find(
                        (user) => user.name === group,
                      );
                      if (user)
                        void save(
                          "tasks-bulk",
                          {
                            tasks: [{ id: task.id, version: task.version }],
                            patch: { assigneeIds: [user.id] },
                          },
                          "Task reassigned",
                        );
                    } else if (target.startsWith("custom:"))
                      void updateTask(task, target, group);
                  }
                  setDragged(null);
                }}
              >
                <div className="task-board-heading">
                  <span
                    className="status-dot"
                    style={{
                      background: statuses.find(
                        (option) => option.name === group,
                      )?.color,
                    }}
                  />
                  <b>
                    {view.groupBy === "status" ? taskStatusLabel(group) : group}
                  </b>
                  <small>{rows.length}</small>
                  <button
                    className="icon-button"
                    aria-label={`Add task to ${group}`}
                    onClick={newTask}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {rows.map((task) => (
                  <article
                    className="task-board-card"
                    draggable={!archived && !task.reviewAccessOnly}
                    onDragStart={() => setDragged(task.id)}
                    key={task.id}
                  >
                    <div className="row between">
                      <span className="task-type-label">
                        {task.taskType ?? "Task"}
                      </span>
                      <input
                        type="checkbox"
                        aria-label={`Select ${task.title}`}
                        disabled={task.reviewAccessOnly}
                        checked={selected.includes(task.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, task.id]
                              : selected.filter((id) => id !== task.id),
                          )
                        }
                      />
                    </div>
                    <button
                      className="task-board-title"
                      onClick={() => openTask(task.id)}
                    >
                      {task.title}
                    </button>
                    {view.showDescriptions && task.description && (
                      <p>{task.description}</p>
                    )}
                    <div className="board-card-fields">
                      {view.columns
                        .filter((field) => field !== "title")
                        .map((field) => (
                          <div key={field}>
                            <small>{columnName(field)}</small>
                            {cell(task, field)}
                          </div>
                        ))}
                    </div>
                  </article>
                ))}
                {!rows.length && (
                  <div className="board-empty">Drop a task here</div>
                )}
              </section>
            ))}
          </div>
        )}
        {(view.layout === "Calendar" || view.layout === "Timeline") && (
          <>
            <div className="task-calendar-toolbar">
              <b>{formatMonth(monthStart)}</b>
              <div className="row">
                <button
                  className="icon-button"
                  aria-label="Previous month"
                  onClick={() =>
                    setMonth(
                      new Date(
                        Date.UTC(
                          monthStart.getUTCFullYear(),
                          monthStart.getUTCMonth() - 1,
                          1,
                          12,
                        ),
                      )
                        .toISOString()
                        .slice(0, 7),
                    )
                  }
                >
                  <ArrowLeft size={15} />
                </button>
                <button
                  onClick={() => setMonth(new Date().toISOString().slice(0, 7))}
                >
                  Today
                </button>
                <button
                  className="icon-button"
                  aria-label="Next month"
                  onClick={() =>
                    setMonth(
                      new Date(
                        Date.UTC(
                          monthStart.getUTCFullYear(),
                          monthStart.getUTCMonth() + 1,
                          1,
                          12,
                        ),
                      )
                        .toISOString()
                        .slice(0, 7),
                    )
                  }
                >
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
            {view.layout === "Calendar" ? (
              <div className="task-month-grid">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                  (day) => (
                    <div className="calendar-weekday" key={day}>
                      {day}
                    </div>
                  ),
                )}
                {Array.from(
                  { length: (monthStart.getUTCDay() + 6) % 7 },
                  (_, i) => (
                    <div
                      className="task-calendar-day outside"
                      key={`blank-${i}`}
                    />
                  ),
                )}
                {Array.from({ length: days }, (_, index) => {
                  const date = `${month}-${String(index + 1).padStart(2, "0")}`,
                    dayTasks = visible.filter(
                      (task) => task.dueDate?.slice(0, 10) === date,
                    );
                  return (
                    <div
                      key={date}
                      className={`task-calendar-day ${date === new Date().toISOString().slice(0, 10) ? "today" : ""}`}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const task = visible.find(
                          (task) => task.id === dragged,
                        );
                        if (task) void updateTask(task, "dueDate", date);
                        setDragged(null);
                      }}
                    >
                      <span>{index + 1}</span>
                      {dayTasks.map((task) => (
                        <button
                          draggable
                          onDragStart={() => setDragged(task.id)}
                          key={task.id}
                          onClick={() => openTask(task.id)}
                        >
                          {task.title}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="task-timeline">
                {visible
                  .filter((task) => {
                    if (!task.dueDate) return false;
                    const end = new Date(task.dueDate).getTime();
                    const start = task.startDate
                      ? new Date(task.startDate).getTime()
                      : end;
                    return (
                      end >= monthStart.getTime() &&
                      start < monthStart.getTime() + days * 86400000
                    );
                  })
                  .map((task) => {
                    const dateDay = (value: string) =>
                      Math.floor(
                        (new Date(value).getTime() - monthStart.getTime()) /
                          86400000,
                      ) + 1;
                    const end = Math.min(
                      days,
                      Math.max(1, dateDay(task.dueDate!)),
                    );
                    const start = task.startDate
                      ? Math.max(1, dateDay(task.startDate))
                      : end;
                    return (
                      <div className="timeline-row" key={task.id}>
                        <button
                          className="text-button"
                          onClick={() => openTask(task.id)}
                        >
                          {task.title}
                        </button>
                        <div className="timeline-track">
                          <button
                            className="timeline-bar"
                            style={{
                              left: `${((start - 1) / days) * 100}%`,
                              width: `${(Math.max(1, end - start + 1) / days) * 100}%`,
                            }}
                            onClick={() => openTask(task.id)}
                          >
                            {taskStatusLabel(task.statusLabel || task.status)}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
            <details className="unscheduled-tasks">
              <summary>
                Unscheduled · {visible.filter((task) => !task.dueDate).length}
              </summary>
              {visible
                .filter((task) => !task.dueDate)
                .map((task) => (
                  <button key={task.id} onClick={() => openTask(task.id)}>
                    {task.title}
                  </button>
                ))}
            </details>
          </>
        )}
        {view.layout === "Workload" && (
          <div className="task-workload-grid">
            {data.users
              .filter(
                (user) =>
                  user.active &&
                  visible.some((task) => taskAssignees(task).includes(user.id)),
              )
              .map((user) => {
                const assigned = visible.filter((task) =>
                    taskAssignees(task).includes(user.id),
                  ),
                  hours = assigned.reduce(
                    (sum, task) => sum + task.estimatedHours,
                    0,
                  );
                return (
                  <section className="workload-card" key={user.id}>
                    <span className="mini-avatar">{user.name[0]}</span>
                    <h3>{user.name}</h3>
                    <b>
                      {hours}h <small>open estimates</small>
                    </b>
                    <div className="progress">
                      <i
                        style={{
                          width: `${Math.min(100, (hours / Math.max(user.weeklyHours, 1)) * 100)}%`,
                        }}
                      />
                    </div>
                    <p>
                      {assigned.length} tasks · {user.weeklyHours}h weekly
                      capacity
                    </p>
                    {assigned.slice(0, 5).map((task) => (
                      <button
                        className="text-button"
                        key={task.id}
                        onClick={() => openTask(task.id)}
                      >
                        {task.title}
                      </button>
                    ))}
                  </section>
                );
              })}
          </div>
        )}
        {view.layout === "Activity" && (
          <div className="task-activity-feed">
            {visible
              .flatMap((task) =>
                (task.history ?? []).map((entry) => ({ ...entry, task })),
              )
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((entry) => (
                <button key={entry.id} onClick={() => openTask(entry.task.id)}>
                  <span className="mini-avatar">
                    {person(entry.actorId)[0]}
                  </span>
                  <span>
                    <b>{entry.task.title}</b>
                    <small>
                      {person(entry.actorId)} · {deletionLabel(entry.action)}
                    </small>
                  </span>
                  <time>{formatDateTime(new Date(entry.createdAt))}</time>
                </button>
              ))}
          </div>
        )}
        {!visible.length && view.layout !== "Board" && (
          <div className="work-empty-state">
            <div>
              <Check size={24} />
            </div>
            <h3>
              {search || view.filters.rules.length
                ? "Nothing matches just yet"
                : "Room for your next idea"}
            </h3>
            <p>
              {search || view.filters.rules.length
                ? "Try another search or adjust your filters."
                : "Add a task to get things moving."}
            </p>
            <button
              onClick={
                search || view.filters.rules.length
                  ? () => {
                      setSearch("");
                      updateView({ filters: { match: "all", rules: [] } });
                    }
                  : newTask
              }
            >
              {search || view.filters.rules.length
                ? "Clear filters"
                : "Add task"}
            </button>
          </div>
        )}
      </div>
      {!archived && ["List", "Board"].includes(view.layout) && (
        <form className="quick-add-task" onSubmit={quickCreate}>
          <Plus size={15} />
          <input
            aria-label="Quick task title"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Add a task…"
            maxLength={200}
          />
          <button disabled={busy || !quickTitle.trim()}>
            Add task <span>↵</span>
          </button>
        </form>
      )}
      {panel && panel !== "Manage fields" && panel !== "Task statuses" && (
        <SidePanel title={panel} close={() => setPanel(null)}>
          <div className="customization-drawer">
            {["Customize", "View options"].includes(panel) && (
              <>
                <label>
                  View name
                  <input
                    aria-label="View name"
                    value={view.name}
                    onChange={(e) => updateView({ name: e.target.value })}
                  />
                </label>
                <label>
                  View icon
                  <input
                    maxLength={8}
                    aria-label="View icon"
                    value={view.icon}
                    onChange={(e) => updateView({ icon: e.target.value })}
                  />
                </label>
                <div className="view-layout-picker">
                  {[
                    "List",
                    "Board",
                    "Calendar",
                    "Timeline",
                    "Workload",
                    "Activity",
                  ].map((layout) => (
                    <button
                      className={view.layout === layout ? "active" : ""}
                      key={layout}
                      onClick={() =>
                        updateView({
                          layout: layout as TaskView["layout"],
                          ...(layout === "Board" && view.groupBy === "none"
                            ? { groupBy: "status" }
                            : {}),
                        })
                      }
                    >
                      {layout}
                    </button>
                  ))}
                </div>
                <label>
                  Density
                  <select
                    aria-label="Task density"
                    value={view.density}
                    onChange={(e) =>
                      updateView({
                        density: e.target.value as TaskView["density"],
                      })
                    }
                  >
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </label>
                {[
                  ["showClosed", "Show completed tasks"],
                  ["showSubtasks", "Show subtasks"],
                  ["showEmpty", "Show empty groups"],
                  ["meMode", "Default to Me mode"],
                  ["showDescriptions", "Show task descriptions"],
                  ["colorColumns", "Color board columns"],
                  ["pinned", "Pin this view"],
                ].map(([key, label]) => (
                  <label className="switch-row" key={key}>
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(view[key as keyof TaskView])}
                      onChange={(e) => updateView({ [key]: e.target.checked })}
                    />
                  </label>
                ))}
                <label className="switch-row">
                  <span>Autosave for me</span>
                  <input
                    type="checkbox"
                    checked={autoSave}
                    onChange={(e) => {
                      setAutoSave(e.target.checked);
                      setPrefs({ ...preferences, autoSave: e.target.checked });
                    }}
                  />
                </label>
                <div className="view-management-actions">
                  <button
                    onClick={() => {
                      const copy = {
                        ...structuredClone(view),
                        id: crypto.randomUUID(),
                        name: `${view.name} copy`,
                      };
                      setPrefs({
                        ...preferences,
                        views: [...preferences.views, copy],
                        activeId: copy.id,
                      });
                    }}
                  >
                    <Copy size={14} />
                    Duplicate view
                  </button>
                  <button
                    onClick={() =>
                      updateView(newTaskView(view.layout, view.id))
                    }
                  >
                    Reset view
                  </button>
                  <button
                    disabled={preferences.views.length < 2}
                    className="danger"
                    onClick={() => {
                      setPrefs({
                        ...preferences,
                        views: preferences.views.filter(
                          (item) => item.id !== view.id,
                        ),
                        activeId: preferences.views.find(
                          (item) => item.id !== view.id,
                        )!.id,
                      });
                      setPanel(null);
                    }}
                  >
                    Delete view
                  </button>
                </div>
                <button onClick={() => setPanel("Columns")}>
                  <Columns3 size={14} />
                  Choose fields & columns
                </button>
                <button onClick={() => setPanel("Sort & group")}>
                  <ArrowUpDown size={14} />
                  Sort & group
                </button>
                <button onClick={() => setPanel("Filters")}>
                  <ListFilter size={14} />
                  Filters
                </button>
                {(isExecutive(data.user) ||
                  data.user.role === "OPERATIONS_MANAGER") && (
                  <button onClick={() => setPanel("Manage fields")}>
                    <Settings2 size={14} />
                    Manage custom fields
                  </button>
                )}
                {canManageTaskStatuses(data.user) && (
                  <button onClick={() => setPanel("Task statuses")}>
                    Manage task statuses
                  </button>
                )}
              </>
            )}
            {panel === "Filters" && (
              <FilterBuilder
                value={view.filters}
                onChange={(filters) => updateView({ filters })}
                fields={fields}
              />
            )}
            {panel === "Sort & group" && (
              <>
                <label>
                  Group by
                  <select
                    aria-label="Group tasks by"
                    value={view.groupBy}
                    onChange={(e) => updateView({ groupBy: e.target.value })}
                  >
                    <option value="none">No grouping</option>
                    {fields
                      .filter(
                        (field) =>
                          !["dueDate", "startDate", "estimatedHours"].includes(
                            field.id,
                          ),
                      )
                      .map((field) => (
                        <option key={field.id} value={field.id}>
                          {field.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Sort by
                  <select
                    aria-label="Sort tasks by"
                    value={view.sortBy}
                    onChange={(e) => updateView({ sortBy: e.target.value })}
                  >
                    <option value="manual">Manual order</option>
                    {Object.entries(taskColumns).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                    {config.fields.map((field) => (
                      <option key={field.id} value={`custom:${field.id}`}>
                        {field.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Direction
                  <select
                    value={view.sortDirection}
                    onChange={(e) =>
                      updateView({
                        sortDirection: e.target
                          .value as TaskView["sortDirection"],
                      })
                    }
                  >
                    <option value="asc">Ascending</option>
                    <option value="desc">Descending</option>
                  </select>
                </label>
              </>
            )}
            {panel === "Columns" && (
              <>
                <p className="drawer-hint">
                  Show what matters. Drag table headers to reorder.
                </p>
                {[
                  ...Object.entries(taskColumns).map(([id, name]) => ({
                    id,
                    name,
                  })),
                  ...config.fields.map((field) => ({
                    id: `custom:${field.id}`,
                    name: field.name,
                  })),
                ].map((field) => (
                  <div className="column-setting" key={field.id}>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={view.columns.includes(field.id)}
                        disabled={field.id === "title"}
                        onChange={(e) =>
                          updateView({
                            columns: e.target.checked
                              ? [...view.columns, field.id]
                              : view.columns.filter((id) => id !== field.id),
                          })
                        }
                      />
                      {field.name}
                    </label>
                    {view.columns.includes(field.id) && (
                      <div className="column-setting-details">
                        <input
                          aria-label={`Column label for ${field.name}`}
                          value={view.columnLabels[field.id] ?? field.name}
                          onChange={(e) =>
                            updateView({
                              columnLabels: {
                                ...view.columnLabels,
                                [field.id]: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="number"
                          min="70"
                          max="1000"
                          aria-label={`Column width for ${field.name}`}
                          value={
                            view.columnWidths[field.id] ??
                            (field.id === "title" ? 310 : 150)
                          }
                          onChange={(e) =>
                            updateView({
                              columnWidths: {
                                ...view.columnWidths,
                                [field.id]: Number(e.target.value),
                              },
                            })
                          }
                        />
                        <button
                          className="icon-button"
                          aria-label={`Move ${field.name} column up`}
                          disabled={view.columns.indexOf(field.id) === 0}
                          onClick={() => {
                            const columns = [...view.columns],
                              index = columns.indexOf(field.id);
                            [columns[index - 1], columns[index]] = [
                              columns[index],
                              columns[index - 1],
                            ];
                            updateView({ columns });
                          }}
                        >
                          ↑
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
            {panel === "Templates" && (
              <>
                <p className="drawer-hint">
                  Start with a workflow you already know.
                </p>
                {[...config.templates, ...preferences.templates].map(
                  (template) => (
                    <article className="task-template-card" key={template.id}>
                      <h3>{template.name}</h3>
                      <p>{template.description}</p>
                      <small>
                        {template.checklist.length} checklist items ·{" "}
                        {template.taskType}
                      </small>
                      <button
                        disabled={busy}
                        onClick={() => void createFromTemplate(template)}
                      >
                        Use template
                      </button>
                    </article>
                  ),
                )}
                <label>
                  Save a task as a template
                  <select
                    aria-label="Task to save as template"
                    value=""
                    onChange={(e) => {
                      const task = data.tasks.find(
                        (item) => item.id === e.target.value,
                      );
                      if (task)
                        setPrefs({
                          ...preferences,
                          templates: [
                            ...preferences.templates,
                            {
                              id: crypto.randomUUID(),
                              name: task.title,
                              description: task.description,
                              priority: task.priority,
                              taskType: task.taskType ?? "Task",
                              tags: task.tags ?? [],
                              estimatedHours: task.estimatedHours,
                              checklist: (task.checklist ?? []).map(
                                (item) => item.title,
                              ),
                              customFields: task.customFields ?? {},
                            },
                          ],
                        });
                    }}
                  >
                    <option value="">Choose a task…</option>
                    {data.tasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                </label>
                {preferences.templates.map((template) => (
                  <div className="row" key={template.id}>
                    <input
                      aria-label={`Template name ${template.name}`}
                      value={template.name}
                      onChange={(e) =>
                        setPrefs({
                          ...preferences,
                          templates: preferences.templates.map((item) =>
                            item.id === template.id
                              ? { ...item, name: e.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                    <button
                      className="icon-button"
                      aria-label={`Remove template ${template.name}`}
                      onClick={() =>
                        setPrefs({
                          ...preferences,
                          templates: preferences.templates.filter(
                            (item) => item.id !== template.id,
                          ),
                        })
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </>
            )}
            {panel === "Bulk tags" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const tags = String(
                    new FormData(event.currentTarget).get("tags") ?? "",
                  )
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean);
                  void applyBulk({ tags });
                  setPanel(null);
                }}
              >
                <label>
                  Tags
                  <input name="tags" placeholder="launch, review, urgent" />
                </label>
                <button className="primary" disabled={busy}>
                  Apply tags
                </button>
              </form>
            )}
            <div className="drawer-footer">
              <button onClick={() => setPanel(null)}>Close</button>
              {panel !== "Task statuses" && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={async () => {
                    if (await saveViews()) setPanel(null);
                  }}
                >
                  Save view
                </button>
              )}
            </div>
          </div>
        </SidePanel>
      )}
      {panel === "Task statuses" && (
        <TaskStatusManager
          data={data}
          busy={busy}
          save={save}
          close={() => setPanel(null)}
        />
      )}
      {panel === "Manage fields" && (
        <TaskFieldManager
          data={data}
          busy={busy}
          save={save}
          close={() => setPanel(null)}
        />
      )}
    </section>
  );
}
