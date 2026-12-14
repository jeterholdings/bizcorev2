"use client";
import {
  useState,
  useEffect,
  useCallback,
  useId,
  useRef,
  cloneElement,
  isValidElement,
  type ReactElement,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  centers,
  modules,
  moduleFields,
  guidedMarketingModules,
  socialPlatforms,
  roles,
  roleCenter,
  taskStatuses,
  isExecutive,
  manages,
  availableCenters,
  canCenter,
} from "@/lib/config";
import type {
  Workspace,
  Task,
  WorkRecord,
  Person,
  Business,
  Approval,
} from "@/lib/types";
import type { DemoAccount } from "@/lib/demo-sign-in";
import {
  LayoutDashboard,
  ListTodo,
  Users,
  CalendarDays,
  CheckCheck,
  Mail,
  ChartNoAxesCombined,
  Settings,
  Plus,
  ArrowUpRight,
  X,
  Search,
  Bell,
  FileText,
  Clock3,
  Check,
  LogOut,
  type LucideIcon,
} from "lucide-react";
const icons: Record<string, LucideIcon> = {
  grid: LayoutDashboard,
  tasks: ListTodo,
  team: Users,
  calendar: CalendarDays,
  approval: CheckCheck,
  message: Mail,
  report: ChartNoAxesCombined,
  settings: Settings,
  plus: Plus,
  arrow: ArrowUpRight,
  close: X,
  search: Search,
  bell: Bell,
  file: FileText,
  clock: Clock3,
  check: Check,
  logout: LogOut,
};
function Icon({ name }: { name: string }) {
  const Glyph = icons[name] ?? FileText;
  return (
    <Glyph className="icon" size={18} strokeWidth={1.6} aria-hidden="true" />
  );
}
const initials = (s: string) =>
  s
    .split(" ")
    .map((x) => x[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const dateLabel = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      })
    : "No date set";
const timeLabel = (d: string) =>
  new Date(d).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
const dateValue = (d: string | null | undefined) => d?.slice(0, 10) ?? "";
const roleLabel = (r: string) => r.toLowerCase().replaceAll("_", " ");
const overdue = (t: Task) =>
  !!t.dueDate &&
  new Date(t.dueDate).getTime() <
    new Date(new Date().toISOString().slice(0, 10)).getTime() &&
  !["Done", "Cancelled"].includes(t.status);
function Badge({ value }: { value: string }) {
  return (
    <span className={`badge ${value.toLowerCase().replaceAll(" ", "-")}`}>
      {value}
    </span>
  );
}
function Avatar({
  person,
  small = false,
}: {
  person: Person | undefined;
  small?: boolean;
}) {
  return (
    <span className={`avatar ${small ? "small" : ""}`} title={person?.name}>
      {initials(person?.name ?? "Unknown")}
    </span>
  );
}
let activeBusinessHeader: string | undefined;
async function request(
  path: string,
  body?: unknown,
  selectedBusiness?: string,
) {
  const scope = selectedBusiness ?? activeBusinessHeader;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(scope && path !== "login" ? { "X-BizCore-Business": scope } : {}),
  };
  const r = await fetch(
    `/api/${path}`,
    body
      ? {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        }
      : { cache: "no-store", headers },
  );
  const data = await r.json();
  if (!r.ok)
    throw Object.assign(new Error(data.error ?? "Request failed"), {
      status: r.status,
    });
  return data;
}
function Input({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {isValidElement(children)
        ? cloneElement(
            children as ReactElement<{
              id?: string;
              "aria-describedby"?: string;
            }>,
            { id, "aria-describedby": hint ? `${id}-hint` : undefined },
          )
        : children}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
function Empty({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">◇</div>
      <h3>{title}</h3>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
}
function download(name: string, rows: Record<string, unknown>[]) {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const quote = (s: unknown) => {
    let v = typeof s === "object" ? JSON.stringify(s) : String(s ?? "");
    if (/^[=+@\-]/.test(v)) v = "'" + v;
    return '"' + v.replaceAll('"', '""') + '"';
  };
  const content = [
    keys.map(quote).join(","),
    ...rows.map((r) => keys.map((k) => quote(r[k])).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
import {
  ContentPlanner,
  ContentPreview,
  RecordLinks,
  type RecordDraft,
} from "./marketing-workspace";
import { BacklogImport, ScheduleWorkspace } from "./planning-workspace";
import { scheduleOccurrences } from "@/lib/schedule";
import { EmailMarketing } from "./email-marketing";
import { SidePanel } from "./side-panel";
import { AtdConsole } from "./atd-console";
import { BusinessAccess } from "./business-access";
import { SidebarWorkspaceGroup } from "./sidebar-workspace-group";
import {
  sidebarWorkspaceGroups,
  workspaceNavigation,
} from "@/lib/workspace-navigation";
import { WorkspaceNavigation } from "./workspace-navigation";
import { industryProfile } from "@/lib/industries";
import { OperationsWorkspace, operationsPages } from "./operations-workspace";
import { RevisionWorkspace, revisionPages } from "./revision-workspace";
export default function App({
  demoAccounts = [],
}: {
  demoAccounts?: readonly DemoAccount[];
}) {
  const loadVersion = useRef(0);
  const [account, setAccount] = useState<{
    user: Person;
    businesses: Business[];
  } | null>(null);
  const [data, setData] = useState<Workspace | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState<string | null>(null);
  const [center, setCenter] = useState("Executive"),
    [page, setPage] = useState("Overview"),
    [search, setSearch] = useState(""),
    [businessFilter, setBusinessFilter] = useState(""),
    [statusFilter, setStatusFilter] = useState(""),
    [view, setView] = useState("List"),
    [profileId, setProfileId] = useState<string | null>(null),
    [mobile, setMobile] = useState(false);
  const [dialog, setDialog] = useState<{
      kind: string;
      item?: Task | WorkRecord | Person | Business | Approval;
      taskId?: string;
      draft?: RecordDraft;
    } | null>(null),
    [taskId, setTaskId] = useState<string | null>(null),
    [inboxTab, setInboxTab] = useState("Received"),
    [showNotifications, setShowNotifications] = useState(false),
    [showArchived, setShowArchived] = useState(false),
    [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const reload = useCallback(
    async (initial = false, selectedBusiness?: string) => {
      const version = ++loadVersion.current;
      if (selectedBusiness !== undefined)
        activeBusinessHeader = selectedBusiness || undefined;
      try {
        const d = await request("workspace", undefined, selectedBusiness);
        if (version !== loadVersion.current) return;
        activeBusinessHeader = d.activeBusinessId;
        setAccount(null);
        setData(d);
        if (initial) {
          setCenter(d.user.center);
          setPage("Overview");
          setDialog(null);
          setTaskId(null);
          setSearch("");
          setStatusFilter("");
          setBusinessFilter("");
        }
        setError("");
      } catch (e) {
        if (version !== loadVersion.current) return;
        if ((e as { status: number }).status === 401) {
          setData(null);
          setAccount(null);
          activeBusinessHeader = undefined;
        } else if ((e as { status: number }).status === 403) {
          try {
            const d = await request("workspace", undefined, "");
            if (version !== loadVersion.current) return;
            activeBusinessHeader = d.activeBusinessId;
            setAccount(null);
            setData(d);
            setCenter(d.user.center);
            setPage("Overview");
            setDialog(null);
            setTaskId(null);
          } catch {
            if (version !== loadVersion.current) return;
            setData(null);
            activeBusinessHeader = undefined;
            try {
              const accountData = await request("account");
              if (version === loadVersion.current) setAccount(accountData);
            } catch (accountError) {
              if (version === loadVersion.current) {
                setAccount(null);
                setError((accountError as Error).message);
              }
            }
          }
        } else setError((e as Error).message);
      } finally {
        if (version === loadVersion.current) setLoading(false);
      }
    },
    [],
  );
  useEffect(() => {
    reload(true);
    const timer = setInterval(() => reload(), 12000);
    return () => clearInterval(timer);
  }, [reload]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const close = useCallback(() => setDialog(null), []);
  async function signIn(
    credentials:
      | {
          email: FormDataEntryValue | null;
          password: FormDataEntryValue | null;
        }
      | { account: DemoAccount["id"] },
  ) {
    const demo = "account" in credentials;
    setSigningIn(demo ? credentials.account : "password");
    setError("");
    activeBusinessHeader = undefined;
    try {
      await request(demo ? "demo-login" : "login", credentials);
      await reload(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSigningIn(null);
    }
  }
  async function save(
    action: string,
    body: unknown,
    message = "Changes saved",
  ) {
    setBusy(true);
    setError("");
    try {
      const result = await request(action, body);
      if (action === "businesses" && !(body as { id?: string }).id) {
        await reload(true, result.id);
        setPage("Overview");
      } else await reload();
      setToast(message);
      setDialog(null);
      return result;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const navigate = (p: string) => {
    setPage(p);
    setSearch("");
    setStatusFilter("");
    setBusinessFilter("");
    setShowArchived(false);
    setMobile(false);
    setTaskId(null);
  };
  if (loading)
    return (
      <div className="loading">
        <div className="brand dark">
          <span className="brand-icon">b</span>bizcore
          <span className="brand-dot">.</span>
        </div>
        <p>Opening your workspace…</p>
      </div>
    );
  if (!data && account)
    return (
      <main className="no-business">
        <div className="brand dark">bizcore.</div>
        <h1>
          {account.user.role === "EXECUTIVE"
            ? "Create your first business workspace"
            : "No business access assigned"}
        </h1>
        <p>
          {account.user.role === "EXECUTIVE"
            ? "Each business has its own team, roles, work, and records."
            : "Ask the executive to grant access to the businesses you work in."}
        </p>
        {account.user.role === "EXECUTIVE" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const body = Object.fromEntries(new FormData(e.currentTarget));
              const result = await save(
                "businesses",
                body,
                "Business workspace created",
              );
              if (result) await reload(true, (result as Business).id);
            }}
          >
            <Input label="Business name">
              <input name="name" required maxLength={200} />
            </Input>
            <Input label="Industry">
              <input name="industry" required maxLength={200} />
            </Input>
            <button className="primary" disabled={busy}>
              Create business workspace
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button
          onClick={async () => {
            await request("logout", {});
            activeBusinessHeader = undefined;
            setAccount(null);
            setData(null);
          }}
        >
          Sign out
        </button>
      </main>
    );
  if (!data)
    return (
      <div className="login-page">
        <div className="login-story">
          <div className="brand">
            <span className="brand-icon">b</span>bizcore
            <span className="brand-dot">.</span>
          </div>
          <div>
            <span className="eyebrow">
              ONE BUSINESS. ONE CONNECTED WORKSPACE.
            </span>
            <h1>
              Bring your business
              <br />
              into focus.
            </h1>
            <p>
              Your people, priorities, and progress.
              <br />
              Connected from the executive office to every team.
            </p>
            <div className="login-tiles">
              <span>
                01 <b>Align your teams</b>
              </span>
              <span>
                02 <b>Move work forward</b>
              </span>
              <span>
                03 <b>See the whole picture</b>
              </span>
            </div>
          </div>
          <small>Built for the way your business works.</small>
        </div>
        <main className="login-form">
          <div>
            <span className="eyebrow">WELCOME TO BIZCORE</span>
            <h2>Your next chapter starts here.</h2>
            <p>Sign in to your business workspace.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void signIn({
                  email: f.get("email"),
                  password: f.get("password"),
                });
              }}
            >
              <Input label="Work email">
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  autoFocus
                />
              </Input>
              <Input label="Password">
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                />
              </Input>
              {error && (
                <div className="error" role="alert">
                  {error}
                </div>
              )}
              <button className="primary wide" disabled={signingIn !== null}>
                {signingIn === "password"
                  ? "Signing in…"
                  : "Sign in to workspace"}{" "}
                <span>→</span>
              </button>
            </form>
            {demoAccounts.length > 0 && (
              <section
                className="demo-sign-in"
                aria-labelledby="demo-sign-in-title"
              >
                <h3 id="demo-sign-in-title">Test accounts</h3>
                <div className="demo-sign-in-buttons">
                  {demoAccounts.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      disabled={signingIn !== null}
                      onClick={() => void signIn({ account: id })}
                    >
                      {signingIn === id ? "Signing in…" : `Sign in as ${label}`}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    );
  const u = data.user,
    exec = isExecutive(u),
    person = (id: string) => data.users.find((x) => x.id === id),
    personName = (id: string) => person(id)?.name ?? "Former team member",
    businessName = (id: string | null) =>
      data.businesses.find((b) => b.id === id)?.name ?? "Across businesses";
  const centerTasks = data.tasks.filter(
      (t) =>
        page === "Cross-center Work" ||
        (exec && center === "Executive") ||
        t.center === center,
    ),
    openTasks = centerTasks.filter(
      (t) => !["Done", "Cancelled"].includes(t.status),
    );
  const filteredTasks = centerTasks.filter(
    (t) =>
      (!search ||
        `${t.title} ${t.description} ${personName(t.assigneeId)}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!businessFilter || t.businessId === businessFilter) &&
      (!statusFilter || t.status === statusFilter) &&
      (view !== "Imported tasks" || !!t.importReference),
  );
  const filteredRecords = data.records.filter(
    (r) =>
      r.center === center &&
      r.module === page &&
      r.archived === showArchived &&
      (!search ||
        `${r.title} ${r.description}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!businessFilter || r.businessId === businessFilter) &&
      (!statusFilter || r.status === statusFilter),
  );
  const pending = data.approvals.filter((a) => a.status === "Pending");
  const unread = data.notifications.filter((n) => !n.readAt).length;
  const activeTimer = data.timeEntries.find(
    (t) => t.userId === u.id && !t.endedAt,
  );
  const activeTask = data.tasks.find((t) => t.id === taskId);
  const isModule =
    modules[center]?.includes(page) && !guidedMarketingModules.includes(page);
  const team = data.users.filter(
    (p) =>
      p.active && ((exec && center === "Executive") || p.center === center),
  );
  const addTask = () => setDialog({ kind: "task" }),
    addRecord = () => setDialog({ kind: "record" });
  const businessProfile = industryProfile(
    data.businesses.find((b) => b.id === data.activeBusinessId) ?? {
      industry: "",
    },
  );
  const operationalPages = operationsPages(
    u,
    center,
    data.isBusinessOwner,
    businessProfile.key,
  );
  const navItems = [
    ["Overview", "grid"],
    ["Tasks & Workload", "tasks"],
    ["Team", "team"],
    ["Calendar", "calendar"],
    ["Approvals", "approval"],
    ["Inbox", "message"],
    ["Reports", "report"],

    ...(data.isBusinessOwner &&
    center === "Executive" &&
    businessProfile.key === "tax"
      ? [["ATD Operations", "grid"]]
      : []),
  ];
  const taskPages = [
    "Tasks & Workload",
    ...(center === "Operations" &&
    ["OPERATIONS_MANAGER", "EXECUTIVE"].includes(u.role)
      ? ["Cross-center Work"]
      : []),
    ...(exec || u.role === "OPERATIONS_MANAGER" || u.role === "TECHNOLOGY_LEAD"
      ? ["Import Assignments"]
      : []),

    ...["Sprint Planning", "Projects & Initiatives"].filter((p) =>
      modules[center]?.includes(p),
    ),
    ...revisionPages(u, center).filter((p) =>
      ["Weekly Delivery", "Planning Horizon"].includes(p),
    ),
  ];
  const overviewPages = [
    "Overview",
    ...operationalPages,
    ...(modules[center] ?? []).filter(
      (p) => !taskPages.includes(p) && !guidedMarketingModules.includes(p),
    ),
    ...revisionPages(u, center).filter((p) => !taskPages.includes(p)),
  ];
  const calendarPages = [
    "Calendar",
    ...(exec ||
    u.role === "OPERATIONS_MANAGER" ||
    (manages(u) && center === "Marketing")
      ? ["Calendar Planning"]
      : []),
  ];
  const availableWorkspacePages = [
    ...new Set([...overviewPages, ...taskPages, ...calendarPages]),
  ];
  const sidebarGroups = sidebarWorkspaceGroups(availableWorkspacePages, center);
  const crmPages =
    workspaceNavigation(availableWorkspacePages, "", center).groups.find(
      (g) => g.label === "CRM",
    )?.pages ?? [];
  const clock = data.attendance.find((a) => a.userId === u.id && !a.endedAt);
  const profile = data.users.find((p) => p.id === profileId);
  const headerTitles: Record<string, string> = {
    Overview:
      exec && center === "Executive"
        ? "Your business, at a glance."
        : `${center}, in focus.`,
    "Tasks & Workload": "Good work starts with a clear plan.",
    "Cross-center Work": "Work across centers.",
    "Calendar Planning": "Plan recurring work.",
    "Import Assignments": "Bring in existing work.",
    Team: "The people behind the progress.",
    Calendar: "Make space for what matters.",
    Approvals: "Keep decisions moving.",
    Inbox: "Stay in the conversation.",
    Reports: "Turn progress into perspective.",
    Settings: "Make this workspace yours.",
  };
  function taskTable(tasks: Task[], compact = false) {
    return tasks.length ? (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Task / deliverable</th>
              {!compact && <th>Business</th>}
              <th>Owner</th>
              <th>Status</th>
              <th>Due date</th>
              {!compact && <th>Priority</th>}
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr
                key={t.id}
                onClick={() => setTaskId(t.id)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setTaskId(t.id);
                }}
                aria-label={`Open ${t.title}`}
              >
                <td>
                  <b>{t.title}</b>
                  <small>
                    {t.center} · {t.estimatedHours}h estimated
                  </small>
                </td>
                {!compact && <td>{businessName(t.businessId)}</td>}
                <td>
                  <div className="person-inline">
                    <Avatar person={person(t.assigneeId)} small />
                    <span>{personName(t.assigneeId)}</span>
                  </div>
                </td>
                <td>
                  <select
                    aria-label={`Status for ${t.title}`}
                    value={t.status}
                    disabled={
                      busy || !(t.assigneeId === u.id || exec || manages(u))
                    }
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      save(
                        "tasks",
                        { ...t, status: e.target.value },
                        "Task status updated",
                      )
                    }
                  >
                    {taskStatuses
                      .filter(
                        (status) =>
                          status !== "Done" ||
                          t.status === "Done" ||
                          (t.status === "In review" &&
                            (exec ||
                              (t.creatorId === u.id && t.assigneeId !== u.id))),
                      )
                      .map((status) => (
                        <option key={status}>{status}</option>
                      ))}
                  </select>
                </td>
                <td className={overdue(t) ? "danger" : ""}>
                  {dateLabel(t.dueDate)}
                  {overdue(t) && <small>Overdue</small>}
                </td>
                {!compact && (
                  <td>
                    <span className={`priority ${t.priority.toLowerCase()}`}>
                      ●
                    </span>{" "}
                    {t.priority}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <Empty
        title="No tasks to show"
        detail="Create an assignment to give work a clear owner, deadline, and outcome."
        action={
          <button className="primary" onClick={addTask}>
            Create a task
          </button>
        }
      />
    );
  }
  const navButton = (title: string, icon: string, label = title) => (
    <button
      key={title}
      data-workspace-view={title}
      className={
        page === title ||
        (title === "Tasks & Workload" && taskPages.includes(page)) ||
        (title === "Calendar" && page === "Calendar Planning")
          ? "nav-item active"
          : "nav-item"
      }
      aria-current={page === title && label !== "CRM" ? "page" : undefined}
      onClick={() => navigate(title)}
    >
      <Icon name={icon} />
      <span>{label}</span>
      {title === "Approvals" && pending.length > 0 && <i>{pending.length}</i>}
      {title === "Inbox" &&
        data.messages.some((m) => m.recipientId === u.id && !m.readAt) && (
          <span className="unread-dot" />
        )}
    </button>
  );
  return (
    <div className="app">
      {mobile && (
        <button
          className="navigation-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        id="workspace-sidebar"
        className={mobile ? "sidebar open" : "sidebar"}
        onKeyDown={(e) => {
          if (mobile && e.key === "Escape") {
            setMobile(false);
            document
              .querySelector<HTMLButtonElement>(".mobile-toggle")
              ?.focus();
          }
        }}
      >
        <button
          className="mobile-nav-close"
          aria-label="Close menu"
          onClick={() => setMobile(false)}
        >
          ×
        </button>
        <div className="brand">
          <span className="brand-icon">b</span>bizcore
          <span className="brand-dot">.</span>
        </div>
        <label className="business-switcher">
          <small>BUSINESS WORKSPACE</small>
          <select
            aria-label="Business workspace"
            value={data.activeBusinessId}
            disabled={busy}
            onChange={async (e) => {
              const id = e.target.value;
              setLoading(true);
              setDialog(null);
              setTaskId(null);
              setShowNotifications(false);
              navigate("Overview");
              await reload(true, id);
            }}
          >
            {data.businesses.map((b) => (
              <option value={b.id} key={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="workspace-select">
          <span className="workspace-avatar">{center.slice(0, 1)}</span>
          <span>
            <small>YOUR WORKSPACE</small>
            <select
              aria-label="Center"
              value={center}
              onChange={(e) => {
                setCenter(e.target.value);
                navigate("Overview");
              }}
            >
              {availableCenters(u).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </span>
        </label>
        <small className="nav-label">WORKSPACE</small>
        <nav aria-label="Main navigation">
          {navButton("Overview", "grid")}
          {operationalPages.includes("Management Overview") &&
            navButton("Management Overview", "grid", "Dashboard")}
          {crmPages.length > 0 && (
            <section
              className="sidebar-crm"
              aria-label={`${businessProfile.label} CRM`}
            >
              {navButton(
                crmPages.includes("Clients") ? "Clients" : crmPages[0],
                "team",
                "CRM",
              )}
              <div className="sidebar-crm-links">
                <span className="sidebar-crm-industry">
                  {businessProfile.label}
                </span>
                {crmPages.map((p) =>
                  navButton(
                    p,
                    p === "Leads" ? "team" : "grid",
                    p === "Tax Clients"
                      ? "Tax returns"
                      : p === "Clients"
                        ? "Active clients"
                        : p,
                  ),
                )}
              </div>
            </section>
          )}
          {sidebarGroups
            .filter((g) => !["Work and planning", "Calendar"].includes(g.label))
            .map((g) => (
              <SidebarWorkspaceGroup
                key={`${data.activeBusinessId}-${center}-${g.label}`}
                label={g.label}
                pages={g.pages}
                current={page}
                renderPage={(p) => navButton(p, "grid")}
              />
            ))}
          {navItems
            .filter(([title]) => title !== "Overview")
            .map(([title, icon]) => (
              <div key={title}>
                {navButton(title, icon)}
                {title === "Tasks & Workload" &&
                  sidebarGroups
                    .filter((g) => g.label === "Work and planning")
                    .map((g) => (
                      <SidebarWorkspaceGroup
                        key={`${data.activeBusinessId}-${center}-planning`}
                        label="Planning tools"
                        pages={g.pages}
                        current={page}
                        renderPage={(p) => navButton(p, "tasks")}
                      />
                    ))}
                {title === "Calendar" &&
                  sidebarGroups
                    .filter((g) => g.label === "Calendar")
                    .map((g) => (
                      <div className="sidebar-crm-links" key="calendar-tools">
                        {g.pages.map((p) => navButton(p, "calendar"))}
                      </div>
                    ))}
              </div>
            ))}
        </nav>
        <div className="sidebar-bottom">
          {navButton("Settings", "settings")}
          <div className="profile">
            <Avatar person={u} />
            <div>
              <b>{u.name}</b>
              <small>{roleLabel(u.role)}</small>
            </div>
            <button
              aria-label="Sign out"
              title="Sign out"
              className="signout"
              onClick={async () => {
                await save("logout", {}, "Signed out");
                setData(null);
                setAccount(null);
                activeBusinessHeader = undefined;
              }}
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="mobile-toggle"
              onClick={() => setMobile(!mobile)}
              aria-label="Toggle navigation"
              aria-controls="workspace-sidebar"
              aria-expanded={mobile}
            >
              ☰
            </button>
            <span>Workspace</span>
            <span>/</span>
            <b>{center} Center</b>
            <span>/</span>
            <span>{page}</span>
          </div>
          <div className="topbar-actions">
            <span className="connection">
              <i /> Shared workspace
            </span>
            <button
              className="notification-button"
              aria-label="Notifications"
              onClick={() => setShowNotifications(!showNotifications)}
            >
              <Icon name="bell" />
              {unread > 0 && <i>{unread}</i>}
            </button>
            <Avatar person={u} small />
          </div>
        </header>
        {activeTimer && (
          <div className="timer-banner">
            <Icon name="clock" /> Tracking time ·{" "}
            {data.tasks.find((t) => t.id === activeTimer.taskId)?.title ??
              "Task"}{" "}
            · started {timeLabel(activeTimer.startedAt)}
            <button
              disabled={busy}
              onClick={() =>
                save(
                  "time",
                  { stop: true, id: activeTimer.id },
                  "Time recorded",
                )
              }
            >
              Stop timer
            </button>
          </div>
        )}
        <main className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {center.toUpperCase()} CENTER <span>/</span>{" "}
                {page.toUpperCase()}
              </div>
              <h1>{headerTitles[page] ?? page}</h1>
              <p>
                {page === "Overview"
                  ? `Welcome back, ${u.name.split(" ")[0]}. Here’s where things stand today.`
                  : isModule
                    ? "Plan, own, and track the work that moves your business forward."
                    : "A connected view of your team and the work ahead."}
              </p>
            </div>
            <div className="heading-action">
              {page === "Overview" ? (
                <>
                  <span className="today">
                    ◷ {dateLabel(new Date().toISOString())}
                  </span>
                  <button className="primary" onClick={addTask}>
                    <Icon name="plus" /> Create task
                  </button>
                </>
              ) : ["Tasks & Workload", "Cross-center Work"].includes(page) ? (
                <button className="primary" onClick={addTask}>
                  <Icon name="plus" /> Assign work
                </button>
              ) : isModule ? (
                <button className="primary" onClick={addRecord}>
                  <Icon name="plus" /> New record
                </button>
              ) : page === "Approvals" ? (
                <button
                  className="primary"
                  onClick={() => setDialog({ kind: "approval" })}
                >
                  ＋ Request approval
                </button>
              ) : page === "Inbox" ? (
                <button
                  className="primary"
                  onClick={() => setDialog({ kind: "message" })}
                >
                  ＋ New message
                </button>
              ) : page === "Team" &&
                (data.isBusinessOwner || u.role === "HR_MANAGER") ? (
                <button
                  className="primary"
                  onClick={() => setDialog({ kind: "user" })}
                >
                  ＋ Add team member
                </button>
              ) : null}
            </div>
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                ×
              </button>
            </div>
          )}
          <WorkspaceNavigation
            pages={availableWorkspacePages}
            current={page}
            center={center}
            onNavigate={navigate}
          />
          {page === "Calendar Planning" && (
            <ScheduleWorkspace
              data={data}
              save={save}
              busy={busy}
              error={error}
            />
          )}
          {page === "Import Assignments" && (
            <BacklogImport data={data} save={save} busy={busy} error={error} />
          )}
          {page === "Email Marketing" && (
            <EmailMarketing
              data={data}
              save={save}
              busy={busy}
              error={error}
              openRecord={(item, draft) =>
                setDialog({ kind: "record", item, draft })
              }
              openApproval={(item) => setDialog({ kind: "approval", item })}
            />
          )}
          {page === "Content Calendar" && (
            <ContentPlanner
              data={data}
              save={save}
              busy={busy}
              error={error}
              openRecord={(item, draft) =>
                setDialog({ kind: "record", item, draft })
              }
              openApproval={(item) => setDialog({ kind: "approval", item })}
            />
          )}
          {!["Content Calendar", "Email Marketing"].includes(page) &&
            revisionPages(u, center).includes(page) && (
              <RevisionWorkspace
                key={`${center}-${page}`}
                data={data}
                center={center}
                page={page}
                save={save}
                reload={reload}
                workspaceError={error}
                busy={busy}
              />
            )}
          {operationalPages.includes(page) && (
            <OperationsWorkspace
              key={`${data.activeBusinessId}-${page}`}
              data={data}
              page={page}
              onSetup={() => {
                setCenter("Executive");
                navigate("Integration Controls");
              }}
            />
          )}
          {page === "ATD Operations" && data.isBusinessOwner && (
            <AtdConsole
              key={data.activeBusinessId}
              businessId={data.activeBusinessId}
            />
          )}
          {page === "Overview" && (
            <>
              <section className="panel padded">
                <div className="row between">
                  <div>
                    <h2>
                      {clock ? "You’re clocked in" : "Ready to start your day?"}
                    </h2>
                    <p>
                      {clock
                        ? `Started ${new Date(clock.startedAt).toLocaleString()}`
                        : "Clock in here, then choose what you’re working on."}
                    </p>
                  </div>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      save(
                        "attendance",
                        clock ? { stop: true, id: clock.id } : {},
                        clock ? "Clocked out" : "Clocked in",
                      )
                    }
                  >
                    {clock ? "Clock out" : "Clock in"}
                  </button>
                  <button
                    onClick={() => {
                      setProfileId(u.id);
                      navigate("Team");
                    }}
                  >
                    My profile & attendance
                  </button>
                </div>
                <div className="row between">
                  <p>
                    {activeTimer
                      ? `Working on: ${data.tasks.find((t) => t.id === activeTimer.taskId)?.title ?? "Task"}`
                      : "Choose a task below to track your work."}
                  </p>
                  {activeTimer && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        save(
                          "time",
                          { stop: true, id: activeTimer.id },
                          "Timer stopped",
                        )
                      }
                    >
                      Stop task timer
                    </button>
                  )}
                </div>
                {taskTable(
                  data.tasks.filter(
                    (t) =>
                      t.assigneeId === u.id &&
                      !["Done", "Cancelled"].includes(t.status),
                  ),
                  true,
                )}
              </section>
              <section className="hero">
                <div>
                  <span className="eyebrow">CLARITY AT EVERY LEVEL</span>
                  <h2>
                    One connected team.
                    <br />A clearer path forward.
                  </h2>
                  <p>
                    {openTasks.length} open assignments across{" "}
                    {exec
                      ? data.users.filter((p) => p.active).length
                      : team.length}{" "}
                    people.
                    <br />
                    Every priority has a place. Every update reaches the right
                    people.
                  </p>
                  <button onClick={() => navigate("Tasks & Workload")}>
                    View your work <span>→</span>
                  </button>
                </div>
                <div className="hero-orbit">
                  <div className="orbit outer" />
                  <div className="orbit middle" />
                  <div className="orbit inner" />
                  <div className="orbit-core">
                    b<span>.</span>
                  </div>
                  <span className="orbit-tag tag-top">
                    ↗ Connected operations
                  </span>
                  <span className="orbit-tag tag-bottom">
                    <i /> Live team visibility
                  </span>
                </div>
              </section>
              <div className="stats">
                {[
                  [
                    "Open assignments",
                    openTasks.length,
                    "Work in motion",
                    "tasks",
                  ],
                  [
                    "Completed tasks",
                    centerTasks.filter((t) => t.status === "Done").length,
                    "Deliveries accepted",
                    "check",
                  ],
                  [
                    "Awaiting decisions",
                    pending.length,
                    "Requests in your queue",
                    "approval",
                  ],
                  [
                    "Needs attention",
                    openTasks.filter(overdue).length,
                    "Past the target date",
                    "clock",
                  ],
                ].map(([label, value, detail, icon]) => (
                  <button
                    className="stat"
                    key={label}
                    onClick={() => {
                      navigate(
                        label === "Awaiting decisions"
                          ? "Approvals"
                          : "Tasks & Workload",
                      );
                      if (label === "Completed tasks") setStatusFilter("Done");
                    }}
                  >
                    <span>
                      {label}
                      <Icon name={String(icon)} />
                    </span>
                    <strong>{value}</strong>
                    <small>{detail}</small>
                  </button>
                ))}
              </div>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Work that needs your attention</h2>
                      <p>Your next priorities, all in one place.</p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => navigate("Tasks & Workload")}
                    >
                      View all →
                    </button>
                  </div>
                  {taskTable(
                    [...openTasks.filter((t) => t.assigneeId !== u.id)]
                      .sort((a, b) =>
                        (a.dueDate ?? "9999").localeCompare(
                          b.dueDate ?? "9999",
                        ),
                      )
                      .slice(0, 5),
                    true,
                  )}
                </section>
                <section className="panel activity">
                  <div className="panel-heading">
                    <div>
                      <h2>Latest activity</h2>
                      <p>The business keeps moving.</p>
                    </div>
                    <span className="live-dot" />
                  </div>
                  {data.activity.length ? (
                    data.activity.slice(0, 6).map((a) => (
                      <article className="activity-item" key={a.id}>
                        <Avatar person={person(a.actorId)} small />
                        <div>
                          <p>
                            <b>{personName(a.actorId)}</b> ·{" "}
                            {a.action.toLowerCase()}
                          </p>
                          <span>{a.details}</span>
                          <small>{timeLabel(a.createdAt)}</small>
                        </div>
                      </article>
                    ))
                  ) : (
                    <Empty
                      title="A fresh start"
                      detail="Team activity will appear here as work begins."
                    />
                  )}
                </section>
              </div>
              <div className="section-title">
                <h2>{exec ? "Your business centers" : "Team capacity"}</h2>
                <span>Aligned people. Shared progress.</span>
              </div>
              <div className="center-cards">
                {(exec
                  ? centers.filter((c) => c !== "Executive")
                  : [center]
                ).map((c) => {
                  const ts = data.tasks.filter((t) => t.center === c),
                    done = ts.filter((t) => t.status === "Done").length;
                  return (
                    <button
                      key={c}
                      className="center-card"
                      onClick={() => {
                        setCenter(c);
                        navigate("Tasks & Workload");
                      }}
                    >
                      <div>
                        <span className={`center-symbol ${c.toLowerCase()}`}>
                          {c.slice(0, 1)}
                        </span>
                        <Icon name="arrow" />
                      </div>
                      <h3>{c} Center</h3>
                      <p>
                        {
                          data.users.filter((x) => x.center === c && x.active)
                            .length
                        }{" "}
                        team members ·{" "}
                        {
                          ts.filter(
                            (t) => !["Done", "Cancelled"].includes(t.status),
                          ).length
                        }{" "}
                        open tasks
                      </p>
                      <div className="progress">
                        <i
                          style={{
                            width: `${ts.length ? (done / ts.length) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <small>
                        {done} of {ts.length} assignments completed
                      </small>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {["Tasks & Workload", "Cross-center Work"].includes(page) && (
            <>
              <div className="tabs">
                {["List", "Board", "Workload", "Imported tasks"].map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={view === v ? "active" : ""}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <section className="panel">
                <div className="toolbar">
                  <div className="search">
                    <Icon name="search" />
                    <input
                      aria-label="Search tasks"
                      placeholder="Search assignments or people…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <div className="filters">
                    <select
                      aria-label="Task status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="">All statuses</option>
                      {taskStatuses.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Business filter"
                      value={businessFilter}
                      onChange={(e) => setBusinessFilter(e.target.value)}
                    >
                      <option value="">All businesses</option>
                      {data.businesses.map((b) => (
                        <option value={b.id} key={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() =>
                        download(
                          "bizcore-tasks.csv",
                          filteredTasks.map(({ comments, ...t }) => ({
                            ...t,
                            owner: personName(t.assigneeId),
                            business: businessName(t.businessId),
                          })),
                        )
                      }
                    >
                      Export CSV
                    </button>
                  </div>
                </div>
                {["List", "Imported tasks"].includes(view) ? (
                  taskTable(filteredTasks)
                ) : view === "Board" ? (
                  <div className="board">
                    {taskStatuses
                      .filter((s) => s !== "Cancelled")
                      .map((s) => (
                        <section className="board-column" key={s}>
                          <h3>
                            {s}
                            <span>
                              {
                                filteredTasks.filter((t) => t.status === s)
                                  .length
                              }
                            </span>
                          </h3>
                          {filteredTasks
                            .filter((t) => t.status === s)
                            .map((t) => (
                              <button
                                key={t.id}
                                className="board-card"
                                onClick={() => setTaskId(t.id)}
                              >
                                <Badge value={t.priority} />
                                <h4>{t.title}</h4>
                                <small>{businessName(t.businessId)}</small>
                                <div>
                                  <Avatar person={person(t.assigneeId)} small />
                                  <span className={overdue(t) ? "danger" : ""}>
                                    {dateLabel(t.dueDate)}
                                  </span>
                                </div>
                              </button>
                            ))}
                        </section>
                      ))}
                  </div>
                ) : (
                  <div className="workloads">
                    {team.map((p) => {
                      const work = filteredTasks.filter(
                          (t) =>
                            t.assigneeId === p.id &&
                            !["Done", "Cancelled"].includes(t.status),
                        ),
                        hours = work.reduce(
                          (sum, t) => sum + t.estimatedHours,
                          0,
                        );
                      return (
                        <article key={p.id}>
                          <div className="person-inline">
                            <Avatar person={p} />
                            <div>
                              <h3>{p.name}</h3>
                              <small>{p.title}</small>
                            </div>
                          </div>
                          <div className="capacity">
                            <span>
                              {work.length} open assignments · {hours}h
                              estimated / {p.weeklyHours}h weekly capacity
                            </span>
                            <div
                              className={`progress ${hours > p.weeklyHours ? "over" : ""}`}
                            >
                              <i
                                style={{
                                  width: `${Math.min(100, (hours / Math.max(1, p.weeklyHours)) * 100)}%`,
                                }}
                              />
                            </div>
                            <small>
                              All open estimates; not a date-scoped weekly
                              schedule.
                            </small>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
          {page === "Team" && (
            <>
              {profile && (
                <section className="panel padded">
                  <div className="row between">
                    <div>
                      <h2>{profile.name}</h2>
                      <p>
                        {profile.title} · {profile.email}
                      </p>
                    </div>
                    <button onClick={() => setProfileId(null)}>
                      Close profile
                    </button>
                  </div>
                  <h3>Attendance history</h3>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Clock in</th>
                          <th>Clock out</th>
                          <th>Hours</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.attendance
                          .filter((a) => a.userId === profile.id)
                          .map((a) => (
                            <tr key={a.id}>
                              <td>{new Date(a.startedAt).toLocaleString()}</td>
                              <td>
                                {a.endedAt
                                  ? new Date(a.endedAt).toLocaleString()
                                  : "Clocked in"}
                              </td>
                              <td>
                                {a.endedAt
                                  ? (
                                      (+new Date(a.endedAt) -
                                        +new Date(a.startedAt)) /
                                      3600000
                                    ).toFixed(2)
                                  : "In progress"}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {!data.attendance.some((a) => a.userId === profile.id) && (
                    <p>No attendance records available in this workspace.</p>
                  )}
                </section>
              )}
              <BusinessAccess
                key={data.activeBusinessId}
                data={data}
                save={save}
                busy={busy}
              />
              <div className="toolbar standalone">
                <div className="search">
                  <Icon name="search" />
                  <input
                    aria-label="Search team"
                    placeholder="Find a team member…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <span>
                  {data.users.filter((p) => p.active).length} active in the
                  organization
                </span>
              </div>
              <div className="team-grid">
                {data.users
                  .filter(
                    (p) =>
                      (exec ||
                        u.role === "HR_MANAGER" ||
                        p.center === center) &&
                      (!search ||
                        `${p.name} ${p.title}`
                          .toLowerCase()
                          .includes(search.toLowerCase())),
                  )
                  .map((p) => {
                    const ts = data.tasks.filter(
                      (t) =>
                        t.assigneeId === p.id &&
                        !["Done", "Cancelled"].includes(t.status),
                    );
                    return (
                      <section className="panel person-card" key={p.id}>
                        <div className="person-card-top">
                          <Avatar person={p} />
                          <Badge value={p.active ? "Active" : "Inactive"} />
                        </div>
                        <h2>{p.name}</h2>
                        <p>{p.title || roleLabel(p.role)}</p>
                        <span className="subtle-tag">{p.center} Center</span>
                        <div className="person-metrics">
                          <div>
                            <b>{ts.length}</b>
                            <small>Open tasks</small>
                          </div>
                          <div>
                            <b>{p.weeklyHours}h</b>
                            <small>Weekly capacity</small>
                          </div>
                        </div>
                        <small>{p.email}</small>
                        <div className="card-actions">
                          <button onClick={() => setProfileId(p.id)}>
                            View profile
                          </button>
                          {p.id !== u.id && (
                            <button
                              onClick={() =>
                                setDialog({ kind: "message", item: p })
                              }
                            >
                              Message
                            </button>
                          )}
                          {((data.isBusinessOwner && p.accountManaged) ||
                            (u.role === "HR_MANAGER" &&
                              p.accountManaged &&
                              p.role === "TEAM_MEMBER" &&
                              !["Executive", "Finance"].includes(
                                p.center,
                              ))) && (
                            <button
                              onClick={() =>
                                setDialog({ kind: "user", item: p })
                              }
                            >
                              Manage profile
                            </button>
                          )}
                        </div>
                      </section>
                    );
                  })}
              </div>
            </>
          )}
          {page === "Calendar" && (
            <section className="panel">
              <div className="toolbar">
                <div>
                  <h2>Work calendar</h2>
                  <p>Task deadlines and scheduled center records.</p>
                </div>
                <Input label="Month">
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                  />
                </Input>
              </div>
              <div className="calendar-grid">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <b key={d}>{d}</b>
                ))}
                {(() => {
                  const start = new Date(`${month}-01T12:00:00`);
                  const offset = (start.getDay() + 6) % 7;
                  const days = new Date(
                    start.getFullYear(),
                    start.getMonth() + 1,
                    0,
                  ).getDate();
                  return Array.from(
                    { length: Math.ceil((offset + days) / 7) * 7 },
                    (_, i) => {
                      const day = i - offset + 1,
                        valid = day > 0 && day <= days,
                        d = `${month}-${String(day).padStart(2, "0")}`;
                      return (
                        <div
                          key={i}
                          className={`calendar-day ${valid ? "" : "outside"} ${d === new Date().toISOString().slice(0, 10) ? "today" : ""}`}
                        >
                          {valid && (
                            <>
                              <span>{day}</span>
                              {scheduleOccurrences(
                                data.scheduleSeries,
                                d,
                                d,
                              ).map((event) => (
                                <small
                                  className="calendar-event planning-event"
                                  key={event.id}
                                >
                                  {event.title}
                                </small>
                              ))}
                              {centerTasks
                                .filter((t) => dateValue(t.dueDate) === d)
                                .map((t) => (
                                  <button
                                    key={t.id}
                                    onClick={() => setTaskId(t.id)}
                                    className="calendar-event"
                                  >
                                    {t.title}
                                  </button>
                                ))}
                              {data.records
                                .filter(
                                  (r) =>
                                    r.center === center &&
                                    !r.archived &&
                                    (String(
                                      r.fields.scheduledAt ||
                                        r.fields.plannedOn ||
                                        "",
                                    ).slice(0, 10) === d ||
                                      dateValue(r.dueDate) === d ||
                                      String(r.fields.start ?? "").slice(
                                        0,
                                        10,
                                      ) === d),
                                )
                                .map((r) => (
                                  <button
                                    key={r.id}
                                    onClick={() =>
                                      setDialog({ kind: "record", item: r })
                                    }
                                    className="calendar-event record-event"
                                  >
                                    {r.title}
                                  </button>
                                ))}
                            </>
                          )}
                        </div>
                      );
                    },
                  );
                })()}
              </div>
            </section>
          )}
          {page === "Approvals" && (
            <>
              <div className="tabs">
                {["", "Pending", "Approved", "Rejected"].map((s) => (
                  <button
                    key={s}
                    className={statusFilter === s ? "active" : ""}
                    onClick={() => setStatusFilter(s)}
                  >
                    {s || "All requests"}
                    {s === "Pending" && ` (${pending.length})`}
                  </button>
                ))}
              </div>
              <div className="approval-list">
                {data.approvals
                  .filter((a) => !statusFilter || a.status === statusFilter)
                  .map((a) => (
                    <section className="panel approval-card" key={a.id}>
                      <div className="approval-main">
                        <div className="approval-icon">
                          <Icon name="approval" />
                        </div>
                        <div>
                          <div className="row">
                            <h2>{a.title}</h2>
                            <Badge value={a.status} />
                          </div>
                          <p className="preserve">{a.description}</p>
                          <small>
                            Requested by {personName(a.requesterId)} · Reviewer:{" "}
                            {personName(a.approverId)} ·{" "}
                            {dateLabel(a.createdAt)}
                          </small>
                          {a.decisionNote && (
                            <div className="decision-note">
                              <b>Decision rationale</b>
                              <p>{a.decisionNote}</p>
                            </div>
                          )}
                          {a.recordId &&
                            data.records.find((r) => r.id === a.recordId) && (
                              <button
                                className="text-button"
                                onClick={() =>
                                  setDialog({
                                    kind: "record",
                                    item: data.records.find(
                                      (r) => r.id === a.recordId,
                                    ),
                                  })
                                }
                              >
                                View source record →
                              </button>
                            )}
                        </div>
                      </div>
                      {(exec || u.role === "OPERATIONS_MANAGER") &&
                        a.approverId === u.id &&
                        a.status === "Pending" && (
                          <button
                            className="primary"
                            onClick={() =>
                              setDialog({ kind: "decision", item: a })
                            }
                          >
                            Review request →
                          </button>
                        )}
                    </section>
                  ))}
                {!data.approvals.some(
                  (a) => !statusFilter || a.status === statusFilter,
                ) && (
                  <section className="panel">
                    <Empty
                      title="No requests here"
                      detail="Request an executive decision, or submit a center record for approval."
                    />
                  </section>
                )}
              </div>
            </>
          )}
          {page === "Inbox" && (
            <>
              <div className="tabs">
                {["Received", "Sent"].map((t) => (
                  <button
                    key={t}
                    className={inboxTab === t ? "active" : ""}
                    onClick={() => setInboxTab(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <section className="panel">
                {data.messages
                  .filter((m) =>
                    inboxTab === "Received"
                      ? m.recipientId === u.id
                      : m.senderId === u.id,
                  )
                  .map((m) => (
                    <article
                      className={`message ${!m.readAt && m.recipientId === u.id ? "unread" : ""}`}
                      key={m.id}
                    >
                      <Avatar
                        person={person(
                          inboxTab === "Received" ? m.senderId : m.recipientId,
                        )}
                      />
                      <div>
                        <div className="row between">
                          <b>
                            {inboxTab === "Received" ? "From" : "To"}{" "}
                            {personName(
                              inboxTab === "Received"
                                ? m.senderId
                                : m.recipientId,
                            )}
                          </b>
                          <small>{timeLabel(m.createdAt)}</small>
                        </div>
                        <h3>{m.subject}</h3>
                        <p className="preserve">{m.body}</p>
                        <div className="row">
                          {m.recipientId === u.id && (
                            <button
                              onClick={() =>
                                setDialog({
                                  kind: "message",
                                  item: person(m.senderId),
                                })
                              }
                            >
                              Reply
                            </button>
                          )}
                          {!m.readAt && m.recipientId === u.id && (
                            <button
                              onClick={() =>
                                save(
                                  "read",
                                  { messageId: m.id },
                                  "Message marked as read",
                                )
                              }
                            >
                              Mark as read
                            </button>
                          )}
                          {m.readAt && (
                            <small>Read {timeLabel(m.readAt)}</small>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                {!data.messages.some((m) =>
                  inboxTab === "Received"
                    ? m.recipientId === u.id
                    : m.senderId === u.id,
                ) && (
                  <Empty
                    title={
                      inboxTab === "Received"
                        ? "Your inbox is clear"
                        : "No sent messages yet"
                    }
                    detail="Connect directly with anyone on your team."
                  />
                )}
              </section>
            </>
          )}
          {isModule && (
            <section className="panel">
              <div className="toolbar">
                <div className="search">
                  <Icon name="search" />
                  <input
                    placeholder={`Search ${page.toLowerCase()}…`}
                    aria-label="Search records"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="filters">
                  <button
                    className={showArchived ? "selected" : ""}
                    onClick={() => setShowArchived(!showArchived)}
                  >
                    {showArchived ? "Show active" : "Show archived"}
                  </button>
                  <button
                    onClick={() =>
                      download(
                        `bizcore-${page.toLowerCase().replaceAll(" ", "-")}.csv`,
                        filteredRecords.map((r) => ({
                          ...r,
                          owner: personName(r.ownerId),
                          ...r.fields,
                        })),
                      )
                    }
                  >
                    Export CSV
                  </button>
                </div>
              </div>
              {filteredRecords.length ? (
                <div className="record-list">
                  {filteredRecords.map((r) => (
                    <article key={r.id} className="record-card">
                      <div className="record-icon">
                        <Icon name="file" />
                      </div>
                      <div className="record-body">
                        <div className="row">
                          <h3>
                            <button
                              className="title-button"
                              onClick={() =>
                                setDialog({ kind: "record", item: r })
                              }
                            >
                              {r.title}
                            </button>
                          </h3>
                          <Badge value={r.status} />
                        </div>
                        <p>
                          {r.description ||
                            `${r.module} · ${businessName(r.businessId)}`}
                        </p>
                        <small>
                          {personName(r.ownerId)} · {businessName(r.businessId)}{" "}
                          · {dateLabel(r.dueDate)}
                        </small>
                        <div className="record-fields">
                          {Object.entries(r.fields)
                            .slice(0, 4)
                            .map(([key, v]) => (
                              <span key={key}>
                                {moduleFields[r.module]?.find(
                                  (f) => f.key === key,
                                )?.label ?? key}
                                :{" "}
                                <b>
                                  {(moduleFields[r.module]?.find(
                                    (f) => f.key === key,
                                  )?.type === "user"
                                    ? personName(String(v))
                                    : String(v)
                                  ).slice(0, 90)}
                                </b>
                              </span>
                            ))}
                        </div>
                      </div>
                      <div className="record-actions">
                        <button
                          onClick={() => setDialog({ kind: "record", item: r })}
                        >
                          {["Approved", "In review"].includes(r.status)
                            ? "View"
                            : "Edit"}
                        </button>
                        {!["Approved", "In review"].includes(r.status) &&
                          !r.archived && (
                            <button
                              onClick={() =>
                                setDialog({ kind: "approval", item: r })
                              }
                            >
                              {r.module === "Influencer Marketing"
                                ? "Request rate approval"
                                : "Request approval"}
                            </button>
                          )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <Empty
                  title={
                    showArchived
                      ? "No archived records"
                      : `Start your ${page.toLowerCase()}`
                  }
                  detail="Create a record with a clear owner and business context. Your updates are shared with the right people."
                  action={
                    !showArchived && (
                      <button className="primary" onClick={addRecord}>
                        ＋ Create first record
                      </button>
                    )
                  }
                />
              )}
            </section>
          )}
          {page === "Reports" && (
            <>
              <div className="stats">
                {[
                  [
                    "Completion rate",
                    `${centerTasks.length ? Math.round((centerTasks.filter((t) => t.status === "Done").length / centerTasks.length) * 100) : 0}%`,
                  ],
                  [
                    "Open estimates",
                    `${openTasks.reduce((s, t) => s + t.estimatedHours, 0)}h`,
                  ],
                  [
                    "Time recorded",
                    `${(data.timeEntries.filter((e) => centerTasks.some((t) => t.id === e.taskId)).reduce((s, e) => s + e.minutes, 0) / 60).toFixed(1)}h`,
                  ],
                  [
                    "Blocked tasks",
                    centerTasks.filter((t) => t.status === "Blocked").length,
                  ],
                ].map(([label, value]) => (
                  <div className="stat" key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                    <small>Current {center.toLowerCase()} records</small>
                  </div>
                ))}
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Delivery by team member</h2>
                    <p>Calculated from shared assignments and recorded time.</p>
                  </div>
                  <button
                    onClick={() =>
                      download(
                        "bizcore-team-report.csv",
                        team.map((p) => ({
                          name: p.name,
                          center: p.center,
                          open: openTasks.filter((t) => t.assigneeId === p.id)
                            .length,
                          completed: centerTasks.filter(
                            (t) => t.assigneeId === p.id && t.status === "Done",
                          ).length,
                          minutes: data.timeEntries
                            .filter((t) => t.userId === p.id)
                            .reduce((s, t) => s + t.minutes, 0),
                        })),
                      )
                    }
                  >
                    Export report
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Team member</th>
                        <th>Open tasks</th>
                        <th>Completed</th>
                        <th>Overdue</th>
                        <th>Time recorded</th>
                      </tr>
                    </thead>
                    <tbody>
                      {team.map((p) => (
                        <tr key={p.id}>
                          <td>{p.name}</td>
                          <td>
                            {
                              openTasks.filter((t) => t.assigneeId === p.id)
                                .length
                            }
                          </td>
                          <td>
                            {
                              centerTasks.filter(
                                (t) =>
                                  t.assigneeId === p.id && t.status === "Done",
                              ).length
                            }
                          </td>
                          <td>
                            {
                              openTasks.filter(
                                (t) => t.assigneeId === p.id && overdue(t),
                              ).length
                            }
                          </td>
                          <td>
                            {(
                              data.timeEntries
                                .filter((t) => t.userId === p.id)
                                .reduce((s, t) => s + t.minutes, 0) / 60
                            ).toFixed(1)}
                            h
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Activity register</h2>
                    <p>
                      Server-recorded changes across your accessible workspace.
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      download("bizcore-activity.csv", data.activity)
                    }
                  >
                    Export activity
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Person</th>
                        <th>Action</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.activity.map((a) => (
                        <tr key={a.id}>
                          <td>{timeLabel(a.createdAt)}</td>
                          <td>{personName(a.actorId)}</td>
                          <td>{a.action}</td>
                          <td>{a.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.activity.length && <Empty title="No activity yet" />}
                </div>
              </section>
            </>
          )}
          {page === "Settings" && (
            <div className="settings-grid">
              {data.isBusinessOwner && (
                <AtdConsole
                  key={data.activeBusinessId}
                  businessId={data.activeBusinessId}
                  mode="settings"
                />
              )}
              <section className="panel padded">
                <h2>Your account</h2>
                <p>
                  {u.name} · {u.email}
                </p>
                <dl>
                  <dt>Access role</dt>
                  <dd>{roleLabel(u.role)}</dd>
                  <dt>Home center</dt>
                  <dd>{u.center}</dd>
                  <dt>Session</dt>
                  <dd>Expires 24 hours after sign-in</dd>
                </dl>
                <button onClick={() => setDialog({ kind: "password" })}>
                  Change password
                </button>
              </section>
              <section className="panel padded">
                <div className="row between">
                  <h2>Business directory</h2>
                  {data.isBusinessOwner && (
                    <button onClick={() => setDialog({ kind: "business" })}>
                      ＋ Add business
                    </button>
                  )}
                </div>
                {data.businesses.map((b) => (
                  <div className="business-line" key={b.id}>
                    <div>
                      <b>{b.name}</b>
                      <small>{b.industry}</small>
                    </div>
                    <div className="row">
                      {b.id !== data.activeBusinessId && (
                        <button
                          onClick={async () => {
                            setLoading(true);
                            setDialog(null);
                            setTaskId(null);
                            await reload(true, b.id);
                            navigate("Settings");
                          }}
                        >
                          Open workspace
                        </button>
                      )}
                      {b.ownerId === u.id && b.id === data.activeBusinessId && (
                        <button
                          onClick={() =>
                            setDialog({ kind: "business", item: b })
                          }
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
              <section className="panel padded">
                <h2>Workspace connections</h2>
                <div className="connection-row">
                  <span>PostgreSQL + Prisma</span>
                  <Badge value="Connected" />
                </div>
                <p>
                  Internal assignments, decisions, messages, and notifications
                  share one database.
                </p>
                <p>
                  External publishing, payroll transfers, cloud calendars, and
                  email delivery are not connected. Asset fields store links to
                  your own hosted files.
                </p>
              </section>
            </div>
          )}
          <footer className="footer">
            <span>
              <span className="footer-logo">b.</span> A little more clarity. A
              lot more progress.
            </span>
            <span>BizCore workspace · Africa/Lagos</span>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          ✓ {toast}
        </div>
      )}
      {showNotifications && (
        <div className="notification-panel">
          <div className="row between">
            <h2>Notifications</h2>
            <button
              className="icon-button"
              onClick={() => setShowNotifications(false)}
              aria-label="Close notifications"
            >
              ×
            </button>
          </div>
          <button
            className="text-button"
            onClick={() => save("read", {}, "Notifications marked as read")}
          >
            Mark all as read
          </button>
          {data.notifications.map((n) => (
            <button
              className={`notification-item ${n.readAt ? "" : "unread"}`}
              key={n.id}
              onClick={async () => {
                await save("read", { id: n.id }, "Notification read");
                if (n.taskId) {
                  setTaskId(n.taskId);
                  setShowNotifications(false);
                }
              }}
            >
              <p>{n.title}</p>
              <small>{timeLabel(n.createdAt)}</small>
            </button>
          ))}
          {!data.notifications.length && <Empty title="You’re all caught up" />}
        </div>
      )}
      {activeTask && (
        <SidePanel title="Assignment details" close={() => setTaskId(null)}>
          <div className="detail-content">
            <div className="row between">
              <Badge value={activeTask.status} />
              <span className="subtle-tag">{activeTask.center} Center</span>
            </div>
            <h2>{activeTask.title}</h2>
            <p className="preserve">
              {activeTask.description || "No delivery notes added yet."}
            </p>
            <dl className="detail-grid">
              <div>
                <dt>Assigned to</dt>
                <dd>{personName(activeTask.assigneeId)}</dd>
              </div>
              <div>
                <dt>Assigned by</dt>
                <dd>{personName(activeTask.creatorId)}</dd>
              </div>
              <div>
                <dt>Business</dt>
                <dd>{businessName(activeTask.businessId)}</dd>
              </div>
              <div>
                <dt>Target date</dt>
                <dd className={overdue(activeTask) ? "danger" : ""}>
                  {dateLabel(activeTask.dueDate)}
                </dd>
              </div>
              <div>
                <dt>Estimate</dt>
                <dd>{activeTask.estimatedHours} hours</dd>
              </div>
              <div>
                <dt>Priority</dt>
                <dd>{activeTask.priority}</dd>
              </div>
            </dl>
            {activeTask.evidence && (
              <a
                href={activeTask.evidence}
                target="_blank"
                rel="noreferrer"
                className="evidence-link"
              >
                Open delivery evidence ↗
              </a>
            )}
            <div className="detail-actions">
              <button
                className="primary"
                onClick={() => {
                  setDialog({ kind: "task", item: activeTask });
                  setTaskId(null);
                }}
              >
                Update assignment
              </button>
              {activeTask.status === "In review" &&
                (exec ||
                  (activeTask.creatorId === u.id &&
                    activeTask.assigneeId !== u.id)) && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      save(
                        "tasks",
                        { ...activeTask, status: "Done" },
                        "Delivery accepted",
                      )
                    }
                  >
                    Accept delivery
                  </button>
                )}
              <button
                disabled={busy || !!activeTimer}
                onClick={() =>
                  save("time", { taskId: activeTask.id }, "Timer started")
                }
              >
                ◷ Track time
              </button>
            </div>
            <section className="discussion">
              <h3>
                Discussion <span>{activeTask.comments.length}</span>
              </h3>
              {activeTask.comments.map((c) => (
                <article className="comment" key={c.id}>
                  <Avatar person={person(c.authorId)} small />
                  <div>
                    <b>{personName(c.authorId)}</b>
                    <small>{timeLabel(c.createdAt)}</small>
                    <p className="preserve">{c.body}</p>
                  </div>
                </article>
              ))}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const body = new FormData(form).get("body");
                  const result = await save(
                    "comments",
                    { taskId: activeTask.id, body },
                    "Comment shared",
                  );
                  if (result) form.reset();
                }}
              >
                <Input label="Add an update">
                  <textarea
                    name="body"
                    required
                    rows={3}
                    placeholder="Share progress, ask a question, or explain a blocker…"
                  />
                </Input>
                <button className="primary" disabled={busy}>
                  Post update
                </button>
              </form>
            </section>
          </div>
        </SidePanel>
      )}
      {dialog && (
        <SidePanel
          title={
            dialog.kind === "task"
              ? dialog.item
                ? "Update assignment"
                : "Create assignment"
              : dialog.kind === "record"
                ? dialog.item
                  ? "Center record"
                  : `New ${dialog.draft?.module ?? page} record`
                : dialog.kind === "user"
                  ? dialog.item
                    ? "Manage team member"
                    : "Add team member"
                  : dialog.kind === "approval"
                    ? "Request executive approval"
                    : dialog.kind === "decision"
                      ? "Review approval request"
                      : dialog.kind === "message"
                        ? "New team message"
                        : dialog.kind === "business"
                          ? "Business profile"
                          : "Change password"
          }
          close={close}
        >
          <FormContent
            key={`${dialog.kind}-${dialog.item?.id ?? dialog.draft?.module ?? "new"}`}
            kind={dialog.kind}
            item={dialog.item}
            draft={dialog.draft}
            openRelated={(item, draft) =>
              setDialog({ kind: "record", item, draft })
            }
            data={data}
            center={center}
            page={page}
            busy={busy}
            onSave={save}
            close={close}
          />
          {error && (
            <div className="error modal-error" role="alert">
              {error}
            </div>
          )}
        </SidePanel>
      )}
    </div>
  );
}
function FormContent({
  kind,
  item,
  draft,
  openRelated,
  data,
  center,
  page,
  busy,
  onSave,
  close,
}: {
  kind: string;
  item?: Task | WorkRecord | Person | Business | Approval;
  draft?: RecordDraft;
  openRelated: (item?: WorkRecord, draft?: RecordDraft) => void;
  data: Workspace;
  center: string;
  page: string;
  busy: boolean;
  onSave: (action: string, body: unknown, message?: string) => Promise<unknown>;
  close: () => void;
}) {
  const [selectedCenter, setSelectedCenter] = useState(
      (item as Task)?.center ?? (draft ? "Marketing" : center),
    ),
    [selectedRole, setSelectedRole] = useState(
      (item as Person)?.role ?? "TEAM_MEMBER",
    );
  const u = data.user,
    exec = isExecutive(u),
    r = item as WorkRecord | undefined,
    t = item as Task | undefined,
    p = item as Person | undefined;
  const recordModule = r?.module ?? draft?.module ?? page;
  const recordFields = r?.fields ?? draft?.fields ?? {};
  const reviewSource =
    kind === "decision"
      ? data.records.find(
          (record) => record.id === (item as Approval)?.recordId,
        )
      : undefined;
  const locked =
    kind === "record" &&
    !!r &&
    (["In review", "Approved"].includes(r.status) ||
      r.fields?.publicationStatus === "Posted" ||
      !canCenter(u, r.center));
  const taskManager =
    exec ||
    (manages(u) &&
      (canCenter(u, selectedCenter) ||
        (u.role === "OPERATIONS_MANAGER" &&
          !["Executive", "HR", "Finance"].includes(selectedCenter))));
  const userSelect = (name: string, value: string | undefined, all = false) => (
    <select name={name} defaultValue={value ?? u.id} required>
      {data.users
        .filter(
          (p) => p.active && (all || canCenter(p, selectedCenter) || exec),
        )
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {p.center}
          </option>
        ))}
    </select>
  );
  const businessSelect = (value: string | null | undefined) => (
    <Input label="Business">
      <select
        name="businessId"
        value={data.activeBusinessId}
        onChange={() => {}}
      >
        {data.businesses
          .filter((b) => b.id === data.activeBusinessId)
          .map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
      </select>
    </Input>
  );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      b: Record<string, unknown> = Object.fromEntries(form);
    if (item) b.id = item.id;
    if (kind === "task") {
      b.version = t?.version;
      b.estimatedHours = Number(b.estimatedHours);
      if (t && !taskManager)
        Object.assign(b, {
          title: t.title,
          description: t.description,
          center: t.center,
          assigneeId: t.assigneeId,
          businessId: t.businessId,
          dueDate: t.dueDate,
          priority: t.priority,
          estimatedHours: t.estimatedHours,
        });
      await onSave("tasks", b, "Assignment shared with the team");
    }
    if (kind === "record") {
      const fields: Record<string, unknown> = {};
      for (const [key, v] of form.entries())
        if (key.startsWith("field:")) fields[key.slice(6)] = v;
      if (recordModule === "Content Studio") {
        const platforms = form.getAll("field:platforms");
        if (platforms.length) fields.platforms = platforms;
        delete fields.channel;
      }
      await onSave(
        "records",
        {
          ...b,
          fields,
          center: selectedCenter,
          module: recordModule,
          version: r?.version,
          archived: r?.archived ?? false,
        },
        "Center record saved",
      );
    }
    if (kind === "user")
      await onSave(
        "users",
        {
          ...b,
          center: roleCenter[selectedRole] ?? b.center,
          role: selectedRole,
          centerAccess: exec
            ? form.getAll("centerAccess")
            : (p?.centerAccess ?? []),
          active: b.active === "true",
        },
        "Team member saved",
      );
    if (kind === "business")
      await onSave("businesses", b, "Business profile saved");
    if (kind === "message")
      await onSave("messages", b, "Message delivered to the team inbox");
    if (kind === "approval")
      await onSave(
        "approvals",
        { ...b, recordId: r?.module ? r.id : undefined },
        "Request sent to the executive",
      );
    if (kind === "decision")
      await onSave("decisions", b, "Decision shared with the requester");
    if (kind === "password") {
      if (b.password !== b.confirmPassword) {
        e.currentTarget
          .querySelector<HTMLInputElement>('[name="confirmPassword"]')
          ?.setCustomValidity("Passwords must match");
        e.currentTarget.reportValidity();
        return;
      }
      const result = await onSave(
        "password",
        b,
        "Password changed. Sign in again.",
      );
      if (result) location.reload();
    }
  }
  return (
    <form className="edit-form" onSubmit={submit}>
      {kind === "task" && (
        <>
          <Input label="Assignment title">
            <input
              name="title"
              defaultValue={t?.title}
              required
              maxLength={200}
              disabled={!!t && !taskManager}
              autoFocus
            />
          </Input>
          <Input label="Outcome and delivery details">
            <textarea
              name="description"
              rows={4}
              defaultValue={t?.description}
              disabled={!!t && !taskManager}
            />
          </Input>
          <div className="form-grid">
            <Input label="Center">
              <select
                name="center"
                value={selectedCenter}
                onChange={(e) => setSelectedCenter(e.target.value)}
                disabled={!!t && !taskManager}
              >
                {(exec
                  ? centers
                  : u.role === "OPERATIONS_MANAGER"
                    ? centers.filter(
                        (c) => !["Executive", "HR", "Finance"].includes(c),
                      )
                    : availableCenters(u)
                ).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Input>
            <Input label="Accountable person">
              {t && !taskManager ? (
                <input
                  value={
                    data.users.find((p) => p.id === t.assigneeId)?.name ?? ""
                  }
                  disabled
                />
              ) : (
                userSelect(
                  "assigneeId",
                  t?.assigneeId ??
                    data.users.find(
                      (p) => p.center === selectedCenter && p.active,
                    )?.id,
                  exec || u.role === "OPERATIONS_MANAGER",
                )
              )}
            </Input>
          </div>
          {(!t || taskManager) && businessSelect(t?.businessId)}
          <div className="form-grid">
            <Input label="Target date">
              <input
                type="date"
                name="dueDate"
                defaultValue={dateValue(t?.dueDate)}
                disabled={!!t && !taskManager}
              />
            </Input>
            <Input label="Estimate (hours)">
              <input
                type="number"
                min="0"
                step="0.25"
                name="estimatedHours"
                defaultValue={t?.estimatedHours ?? 0}
                disabled={!!t && !taskManager}
              />
            </Input>
            <Input label="Status">
              <select name="status" defaultValue={t?.status ?? "To do"}>
                {taskStatuses
                  .filter(
                    (s) =>
                      s !== "Done" ||
                      t?.status === "Done" ||
                      (t?.status === "In review" &&
                        (exec ||
                          (t.creatorId === u.id && t.assigneeId !== u.id))),
                  )
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </Input>
            <Input label="Priority">
              <select
                name="priority"
                defaultValue={t?.priority ?? "Normal"}
                disabled={!!t && !taskManager}
              >
                {["Low", "Normal", "High", "Critical"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Input>
          </div>
          <Input label="Delay / blocker reason">
            <textarea
              name="delayReason"
              defaultValue={t?.delayReason}
              rows={2}
            />
          </Input>
          <Input
            label="Delivery evidence URL"
            hint="Submit for review when your work is ready. The assigning manager or executive accepts delivery."
          >
            <input
              type="url"
              name="evidence"
              defaultValue={t?.evidence}
              placeholder="https://"
            />
          </Input>
        </>
      )}
      {kind === "record" && (
        <>
          {r?.module === "Content Studio" && <ContentPreview record={r} />}
          {r && (
            <RecordLinks
              record={r}
              data={data}
              open={
                canCenter(u, "Marketing") && manages(u)
                  ? openRelated
                  : undefined
              }
            />
          )}
          <div className="record-form-context">
            <span className="subtle-tag">
              {selectedCenter} · {r?.module ?? page}
            </span>
            {r && <Badge value={r.status} />}
          </div>
          {locked && (
            <div className="info">
              This record is locked{" "}
              {r?.status === "Approved" ? "after approval" : "during review"}.
              Create a new record for a revision.
            </div>
          )}
          <fieldset disabled={locked}>
            <Input label="Title">
              <input
                name="title"
                required
                maxLength={200}
                defaultValue={r?.title ?? draft?.title}
                autoFocus
              />
            </Input>
            <Input label="Description and expected outcome">
              <textarea
                name="description"
                rows={3}
                defaultValue={r?.description}
              />
            </Input>
            {businessSelect(r?.businessId)}
            <div className="form-grid">
              <Input label="Accountable person">
                {userSelect("ownerId", r?.ownerId)}
              </Input>
              <Input label="Target date">
                <input
                  type="date"
                  name="dueDate"
                  defaultValue={dateValue(r?.dueDate ?? draft?.dueDate)}
                />
              </Input>
            </div>
            {(moduleFields[recordModule] ?? [])
              .filter(
                (field) =>
                  !(
                    recordModule === "Content Studio" && field.key === "channel"
                  ),
              )
              .map((f) => (
                <Input key={f.key} label={f.label}>
                  {f.type === "platforms" ? (
                    <select
                      name={`field:${f.key}`}
                      multiple
                      defaultValue={String(
                        recordFields.platforms || recordFields.channel || "",
                      )
                        .split(", ")
                        .filter(Boolean)}
                      size={4}
                    >
                      {socialPlatforms.map((platform) => (
                        <option key={platform}>{platform}</option>
                      ))}
                    </select>
                  ) : f.linkedModule ? (
                    <select
                      name={`field:${f.key}`}
                      defaultValue={recordFields[f.key] ?? ""}
                      required={f.required}
                    >
                      <option value="">Select {f.label.toLowerCase()}</option>
                      {data.records
                        .filter(
                          (entry) =>
                            entry.module === f.linkedModule && !entry.archived,
                        )
                        .map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.title}
                          </option>
                        ))}
                    </select>
                  ) : f.type === "user" ? (
                    <select
                      name={`field:${f.key}`}
                      defaultValue={recordFields[f.key] ?? u.id}
                      required={f.required}
                    >
                      {data.users.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name} · {p.center}
                        </option>
                      ))}
                    </select>
                  ) : f.options ? (
                    <select
                      name={`field:${f.key}`}
                      defaultValue={recordFields[f.key] ?? f.options[0]}
                      required={f.required}
                    >
                      {f.options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : f.type === "textarea" ? (
                    <textarea
                      name={`field:${f.key}`}
                      defaultValue={recordFields[f.key] ?? ""}
                      required={f.required}
                      rows={4}
                    />
                  ) : (
                    <input
                      type={f.type ?? "text"}
                      name={`field:${f.key}`}
                      defaultValue={recordFields[f.key] ?? ""}
                      required={f.required}
                      min={f.key === "rating" ? 1 : 0}
                      max={
                        f.key === "rating"
                          ? 5
                          : f.key === "progress"
                            ? 100
                            : undefined
                      }
                      step={f.type === "number" ? "any" : undefined}
                    />
                  )}
                </Input>
              ))}
            {r?.fields.grossPay !== undefined && (
              <div className="info">
                Calculated gross pay: ${Number(r.fields.grossPay).toFixed(2)}.
                This records a calculation; it does not transfer funds.
              </div>
            )}
            <Input label="Status">
              <select
                name="status"
                defaultValue={
                  locked
                    ? "Draft"
                    : r?.status === "Rejected"
                      ? "Draft"
                      : (r?.status ?? "Draft")
                }
              >
                {["Draft", "Active", "Completed"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Input>
          </fieldset>
        </>
      )}
      {kind === "user" && (
        <>
          <div className="form-grid">
            <Input label="Full name">
              <input
                name="name"
                defaultValue={p?.name}
                required
                maxLength={120}
              />
            </Input>
            <Input label="Work email">
              <input
                name="email"
                type="email"
                defaultValue={p?.email}
                required
              />
            </Input>
          </div>
          <Input label="Job title">
            <input name="title" defaultValue={p?.title} />
          </Input>
          <div className="form-grid">
            <Input label="Access role">
              <select
                name="role"
                value={selectedRole}
                onChange={(e) => {
                  setSelectedRole(e.target.value);
                  if (roleCenter[e.target.value])
                    setSelectedCenter(roleCenter[e.target.value]);
                }}
              >
                {(exec ? roles : ["TEAM_MEMBER"]).map((s) => (
                  <option key={s} value={s}>
                    {roleLabel(s)}
                  </option>
                ))}
              </select>
            </Input>
            <Input label="Home center">
              <select
                name="center"
                value={roleCenter[selectedRole] ?? selectedCenter}
                onChange={(e) => setSelectedCenter(e.target.value)}
                disabled={!!roleCenter[selectedRole]}
              >
                {centers.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Input>
            <Input label="Weekly capacity (hours)">
              <input
                type="number"
                min="0"
                max="168"
                name="weeklyHours"
                defaultValue={p?.weeklyHours ?? 40}
                required
              />
            </Input>
            <Input label="Access to this business">
              <select
                name="active"
                defaultValue={p?.active === false ? "false" : "true"}
              >
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </select>
            </Input>
          </div>
          {exec && (
            <fieldset className="access-grants">
              <legend>Additional center access</legend>
              {centers
                .filter(
                  (c) => c !== (roleCenter[selectedRole] ?? selectedCenter),
                )
                .map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      name="centerAccess"
                      value={c}
                      defaultChecked={p?.centerAccess?.includes(c)}
                    />{" "}
                    {c}
                  </label>
                ))}
            </fieldset>
          )}
          <Input
            label={
              p ? "Reset password (leave blank to keep)" : "Initial password"
            }
            hint="At least 12 characters. Updating a user signs them out of existing sessions."
          >
            <input
              type="password"
              name="password"
              minLength={12}
              required={!p}
              disabled={!!p && !exec}
              autoComplete="new-password"
            />
          </Input>
        </>
      )}
      {kind === "business" && (
        <>
          <Input label="Business name">
            <input
              name="name"
              defaultValue={(item as Business)?.name}
              required
              maxLength={200}
            />
          </Input>
          <Input label="Industry">
            <input
              name="industry"
              defaultValue={(item as Business)?.industry}
              required
              maxLength={200}
            />
          </Input>
          <Input label="Business description">
            <textarea
              name="description"
              defaultValue={(item as Business)?.description}
              rows={4}
            />
          </Input>
        </>
      )}
      {kind === "message" && (
        <>
          <Input label="To">
            <select
              name="recipientId"
              defaultValue={
                item?.id ??
                data.users.find((p) => p.id !== u.id && p.active)?.id
              }
              required
            >
              {data.users
                .filter((p) => p.id !== u.id && p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.center}
                  </option>
                ))}
            </select>
          </Input>
          <Input label="Subject">
            <input name="subject" required maxLength={200} />
          </Input>
          <Input label="Message">
            <textarea name="body" rows={7} required />
          </Input>
        </>
      )}
      {kind === "approval" && (
        <>
          <Input label="Request title">
            <input
              name="title"
              defaultValue={r?.module ? `Review: ${r.title}` : ""}
              required
              maxLength={200}
            />
          </Input>
          <Input label="Decision needed and supporting details">
            <textarea
              name="description"
              defaultValue={
                r?.module
                  ? `${r.description}\n\n${Object.entries(r.fields)
                      .map(
                        ([k, v]) =>
                          `${moduleFields[r.module]?.find((f) => f.key === k)?.label ?? k}: ${v}`,
                      )
                      .join("\n")}`
                  : ""
              }
              rows={6}
              required
            />
          </Input>
          <Input
            label={
              r?.center === "Marketing" && r?.module !== "Email Campaigns"
                ? "Executive or operations reviewer"
                : "Executive reviewer"
            }
          >
            <select name="approverId" required>
              {data.users
                .filter(
                  (p) =>
                    p.active &&
                    (p.role === "EXECUTIVE" ||
                      (r?.center === "Marketing" &&
                        p.role === "OPERATIONS_MANAGER" &&
                        r?.module !== "Email Campaigns")) &&
                    p.id !== u.id,
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </Input>
          {r?.module && (
            <div className="info">
              Submitting locks this record until a decision is made. The
              decision updates the record and notifies you.
            </div>
          )}
        </>
      )}
      {kind === "decision" && (
        <>
          <h3>{(item as Approval)?.title}</h3>
          {reviewSource?.module === "Content Studio" && (
            <ContentPreview record={reviewSource} />
          )}
          {reviewSource?.module === "Content Studio" &&
            reviewSource.fields.reviewStage === "Finished creative" && (
              <label className="checkbox-row">
                <input type="checkbox" name="ctaVerified" /> I verified the call
                to action and lead-magnet link.
              </label>
            )}
          {reviewSource?.module === "Email Campaigns" && (
            <div className="info">
              <strong>{reviewSource.fields.subject}</strong>
              <p className="preserve">{reviewSource.fields.body}</p>
              <small>{reviewSource.fields.audience}</small>
            </div>
          )}
          <p className="preserve">{(item as Approval)?.description}</p>
          <Input label="Decision">
            <select name="status">
              <option>Approved</option>
              <option>Rejected</option>
            </select>
          </Input>
          <Input label="Decision rationale">
            <textarea name="decisionNote" required rows={5} />
          </Input>
        </>
      )}
      {kind === "password" && (
        <>
          <Input label="Current password">
            <input
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
            />
          </Input>
          <Input label="New password">
            <input
              name="password"
              type="password"
              minLength={12}
              required
              autoComplete="new-password"
            />
          </Input>
          <Input label="Confirm new password">
            <input
              name="confirmPassword"
              type="password"
              minLength={12}
              required
              autoComplete="new-password"
              onChange={(e) => e.target.setCustomValidity("")}
            />
          </Input>
        </>
      )}
      <div className="form-actions">
        {kind === "record" && r && !locked && (
          <button
            type="button"
            className="archive-button"
            disabled={busy}
            onClick={() =>
              onSave(
                "records",
                {
                  ...r,
                  archived: !r.archived,
                  status: r.status === "Rejected" ? "Draft" : r.status,
                },
                r.archived ? "Record restored" : "Record archived",
              )
            }
          >
            {r.archived ? "Restore" : "Archive"}
          </button>
        )}
        <button type="button" onClick={close}>
          Close
        </button>
        {!locked && (
          <button className="primary" disabled={busy}>
            {busy
              ? "Saving…"
              : kind === "message"
                ? "Send message"
                : kind === "approval"
                  ? "Submit request"
                  : kind === "decision"
                    ? "Confirm decision"
                    : "Save changes"}
          </button>
        )}
      </div>
    </form>
  );
}
