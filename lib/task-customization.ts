import { HttpError } from "./errors";
import type { Task, Workspace } from "./types";
import { taskAssignees } from "./task-collaboration";
export const fieldTypes = [
  "text",
  "longText",
  "number",
  "currency",
  "date",
  "checkbox",
  "dropdown",
  "labels",
  "people",
  "email",
  "phone",
  "url",
  "progress",
  "rating",
  "formula",
] as const;
export type FieldValue = string | number | boolean | string[] | null;
export type CustomField = {
  id: string;
  name: string;
  type: (typeof fieldTypes)[number];
  options: string[];
  required: boolean;
  formula: string;
  color: string;
  description: string;
  defaultValue?: FieldValue;
};
export type TaskTemplate = {
  id: string;
  name: string;
  description: string;
  priority: string;
  taskType: string;
  tags: string[];
  estimatedHours: number;
  checklist: string[];
  customFields: Record<string, FieldValue>;
};
export type TaskCustomization = {
  fields: CustomField[];
  types: string[];
  templates: TaskTemplate[];
};
export const emptyTaskCustomization = (): TaskCustomization => ({
  fields: [],
  types: ["Task", "Milestone", "Bug", "Idea"],
  templates: [],
});
export function readTaskCustomization(value: unknown): TaskCustomization {
  const raw = value as Partial<TaskCustomization> | null;
  return {
    fields: raw?.fields ?? [],
    types: raw?.types?.length ? raw.types : emptyTaskCustomization().types,
    templates: raw?.templates ?? [],
  };
}
export type FilterRule = {
  id: string;
  field: string;
  operator:
    | "is"
    | "isNot"
    | "contains"
    | "notContains"
    | "before"
    | "after"
    | "gt"
    | "lt"
    | "isSet"
    | "isEmpty";
  value: string;
};
export type FilterSet = { match: "all" | "any"; rules: FilterRule[] };
export type TaskView = {
  id: string;
  name: string;
  icon: string;
  layout: "List" | "Board" | "Calendar" | "Timeline" | "Workload" | "Activity";
  columns: string[];
  columnLabels: Record<string, string>;
  columnWidths: Record<string, number>;
  groupBy: string;
  sortBy: string;
  sortDirection: "asc" | "desc";
  density: "compact" | "comfortable" | "spacious";
  filters: FilterSet;
  showClosed: boolean;
  showSubtasks: boolean;
  showEmpty: boolean;
  meMode: boolean;
  showDescriptions: boolean;
  colorColumns: boolean;
  pinned: boolean;
  manualOrder: string[];
  collapsedGroups: string[];
};
export type TaskViewPreferences = {
  autoSave?: boolean;
  activeId: string;
  views: TaskView[];
  templates: TaskTemplate[];
};
export const taskColumns: Record<string, string> = {
  title: "Task",
  status: "Status",
  assignee: "Assigned to",
  dueDate: "Due date",
  startDate: "Start date",
  priority: "Priority",
  center: "Center",
  tags: "Tags",
  taskType: "Type",
  estimatedHours: "Estimate",
  trackedTime: "Tracked time",
  createdAt: "Created",
  updatedAt: "Updated",
  dependencies: "Dependencies",
};
export function newTaskView(layout: TaskView["layout"], id: string): TaskView {
  return {
    id,
    name: layout,
    icon: layout === "Board" ? "▥" : layout === "Calendar" ? "▦" : "☰",
    layout,
    columns: ["title", "status", "assignee", "dueDate", "priority"],
    columnLabels: {},
    columnWidths: {},
    groupBy: layout === "Board" ? "status" : "none",
    sortBy: "dueDate",
    sortDirection: "asc",
    density: "comfortable",
    filters: { match: "all", rules: [] },
    showClosed: false,
    showSubtasks: true,
    showEmpty: true,
    meMode: false,
    showDescriptions: false,
    colorColumns: true,
    pinned: false,
    manualOrder: [],
    collapsedGroups: [],
  };
}
export function defaultTaskViews(): TaskViewPreferences {
  const views = [
    newTaskView("List", "list"),
    newTaskView("Board", "board"),
    newTaskView("Calendar", "calendar"),
  ];
  return { activeId: "list", views, templates: [] };
}
const obj = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new HttpError(400, "Invalid customization settings");
  return v as Record<string, unknown>;
};
const str = (v: unknown, max = 120) => {
  if (typeof v !== "string" || v.length > max)
    throw new HttpError(400, "Invalid customization text");
  return v.trim();
};
export const stringList = (v: unknown, max = 50): string[] => {
  if (
    !Array.isArray(v) ||
    v.length > max ||
    v.some((item) => typeof item !== "string" || item.length > 200)
  )
    throw new HttpError(400, "Invalid customization choices");
  return [...new Set((v as string[]).map((s) => s.trim()).filter(Boolean))];
};
export function validateFilters(value: unknown): FilterSet {
  const f = obj(value);
  if (
    !["all", "any"].includes(String(f.match)) ||
    !Array.isArray(f.rules) ||
    f.rules.length > 30
  )
    throw new HttpError(400, "Use at most 30 filter conditions");
  return {
    match: f.match as FilterSet["match"],
    rules: f.rules.map((raw) => {
      const rule = obj(raw);
      if (
        ![
          "is",
          "isNot",
          "contains",
          "notContains",
          "before",
          "after",
          "gt",
          "lt",
          "isSet",
          "isEmpty",
        ].includes(String(rule.operator))
      )
        throw new HttpError(400, "Invalid filter operator");
      return {
        id: str(rule.id),
        field: str(rule.field),
        operator: rule.operator as FilterRule["operator"],
        value: str(rule.value, 6500),
      };
    }),
  };
}
export function validateTaskViews(value: unknown): TaskViewPreferences {
  const root = obj(value);
  if (
    !Array.isArray(root.views) ||
    !root.views.length ||
    root.views.length > 30
  )
    throw new HttpError(400, "Keep 1–30 saved task views");
  const views = root.views.map((raw): TaskView => {
    const v = obj(raw);
    if (
      ![
        "List",
        "Board",
        "Calendar",
        "Timeline",
        "Workload",
        "Activity",
      ].includes(String(v.layout)) ||
      !["asc", "desc"].includes(String(v.sortDirection)) ||
      !["compact", "comfortable", "spacious"].includes(String(v.density))
    )
      throw new HttpError(400, "Invalid task view");
    const columns = stringList(v.columns, 60);
    if (!columns.includes("title"))
      throw new HttpError(400, "Keep the task title column");
    const labels = obj(v.columnLabels),
      widths = obj(v.columnWidths);
    if (Object.keys(labels).length > 60 || Object.keys(widths).length > 60)
      throw new HttpError(400, "Too many task columns");
    const checkedWidths: Record<string, number> = {};
    for (const [key, width] of Object.entries(widths)) {
      if (!Number.isFinite(width) || Number(width) < 70 || Number(width) > 1000)
        throw new HttpError(400, "Column widths must be 70–1000 pixels");
      checkedWidths[str(key)] = Number(width);
    }
    return {
      id: str(v.id),
      name: str(v.name),
      icon: str(v.icon, 8),
      layout: v.layout as TaskView["layout"],
      columns,
      columnLabels: Object.fromEntries(
        Object.entries(labels).map(([k, label]) => [str(k), str(label)]),
      ),
      columnWidths: checkedWidths,
      groupBy: str(v.groupBy),
      sortBy: str(v.sortBy),
      sortDirection: v.sortDirection as TaskView["sortDirection"],
      density: v.density as TaskView["density"],
      filters: validateFilters(v.filters),
      showClosed: !!v.showClosed,
      showSubtasks: !!v.showSubtasks,
      showEmpty: !!v.showEmpty,
      meMode: !!v.meMode,
      showDescriptions: !!v.showDescriptions,
      colorColumns: !!v.colorColumns,
      pinned: !!v.pinned,
      manualOrder: stringList(v.manualOrder, 2000),
      collapsedGroups: stringList(v.collapsedGroups, 200),
    };
  });
  if (
    views.some((v) => !v.id || !v.name) ||
    new Set(views.map((v) => v.id)).size !== views.length ||
    !views.some((v) => v.id === root.activeId)
  )
    throw new HttpError(400, "Choose a valid saved view");
  return {
    activeId: String(root.activeId),
    views,
    ...(root.autoSave !== undefined ? { autoSave: !!root.autoSave } : {}),
    templates: validateTemplates(root.templates ?? []),
  };
}
export function validateTemplates(value: unknown): TaskTemplate[] {
  if (!Array.isArray(value) || value.length > 30)
    throw new HttpError(400, "Use at most 30 task templates");
  const templates = value.map((raw) => {
    const t = obj(raw);
    const customFields = obj(t.customFields ?? {});
    if (
      !Number.isFinite(t.estimatedHours) ||
      Number(t.estimatedHours) < 0 ||
      Number(t.estimatedHours) > 1e6 ||
      !["Low", "Normal", "High", "Critical"].includes(String(t.priority))
    )
      throw new HttpError(400, "Invalid task template");
    if (
      Object.keys(customFields).length > 60 ||
      Object.values(customFields).some(
        (v) =>
          v !== null &&
          !["string", "number", "boolean"].includes(typeof v) &&
          (!Array.isArray(v) || v.some((item) => typeof item !== "string")),
      )
    )
      throw new HttpError(400, "Invalid template fields");
    return {
      id: str(t.id),
      name: str(t.name),
      description: str(t.description, 10000),
      priority: String(t.priority),
      taskType: str(t.taskType),
      tags: stringList(t.tags, 20),
      estimatedHours: Number(t.estimatedHours),
      checklist: stringList(t.checklist, 50),
      customFields: customFields as Record<string, FieldValue>,
    };
  });
  if (
    templates.some((item) => !item.id || !item.name) ||
    new Set(templates.map((item) => item.id)).size !== templates.length
  )
    throw new HttpError(400, "Give every template a unique ID and a name");
  return templates;
}
export function validateTaskCustomization(value: unknown): TaskCustomization {
  const root = obj(value);
  if (!Array.isArray(root.fields) || root.fields.length > 60)
    throw new HttpError(400, "Use at most 60 custom fields");
  const fields = root.fields.map((raw): CustomField => {
    const f = obj(raw);
    if (!fieldTypes.includes(f.type as CustomField["type"]))
      throw new HttpError(400, "Invalid custom field type");
    const field: CustomField = {
      id: str(f.id),
      name: str(f.name),
      type: f.type as CustomField["type"],
      options: stringList(f.options, 60),
      required: !!f.required,
      formula: str(f.formula ?? "", 500),
      color: str(f.color ?? "teal"),
      description: str(f.description ?? "", 500),
    };
    if (
      !/^[a-zA-Z0-9_-]{1,100}$/.test(field.id) ||
      ["__proto__", "constructor", "prototype"].includes(field.id) ||
      !field.name
    )
      throw new HttpError(400, "Give every field a unique name and ID");
    if (
      field.type === "formula" &&
      !/^[\d\s.+*/(){}a-zA-Z_-]*$/.test(field.formula)
    )
      throw new HttpError(
        400,
        "Formulas support field references, numbers, and arithmetic",
      );
    return field;
  });
  if (new Set(fields.map((f) => f.id)).size !== fields.length)
    throw new HttpError(400, "Custom field IDs must be unique");
  const types = stringList(root.types, 30);
  if (!types.length) throw new HttpError(400, "Keep at least one task type");
  return { fields, types, templates: validateTemplates(root.templates ?? []) };
}
export function validateFieldValues(
  value: unknown,
  fields: CustomField[],
  requireAll = false,
): Record<string, FieldValue> {
  const input = obj(value);
  if (
    Object.keys(input).some(
      (key) =>
        !fields.some((f) => f.id === key) &&
        input[key] !== null &&
        input[key] !== "" &&
        !(Array.isArray(input[key]) && input[key].length === 0),
    )
  )
    throw new HttpError(
      400,
      "One of these custom fields is no longer available",
    );
  const result: Record<string, FieldValue> = {};
  for (const f of fields) {
    if (f.type === "formula") continue;
    const v = input[f.id];
    const empty = v == null || v === "" || (Array.isArray(v) && !v.length);
    if (empty) {
      if (f.required && requireAll)
        throw new HttpError(400, `${f.name} is required`);
      result[f.id] = null;
      continue;
    }
    let valid = false;
    if (["number", "currency", "progress", "rating"].includes(f.type))
      valid =
        typeof v === "number" &&
        Number.isFinite(v) &&
        Math.abs(v) <= 1e12 &&
        (f.type !== "progress" || (v >= 0 && v <= 100)) &&
        (f.type !== "rating" || (v >= 0 && v <= 5));
    else if (f.type === "checkbox") valid = typeof v === "boolean";
    else if (["labels", "people"].includes(f.type))
      valid =
        Array.isArray(v) &&
        v.length <= 30 &&
        v.every(
          (item) =>
            typeof item === "string" &&
            item.length < 200 &&
            (f.type === "people" || f.options.includes(item)),
        );
    else if (f.type === "dropdown")
      valid = typeof v === "string" && f.options.includes(v);
    else {
      valid =
        typeof v === "string" &&
        v.length <= (f.type === "longText" ? 10000 : 2000);
      if (valid && f.type === "date")
        valid =
          /^\d{4}-\d{2}-\d{2}$/.test(String(v)) &&
          !Number.isNaN(Date.parse(String(v))) &&
          new Date(String(v)).toISOString().slice(0, 10) === v;
      if (valid && f.type === "email")
        valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v));
      if (valid && f.type === "url") {
        try {
          const u = new URL(String(v));
          valid =
            ["https:", "http:"].includes(u.protocol) &&
            !u.username &&
            !u.password;
        } catch {
          valid = false;
        }
      }
    }
    if (!valid) throw new HttpError(400, `Enter a valid value for ${f.name}`);
    result[f.id] = v as FieldValue;
  }
  return result;
}
export function formulaValue(
  formula: string,
  values: Record<string, FieldValue>,
): number | null {
  const expanded = formula.replace(/\{\{([a-zA-Z0-9_-]+)\}\}/g, (_, id) =>
    typeof values[id] === "number" ? String(values[id]) : "0",
  );
  const tokens = expanded.match(/(?:\d+(?:\.\d+)?|\.\d+)|[()+*/-]/g) ?? [];
  if (tokens.join("") !== expanded.replace(/\s/g, "") || tokens.length > 100)
    return null;
  let cursor = 0,
    depth = 0;
  function atom(): number {
    if (++depth > 20) throw new Error();
    const token = tokens[cursor++];
    let result: number;
    if (token === "(") {
      result = expression();
      if (tokens[cursor++] !== ")") throw new Error();
    } else if (token === "-") result = -atom();
    else if (token === "+") result = atom();
    else if (token && /^\d|^\./.test(token)) result = Number(token);
    else throw new Error();
    depth--;
    return result;
  }
  function product(): number {
    let v = atom();
    while (["*", "/"].includes(tokens[cursor])) {
      const op = tokens[cursor++],
        next = atom();
      v = op === "*" ? v * next : v / next;
    }
    return v;
  }
  function expression(): number {
    let v = product();
    while (["+", "-"].includes(tokens[cursor])) {
      const op = tokens[cursor++],
        next = product();
      v = op === "+" ? v + next : v - next;
    }
    return v;
  }
  try {
    const value = expression();
    return cursor === tokens.length && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}
export function taskValue(
  task: Task,
  field: string,
  data?: Workspace,
): FieldValue {
  if (field.startsWith("custom:")) {
    const id = field.slice(7),
      definition = data?.taskCustomization?.fields.find((f) => f.id === id);
    return definition?.type === "formula"
      ? formulaValue(definition.formula, task.customFields ?? {})
      : (task.customFields?.[id] ?? null);
  }
  if (field === "assignee") return taskAssignees(task);
  if (field === "status") return task.statusLabel || task.status;
  if (field === "dependencies") return task.dependencyIds ?? [];
  if (field === "trackedTime")
    return (
      (data?.timeEntries ?? [])
        .filter((entry) => entry.taskId === task.id)
        .reduce((sum, entry) => sum + entry.minutes, 0) / 60
    );
  return (task as unknown as Record<string, FieldValue>)[field] ?? null;
}
export function matchesRules(
  record: Record<string, FieldValue>,
  filters: FilterSet,
) {
  const match = (r: FilterRule) => {
    const value = record[r.field],
      parts = r.value.split(",").map((s) => s.trim());
    const values = Array.isArray(value)
      ? value.map(String)
      : [String(value ?? "")];
    if (r.operator === "isSet")
      return (
        value != null &&
        value !== "" &&
        (!Array.isArray(value) || value.length > 0)
      );
    if (r.operator === "isEmpty")
      return (
        value == null || value === "" || (Array.isArray(value) && !value.length)
      );
    if (r.operator === "is")
      return values.some((v) => v === r.value || parts.includes(v));
    if (r.operator === "isNot")
      return !values.some((v) => v === r.value || parts.includes(v));
    if (r.operator === "contains")
      return values.some((v) =>
        v.toLowerCase().includes(r.value.toLowerCase()),
      );
    if (r.operator === "notContains")
      return !values.some((v) =>
        v.toLowerCase().includes(r.value.toLowerCase()),
      );
    if (r.operator === "gt")
      return value != null && value !== "" && Number(value) > Number(r.value);
    if (r.operator === "lt")
      return value != null && value !== "" && Number(value) < Number(r.value);
    if (!value || !r.value) return false;
    const stamp = Date.parse(String(value)),
      bound = Date.parse(r.value);
    return (
      Number.isFinite(stamp) &&
      Number.isFinite(bound) &&
      (r.operator === "before" ? stamp < bound : stamp > bound)
    );
  };
  return (
    !filters.rules.length ||
    (filters.match === "all"
      ? filters.rules.every(match)
      : filters.rules.some(match))
  );
}
export function tasksForView(
  tasks: Task[],
  view: TaskView,
  data: Workspace,
  search = "",
) {
  const fields = [
    ...Object.keys(taskColumns),
    ...(data.taskCustomization?.fields ?? []).map((f) => `custom:${f.id}`),
  ];
  return tasks
    .filter(
      (task) =>
        (view.showClosed || !["Done", "Cancelled"].includes(task.status)) &&
        (view.showSubtasks || !task.parentTaskId) &&
        (!view.meMode || taskAssignees(task).includes(data.user.id)) &&
        (!search ||
          `${task.title} ${task.description} ${(task.tags ?? []).join(" ")}`
            .toLowerCase()
            .includes(search.toLowerCase())) &&
        matchesRules(
          Object.fromEntries(
            fields.map((field) => [field, taskValue(task, field, data)]),
          ),
          view.filters,
        ),
    )
    .sort((a, b) => {
      if (view.sortBy === "manual") {
        const rank = (id: string) => {
          const index = view.manualOrder.indexOf(id);
          return index < 0 ? 1e9 : index;
        };
        return rank(a.id) - rank(b.id);
      }
      const va = taskValue(a, view.sortBy, data),
        vb = taskValue(b, view.sortBy, data);
      if (va == null || va === "") return vb == null || vb === "" ? 0 : 1;
      if (vb == null || vb === "") return -1;
      const comparison =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), undefined, { numeric: true });
      return comparison * (view.sortDirection === "asc" ? 1 : -1);
    });
}
