"use client";
import { taskStatusLabel } from "../lib/task-collaboration";
import { formatDateText } from "../lib/date-format";
import { DateInput } from "./date-input";
import { TaskStatusPicker } from "./task-status";
import { useState, useEffect, useRef } from "react";
import type { Workspace } from "../lib/types";
import { financeAccess, availableCenters } from "../lib/config";
import {
  defaultDashboard,
  emptyPersonalWorkspace,
  newCard,
  cardRows,
  chartGroups,
  chartGroupLabel,
  type DashboardDefinition,
  type DashboardCard,
  type PersonalWorkspace,
  type CardRow,
} from "../lib/personal-workspace";
import {
  LayoutDashboard,
  LayoutGrid,
  LayoutList,
  Plus,
  ListFilter,
  RefreshCw,
  MoreHorizontal,
  Copy,
  Settings2,
  PanelLeft,
  Download,
  Check,
  SlidersHorizontal,
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  GripVertical,
  Pencil,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Search,
  TrendingUp,
  Link2,
  AlignLeft,
} from "lucide-react";
import { SidePanel } from "./side-panel";
import { FilterBuilder } from "./filter-builder";
import { matchesRules } from "../lib/task-customization";
type Save = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
export type SidebarChoice = { id: string; label: string; center: string };
export function personalSidebar<T extends { page: string; label: string }>(
  links: T[],
  center: string,
  config?: PersonalWorkspace,
) {
  const sidebar = config?.sidebar;
  if (!sidebar) return links;
  const rank = (page: string) => {
    const index = sidebar.order.indexOf(`${center}|${page}`);
    return index < 0 ? 10000 : index;
  };
  return links
    .filter((link) => !sidebar.hidden.includes(`${center}|${link.page}`))
    .map((link) => ({
      ...link,
      label: sidebar.labels[`${center}|${link.page}`] || link.label,
    }))
    .sort((a, b) => rank(a.page) - rank(b.page));
}
export function PersonalDashboard({
  data,
  center,
  save,
  busy,
  sidebarChoices,
  openRow,
  editRequest = 0,
  onRefresh,
}: {
  data: Workspace;
  center: string;
  save: Save;
  busy: boolean;
  sidebarChoices: SidebarChoice[];
  openRow: (row: CardRow) => void;
  editRequest?: number;
  onRefresh?: () => Promise<void>;
}) {
  const saved = data.personalWorkspace?.config ?? emptyPersonalWorkspace();
  const [config, setConfigState] = useState<PersonalWorkspace>(saved),
    [dirty, setDirty] = useState(false),
    [editing, setEditing] = useState(false),
    [cardId, setCardId] = useState<string | null>(null),
    [drawer, setDrawer] = useState<string | null>(null),
    [dragged, setDragged] = useState<string | null>(null),
    [libraryQuery, setLibraryQuery] = useState(""),
    [category, setCategory] = useState("All"),
    [fullScreen, setFullScreen] = useState<string | null>(null),
    [drill, setDrill] = useState<{ cardId: string; group: string } | null>(
      null,
    ),
    [newTitle, setNewTitle] = useState(""),
    [template, setTemplate] = useState("Starter"),
    [refreshed, setRefreshed] = useState(new Date());
  const [reportData, setReportData] = useState(data);
  const manualRefresh = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null),
    latest = useRef(data);
  latest.current = data;
  const root = config.dashboards[center] ?? defaultDashboard(center);
  const activeId = root.activeCollection ?? "main";
  const dashboard: DashboardDefinition =
    activeId === "main"
      ? root
      : (root.collections?.find((item) => item.id === activeId) ?? root);
  const setConfig = (value: PersonalWorkspace) => {
    setConfigState(value);
    setDirty(true);
  };
  const setRoot = (value: DashboardDefinition) =>
    setConfig({
      ...config,
      dashboards: { ...config.dashboards, [center]: value },
    });
  const setDashboard = (value: DashboardDefinition) =>
    activeId === "main"
      ? setRoot({ ...root, ...value })
      : setRoot({
          ...root,
          collections: root.collections?.map((item) =>
            item.id === activeId ? { ...item, ...value, id: item.id } : item,
          ),
        });
  const updateCard = (value: DashboardCard) =>
    setDashboard({
      ...dashboard,
      cards: dashboard.cards.map((item) =>
        item.id === value.id ? value : item,
      ),
    });
  const move = (id: string, index: number) => {
    const cards = [...dashboard.cards],
      from = cards.findIndex((card) => card.id === id);
    if (from < 0 || index < 0 || index >= cards.length) return;
    cards.splice(index, 0, cards.splice(from, 1)[0]);
    setDashboard({ ...dashboard, cards });
  };
  useEffect(() => {
    if (editRequest) setEditing(true);
  }, [editRequest]);
  useEffect(() => {
    if (dashboard.autoRefresh !== false || manualRefresh.current) {
      setReportData(data);
      setRefreshed(new Date());
      manualRefresh.current = false;
    }
  }, [data, dashboard.autoRefresh]);
  const refreshReport = async () => {
    manualRefresh.current = true;
    if (onRefresh) await onRefresh();
    else {
      setReportData(data);
      setRefreshed(new Date());
    }
  };
  const name = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former member";
  const sources: DashboardCard["source"][] = [
    "tasks",
    "content",
    "approvals",
    "time",
    "goals",
    "activity",
    "bookmarks",
    "text",
    ...(financeAccess(data.user) ? ["commissions" as const] : []),
  ];
  const fields = [
    { id: "status", name: "Status" },
    {
      id: "assignee",
      name: "Assignee",
      options: data.users
        .filter((user) => user.active)
        .map((user) => ({ id: user.id, name: user.name })),
    },
    { id: "center", name: "Center" },
    {
      id: "priority",
      name: "Priority",
      options: ["Low", "Normal", "High", "Critical"].map((value) => ({
        id: value,
        name: value,
      })),
    },
    { id: "tags", name: "Tags" },
    { id: "taskType", name: "Task type" },
    { id: "dueDate", name: "Due date" },
    { id: "createdAt", name: "Created date" },
    { id: "hours", name: "Hours" },
    { id: "amount", name: "Amount" },
    ...(data.taskCustomization?.fields ?? []).map((field) => ({
      id: `custom:${field.id}`,
      name: field.name,
      type: field.type,
    })),
  ];
  const rowsFor = (entry: DashboardCard) =>
    cardRows(
      {
        ...reportData,
        user: data.user,
        tasks: reportData.tasks.filter((item) =>
          data.tasks.some((current) => current.id === item.id),
        ),
        records: reportData.records.filter((item) =>
          data.records.some((current) => current.id === item.id),
        ),
        approvals: reportData.approvals.filter((item) =>
          data.approvals.some((current) => current.id === item.id),
        ),
      },
      {
        ...entry,
        dateFrom: [entry.dateFrom, dashboard.dateFrom]
          .filter(Boolean)
          .sort()
          .at(-1),
        dateTo: [entry.dateTo, dashboard.dateTo].filter(Boolean).sort()[0],
      },
      center,
    ).filter(
      (row) =>
        cardRows(data, entry, center).some(
          (current) => current.id === row.id && current.type === row.type,
        ) &&
        matchesRules(
          {
            status: row.status,
            assignee: row.assigneeIds,
            center: row.center,
            priority: row.priority ?? "",
            tags: row.tags ?? [],
            taskType: row.taskType ?? "",
            hours: row.hours,
            amount: row.amount,
            dueDate: row.dueDate ?? null,
            createdAt: row.createdAt ?? "",
            ...Object.fromEntries(
              Object.entries(row.customValues ?? {}).map(([key, value]) => [
                `custom:${key}`,
                value,
              ]),
            ),
          },
          dashboard.filters ?? { match: "all", rules: [] },
        ),
    );
  const persist = async () => {
    const result = await save(
      "personal-workspace",
      {
        version: data.personalWorkspace?.version ?? 0,
        config: {
          ...config,
          onboardingComplete: true,
          dashboards: {
            ...config.dashboards,
            [center]: config.dashboards[center] ?? root,
          },
        },
      },
      "Workspace saved",
    );
    if (result) {
      setDirty(false);
      setEditing(false);
      setCardId(null);
      setDrawer(null);
    }
    return result;
  };
  const addCard = (
    source: DashboardCard["source"],
    view?: DashboardCard["view"],
  ) => {
    if (dashboard.cards.length >= 24) return;
    const card = newCard(source, crypto.randomUUID());
    if (view) card.view = view;
    card.title =
      source === "tasks" && view && !["table", "list"].includes(view)
        ? ((
            {
              number: "Task count",
              bar: "Tasks by status",
              pie: "Status breakdown",
              line: "Work over time",
              battery: "Completion",
              donut: "Task progress",
            } as Record<string, string>
          )[view] ?? card.title)
        : card.title;
    setDashboard({ ...dashboard, cards: [...dashboard.cards, card] });
    setCardId(card.id);
    setDrawer(null);
    setEditing(true);
  };
  const sidebarDisplay = [...sidebarChoices].sort((a, b) => {
    const rank = (id: string) => {
      const index = config.sidebar.order.indexOf(id);
      return index < 0 ? 10000 : index;
    };
    return rank(a.id) - rank(b.id);
  });
  const selectedCard = dashboard.cards.find((card) => card.id === cardId);
  const chartCard = dashboard.cards.find(
    (card) => card.id === (drill?.cardId ?? fullScreen),
  );
  const cardsLibrary = [
    ...sources.map((source) => ({
      source,
      view: "table" as DashboardCard["view"],
      name: {
        tasks: "Task list",
        content: "Content review",
        approvals: "Approvals",
        commissions: "Commissions",
        time: "Time tracked",
        goals: "Goals",
        activity: "Activity",
        bookmarks: "Bookmarks",
        text: "Text & notes",
      }[source],
      category: ["text", "bookmarks"].includes(source)
        ? "Text & links"
        : "Work",
    })),
    ...(
      [
        "bar",
        "pie",
        "donut",
        "line",
        "battery",
        "number",
      ] as DashboardCard["view"][]
    ).map((view) => ({
      source: "tasks" as const,
      view,
      name: (
        {
          bar: "Bar chart",
          pie: "Pie chart",
          donut: "Donut chart",
          line: "Line chart",
          battery: "Completion battery",
          number: "Calculation",
        } as Record<string, string>
      )[view],
      category: view === "number" ? "Numbers" : "Charts",
    })),
  ];
  const textFor = (row: CardRow, key: string) =>
    key === "status"
      ? taskStatusLabel(row.status)
      : key === "title"
        ? row.title
        : key === "assignee"
          ? row.assigneeIds.map(name).join(", ")
          : key === "hours"
            ? `${row.hours.toFixed(1)}h`
            : key === "amount"
              ? `$${row.amount.toFixed(2)}`
              : key === "tags"
                ? row.tags?.join(", ") || "—"
                : key.startsWith("custom:")
                  ? formatDateText(row.customValues?.[key.slice(7)] ?? "—")
                  : formatDateText(
                      (row as unknown as Record<string, unknown>)[key] ?? "—",
                    ).slice(0, 500);
  const rowStatus = (row: CardRow) => {
    const task =
      row.type === "task"
        ? data.tasks.find((item) => item.id === row.id)
        : undefined;
    return task ? (
      <TaskStatusPicker
        data={data}
        busy={busy}
        save={save}
        value={task.statusLabel || task.status}
        disabled={task.archived}
        aria-label={`Status for ${task.title}`}
        className="task-inline-select status-select"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(status) =>
          void save("tasks", { ...task, status }, "Task status updated")
        }
      />
    ) : (
      <span className="dashboard-status-pill">
        {taskStatusLabel(row.status)}
      </span>
    );
  };
  const table = (entry: DashboardCard, rows: CardRow[]) => {
    const columns = entry.columns?.length
      ? entry.columns
      : [
          "title",
          "status",
          entry.source === "commissions" ? "amount" : "assignee",
        ];
    return (
      <div className="table-wrap">
        <table className="dashboard-data-table">
          <thead>
            <tr>
              {columns.map((key) => (
                <th key={key}>
                  {(
                    {
                      title: "Work",
                      status: "Status",
                      assignee: "Assigned to",
                      amount: "Amount",
                      hours: "Hours",
                      center: "Center",
                      priority: "Priority",
                      dueDate: "Due date",
                      tags: "Tags",
                      taskType: "Type",
                    } as Record<string, string>
                  )[key] ??
                    data.taskCustomization?.fields.find(
                      (field) => `custom:${field.id}` === key,
                    )?.name ??
                    key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.type}-${row.id}`}
                aria-label={`Open ${row.title}`}
                tabIndex={0}
                onClick={(event) => {
                  if (event.currentTarget.contains(event.target as Node))
                    openRow(row);
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    e.currentTarget.contains(e.target as Node)
                  )
                    openRow(row);
                }}
              >
                {columns.map((key) => (
                  <td key={key}>
                    {key === "title" ? (
                      <button
                        className="text-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRow(row);
                        }}
                      >
                        {row.title}
                      </button>
                    ) : key === "status" ? (
                      rowStatus(row)
                    ) : (
                      textFor(row, key)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };
  const cardContent = (entry: DashboardCard, rows: CardRow[]) =>
    entry.source === "bookmarks" ? (
      <div className="bookmark-links">
        {entry.links.map((link, index) => (
          <a key={index} href={link.url} target="_blank" rel="noreferrer">
            <span>{link.title[0] || "↗"}</span>
            {link.title || link.url}
            <ArrowUpRight size={13} />
          </a>
        ))}
        {!entry.links.length && (
          <p className="card-empty-hint">
            Keep your everyday tools a click away.
          </p>
        )}
      </div>
    ) : entry.source === "text" ? (
      <p className="preserve card-notes">
        {entry.text || "A little space for your next idea."}
      </p>
    ) : ["bar", "pie", "donut", "line", "battery", "number"].includes(
        entry.view,
      ) ? (
      <DataChart
        card={entry}
        rows={rows}
        personName={name}
        onDrill={(group) => setDrill({ cardId: entry.id, group })}
      />
    ) : entry.view === "list" ? (
      <ul className="dashboard-row-list">
        {rows.map((row) => (
          <li key={`${row.type}-${row.id}`}>
            <button onClick={() => openRow(row)}>
              <span className="status-dot" />
              {row.title}
            </button>
            {rowStatus(row)}
          </li>
        ))}
      </ul>
    ) : (
      table(entry, rows)
    );
  const spans: Record<string, number> = {
    quarter: 3,
    third: 4,
    half: 6,
    "two-thirds": 8,
    full: 12,
  };
  return (
    <section
      className={`personal-dashboard theme-${dashboard.theme ?? "mint"} dashboard-density-${dashboard.density ?? "comfortable"} ${editing ? "edit-mode" : ""}`}
      aria-label={`${center} personal dashboard`}
    >
      <h2 className="sr-only">{dashboard.title}</h2>
      <div className="dashboard-toolbar">
        <div className="dashboard-identity">
          <span className="dashboard-icon">
            <LayoutDashboard size={18} />
          </span>
          <div>
            <select
              aria-label="Active dashboard"
              value={activeId}
              onChange={(e) =>
                setRoot({ ...root, activeCollection: e.target.value })
              }
            >
              <option value="main">{root.title}</option>
              {root.collections?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
            <small>
              {dirty
                ? "Unsaved changes"
                : `Updated ${refreshed.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
            </small>
          </div>
        </div>
        <div className="dashboard-toolbar-actions">
          <button onClick={() => setDrawer("Filters")}>
            <ListFilter size={14} />
            Filters
            {dashboard.filters?.rules.length ? (
              <span className="count-badge">
                {dashboard.filters.rules.length}
              </span>
            ) : null}
          </button>
          <button
            className="icon-button"
            aria-label="Refresh dashboard"
            onClick={() => void refreshReport()}
          >
            <RefreshCw size={15} />
          </button>
          <details className="dashboard-menu">
            <summary aria-label="Dashboard options">
              <MoreHorizontal size={18} />
            </summary>
            <div className="floating-menu">
              <button onClick={() => setDrawer("New dashboard")}>
                <Plus size={14} />
                New dashboard
              </button>
              <button
                onClick={() => {
                  const id = crypto.randomUUID();
                  setRoot({
                    ...root,
                    collections: [
                      ...(root.collections ?? []),
                      {
                        ...structuredClone(dashboard),
                        collections: undefined,
                        activeCollection: undefined,
                        id,
                        title: `${dashboard.title} copy`,
                      } as DashboardDefinition & { id: string },
                    ],
                    activeCollection: id,
                  });
                  setEditing(true);
                }}
              >
                <Copy size={14} />
                Duplicate dashboard
              </button>
              <button onClick={() => setDrawer("Settings")}>
                <Settings2 size={14} />
                Dashboard settings
              </button>
              <button onClick={() => setDrawer("Sidebar")}>
                <PanelLeft size={14} />
                Customize sidebar
              </button>
              <button onClick={() => window.print()}>
                <Download size={14} />
                Print / save PDF
              </button>
              {activeId !== "main" && (
                <button
                  className="danger"
                  onClick={() =>
                    setRoot({
                      ...root,
                      collections: root.collections?.filter(
                        (item) => item.id !== activeId,
                      ),
                      activeCollection: "main",
                    })
                  }
                >
                  Delete dashboard
                </button>
              )}
            </div>
          </details>
          {dirty && (
            <button disabled={busy} className="primary" onClick={persist}>
              <Check size={14} />
              Save changes
            </button>
          )}
          <button
            className={editing ? "active" : ""}
            onClick={() => {
              if (editing) {
                setConfigState(saved);
                setDirty(false);
                setEditing(false);
                setCardId(null);
              } else setEditing(true);
            }}
          >
            <SlidersHorizontal size={14} />
            {editing ? "Cancel customization" : "Customize my dashboard"}
          </button>
          {editing && (
            <button className="primary" onClick={() => setDrawer("Add card")}>
              <Plus size={15} />
              Add card
            </button>
          )}
        </div>
      </div>
      {!saved.onboardingComplete && !editing && data.personalWorkspace && (
        <div className="setup-banner">
          <span className="setup-banner-icon">
            <Sparkles size={18} />
          </span>
          <div>
            <b>A workspace that feels like yours.</b>
            <p>Pick your cards. Find your flow.</p>
          </div>
          <button onClick={() => setEditing(true)}>
            Start workspace setup
            <ArrowRight size={14} />
          </button>
        </div>
      )}
      {editing && (
        <div className="dashboard-edit-strip">
          <GripVertical size={15} />
          <span>Drag to move. Pull a corner to resize.</span>
          <div />
          <button onClick={() => setDrawer("Settings")}>
            Layout & appearance
          </button>
          <button className="primary" disabled={busy} onClick={persist}>
            Save my workspace
          </button>
        </div>
      )}
      <div ref={gridRef} className="personal-card-grid">
        {dashboard.cards
          .filter(
            (card) => card.source !== "commissions" || financeAccess(data.user),
          )
          .map((entry, index) => {
            const rows = rowsFor(entry);
            return (
              <section
                key={entry.id}
                className={`panel personal-card ${entry.width} card-height-${entry.height ?? "medium"} card-color-${entry.color ?? "teal"}`}
                style={
                  {
                    "--card-span": spans[entry.width] ?? 6,
                  } as React.CSSProperties
                }
                draggable={editing}
                onDragStart={(e) => {
                  if (
                    (e.target as HTMLElement).closest("input,select,button")
                  ) {
                    e.preventDefault();
                    return;
                  }
                  setDragged(entry.id);
                }}
                onDragOver={(e) => {
                  if (editing) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (editing && dragged) move(dragged, index);
                  setDragged(null);
                }}
              >
                <div className="card-header">
                  {editing && (
                    <GripVertical className="card-drag-handle" size={15} />
                  )}
                  <h3>{entry.title}</h3>
                  <div className="card-header-actions">
                    {editing && (
                      <>
                        <button
                          className="icon-button"
                          aria-label={`Edit ${entry.title}`}
                          onClick={() => setCardId(entry.id)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label={`Move ${entry.title} up`}
                          disabled={!index}
                          onClick={() => move(entry.id, index - 1)}
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label={`Move ${entry.title} down`}
                          disabled={index === dashboard.cards.length - 1}
                          onClick={() => move(entry.id, index + 1)}
                        >
                          <ChevronDown size={13} />
                        </button>
                      </>
                    )}
                    <details className="card-options">
                      <summary aria-label={`Options for ${entry.title}`}>
                        <MoreHorizontal size={16} />
                      </summary>
                      <div className="floating-menu">
                        {editing && (
                          <>
                            <button onClick={() => setCardId(entry.id)}>
                              <Pencil size={13} />
                              Edit card
                            </button>
                            <button
                              onClick={() =>
                                setDashboard({
                                  ...dashboard,
                                  cards: [
                                    ...dashboard.cards,
                                    {
                                      ...structuredClone(entry),
                                      id: crypto.randomUUID(),
                                      title: `${entry.title} copy`,
                                    },
                                  ],
                                })
                              }
                            >
                              <Copy size={13} />
                              Duplicate card
                            </button>
                            <button
                              onClick={() =>
                                updateCard({
                                  ...entry,
                                  width:
                                    entry.width === "full" ? "half" : "full",
                                })
                              }
                            >
                              Toggle full width
                            </button>
                            <button
                              className="danger"
                              aria-label={`Remove ${entry.title}`}
                              onClick={() =>
                                setDashboard({
                                  ...dashboard,
                                  cards: dashboard.cards.filter(
                                    (item) => item.id !== entry.id,
                                  ),
                                })
                              }
                            >
                              Remove card
                            </button>
                          </>
                        )}
                        <button onClick={() => setFullScreen(entry.id)}>
                          <Maximize2 size={13} />
                          Full screen
                        </button>
                        <button
                          onClick={() => {
                            const records = rows.map((row) => ({
                              title: row.title,
                              status: row.status,
                              center: row.center,
                              hours: row.hours,
                              amount: row.amount,
                            }));
                            const blob = new Blob(
                              [JSON.stringify(records, null, 2)],
                              { type: "application/json" },
                            );
                            const href = URL.createObjectURL(blob);
                            const link = document.createElement("a");
                            link.href = href;
                            link.download = `${entry.title.replace(/[^a-z0-9]/gi, "-")}.json`;
                            link.click();
                            URL.revokeObjectURL(href);
                          }}
                        >
                          Export card data
                        </button>
                      </div>
                    </details>
                  </div>
                </div>
                <div className="card-body">
                  {cardContent(entry, rows)}
                  {!["bookmarks", "text"].includes(entry.source) &&
                    !rows.length && (
                      <div className="card-empty-state">
                        <span>
                          <LayoutGrid size={20} />
                        </span>
                        <b>Nothing here just yet</b>
                        <small>Try another filter or add some work.</small>
                      </div>
                    )}
                </div>
                {editing && (
                  <button
                    className="card-resize-handle"
                    aria-label={`Resize ${entry.title}`}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      event.preventDefault();
                      const startX = event.clientX,
                        startY = event.clientY,
                        startSpan = spans[entry.width] ?? 6;
                      const move = (e: PointerEvent) => {
                        const nextSpan = Math.max(
                          3,
                          Math.min(
                            12,
                            startSpan +
                              Math.round(
                                ((e.clientX - startX) /
                                  (gridRef.current?.clientWidth ?? 1000)) *
                                  12,
                              ),
                          ),
                        );
                        const size = Object.entries(spans).sort(
                          (a, b) =>
                            Math.abs(a[1] - nextSpan) -
                            Math.abs(b[1] - nextSpan),
                        )[0][0] as DashboardCard["width"];
                        const heights = { small: 180, medium: 300, large: 460 };
                        const pixels =
                          heights[entry.height ?? "medium"] +
                          e.clientY -
                          startY;
                        const height = Object.entries(heights).sort(
                          (a, b) =>
                            Math.abs(a[1] - pixels) - Math.abs(b[1] - pixels),
                        )[0][0] as DashboardCard["height"];
                        updateCard({ ...entry, width: size, height });
                      };
                      const up = () => {
                        window.removeEventListener("pointermove", move);
                        window.removeEventListener("pointerup", up);
                      };
                      window.addEventListener("pointermove", move);
                      window.addEventListener("pointerup", up);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        const sizes = Object.keys(spans);
                        const i = sizes.indexOf(entry.width);
                        updateCard({
                          ...entry,
                          width: sizes[
                            Math.max(
                              0,
                              Math.min(
                                sizes.length - 1,
                                i + (e.key === "ArrowRight" ? 1 : -1),
                              ),
                            )
                          ] as DashboardCard["width"],
                        });
                      }
                    }}
                  >
                    ⌟
                  </button>
                )}
              </section>
            );
          })}
        {editing && (
          <button
            className="add-card-placeholder"
            onClick={() => setDrawer("Add card")}
          >
            <span>
              <Plus size={22} />
            </span>
            <b>Add a card</b>
            <small>A little more perspective.</small>
          </button>
        )}
      </div>
      {!dashboard.cards.length && !editing && (
        <div className="work-empty-state">
          <LayoutDashboard size={26} />
          <h3>Your space. Your perspective.</h3>
          <p>Add a card to bring your work into view.</p>
          <button
            onClick={() => {
              setEditing(true);
              setDrawer("Add card");
            }}
          >
            Add your first card
          </button>
        </div>
      )}
      {selectedCard && (
        <SidePanel title="Card settings" close={() => setCardId(null)}>
          <CardEditor
            card={selectedCard}
            data={data}
            update={updateCard}
            close={() => setCardId(null)}
          />
        </SidePanel>
      )}
      {drawer && (
        <SidePanel title={drawer} close={() => setDrawer(null)}>
          <div className="customization-drawer">
            {drawer === "Add card" && (
              <>
                <label className="task-search">
                  <Search size={15} />
                  <input
                    aria-label="Search card library"
                    placeholder="Search cards…"
                    value={libraryQuery}
                    onChange={(e) => setLibraryQuery(e.target.value)}
                  />
                </label>
                <div className="card-library-tabs">
                  {["All", "Work", "Charts", "Numbers", "Text & links"].map(
                    (value) => (
                      <button
                        key={value}
                        className={category === value ? "active" : ""}
                        onClick={() => setCategory(value)}
                      >
                        {value}
                      </button>
                    ),
                  )}
                </div>
                <div className="card-library">
                  {cardsLibrary
                    .filter(
                      (card) =>
                        (category === "All" || card.category === category) &&
                        card.name
                          .toLowerCase()
                          .includes(libraryQuery.toLowerCase()),
                    )
                    .map((card) => (
                      <button
                        key={`${card.source}-${card.view}`}
                        onClick={() => addCard(card.source, card.view)}
                      >
                        <span
                          className={`card-library-preview preview-${card.view}`}
                        >
                          {card.view === "number" ? (
                            <b>128</b>
                          ) : card.view === "pie" || card.view === "donut" ? (
                            <span className="mini-donut" />
                          ) : card.view === "line" ? (
                            <TrendingUp size={45} />
                          ) : card.view === "bar" ? (
                            <span className="mini-bars">
                              <i />
                              <i />
                              <i />
                              <i />
                            </span>
                          ) : card.source === "bookmarks" ? (
                            <Link2 size={27} />
                          ) : card.source === "text" ? (
                            <AlignLeft size={27} />
                          ) : (
                            <LayoutList size={27} />
                          )}
                        </span>
                        <b>{card.name}</b>
                        <small>{card.category}</small>
                      </button>
                    ))}
                </div>
              </>
            )}
            {drawer === "Filters" && (
              <>
                <FilterBuilder
                  value={dashboard.filters ?? { match: "all", rules: [] }}
                  onChange={(filters) =>
                    setDashboard({ ...dashboard, filters })
                  }
                  fields={fields}
                />
                <div className="date-range-fields">
                  <label>
                    From
                    <DateInput
                      type="date"
                      aria-label="Dashboard date from"
                      value={dashboard.dateFrom ?? ""}
                      onChange={(e) =>
                        setDashboard({ ...dashboard, dateFrom: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    To
                    <DateInput
                      type="date"
                      aria-label="Dashboard date to"
                      value={dashboard.dateTo ?? ""}
                      onChange={(e) =>
                        setDashboard({ ...dashboard, dateTo: e.target.value })
                      }
                    />
                  </label>
                </div>
                <button
                  onClick={() =>
                    setDashboard({
                      ...dashboard,
                      filters: { match: "all", rules: [] },
                      dateFrom: "",
                      dateTo: "",
                    })
                  }
                >
                  Clear dashboard filters
                </button>
              </>
            )}
            {drawer === "Settings" && (
              <>
                <label>
                  Dashboard title
                  <input
                    aria-label="Dashboard title"
                    maxLength={120}
                    value={dashboard.title}
                    onChange={(e) =>
                      setDashboard({ ...dashboard, title: e.target.value })
                    }
                  />
                </label>
                <label>
                  Appearance
                  <select
                    aria-label="Dashboard theme"
                    value={dashboard.theme ?? "mint"}
                    onChange={(e) =>
                      setDashboard({
                        ...dashboard,
                        theme: e.target.value as DashboardDefinition["theme"],
                      })
                    }
                  >
                    <option value="mint">BizCore mint</option>
                    <option value="slate">Quiet slate</option>
                    <option value="cream">Warm canvas</option>
                  </select>
                </label>
                <label>
                  Density
                  <select
                    aria-label="Dashboard density"
                    value={dashboard.density ?? "comfortable"}
                    onChange={(e) =>
                      setDashboard({
                        ...dashboard,
                        density: e.target
                          .value as DashboardDefinition["density"],
                      })
                    }
                  >
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </select>
                </label>
                <label className="switch-row">
                  <span>Auto refresh</span>
                  <input
                    type="checkbox"
                    checked={dashboard.autoRefresh !== false}
                    onChange={(e) =>
                      setDashboard({
                        ...dashboard,
                        autoRefresh: e.target.checked,
                      })
                    }
                  />
                </label>
                <button onClick={() => setDrawer("Sidebar")}>
                  <PanelLeft size={14} />
                  Customize sidebar
                </button>
                <button
                  onClick={() => {
                    setDashboard({
                      ...defaultDashboard(center),
                      collections: root.collections,
                      activeCollection: activeId,
                    });
                  }}
                >
                  Reset to starter layout
                </button>
              </>
            )}
            {drawer === "Sidebar" && (
              <>
                <p className="drawer-hint">
                  Your everyday shortcuts, in your own words.
                </p>
                {sidebarDisplay.map((choice, index) => (
                  <div className="personal-sidebar-choice" key={choice.id}>
                    <input
                      type="checkbox"
                      aria-label={`Show ${choice.center} ${choice.label}`}
                      checked={!config.sidebar.hidden.includes(choice.id)}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          sidebar: {
                            ...config.sidebar,
                            hidden: e.target.checked
                              ? config.sidebar.hidden.filter(
                                  (id) => id !== choice.id,
                                )
                              : [...config.sidebar.hidden, choice.id],
                          },
                        })
                      }
                    />
                    <div>
                      <small>{choice.center}</small>
                      <input
                        aria-label={`Sidebar label for ${choice.center} ${choice.label}`}
                        value={config.sidebar.labels[choice.id] ?? choice.label}
                        maxLength={120}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            sidebar: {
                              ...config.sidebar,
                              labels: {
                                ...config.sidebar.labels,
                                [choice.id]: e.target.value,
                              },
                            },
                          })
                        }
                      />
                    </div>
                    <button
                      className="icon-button"
                      disabled={!index}
                      aria-label={`Move ${choice.label} earlier`}
                      onClick={() => {
                        const order = [
                            ...new Set([
                              ...config.sidebar.order,
                              ...sidebarDisplay.map((item) => item.id),
                            ]),
                          ],
                          position = order.indexOf(choice.id);
                        if (position > 0)
                          [order[position - 1], order[position]] = [
                            order[position],
                            order[position - 1],
                          ];
                        setConfig({
                          ...config,
                          sidebar: { ...config.sidebar, order },
                        });
                      }}
                    >
                      <ChevronUp size={14} />
                    </button>
                  </div>
                ))}
              </>
            )}
            {drawer === "New dashboard" && (
              <>
                <label>
                  Dashboard name
                  <input
                    aria-label="New dashboard name"
                    value={newTitle}
                    placeholder="e.g. This week's priorities"
                    maxLength={120}
                    onChange={(e) => setNewTitle(e.target.value)}
                  />
                </label>
                <div className="dashboard-template-library">
                  {[
                    "Starter",
                    "Team workload",
                    "Marketing review",
                    "Time report",
                    "Empty",
                  ].map((value) => (
                    <button
                      className={template === value ? "active" : ""}
                      key={value}
                      onClick={() => setTemplate(value)}
                    >
                      <LayoutDashboard size={22} />
                      <b>{value}</b>
                    </button>
                  ))}
                </div>
                <button
                  className="primary"
                  disabled={
                    !newTitle.trim() || (root.collections?.length ?? 0) >= 10
                  }
                  onClick={() => {
                    const id = crypto.randomUUID(),
                      cards =
                        template === "Empty"
                          ? []
                          : template === "Team workload"
                            ? [
                                {
                                  ...newCard("tasks", crypto.randomUUID()),
                                  view: "bar" as const,
                                  groupBy: "assignee" as const,
                                  measure: "hours" as const,
                                },
                                newCard("tasks", crypto.randomUUID()),
                              ]
                            : template === "Marketing review"
                              ? [
                                  newCard("content", crypto.randomUUID()),
                                  newCard("approvals", crypto.randomUUID()),
                                ]
                              : template === "Time report"
                                ? [
                                    {
                                      ...newCard("time", crypto.randomUUID()),
                                      view: "bar" as const,
                                      groupBy: "assignee" as const,
                                      measure: "hours" as const,
                                    },
                                    newCard("time", crypto.randomUUID()),
                                  ]
                                : defaultDashboard(center).cards;
                    setRoot({
                      ...root,
                      collections: [
                        ...(root.collections ?? []),
                        { id, title: newTitle.trim(), cards },
                      ],
                      activeCollection: id,
                    });
                    setNewTitle("");
                    setDrawer(null);
                    setEditing(true);
                  }}
                >
                  Create dashboard
                </button>
              </>
            )}
            <div className="drawer-footer">
              <button onClick={() => setDrawer(null)}>Done</button>
              {drawer !== "Add card" && drawer !== "New dashboard" && (
                <button className="primary" disabled={busy} onClick={persist}>
                  Save my workspace
                </button>
              )}
            </div>
          </div>
        </SidePanel>
      )}
      {chartCard && (drill || fullScreen) && (
        <SidePanel
          fullScreen={!!fullScreen}
          title={
            drill ? `${chartCard.title} · ${drill.group}` : chartCard.title
          }
          close={() => {
            setDrill(null);
            setFullScreen(null);
          }}
        >
          <div className="chart-detail-panel">
            {!drill && cardContent(chartCard, rowsFor(chartCard))}
            {table(
              chartCard,
              rowsFor(chartCard).filter(
                (row) =>
                  !drill ||
                  chartGroupLabel(row, chartCard, name) === drill.group,
              ),
            )}
          </div>
        </SidePanel>
      )}
    </section>
  );
}
function DataChart({
  card,
  rows,
  personName,
  onDrill,
}: {
  card: DashboardCard;
  rows: CardRow[];
  personName: (id: string) => string;
  onDrill?: (group: string) => void;
}) {
  const groups = chartGroups(rows, card, personName),
    max = Math.max(1, ...groups.map((group) => group.value));
  const palette: Record<string, string[]> = {
    teal: ["#16796a", "#5fae98", "#a0cdbb", "#d0e4d5", "#8eb5a9", "#32685e"],
    blue: ["#426cbd", "#7597d5", "#b1c7ec", "#d8e6f6"],
    violet: ["#8961b2", "#b492cd", "#d9c8e7", "#b9b2d7"],
    amber: ["#bf9341", "#dcb768", "#ecdbac", "#b7a47b"],
    rose: ["#b96280", "#d999ae", "#ebc5d2", "#a88f9b"],
    slate: ["#526b79", "#8a9ca7", "#bdcbd2", "#8aa3a5"],
  };
  const colors = palette[card.color ?? "teal"] ?? palette.teal;
  const values = rows
    .map((row) =>
      card.customMeasure
        ? Number(row.customValues?.[card.customMeasure] ?? 0)
        : card.measure === "amount"
          ? row.amount
          : card.measure === "hours"
            ? row.hours
            : 1,
    )
    .filter(Number.isFinite);
  const total = groups.reduce((sum, group) => sum + group.value, 0);
  const calculation = !values.length
    ? 0
    : card.aggregate === "average"
      ? values.reduce((a, b) => a + b, 0) / values.length
      : card.aggregate === "min"
        ? Math.min(...values)
        : card.aggregate === "max"
          ? Math.max(...values)
          : values.reduce((a, b) => a + b, 0);
  const label = (value: number) =>
    card.measure === "amount" && !card.customMeasure
      ? `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
      : `${Number(value.toFixed(2)).toLocaleString()}${card.measure === "hours" && !card.customMeasure ? "h" : ""}`;
  let progress = 0;
  const slices = groups.map((group, index) => {
    const start = progress;
    progress += total > 0 ? (Math.max(0, group.value) / total) * 100 : 0;
    return `${colors[index % colors.length]} ${start}% ${progress}%`;
  });
  if (card.view === "number")
    return (
      <div className="calculation-card">
        <strong className="dashboard-number">{label(calculation)}</strong>
        <span>
          {card.aggregate === "average"
            ? "Average"
            : card.aggregate === "min"
              ? "Minimum"
              : card.aggregate === "max"
                ? "Maximum"
                : "Total"}{" "}
          · {rows.length} records
        </span>
        <span className="calculation-spark">
          <TrendingUp size={22} />
        </span>
      </div>
    );
  if (card.view === "battery") {
    const completed = rows.filter(
        (row) =>
          row.closed ??
          ["Done", "Completed", "Approved", "Paid"].includes(row.status),
      ).length,
      percent = rows.length
        ? Math.round(
            rows.reduce(
              (sum, row) =>
                sum +
                (row.progress ??
                  ((row.closed ??
                  ["Done", "Completed", "Approved", "Paid"].includes(
                    row.status,
                  ))
                    ? 100
                    : 0)),
              0,
            ) / rows.length,
          )
        : 0;
    return (
      <div className="battery-card">
        <div>
          <b>{Math.min(100, Math.max(0, percent))}%</b>
          <span>
            {completed} of {rows.length} complete
          </span>
        </div>
        <div className="battery-segments">
          {Array.from({ length: 20 }, (_, index) => (
            <i
              key={index}
              style={{
                background:
                  (index / 20) * 100 < percent ? colors[0] : "#edf2ef",
              }}
            />
          ))}
        </div>
      </div>
    );
  }
  return (
    <figure
      className={`personal-chart chart-${card.view}`}
      aria-label={`${card.title}: ${card.customMeasure ? "custom value" : card.measure} by ${card.groupBy}`}
    >
      {(card.view === "pie" || card.view === "donut") && total > 0 && (
        <div
          className={`personal-pie ${card.view === "donut" ? "donut" : ""}`}
          role="img"
          aria-label={groups
            .map((group) => `${group.label}: ${label(group.value)}`)
            .join(", ")}
          style={{ background: `conic-gradient(${slices.join(",")})` }}
        >
          {card.view === "donut" && (
            <div>
              <b>{label(calculation)}</b>
              <small>Total</small>
            </div>
          )}
        </div>
      )}
      {card.view === "line" && groups.length > 0 && (
        <svg
          className="dashboard-line-chart"
          viewBox="0 0 440 170"
          role="img"
          aria-label={groups
            .map((group) => `${group.label}: ${label(group.value)}`)
            .join(", ")}
        >
          <path
            d="M20 145H425M20 100H425M20 55H425M20 10H425"
            stroke="#e7eee9"
            strokeWidth="1"
          />
          <polyline
            points={groups
              .map(
                (group, index) =>
                  `${20 + (index / Math.max(groups.length - 1, 1)) * 400},${145 - (group.value / max) * 125}`,
              )
              .join(" ")}
            fill="none"
            stroke={colors[0]}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {groups.map((group, index) => (
            <circle
              key={group.label}
              cx={20 + (index / Math.max(groups.length - 1, 1)) * 400}
              cy={145 - (group.value / max) * 125}
              r="5"
              fill={colors[0]}
              role="button"
              tabIndex={0}
              aria-label={`View ${group.label}`}
              onClick={() => onDrill?.(group.label)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onDrill?.(group.label);
              }}
            />
          ))}
        </svg>
      )}
      {card.showLegend !== false && (
        <figcaption>
          {card.customMeasure
            ? "Custom value"
            : card.measure === "amount"
              ? "Commission (USD)"
              : card.measure === "hours"
                ? "Hours"
                : "Tasks"}{" "}
          by{" "}
          {card.groupBy.startsWith("custom:") ? "custom field" : card.groupBy}
        </figcaption>
      )}
      {(card.view === "bar" || card.showLegend !== false) &&
        groups.map((group, index) => (
          <button
            type="button"
            className="personal-chart-row"
            key={group.label}
            onClick={() => onDrill?.(group.label)}
            aria-label={`View ${group.label}: ${label(group.value)}`}
          >
            <span
              className="chart-legend-dot"
              style={{ background: colors[index % colors.length] }}
            />
            <span>{group.label}</span>
            {card.view === "bar" && (
              <div className="personal-bar-track">
                <div
                  style={{
                    width: `${(Math.max(0, group.value) / max) * 100}%`,
                    background: colors[index % colors.length],
                  }}
                />
              </div>
            )}
            {card.showValues !== false && <b>{label(group.value)}</b>}
          </button>
        ))}
    </figure>
  );
}
function CardEditor({
  card,
  data,
  update,
  close,
}: {
  card: DashboardCard;
  data: Workspace;
  update: (card: DashboardCard) => void;
  close: () => void;
}) {
  const [editorTab, setEditorTab] = useState("Data");
  const set = (patch: Partial<DashboardCard>) => update({ ...card, ...patch });
  const filterFields = [
    { id: "status", name: "Status" },
    { id: "priority", name: "Priority" },
    { id: "tags", name: "Tags" },
    {
      id: "assignee",
      name: "Assignee",
      options: data.users
        .filter((user) => user.active)
        .map((user) => ({ id: user.id, name: user.name })),
    },
    { id: "center", name: "Center" },
    { id: "dueDate", name: "Due date" },
    { id: "createdAt", name: "Created date" },
    { id: "taskType", name: "Task type" },
    ...(data.taskCustomization?.fields ?? []).map((field) => ({
      id: `custom:${field.id}`,
      name: field.name,
      type: field.type,
    })),
  ];
  return (
    <section
      className="panel padded dashboard-editor"
      aria-label="Card settings"
    >
      <div className="segmented-control">
        {["Data", "Display", "Filters"].map((tab) => (
          <button
            key={tab}
            aria-pressed={editorTab === tab}
            onClick={() => setEditorTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      <label>
        Card title
        <input
          value={card.title}
          maxLength={120}
          onChange={(event) => set({ title: event.target.value })}
        />
      </label>
      {editorTab === "Display" && (
        <>
          <label>
            Card width
            <select
              value={card.width}
              onChange={(event) =>
                set({ width: event.target.value as DashboardCard["width"] })
              }
            >
              <option value="half">Half width</option>
              <option value="full">Full width</option>
              <option value="third">One third</option>
              <option value="quarter">One quarter</option>
              <option value="two-thirds">Two thirds</option>
            </select>
          </label>
        </>
      )}
      {editorTab === "Data" && !["bookmarks", "text"].includes(card.source) && (
        <>
          <label>
            Display as
            <select
              value={card.view}
              onChange={(event) =>
                set({ view: event.target.value as DashboardCard["view"] })
              }
            >
              {[
                "list",
                "table",
                "bar",
                "pie",
                "number",
                "line",
                "donut",
                "battery",
              ].map((view) => (
                <option key={view}>{view}</option>
              ))}
            </select>
          </label>
          <label>
            X axis / group by
            <select
              value={card.groupBy}
              onChange={(event) =>
                set({ groupBy: event.target.value as DashboardCard["groupBy"] })
              }
            >
              {[
                "status",
                "center",
                "assignee",
                "priority",
                "tags",
                "taskType",
                "dueDate",
                "createdAt",
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Y axis / measure
            <select
              value={card.measure}
              onChange={(event) =>
                set({ measure: event.target.value as DashboardCard["measure"] })
              }
            >
              <option value="count">Count</option>
              <option value="hours">Estimated hours</option>
              {card.source === "commissions" && (
                <option value="amount">Commission (USD)</option>
              )}
            </select>
          </label>
          <label>
            Include statuses (comma separated)
            <input
              value={card.statuses.join(", ")}
              onChange={(event) =>
                set({
                  statuses: event.target.value
                    .split(",")
                    .map((value) => value.trim()),
                })
              }
              onBlur={() => set({ statuses: card.statuses.filter(Boolean) })}
            />
          </label>
          <label>
            Include assignees
            <select
              multiple
              value={card.assigneeIds}
              onChange={(event) =>
                set({
                  assigneeIds: [...event.target.selectedOptions].map(
                    (option) => option.value,
                  ),
                })
              }
            >
              {data.users
                .filter((user) => user.active)
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Center filter
            <select
              value={card.center}
              onChange={(event) => set({ center: event.target.value })}
            >
              <option value="">Current center and my assignments</option>
              <option value="*">All authorized centers</option>
              {[
                ...new Set(
                  data.tasks
                    .map((task) => task.center)
                    .concat(data.user.center),
                ),
              ].map((center) => (
                <option key={center}>{center}</option>
              ))}
            </select>
          </label>
          <label>
            Minimum value
            <input
              type="number"
              min="0"
              step="0.01"
              value={card.minimum}
              onChange={(event) => set({ minimum: Number(event.target.value) })}
            />
          </label>
        </>
      )}
      {editorTab === "Data" && card.source === "text" && (
        <label>
          Section text
          <textarea
            value={card.text}
            maxLength={5000}
            onChange={(event) => set({ text: event.target.value })}
          />
        </label>
      )}
      {editorTab === "Data" && card.source === "bookmarks" && (
        <>
          <p>Add buttons linking to the tools you use.</p>
          {card.links.map((link, index) => (
            <div className="bookmark-editor" key={index}>
              <label>
                Link title
                <input
                  value={link.title}
                  maxLength={120}
                  onChange={(event) =>
                    set({
                      links: card.links.map((item, i) =>
                        i === index
                          ? { ...item, title: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Web address
                <input
                  type="url"
                  value={link.url}
                  onChange={(event) =>
                    set({
                      links: card.links.map((item, i) =>
                        i === index
                          ? { ...item, url: event.target.value }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <button
                onClick={() =>
                  set({ links: card.links.filter((_, i) => i !== index) })
                }
              >
                Remove link
              </button>
            </div>
          ))}
          <button
            disabled={card.links.length >= 30}
            onClick={() =>
              set({ links: [...card.links, { title: "", url: "" }] })
            }
          >
            Add bookmark button
          </button>
        </>
      )}
      {editorTab === "Display" && (
        <>
          <label>
            Accent color
            <select
              aria-label="Card accent color"
              value={card.color ?? "teal"}
              onChange={(e) => set({ color: e.target.value })}
            >
              {["teal", "blue", "violet", "amber", "rose", "slate"].map(
                (color) => (
                  <option key={color}>{color}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Card height
            <select
              aria-label="Card height"
              value={card.height ?? "medium"}
              onChange={(e) =>
                set({ height: e.target.value as DashboardCard["height"] })
              }
            >
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </select>
          </label>
          <label className="switch-row">
            <span>Show legend</span>
            <input
              type="checkbox"
              checked={card.showLegend !== false}
              onChange={(e) => set({ showLegend: e.target.checked })}
            />
          </label>
          <label className="switch-row">
            <span>Show values</span>
            <input
              type="checkbox"
              checked={card.showValues !== false}
              onChange={(e) => set({ showValues: e.target.checked })}
            />
          </label>
          <label>
            Table columns
            <select
              multiple
              aria-label="Card table columns"
              value={card.columns ?? ["title", "status", "assignee"]}
              onChange={(e) =>
                set({
                  columns: [...e.target.selectedOptions].map(
                    (option) => option.value,
                  ),
                })
              }
            >
              {[
                { id: "title", name: "Work" },
                { id: "status", name: "Status" },
                { id: "assignee", name: "Assignee" },
                { id: "center", name: "Center" },
                { id: "priority", name: "Priority" },
                { id: "hours", name: "Hours" },
                { id: "amount", name: "Amount" },
                { id: "dueDate", name: "Due date" },
                { id: "tags", name: "Tags" },
                ...(data.taskCustomization?.fields ?? []).map((field) => ({
                  id: `custom:${field.id}`,
                  name: field.name,
                })),
              ].map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {editorTab === "Data" && (
        <>
          <label>
            Calculate
            <select
              aria-label="Card aggregation"
              value={card.aggregate ?? "sum"}
              onChange={(e) =>
                set({ aggregate: e.target.value as DashboardCard["aggregate"] })
              }
            >
              <option value="sum">Sum</option>
              <option value="average">Average</option>
              <option value="min">Minimum</option>
              <option value="max">Maximum</option>
            </select>
          </label>
          <label>
            Custom numeric field
            <select
              aria-label="Card numeric field"
              value={card.customMeasure ?? ""}
              onChange={(e) => set({ customMeasure: e.target.value })}
            >
              <option value="">Use selected measure</option>
              {(data.taskCustomization?.fields ?? [])
                .filter((field) =>
                  [
                    "number",
                    "currency",
                    "rating",
                    "progress",
                    "formula",
                  ].includes(field.type),
                )
                .map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="switch-row">
            <span>Include subtasks</span>
            <input
              type="checkbox"
              checked={card.includeSubtasks !== false}
              onChange={(e) => set({ includeSubtasks: e.target.checked })}
            />
          </label>
          <label className="switch-row">
            <span>Include closed work</span>
            <input
              type="checkbox"
              checked={card.includeClosed !== false}
              onChange={(e) => set({ includeClosed: e.target.checked })}
            />
          </label>
        </>
      )}
      {editorTab === "Filters" && (
        <>
          <FilterBuilder
            value={card.filters ?? { match: "all", rules: [] }}
            onChange={(filters) => set({ filters })}
            fields={filterFields}
          />
          <div className="date-range-fields">
            <label>
              From
              <DateInput
                type="date"
                aria-label="Card date from"
                value={card.dateFrom ?? ""}
                onChange={(e) => set({ dateFrom: e.target.value })}
              />
            </label>
            <label>
              To
              <DateInput
                type="date"
                aria-label="Card date to"
                value={card.dateTo ?? ""}
                onChange={(e) => set({ dateTo: e.target.value })}
              />
            </label>
          </div>
        </>
      )}
      <button onClick={close}>Done editing card</button>
      <small>Choose Save my workspace to keep your changes.</small>
    </section>
  );
}
