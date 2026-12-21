import { formatDate } from "./date-format";
import {
  validateTaskViews,
  validateFilters,
  matchesRules,
  formulaValue,
  type TaskViewPreferences,
  type FilterSet,
} from "./task-customization";
import type { Actor } from "./config";
import { centers, canCenter, financeAccess } from "./config";
import { HttpError } from "./errors";
import type { Workspace } from "./types";
import { taskAssignees, taskStatusLabel } from "./task-collaboration";
export type DashboardCard = {
  id: string;
  title: string;
  source:
    | "tasks"
    | "content"
    | "approvals"
    | "commissions"
    | "bookmarks"
    | "text"
    | "time"
    | "goals"
    | "activity";
  view:
    "list" | "table" | "bar" | "pie" | "number" | "line" | "donut" | "battery";
  color?: string;
  height?: "small" | "medium" | "large";
  showLegend?: boolean;
  showValues?: boolean;
  includeSubtasks?: boolean;
  includeClosed?: boolean;
  filters?: FilterSet;
  dateFrom?: string;
  dateTo?: string;
  aggregate?: "sum" | "average" | "min" | "max";
  customMeasure?: string;
  columns?: string[];
  width: "full" | "half" | "third" | "quarter" | "two-thirds";
  groupBy:
    | "status"
    | "center"
    | "assignee"
    | "priority"
    | "tags"
    | "taskType"
    | "dueDate"
    | "createdAt";
  measure: "count" | "hours" | "amount";
  statuses: string[];
  assigneeIds: string[];
  center: string;
  minimum: number;
  text: string;
  links: { title: string; url: string }[];
};
export type DashboardDefinition = {
  title: string;
  cards: DashboardCard[];
  filters?: FilterSet;
  dateFrom?: string;
  dateTo?: string;
  autoRefresh?: boolean;
  theme?: "mint" | "slate" | "cream";
  density?: "comfortable" | "compact";
  collections?: (Omit<
    DashboardDefinition,
    "collections" | "activeCollection"
  > & { id: string })[];
  activeCollection?: string;
};
export type PersonalWorkspace = {
  taskViews?: Record<string, TaskViewPreferences>;
  onboardingComplete: boolean;
  dashboards: Record<string, DashboardDefinition>;
  sidebar: {
    order: string[];
    hidden: string[];
    labels: Record<string, string>;
  };
};
export const emptyPersonalWorkspace = (): PersonalWorkspace => ({
  onboardingComplete: false,
  dashboards: {},
  sidebar: { order: [], hidden: [], labels: {} },
});
export function newCard(
  source: DashboardCard["source"],
  id: string,
): DashboardCard {
  return {
    id,
    title: {
      tasks: "Open tasks",
      content: "Content awaiting review",
      approvals: "Decisions and approvals",
      commissions: "Commissions",
      bookmarks: "My quick links",
      text: "Notes",
      time: "Tracked time",
      goals: "Goal progress",
      activity: "Recent activity",
    }[source],
    source,
    view: source === "goals" ? "battery" : source === "time" ? "bar" : "table",
    color: "teal",
    height: "medium",
    showLegend: true,
    showValues: true,
    includeSubtasks: true,
    includeClosed: true,
    filters: { match: "all", rules: [] },
    aggregate: "sum",
    columns: ["title", "status", "assignee"],
    width: "half",
    groupBy: "status",
    measure:
      source === "commissions"
        ? "amount"
        : ["time", "goals"].includes(source)
          ? "hours"
          : "count",
    statuses:
      source === "content"
        ? ["In review", "Revisions requested"]
        : source === "tasks"
          ? ["To do", "In progress", "Blocked", "In review"]
          : source === "approvals"
            ? ["Pending"]
            : [],
    assigneeIds: [],
    center: source === "commissions" ? "Finance" : "",
    minimum: 0,
    text: "",
    links: [],
  };
}
export function defaultDashboard(center: string) {
  return {
    title: center === "Executive" ? "Business health" : `${center} Center`,
    cards: [
      newCard("tasks", `${center}-tasks`),
      newCard("approvals", `${center}-approvals`),
      ...(["Marketing", "Executive"].includes(center)
        ? [newCard("content", `${center}-content`)]
        : []),
      ...(["Executive", "Finance"].includes(center)
        ? [newCard("commissions", `${center}-commissions`)]
        : []),
      newCard("bookmarks", `${center}-bookmarks`),
    ],
  };
}
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new HttpError(400, "Invalid workspace preferences");
  return v as Record<string, unknown>;
}
function text(v: unknown, max = 120) {
  if (typeof v !== "string" || v.length > max)
    throw new HttpError(400, "Invalid preference text");
  return v.trim();
}
function strings(v: unknown, max = 100) {
  if (
    !Array.isArray(v) ||
    v.length > max ||
    v.some((item) => typeof item !== "string" || item.length > 200)
  )
    throw new HttpError(400, "Invalid preference choices");
  return [...new Set(v as string[])];
}
export function validatePersonalWorkspace(
  value: unknown,
  user: Actor,
): PersonalWorkspace {
  if (!value || JSON.stringify(value).length > 300000)
    throw new HttpError(400, "Workspace preferences are too large");
  const root = object(value),
    dashboards = object(root.dashboards),
    sidebar = object(root.sidebar);
  if (
    typeof root.onboardingComplete !== "boolean" ||
    Object.keys(dashboards).length > centers.length
  )
    throw new HttpError(400, "Invalid workspace setup");
  const checked: PersonalWorkspace["dashboards"] = {};
  for (const [center, raw] of Object.entries(dashboards)) {
    if (
      !centers.includes(center as (typeof centers)[number]) ||
      !canCenter(user, center)
    )
      throw new HttpError(403, "Choose an accessible center");
    const dashboard = object(raw);
    if (!Array.isArray(dashboard.cards) || dashboard.cards.length > 24)
      throw new HttpError(400, "Use at most 24 dashboard cards");
    const cards = dashboard.cards.map((raw): DashboardCard => {
      const c = object(raw),
        source = text(c.source) as DashboardCard["source"];
      if (
        ![
          "tasks",
          "content",
          "approvals",
          "commissions",
          "bookmarks",
          "text",
          "time",
          "goals",
          "activity",
        ].includes(source) ||
        ![
          "list",
          "table",
          "bar",
          "pie",
          "number",
          "line",
          "donut",
          "battery",
        ].includes(String(c.view)) ||
        !["full", "half", "third", "quarter", "two-thirds"].includes(
          String(c.width),
        ) ||
        ![
          "status",
          "center",
          "assignee",
          "priority",
          "tags",
          "taskType",
          "dueDate",
          "createdAt",
        ].includes(String(c.groupBy)) ||
        !["count", "hours", "amount"].includes(String(c.measure))
      )
        throw new HttpError(400, "Invalid dashboard card settings");
      if (source === "commissions" && !financeAccess(user))
        throw new HttpError(403, "Financial cards require Finance access");
      if (
        !Number.isFinite(c.minimum) ||
        Number(c.minimum) < 0 ||
        Number(c.minimum) > 1e12
      )
        throw new HttpError(400, "Invalid card minimum");
      if (!Array.isArray(c.links) || c.links.length > 30)
        throw new HttpError(400, "Use at most 30 bookmarks per card");
      const links = c.links.map((raw) => {
        const link = object(raw);
        const url = text(link.url, 2000);
        let parsed: URL;
        try {
          parsed = new URL(url);
        } catch {
          throw new HttpError(
            400,
            "Bookmark links must be valid web addresses",
          );
        }
        if (
          !["https:", "http:"].includes(parsed.protocol) ||
          parsed.username ||
          parsed.password
        )
          throw new HttpError(400, "Bookmark links must use HTTP or HTTPS");
        return { title: text(link.title), url };
      });
      const id = text(c.id, 100),
        title = text(c.title);
      if (!id || !title) throw new HttpError(400, "Give each card a title");
      if (
        validDay(c.dateFrom) &&
        validDay(c.dateTo) &&
        String(c.dateFrom) > String(c.dateTo)
      )
        throw new HttpError(400, "Date range must end after it starts");
      return {
        id,
        title,
        source,
        view: c.view as DashboardCard["view"],
        width: c.width as DashboardCard["width"],
        groupBy: c.groupBy as DashboardCard["groupBy"],
        measure: c.measure as DashboardCard["measure"],
        statuses: strings(c.statuses, 30),
        assigneeIds: strings(c.assigneeIds, 30),
        center: text(c.center),
        minimum: Number(c.minimum),
        text: text(c.text, 5000),
        links,
        color: ["teal", "blue", "violet", "amber", "rose", "slate"].includes(
          String(c.color),
        )
          ? String(c.color)
          : "teal",
        height: ["small", "medium", "large"].includes(String(c.height))
          ? (c.height as DashboardCard["height"])
          : "medium",
        showLegend: c.showLegend !== false,
        showValues: c.showValues !== false,
        includeSubtasks: c.includeSubtasks !== false,
        includeClosed: c.includeClosed !== false,
        filters: c.filters
          ? validateFilters(c.filters)
          : { match: "all", rules: [] },
        dateFrom: validDay(c.dateFrom),
        dateTo: validDay(c.dateTo),
        aggregate: ["sum", "average", "min", "max"].includes(
          String(c.aggregate),
        )
          ? (c.aggregate as DashboardCard["aggregate"])
          : "sum",
        customMeasure:
          typeof c.customMeasure === "string" ? text(c.customMeasure, 100) : "",
        columns: c.columns
          ? strings(c.columns, 20)
          : ["title", "status", "assignee"],
      };
    });
    if (new Set(cards.map((card) => card.id)).size !== cards.length)
      throw new HttpError(400, "Dashboard card IDs must be unique");
    const title = text(dashboard.title);
    if (!title) throw new HttpError(400, "Give this dashboard a title");
    const collections =
      dashboard.collections === undefined ? [] : dashboard.collections;
    if (!Array.isArray(collections) || collections.length > 10)
      throw new HttpError(400, "Use at most 10 dashboards per center");
    const validatedCollections = collections.map((raw) => {
      const collection = object(raw);
      if (collection.collections)
        throw new HttpError(400, "Dashboards cannot be nested");
      const id = text(collection.id, 100);
      if (!id) throw new HttpError(400, "Dashboard IDs are required");
      const definition = validatePersonalWorkspace(
        {
          onboardingComplete: true,
          dashboards: { [center]: { ...collection, collections: [] } },
          sidebar: { order: [], hidden: [], labels: {} },
        },
        user,
      ).dashboards[center];
      const {
        collections: _nested,
        activeCollection: _active,
        ...rest
      } = definition;
      return { ...rest, id };
    });
    if (
      new Set(validatedCollections.map((item) => item.id)).size !==
      validatedCollections.length
    )
      throw new HttpError(400, "Dashboard IDs must be unique");
    const activeCollection =
      typeof dashboard.activeCollection === "string"
        ? dashboard.activeCollection
        : "main";
    if (
      activeCollection !== "main" &&
      !validatedCollections.some((item) => item.id === activeCollection)
    )
      throw new HttpError(400, "Choose an existing dashboard");
    if (
      validDay(dashboard.dateFrom) &&
      validDay(dashboard.dateTo) &&
      String(dashboard.dateFrom) > String(dashboard.dateTo)
    )
      throw new HttpError(400, "Date range must end after it starts");
    checked[center] = {
      title,
      cards,
      collections: validatedCollections,
      activeCollection,
      filters: dashboard.filters
        ? validateFilters(dashboard.filters)
        : { match: "all", rules: [] },
      dateFrom: validDay(dashboard.dateFrom),
      dateTo: validDay(dashboard.dateTo),
      autoRefresh: dashboard.autoRefresh !== false,
      theme: ["mint", "slate", "cream"].includes(String(dashboard.theme))
        ? (dashboard.theme as DashboardDefinition["theme"])
        : "mint",
      density: dashboard.density === "compact" ? "compact" : "comfortable",
    };
  }
  const labels = object(sidebar.labels);
  if (Object.keys(labels).length > 100)
    throw new HttpError(400, "Too many sidebar labels");
  const rawTaskViews =
    root.taskViews === undefined ? {} : object(root.taskViews);
  if (Object.keys(rawTaskViews).length > 30)
    throw new HttpError(400, "Too many task workspaces");
  const taskViews = Object.fromEntries(
    Object.entries(rawTaskViews).map(([key, value]) => {
      if (
        key.length > 100 ||
        !centers.includes(key.split(":")[0] as (typeof centers)[number])
      )
        throw new HttpError(400, "Invalid task workspace");
      return [key, validateTaskViews(value)];
    }),
  );
  return {
    taskViews,
    onboardingComplete: root.onboardingComplete,
    dashboards: checked,
    sidebar: {
      order: strings(sidebar.order),
      hidden: strings(sidebar.hidden),
      labels: Object.fromEntries(
        Object.entries(labels).map(([key, label]) => [
          text(key, 200),
          text(label),
        ]),
      ),
    },
  };
}
function validDay(value: unknown) {
  if (value === undefined || value === "") return "";
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new HttpError(400, "Use a valid date range");
  return value;
}
export type CardRow = {
  closed?: boolean;
  progress?: number;
  priority?: string;
  tags?: string[];
  taskType?: string;
  dueDate?: string | null;
  createdAt?: string;
  parentTaskId?: string | null;
  customValues?: Record<string, import("./task-customization").FieldValue>;
  id: string;
  title: string;
  status: string;
  center: string;
  assigneeIds: string[];
  hours: number;
  amount: number;
  type: "task" | "record" | "approval" | "invoice" | "time" | "activity";
};
export function cardRows(
  data: Workspace,
  card: DashboardCard,
  center: string,
): CardRow[] {
  let rows: CardRow[] =
    card.source === "time"
      ? data.timeEntries.flatMap((entry): CardRow[] => {
          const task = data.tasks.find((task) => task.id === entry.taskId);
          return task
            ? [
                {
                  id: entry.id,
                  title: task.title,
                  status: entry.endedAt ? "Recorded" : "Running",
                  center: task.center,
                  assigneeIds: [entry.userId],
                  hours: entry.minutes / 60,
                  amount: 0,
                  type: "time",
                  createdAt: entry.startedAt,
                  tags: task.tags,
                  priority: task.priority,
                  customValues: {
                    ...task.customFields,
                    ...Object.fromEntries(
                      (data.taskCustomization?.fields ?? [])
                        .filter((field) => field.type === "formula")
                        .map((field) => [
                          field.id,
                          formulaValue(field.formula, task.customFields ?? {}),
                        ]),
                    ),
                  },
                  closed: ["Done", "Cancelled"].includes(task.status),
                },
              ]
            : [];
        })
      : card.source === "activity"
        ? data.activity.map((entry) => ({
            id: entry.id,
            title: entry.action,
            status: entry.action,
            center: entry.center,
            assigneeIds: [entry.actorId],
            hours: 0,
            amount: 0,
            type: "activity",
            createdAt: entry.createdAt,
          }))
        : card.source === "goals"
          ? data.records
              .filter(
                (record) =>
                  !record.archived &&
                  [
                    "Business Strategy",
                    "Leadership & Accountability",
                    "Executive Affairs",
                  ].includes(record.module),
              )
              .map((record) => ({
                id: record.id,
                title: record.title,
                status: record.status,
                center: record.center,
                assigneeIds: [record.ownerId],
                hours: Number(record.fields.progress ?? 0),
                progress: Number(record.fields.progress ?? 0),
                amount: 0,
                type: "record",
                dueDate: record.dueDate,
              }))
          : card.source === "tasks"
            ? data.tasks.map((task) => ({
                id: task.id,
                title: task.title,
                status: task.statusLabel || task.status,
                center: task.center,
                assigneeIds: taskAssignees(task),
                hours: task.estimatedHours,
                amount: 0,
                type: "task",
                priority: task.priority,
                tags: task.tags,
                taskType: task.taskType,
                dueDate: task.dueDate,
                createdAt: task.createdAt,
                parentTaskId: task.parentTaskId,
                customValues: {
                  ...task.customFields,
                  ...Object.fromEntries(
                    (data.taskCustomization?.fields ?? [])
                      .filter((field) => field.type === "formula")
                      .map((field) => [
                        field.id,
                        formulaValue(field.formula, task.customFields ?? {}),
                      ]),
                  ),
                },
                closed: ["Done", "Cancelled"].includes(task.status),
              }))
            : card.source === "content"
              ? data.records
                  .filter(
                    (record) =>
                      !record.archived &&
                      ["Content Studio", "Content Calendar"].includes(
                        record.module,
                      ),
                  )
                  .map((record) => ({
                    id: record.id,
                    title: record.title,
                    status: ["Posted", "Scheduled"].includes(
                      String(record.fields.publicationStatus),
                    )
                      ? String(record.fields.publicationStatus)
                      : record.status === "Rejected"
                        ? "Revisions requested"
                        : record.status,
                    center: record.center,
                    assigneeIds: [record.ownerId],
                    hours: 0,
                    amount: 0,
                    type: "record",
                  }))
              : card.source === "approvals"
                ? data.approvals.map((approval) => ({
                    id: approval.id,
                    title: approval.title,
                    status: approval.status,
                    center:
                      approval.center ??
                      data.tasks.find((task) => task.id === approval.taskId)
                        ?.center ??
                      data.records.find(
                        (record) => record.id === approval.recordId,
                      )?.center ??
                      "Executive",
                    assigneeIds: [approval.approverId],
                    hours: 0,
                    amount: 0,
                    type: "approval",
                  }))
                : card.source === "commissions" && financeAccess(data.user)
                  ? data.invoices.map((invoice) => ({
                      id: invoice.id,
                      title: invoice.clientName,
                      status: invoice.commissionPaidAt
                        ? "Paid"
                        : invoice.status,
                      center: "Finance",
                      assigneeIds: [],
                      hours: 0,
                      amount: invoice.commissionCents / 100,
                      type: "invoice",
                    }))
                  : [];
  rows = rows.filter(
    (row) =>
      (card.includeSubtasks !== false || !row.parentTaskId) &&
      (card.includeClosed !== false ||
        !["Done", "Cancelled", "Completed", "Approved"].includes(row.status)) &&
      (!card.dateFrom ||
        (!!(row.dueDate || row.createdAt) &&
          String(row.dueDate || row.createdAt).slice(0, 10) >=
            card.dateFrom)) &&
      (!card.dateTo ||
        (!!(row.dueDate || row.createdAt) &&
          String(row.dueDate || row.createdAt).slice(0, 10) <= card.dateTo)) &&
      matchesRules(
        {
          status: row.status,
          center: row.center,
          assignee: row.assigneeIds,
          priority: row.priority ?? "",
          tags: row.tags ?? [],
          taskType: row.taskType ?? "",
          dueDate: row.dueDate ?? null,
          createdAt: row.createdAt ?? "",
          hours: row.hours,
          amount: row.amount,
          ...Object.fromEntries(
            Object.entries(row.customValues ?? {}).map(([key, value]) => [
              `custom:${key}`,
              value,
            ]),
          ),
        },
        card.filters ?? { match: "all", rules: [] },
      ) &&
      (!card.center
        ? center === "Executive" ||
          row.center === center ||
          row.assigneeIds.includes(data.user.id)
        : card.center === "*" || row.center === card.center) &&
      (!card.statuses.length ||
        card.statuses.includes(row.status) ||
        (row.type === "task" &&
          card.statuses.includes(
            data.tasks.find((task) => task.id === row.id)?.status ?? "",
          ))) &&
      (!card.assigneeIds.length ||
        row.assigneeIds.some((id) => card.assigneeIds.includes(id))) &&
      (card.customMeasure
        ? Number(row.customValues?.[card.customMeasure] ?? 0)
        : card.measure === "amount"
          ? row.amount
          : card.measure === "hours"
            ? row.hours
            : 1) >= card.minimum,
  );
  return rows;
}
export function chartGroupLabel(
  row: CardRow,
  card: DashboardCard,
  names: (id: string) => string,
) {
  return card.groupBy === "status"
    ? taskStatusLabel(row.status)
    : card.groupBy === "assignee"
      ? row.assigneeIds.map(names).join(", ") || "Unassigned"
      : card.groupBy === "dueDate" || card.groupBy === "createdAt"
        ? formatDate(row[card.groupBy], "Unscheduled")
        : card.groupBy === "tags"
          ? row.tags?.join(", ") || "Untagged"
          : String(row[card.groupBy] ?? "None");
}
export function chartGroups(
  rows: CardRow[],
  card: DashboardCard,
  names: (id: string) => string,
) {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const label = chartGroupLabel(row, card, names);
    const amount = card.customMeasure
      ? Number(row.customValues?.[card.customMeasure] ?? 0)
      : card.measure === "amount"
        ? row.amount
        : card.measure === "hours"
          ? row.hours
          : 1;
    groups.set(label, [
      ...(groups.get(label) ?? []),
      Number.isFinite(amount) ? amount : 0,
    ]);
  }
  return [...groups].map(([label, values]) => ({
    label,
    value:
      card.aggregate === "average"
        ? values.reduce((a, b) => a + b, 0) / values.length
        : card.aggregate === "min"
          ? Math.min(...values)
          : card.aggregate === "max"
            ? Math.max(...values)
            : values.reduce((a, b) => a + b, 0),
  }));
}
