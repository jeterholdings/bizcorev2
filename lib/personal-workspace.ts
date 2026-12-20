import type { Actor } from "./config";
import { centers, canCenter, financeAccess } from "./config";
import { HttpError } from "./errors";
import type { Workspace } from "./types";
import { taskAssignees } from "./task-collaboration";
export type DashboardCard = {
  id: string;
  title: string;
  source:
    "tasks" | "content" | "approvals" | "commissions" | "bookmarks" | "text";
  view: "list" | "table" | "bar" | "pie" | "number";
  width: "full" | "half";
  groupBy: "status" | "center" | "assignee";
  measure: "count" | "hours" | "amount";
  statuses: string[];
  assigneeIds: string[];
  center: string;
  minimum: number;
  text: string;
  links: { title: string; url: string }[];
};
export type PersonalWorkspace = {
  onboardingComplete: boolean;
  dashboards: Record<string, { title: string; cards: DashboardCard[] }>;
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
    }[source],
    source,
    view: "table",
    width: "half",
    groupBy: "status",
    measure: source === "commissions" ? "amount" : "count",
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
  if (!value || JSON.stringify(value).length > 65000)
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
        ].includes(source) ||
        !["list", "table", "bar", "pie", "number"].includes(String(c.view)) ||
        !["full", "half"].includes(String(c.width)) ||
        !["status", "center", "assignee"].includes(String(c.groupBy)) ||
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
      };
    });
    if (new Set(cards.map((card) => card.id)).size !== cards.length)
      throw new HttpError(400, "Dashboard card IDs must be unique");
    const title = text(dashboard.title);
    if (!title) throw new HttpError(400, "Give this dashboard a title");
    checked[center] = { title, cards };
  }
  const labels = object(sidebar.labels);
  if (Object.keys(labels).length > 100)
    throw new HttpError(400, "Too many sidebar labels");
  return {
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
export type CardRow = {
  id: string;
  title: string;
  status: string;
  center: string;
  assigneeIds: string[];
  hours: number;
  amount: number;
  type: "task" | "record" | "approval" | "invoice";
};
export function cardRows(
  data: Workspace,
  card: DashboardCard,
  center: string,
): CardRow[] {
  let rows: CardRow[] =
    card.source === "tasks"
      ? data.tasks.map((task) => ({
          id: task.id,
          title: task.title,
          status: task.statusLabel || task.status,
          center: task.center,
          assigneeIds: taskAssignees(task),
          hours: task.estimatedHours,
          amount: 0,
          type: "task",
        }))
      : card.source === "content"
        ? data.records
            .filter(
              (record) =>
                !record.archived &&
                ["Content Studio", "Content Calendar"].includes(record.module),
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
                data.records.find((record) => record.id === approval.recordId)
                  ?.center ??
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
                status: invoice.commissionPaidAt ? "Paid" : invoice.status,
                center: "Finance",
                assigneeIds: [],
                hours: 0,
                amount: invoice.commissionCents / 100,
                type: "invoice",
              }))
            : [];
  rows = rows.filter(
    (row) =>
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
      (card.measure === "amount"
        ? row.amount
        : card.measure === "hours"
          ? row.hours
          : 1) >= card.minimum,
  );
  return rows;
}
export function chartGroups(
  rows: CardRow[],
  card: DashboardCard,
  names: (id: string) => string,
) {
  const groups = new Map<string, number>();
  for (const row of rows) {
    const label =
      card.groupBy === "status"
        ? row.status
        : card.groupBy === "center"
          ? row.center
          : row.assigneeIds.map(names).join(", ") || "Unassigned";
    const amount =
      card.measure === "amount"
        ? row.amount
        : card.measure === "hours"
          ? row.hours
          : 1;
    groups.set(label, (groups.get(label) ?? 0) + amount);
  }
  return [...groups].map(([label, value]) => ({ label, value }));
}
