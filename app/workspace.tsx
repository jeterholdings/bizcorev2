"use client";
import { TaskCollaboration, TaskStatusSettings } from "./task-collaboration";
import {
  taskAssignees,
  canAcceptTask,
  defaultStatusOptions,
  submissionStatus,
} from "../lib/task-collaboration";
import { PersonalDashboard, personalSidebar } from "./personal-dashboard";
import {
  PersonalProfile,
  TaskIntegrationSettings,
  ZohoMailbox,
} from "./personal-account";
import type { CardRow } from "../lib/personal-workspace";
import { PeopleWorkflows } from "./people-workflows";
import { WorkspaceConfiguration } from "./workspace-configuration";
import { moduleEnabled } from "@/lib/workspace-capabilities";
import { FinanceCenter } from "./finance-center";
import { FunctionRecords, functionRecordGroup } from "./function-records";
import { MarketingCenter } from "./marketing-center";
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
  isExecutive,
  manages,
  availableCenters,
  canCenter,
  canAction,
  canTask,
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
function taskMatchesStatus(task: Task, filter: string) {
  const open = !["Done", "Cancelled"].includes(task.status);
  if (filter.startsWith("label:"))
    return (task.statusLabel || task.status) === filter.slice(6);
  if (filter === "Changes requested")
    return (
      ["Changes requested", "Rejected"].includes(task.reviewOutcome ?? "") &&
      open &&
      task.status !== "In review"
    );
  if (filter === "Open") return open;
  if (filter === "Overdue") return open && overdue(task);
  if (filter === "Exceptions")
    return open && (overdue(task) || task.status === "Blocked");
  return !filter || task.status === filter || task.statusLabel === filter;
}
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
import { centerFunctionLinks, customerPages } from "@/lib/role-navigation";
import { FunctionNavigation } from "./function-navigation";
import { industryProfile } from "@/lib/industries";
import {
  OperationsWorkDelivery,
  type DeliveryView,
} from "./operations-work-delivery";
import { OperationsProcesses } from "./operations-processes";
import { OperationsIssues } from "./operations-issues";
import { TaskProcessChecklist } from "./task-process-checklist";
import {
  isProject,
  projectModule,
  processModule,
  issueModule,
  deliveryModules,
} from "@/lib/operations-center";
import { GoalProgress } from "./goal-progress";
import { ExecutiveGoals } from "./executive-goals";
import { ExecutiveDecisions } from "./executive-decisions";
import { ExecutiveAttention } from "./executive-attention";
import {
  goalModules,
  linkedIds,
  isGoal,
  decisionKinds,
  executivePriorities,
} from "@/lib/executive";
import { OperationsWorkspace, operationsPages } from "./operations-workspace";
import { RevisionWorkspace, revisionPages } from "./revision-workspace";
export default function App({
  demoAccounts = [],
}: {
  demoAccounts?: readonly DemoAccount[];
}) {
  const loadVersion = useRef(0);
  const [timeNotes, setTimeNotes] = useState<Record<string, string>>({});
  const [attendanceNote, setAttendanceNote] = useState<string | undefined>(
    undefined,
  );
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
    [personalWork, setPersonalWork] = useState(false),
    [operationsView, setOperationsView] = useState<DeliveryView>("Assignments"),
    [operationsFocus, setOperationsFocus] = useState<string | null>(null),
    [serviceCaseFocus, setServiceCaseFocus] = useState<string | undefined>(
      undefined,
    ),
    [taskCenter, setTaskCenter] = useState(""),
    [goalFocus, setGoalFocus] = useState<string | null>(null),
    [contactFocus, setContactFocus] = useState<string | undefined>(),
    [decisionFocus, setDecisionFocus] = useState<string | null>(null),
    [calendarCenter, setCalendarCenter] = useState(""),
    [calendarLayer, setCalendarLayer] = useState("All"),
    [profileId, setProfileId] = useState<string | null>(null),
    [mobile, setMobile] = useState(false);
  const [dialog, setDialog] = useState<{
      kind: string;
      item?: Task | WorkRecord | Person | Business | Approval;
      taskId?: string;
      draft?: RecordDraft;
      project?: WorkRecord;
      process?: WorkRecord;
      processRunKey?: string;
      requestKind?: string;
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
        if (d.portalOnly) {
          window.location.assign(
            `/team?businessId=${encodeURIComponent(d.activeBusinessId)}`,
          );
          return;
        }
        activeBusinessHeader = d.activeBusinessId;
        setAccount(null);
        setData(d);
        if (initial) {
          setCenter(isExecutive(d.user) ? "Executive" : d.user.center);
          setProfileId(null);
          setCalendarCenter("");
          setCalendarLayer("All");
          setPage("Overview");
          setPersonalWork(false);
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
            if (d.portalOnly) {
              window.location.assign(
                `/team?businessId=${encodeURIComponent(d.activeBusinessId)}`,
              );
              return;
            }
            activeBusinessHeader = d.activeBusinessId;
            setAccount(null);
            setData(d);
            setCenter(isExecutive(d.user) ? "Executive" : d.user.center);
            setProfileId(null);
            setCalendarCenter("");
            setCalendarLayer("All");
            setPage("Overview");
            setPersonalWork(false);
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
  useEffect(() => {
    if (!data || availableCenters(data.user).some((value) => value === center))
      return;
    setCenter(isExecutive(data.user) ? "Executive" : data.user.center);
    setPage("Overview");
    setPersonalWork(false);
    setDialog(null);
    setTaskId(null);
    setMobile(false);
  }, [data, center]);
  useEffect(() => {
    setAttendanceNote(undefined);
  }, [
    data?.attendance.find(
      (entry) => entry.userId === data.user.id && !entry.endedAt,
    )?.id,
  ]);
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
      const payload =
        action === "tasks" && body && typeof body === "object"
          ? Object.fromEntries(
              Object.entries(body).filter(([key]) =>
                [
                  "id",
                  "title",
                  "description",
                  "center",
                  "businessId",
                  "assigneeId",
                  "assigneeIds",
                  "parentTaskId",
                  "status",
                  "priority",
                  "dueDate",
                  "estimatedHours",
                  "evidence",
                  "delayReason",
                  "version",
                  "processId",
                  "processVersion",
                  "processRunKey",
                  "projectId",
                  "projectVersion",
                ].includes(key),
              ),
            )
          : body;
      const result = await request(action, payload);
      if (action === "businesses" && !(body as { id?: string }).id) {
        await reload(true, result.id);
        setPage("Overview");
        setPersonalWork(false);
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
    setOperationsView(
      p === projectModule
        ? "Projects"
        : deliveryModules.includes(p)
          ? "Delivery"
          : "Assignments",
    );
    setOperationsFocus(null);
    setServiceCaseFocus(undefined);
    setContactFocus(undefined);
    setTaskCenter("");
    setGoalFocus(null);
    setDecisionFocus(null);
    setPersonalWork(false);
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
  const workflowOptions = data.taskStatusOptions ?? defaultStatusOptions;
  const centerTasks = (
      view === "Archived" ? (data.archivedTasks ?? []) : data.tasks
    ).filter(
      (t) =>
        personalWork ||
        page === "Cross-center Work" ||
        (center === "Operations" &&
          [
            "Tasks & Workload",
            "Cross-center Work",
            projectModule,
            ...deliveryModules,
          ].includes(page)) ||
        (exec && center === "Executive") ||
        t.center === center ||
        taskAssignees(t).includes(u.id) ||
        (manages(u) && taskAssignees(t).some((id) => u.teamIds?.includes(id))),
    ),
    openTasks = centerTasks.filter(
      (t) => !["Done", "Cancelled"].includes(t.status),
    );
  const filteredTasks = centerTasks.filter(
    (t) =>
      (!personalWork || taskAssignees(t).includes(u.id)) &&
      (!taskCenter || t.center === taskCenter) &&
      (!search ||
        `${t.title} ${t.description} ${taskAssignees(t).map(personName).join(" ")}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!businessFilter || t.businessId === businessFilter) &&
      taskMatchesStatus(t, statusFilter) &&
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
  const activeTask = [...data.tasks, ...(data.archivedTasks ?? [])].find(
    (t) => t.id === taskId,
  );
  const executiveGoalPage =
    center === "Executive" && goalModules.includes(page);
  const executiveDecisionPage =
    page === "Approvals" ||
    (center === "Executive" && page === "Executive Affairs");
  const operationsWorkPage =
    center === "Operations" &&
    !personalWork &&
    [
      "Tasks & Workload",
      "Cross-center Work",
      projectModule,
      ...deliveryModules,
    ].includes(page);
  const operationsProcessPage =
    center === "Operations" && page === processModule;
  const operationsIssuePage = center === "Operations" && page === issueModule;
  const operationsToolPage =
    center === "Operations" &&
    [
      "Service Workflows",
      "Weekly Delivery",
      "Planning Horizon",
      "Import Assignments",
    ].includes(page);
  const operationsPrimary =
    operationsWorkPage || operationsProcessPage || operationsIssuePage;
  const attendanceEnabled = moduleEnabled(
    data.businesses.find((b) => b.id === data.activeBusinessId)
      ?.workspaceConfig,
    "Attendance Tracking",
  );
  const marketingPrimary =
    center === "Marketing" &&
    ["Brand Portfolio", "Campaign Studio", "Analytics & Insights"].includes(
      page,
    );
  const functionRecordsPage = !!functionRecordGroup(center, page);
  const financePrimary =
    center === "Finance" &&
    [
      "Finance Register",
      "Balances Due",
      "Cash Movements",
      "Budget Plans",
      "Reports",
    ].includes(page);
  const peopleWorkflowPage =
    center === "HR" &&
    ["Talent Management", "Hiring Roles", "Workforce"].includes(page);
  const isModule =
    !peopleWorkflowPage &&
    !financePrimary &&
    !functionRecordsPage &&
    !marketingPrimary &&
    !executiveGoalPage &&
    !executiveDecisionPage &&
    !operationsPrimary &&
    modules[center]?.includes(page) &&
    !guidedMarketingModules.includes(page);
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
  function pagesForCenter(value: string) {
    if (!canCenter(u, value)) return [];
    return [
      ...new Set([
        ...operationsPages(
          u,
          value,
          data!.isBusinessOwner,
          businessProfile.key,
        ),
        ...(modules[value] ?? []).filter(
          (p) =>
            !guidedMarketingModules.includes(p) &&
            moduleEnabled(
              data!.businesses.find((b) => b.id === data!.activeBusinessId)
                ?.workspaceConfig,
              p,
            ),
        ),
        ...revisionPages(u, value).filter((p) =>
          moduleEnabled(
            data!.businesses.find((b) => b.id === data!.activeBusinessId)
              ?.workspaceConfig,
            p,
          ),
        ),
        "Tasks & Workload",
        "Reports",
        ...(value === "HR" ? ["Team"] : []),
        ...(exec ||
        u.role === "OPERATIONS_MANAGER" ||
        u.role === "TECHNOLOGY_LEAD"
          ? ["Import Assignments"]
          : []),
        ...(value === "Operations" && (exec || u.role === "OPERATIONS_MANAGER")
          ? ["Cross-center Work"]
          : []),
        ...(value === "Executive" ? ["Approvals"] : []),
        ...(data!.isBusinessOwner &&
        value === "Operations" &&
        businessProfile.key === "tax"
          ? ["ATD Operations"]
          : []),
      ]),
    ];
  }
  const roleCenters = availableCenters(u);
  const sidebarFunctions = centerFunctionLinks(center, pagesForCenter(center));
  const currentFunction = sidebarFunctions.find((item) =>
    item.related.includes(page),
  );
  const pageLabel = personalWork
    ? "My work"
    : page === "Overview"
      ? "Home"
      : page === "Center Home"
        ? `${center} overview`
        : operationsWorkPage
          ? "Work & delivery"
          : operationsProcessPage
            ? "Processes"
            : operationsIssuePage
              ? "Issues & risks"
              : executiveGoalPage
                ? "Goals & priorities"
                : executiveDecisionPage && exec
                  ? "Decisions"
                  : page === "Clients"
                    ? "Customers"
                    : page === "Leads"
                      ? "Prospects"
                      : page === "Approvals" && exec
                        ? "Decisions"
                        : currentFunction?.page === page
                          ? currentFunction.label
                          : page;
  const openCenter = (value: string) => {
    setCenter(value);
    navigate("Center Home");
  };
  const openPersonalWork = () => {
    navigate("Tasks & Workload");
    setPersonalWork(true);
  };
  const openHome = () => {
    setCenter(exec ? "Executive" : u.center);
    navigate("Overview");
  };
  const openFunction = (value: string, destination: string) => {
    setCenter(value);
    navigate(destination);
  };
  const openGoal = (id?: string) => {
    openFunction("Executive", "Business Strategy");
    setGoalFocus(id ?? null);
  };
  const openCustomer = (contact: Workspace["contacts"][number]) => {
    openFunction(
      roleCenters.find((value) => pagesForCenter(value).includes("Clients")) ??
        center,
      contact.stage === "Client" ? "Clients" : "Leads",
    );
    setContactFocus(contact.id);
  };
  const openDecision = (id?: string) => {
    if (exec) setCenter("Executive");
    navigate("Approvals");
    setDecisionFocus(id ?? null);
  };
  const openOperationsRecord = (record: WorkRecord) => {
    setCenter("Operations");
    navigate(
      isProject(record) || deliveryModules.includes(record.module)
        ? "Tasks & Workload"
        : record.module,
    );
    if (isProject(record)) setOperationsView("Projects");
    else if (deliveryModules.includes(record.module))
      setOperationsView("Delivery");
    setOperationsFocus(record.id);
  };
  const operationsTool = (destination: string, id?: string) => {
    navigate(destination);
    setServiceCaseFocus(id);
  };
  const startProcess = (record: WorkRecord) =>
    setDialog({
      kind: "task",
      process: record,
      processRunKey: crypto.randomUUID(),
    });
  const openSourceRecord = (record: WorkRecord) => {
    if (
      canCenter(u, "Operations") &&
      (isProject(record) ||
        (record.center === "Operations" &&
          [processModule, issueModule, ...deliveryModules].includes(
            record.module,
          )))
    )
      openOperationsRecord(record);
    else if (isGoal(record) && exec) openGoal(record.id);
    else if (isGoal(record) && record.ownerId === u.id)
      setDialog({ kind: "goal-progress", item: record });
    else setDialog({ kind: "record", item: record });
  };
  const openNotification = async (
    notification: Workspace["notifications"][number],
  ) => {
    await save("read", { id: notification.id }, "Notification read");
    setShowNotifications(false);
    if (
      notification.approvalId &&
      data!.approvals.some(
        (approval) => approval.id === notification.approvalId,
      )
    )
      openDecision(`request:${notification.approvalId}`);
    else if (
      notification.recordId &&
      data!.records.some((record) => record.id === notification.recordId)
    )
      openSourceRecord(
        data!.records.find((record) => record.id === notification.recordId)!,
      );
    else if (notification.taskId) setTaskId(notification.taskId);
  };
  const crmPages = [
    ...new Set(roleCenters.flatMap((value) => pagesForCenter(value))),
  ].filter((p) => customerPages.includes(p));
  const personalConfig = data.personalWorkspace?.config;
  const sidebarRank = (id: string) => {
    const index = personalConfig?.sidebar.order.indexOf(id) ?? -1;
    return index < 0 ? 10000 : index;
  };
  const personalSidebarChoices = exec
    ? [
        ...centerFunctionLinks("Executive", pagesForCenter("Executive")).map(
          (link) => ({
            id: `Executive|${link.page}`,
            label: link.label,
            center: "Executive",
          }),
        ),
        ...roleCenters
          .filter((value) => value !== "Executive")
          .map((value) => ({
            id: `${value}|@center`,
            label: value === "HR" ? "People / HR" : value,
            center: value,
          })),
      ]
    : roleCenters.flatMap((value) =>
        centerFunctionLinks(value, pagesForCenter(value)).map((link) => ({
          id: `${value}|${link.page}`,
          label: link.label,
          center: value,
        })),
      );
  const orderedRoleCenters = [...roleCenters].sort((a, b) => {
    const rank = (value: string) =>
      Math.min(
        10000,
        ...(personalConfig?.sidebar.order.map((id, index) =>
          id.startsWith(`${value}|`) ? index : 10000,
        ) ?? []),
      );
    return rank(a) - rank(b);
  });
  const openDashboardRow = (row: CardRow) => {
    if (row.type === "task") setTaskId(row.id);
    else if (row.type === "record") {
      const record = data.records.find((item) => item.id === row.id);
      if (record) openSourceRecord(record);
    } else if (row.type === "approval") {
      const approval = data.approvals.find((item) => item.id === row.id);
      if (approval) setDialog({ kind: "decision", item: approval });
    } else openFunction("Finance", "Invoices");
  };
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
              <th>Assigned to</th>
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
                    <span>{taskAssignees(t).map(personName).join(", ")}</span>
                  </div>
                </td>
                <td>
                  <select
                    aria-label={`Status for ${t.title}`}
                    value={t.statusLabel || t.status}
                    disabled={
                      busy ||
                      t.archived ||
                      !(taskAssignees(t).includes(u.id) || exec || manages(u))
                    }
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      save(
                        "tasks",
                        {
                          ...t,
                          status: submissionStatus(
                            e.target.value,
                            workflowOptions,
                            u,
                            t,
                          ),
                        },
                        "Task status updated",
                      )
                    }
                  >
                    {workflowOptions.map((option) => (
                      <option key={option.name} value={option.name}>
                        {option.name}
                        {option.state === "Done" &&
                        t.status !== "Done" &&
                        !(t.status === "In review" && canAcceptTask(u, t))
                          ? " — submit for review"
                          : ""}
                      </option>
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
      onClick={() => (title === "Overview" ? openHome() : navigate(title))}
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
        <small className="nav-label">
          {exec ? "BUSINESS OVERSIGHT" : "YOUR WORKSPACE"}
        </small>
        <nav aria-label="Main navigation">
          {navButton("Overview", "grid", "Home")}
          {exec ? (
            <>
              {personalSidebar(
                centerFunctionLinks("Executive", pagesForCenter("Executive")),
                "Executive",
                data.personalWorkspace?.config,
              ).map((item) => (
                <button
                  key={item.label}
                  className={`nav-item ${center === "Executive" && item.related.includes(page) ? "active" : ""}`}
                  aria-current={
                    center === "Executive" && item.related.includes(page)
                      ? "page"
                      : undefined
                  }
                  onClick={() => openFunction("Executive", item.page)}
                >
                  <Icon
                    name={item.page === "Approvals" ? "approval" : "tasks"}
                  />
                  <span>{item.label}</span>
                </button>
              ))}
              {roleCenters
                .filter(
                  (c) =>
                    c !== "Executive" &&
                    !personalConfig?.sidebar.hidden.includes(`${c}|@center`),
                )
                .sort(
                  (a, b) =>
                    sidebarRank(`${a}|@center`) - sidebarRank(`${b}|@center`),
                )
                .map((value) => (
                  <button
                    key={value}
                    className={`nav-item ${center === value && !["Overview", "Inbox", "Calendar", "Calendar Planning", "Settings", "Team"].includes(page) && !personalWork && !customerPages.includes(page) ? "active" : ""}`}
                    aria-current={
                      center === value && page === "Center Home"
                        ? "page"
                        : undefined
                    }
                    onClick={() => openCenter(value)}
                  >
                    <Icon name="grid" />
                    <span>
                      {personalConfig?.sidebar.labels[`${value}|@center`] ||
                        (value === "HR" ? "People / HR" : value)}
                    </span>
                  </button>
                ))}
            </>
          ) : (
            orderedRoleCenters.map((value) => {
              const links = personalSidebar(
                centerFunctionLinks(value, pagesForCenter(value)),
                value,
                data.personalWorkspace?.config,
              );
              const renderLink = (destination: string) => {
                const item = links.find((link) => link.page === destination)!;
                const active =
                  !personalWork &&
                  center === value &&
                  item.related.includes(page);
                return (
                  <button
                    key={destination}
                    className={`nav-item ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => openFunction(value, destination)}
                  >
                    <Icon name="grid" />
                    <span>{item.label}</span>
                  </button>
                );
              };
              return roleCenters.length > 1 ? (
                <SidebarWorkspaceGroup
                  key={`${data.activeBusinessId}-${value}`}
                  label={value === "HR" ? "People / HR" : value}
                  pages={links.map((item) => item.page)}
                  current={
                    center === value && !personalWork
                      ? (currentFunction?.page ?? page)
                      : ""
                  }
                  renderPage={renderLink}
                />
              ) : (
                <section key={value} aria-label={`${value} functions`}>
                  {links.map((item) => renderLink(item.page))}
                </section>
              );
            })
          )}
          <small className="nav-label">SHARED TOOLS</small>
          {crmPages.length > 0 && (
            <button
              className={`nav-item ${customerPages.includes(page) ? "active" : ""}`}
              aria-current={customerPages.includes(page) ? "page" : undefined}
              onClick={() =>
                openFunction(
                  roleCenters.find((value) =>
                    pagesForCenter(value).includes("Clients"),
                  ) ?? center,
                  "Clients",
                )
              }
            >
              <Icon name="team" />
              <span>Customers</span>
            </button>
          )}
          <button
            className={`nav-item ${personalWork ? "active" : ""}`}
            aria-current={personalWork ? "page" : undefined}
            onClick={openPersonalWork}
          >
            <Icon name="tasks" />
            <span>My work</span>
          </button>
          {navButton("Calendar", "calendar")}
          {navButton("Inbox", "message")}
        </nav>
        <div className="sidebar-bottom">
          <details className="profile-menu">
            <summary>Profile & settings</summary>
            {navButton("Settings", "settings", "Account settings")}
            <button
              className="nav-item"
              onClick={() => {
                setProfileId(u.id);
                navigate("Team");
              }}
            >
              <Icon name="team" />
              <span>My profile & attendance</span>
            </button>
            {data.isBusinessOwner &&
              navButton("Team", "team", "Team & business access")}
            {!exec &&
              navButton("Approvals", "approval", "My requests & approvals")}
            {data.isBusinessOwner && (
              <button
                className="nav-item"
                onClick={() =>
                  openFunction("Executive", "Integration Controls")
                }
              >
                <Icon name="settings" />
                <span>Integrations</span>
              </button>
            )}
          </details>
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
            <span>{pageLabel}</span>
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
            <label>
              Time entry note
              <input
                aria-label="Time entry note"
                maxLength={5000}
                value={timeNotes[activeTimer.id] ?? activeTimer.note}
                onChange={(event) =>
                  setTimeNotes({
                    ...timeNotes,
                    [activeTimer.id]: event.target.value,
                  })
                }
                placeholder="What did you work on?"
              />
            </label>
            <button
              disabled={busy}
              onClick={() =>
                save(
                  "time",
                  {
                    stop: true,
                    id: activeTimer.id,
                    note: timeNotes[activeTimer.id] ?? activeTimer.note,
                  },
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
                {pageLabel.toUpperCase()}
              </div>
              <h1>
                {page === "Overview"
                  ? exec
                    ? "Your business, at a glance."
                    : "Your day, in focus."
                  : page === "Center Home" ||
                      executiveGoalPage ||
                      executiveDecisionPage ||
                      operationsPrimary ||
                      personalWork ||
                      currentFunction?.page === page
                    ? pageLabel
                    : (headerTitles[page] ?? page)}
              </h1>
              <p>
                {page === "Overview"
                  ? `Welcome back, ${u.name.split(" ")[0]}. Here’s where things stand today.`
                  : executiveGoalPage
                    ? "Your business outcomes, owners, and supporting work."
                    : executiveDecisionPage
                      ? "Requests, escalations, and recorded outcomes in one place."
                      : isModule
                        ? "Plan, own, and track the work that moves your business forward."
                        : "A connected view of your team and the work ahead."}
              </p>
            </div>
            <div className="heading-action">
              {["Overview", "Center Home", "Management Overview"].includes(
                page,
              ) && (
                <details className="header-quick-links">
                  <summary>{center} quick links & tools</summary>
                  <div className="header-quick-links-menu">
                    <button onClick={addTask}>Assign work</button>
                    {pagesForCenter(center).includes("Approvals") && (
                      <button onClick={() => navigate("Approvals")}>
                        Review decisions
                      </button>
                    )}
                    {pagesForCenter(center).includes("Reports") && (
                      <button onClick={() => navigate("Reports")}>
                        View performance report
                      </button>
                    )}
                    {[
                      ...new Set(
                        centerFunctionLinks(
                          center,
                          pagesForCenter(center),
                        ).flatMap((link) => link.related),
                      ),
                    ].map((destination) => (
                      <button
                        key={destination}
                        onClick={() => openFunction(center, destination)}
                      >
                        {destination}
                      </button>
                    ))}
                  </div>
                </details>
              )}
              {page === "Overview" ? (
                <>
                  <span className="today">
                    ◷ {dateLabel(new Date().toISOString())}
                  </span>
                  <button className="primary" onClick={addTask}>
                    <Icon name="plus" /> Create task
                  </button>
                </>
              ) : ["Tasks & Workload", "Cross-center Work"].includes(page) &&
                !operationsWorkPage ? (
                <button className="primary" onClick={addTask}>
                  <Icon name="plus" /> Assign work
                </button>
              ) : isModule && canAction(u, center, "create") ? (
                <button className="primary" onClick={addRecord}>
                  <Icon name="plus" /> New record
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
          {!["Overview", "Center Home", "Inbox", "Calendar"].includes(page) &&
            !personalWork &&
            !executiveGoalPage &&
            !executiveDecisionPage &&
            !operationsPrimary &&
            !operationsToolPage &&
            !marketingPrimary &&
            !functionRecordsPage &&
            !financePrimary &&
            !peopleWorkflowPage && (
              <FunctionNavigation
                pages={[
                  ...new Set([
                    ...availableWorkspacePages,
                    ...pagesForCenter(center),
                  ]),
                ]}
                current={page}
                center={center}
                onNavigate={navigate}
              />
            )}
          {operationsToolPage && (
            <div className="row">
              <button
                onClick={() => {
                  navigate("Tasks & Workload");
                  setOperationsView(
                    page === "Service Workflows" ? "Delivery" : "Assignments",
                  );
                }}
              >
                Back to Work & delivery
              </button>
            </div>
          )}
          {page === "Calendar" &&
            calendarPages.includes("Calendar Planning") && (
              <div className="row">
                <button onClick={() => navigate("Calendar Planning")}>
                  Plan recurring work
                </button>
              </div>
            )}
          {page === "Calendar Planning" && (
            <button onClick={() => navigate("Calendar")}>
              Back to Calendar
            </button>
          )}
          {["Center Home", "Management Overview"].includes(page) && (
            <PersonalDashboard
              key={`center-${data.activeBusinessId}-${center}-${data.personalWorkspace?.version ?? 0}`}
              data={data}
              center={center}
              save={save}
              busy={busy}
              sidebarChoices={personalSidebarChoices}
              openRow={openDashboardRow}
            />
          )}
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
          {peopleWorkflowPage && (
            <PeopleWorkflows
              key={page}
              data={data}
              page={page}
              open={(item, draft) => setDialog({ kind: "record", item, draft })}
              save={save}
              busy={busy}
            />
          )}
          {financePrimary && (
            <FinanceCenter
              key={page}
              data={data}
              page={page}
              open={(item, draft) => setDialog({ kind: "record", item, draft })}
              navigate={navigate}
            />
          )}
          {functionRecordsPage && (
            <FunctionRecords
              key={`${center}-${page}`}
              data={data}
              center={center}
              page={page}
              open={(item, draft) => setDialog({ kind: "record", item, draft })}
              navigate={navigate}
            />
          )}
          {marketingPrimary && (
            <MarketingCenter
              data={data}
              page={page}
              open={(item, draft) => setDialog({ kind: "record", item, draft })}
              navigate={navigate}
            />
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
                initialContactId={contactFocus}
                initialCaseId={serviceCaseFocus}
                key={`${center}-${page}-${serviceCaseFocus ?? ""}-${contactFocus ?? ""}`}
                data={data}
                center={center}
                page={page}
                save={save}
                reload={reload}
                workspaceError={error}
                busy={busy}
              />
            )}
          {operationalPages.includes(page) &&
            page !== "Management Overview" && (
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
          {page === "ATD Operations" &&
            data.isBusinessOwner &&
            businessProfile.key === "tax" && (
              <AtdConsole
                key={data.activeBusinessId}
                businessId={data.activeBusinessId}
              />
            )}
          {page === "Overview" && (
            <>
              {exec && (
                <ExecutiveAttention
                  data={data}
                  decisions={openDecision}
                  goal={openGoal}
                  review={(approval) =>
                    setDialog({ kind: "decision", item: approval })
                  }
                  task={setTaskId}
                />
              )}
              {!exec && (
                <>
                  <section className="panel padded">
                    <div className="row between">
                      <div>
                        <h2>
                          {!attendanceEnabled
                            ? "Your workday"
                            : clock
                              ? "You’re clocked in"
                              : "Ready to start your day?"}
                        </h2>
                        <p>
                          {!attendanceEnabled
                            ? "Review your priorities and assigned work."
                            : clock
                              ? `Started ${new Date(clock.startedAt).toLocaleString()}`
                              : "Clock in here, then choose what you’re working on."}
                        </p>
                      </div>
                      {attendanceEnabled && (
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            save(
                              "attendance",
                              clock
                                ? {
                                    stop: true,
                                    id: clock.id,
                                    note: attendanceNote ?? clock.note,
                                  }
                                : { note: attendanceNote ?? "" },
                              clock ? "Clocked out" : "Clocked in",
                            )
                          }
                        >
                          {clock ? "Clock out" : "Clock in"}
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setProfileId(u.id);
                          navigate("Team");
                        }}
                      >
                        My profile & attendance
                      </button>
                    </div>
                    {attendanceEnabled && (
                      <label className="field">
                        <span>Work session note</span>
                        <textarea
                          aria-label="Work session note"
                          maxLength={5000}
                          value={attendanceNote ?? clock?.note ?? ""}
                          onChange={(event) =>
                            setAttendanceNote(event.target.value)
                          }
                          placeholder="Work completed, focus, or context for this session"
                        />
                      </label>
                    )}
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
                              {
                                stop: true,
                                id: activeTimer.id,
                                note:
                                  timeNotes[activeTimer.id] ?? activeTimer.note,
                              },
                              "Timer stopped",
                            )
                          }
                        >
                          Stop task timer
                        </button>
                      )}
                    </div>
                  </section>
                </>
              )}
              <PersonalDashboard
                key={`personal-${data.activeBusinessId}-${center}-${data.personalWorkspace?.version ?? 0}`}
                data={data}
                center={center}
                save={save}
                busy={busy}
                sidebarChoices={personalSidebarChoices}
                openRow={openDashboardRow}
              />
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
                        if (exec) openCenter(c);
                        else openFunction(c, "Tasks & Workload");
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
          {operationsWorkPage && (
            <OperationsWorkDelivery
              key={`${data.activeBusinessId}-${operationsFocus ?? "work"}`}
              data={data}
              view={operationsView}
              setView={setOperationsView}
              busy={busy}
              error={error}
              save={save}
              newTask={(project) => setDialog({ kind: "task", project })}
              openTask={setTaskId}
              openRecord={openSourceRecord}
              tool={operationsTool}
              initialRecordId={operationsFocus}
            />
          )}
          {operationsProcessPage && (
            <OperationsProcesses
              key={`${data.activeBusinessId}-${operationsFocus ?? "processes"}`}
              data={data}
              busy={busy}
              error={error}
              save={save}
              start={startProcess}
              openTask={setTaskId}
              initialRecordId={operationsFocus}
            />
          )}
          {operationsIssuePage && (
            <OperationsIssues
              key={`${data.activeBusinessId}-${operationsFocus ?? "issues"}`}
              data={data}
              busy={busy}
              error={error}
              save={save}
              escalate={(record) =>
                setDialog({
                  kind: "approval",
                  item: record,
                  requestKind: "Escalation",
                })
              }
              decision={(id) => openDecision(`request:${id}`)}
              openTask={setTaskId}
              openRecord={openSourceRecord}
              initialRecordId={operationsFocus}
            />
          )}
          {(operationsWorkPage ||
            ["Tasks & Workload", "Cross-center Work"].includes(page)) &&
            (!operationsWorkPage || operationsView === "Assignments") && (
              <>
                {personalWork && (
                  <section className="panel padded">
                    <h2>My attendance</h2>
                    {exec && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          save(
                            "attendance",
                            clock
                              ? {
                                  stop: true,
                                  id: clock.id,
                                  note: attendanceNote ?? clock.note,
                                }
                              : { note: attendanceNote ?? "" },
                            clock ? "Clocked out" : "Clocked in",
                          )
                        }
                      >
                        {clock ? "Clock out" : "Clock in"}
                      </button>
                    )}
                    <p>
                      {clock
                        ? `Clocked in since ${timeLabel(clock.startedAt)}`
                        : "You’re clocked out. Clock in from Home."}
                    </p>
                    <details>
                      <summary>Attendance history</summary>
                      {data.attendance
                        .filter((entry) => entry.userId === u.id)
                        .slice(0, 20)
                        .map((entry) => (
                          <p key={entry.id}>
                            {timeLabel(entry.startedAt)} ·{" "}
                            {entry.endedAt
                              ? timeLabel(entry.endedAt)
                              : "In progress"}
                            {entry.note && <span> · {entry.note}</span>}
                          </p>
                        ))}
                    </details>
                    <details>
                      <summary>My task time entries</summary>
                      {data.timeEntries
                        .filter((entry) => entry.userId === u.id)
                        .slice(0, 30)
                        .map((entry) => (
                          <p key={entry.id}>
                            <b>
                              {data.tasks.find(
                                (task) => task.id === entry.taskId,
                              )?.title ??
                                data.archivedTasks?.find(
                                  (task) => task.id === entry.taskId,
                                )?.title ??
                                "Task"}
                            </b>{" "}
                            ·{" "}
                            {entry.endedAt
                              ? `${entry.minutes} minutes`
                              : "In progress"}
                            {entry.note && <span> · {entry.note}</span>}
                          </p>
                        ))}
                    </details>
                  </section>
                )}
                {personalWork && (
                  <section className="panel padded">
                    <h2>Other assigned responsibilities</h2>
                    <p>
                      Open the original record to review or complete the next
                      action.
                    </p>
                    <div className="row">
                      {data.records
                        .filter(
                          (record) =>
                            record.ownerId === u.id &&
                            !record.archived &&
                            !["Completed", "Rejected"].includes(record.status),
                        )
                        .map((record) => (
                          <button
                            key={record.id}
                            onClick={() => openSourceRecord(record)}
                          >
                            {record.title} ·{" "}
                            {isGoal(record) ? "Goal" : record.module}
                          </button>
                        ))}
                      {pending
                        .filter((approval) => approval.approverId === u.id)
                        .map((approval) => (
                          <button
                            key={approval.id}
                            onClick={() =>
                              openDecision(`request:${approval.id}`)
                            }
                          >
                            {approval.title} · Decision requested
                          </button>
                        ))}
                      {data.contacts
                        .filter(
                          (contact) =>
                            contact.ownerId === u.id &&
                            !contact.archived &&
                            contact.followUpAt,
                        )
                        .map((contact) => (
                          <button
                            key={contact.id}
                            onClick={() => openCustomer(contact)}
                          >
                            Follow up: {contact.name} ·{" "}
                            {dateLabel(contact.followUpAt)}
                          </button>
                        ))}
                    </div>
                    {!data.records.some(
                      (record) =>
                        record.ownerId === u.id &&
                        !record.archived &&
                        !["Completed", "Rejected"].includes(record.status),
                    ) &&
                      !pending.some(
                        (approval) => approval.approverId === u.id,
                      ) &&
                      !data.contacts.some(
                        (contact) =>
                          contact.ownerId === u.id &&
                          !contact.archived &&
                          contact.followUpAt,
                      ) && <p>No other assigned responsibilities.</p>}
                  </section>
                )}
                {!personalWork && (
                  <div className="row">
                    <button onClick={openPersonalWork}>My assigned work</button>
                    {pagesForCenter(center).includes("Import Assignments") && (
                      <button onClick={() => navigate("Import Assignments")}>
                        Import assignments
                      </button>
                    )}
                  </div>
                )}

                <div className="tabs">
                  {[
                    "List",
                    "Board",
                    "Timeline",
                    "Workload",
                    "Archived",
                    ...(!operationsWorkPage ? ["Imported tasks"] : []),
                  ].map((v) => (
                    <button
                      key={v}
                      onClick={() => setView(v)}
                      className={view === v ? "active" : ""}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <div className="tabs" aria-label="Task workflow stages">
                  {[
                    ["", "All tasks"],
                    ["To do", "New"],
                    ["In progress", "In progress"],
                    ["Changes requested", "In revision"],
                    ["In review", "Awaiting review"],
                    ["Done", "Completed"],
                  ].map(([value, label]) => (
                    <button
                      key={label}
                      className={statusFilter === value ? "active" : ""}
                      onClick={() => setStatusFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <TaskStatusSettings
                  key={data.taskStatusVersion ?? 1}
                  data={data}
                  busy={busy}
                  save={save}
                />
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
                        aria-label="Work center"
                        value={taskCenter}
                        onChange={(event) => setTaskCenter(event.target.value)}
                      >
                        <option value="">All accessible centers</option>
                        {[
                          ...new Set(data.tasks.map((task) => task.center)),
                        ].map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Task status"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                      >
                        <option value="">All statuses</option>
                        <option value="Open">Open work</option>
                        <option value="Overdue">Overdue</option>
                        <option value="Exceptions">Overdue or blocked</option>
                        {[
                          "To do",
                          "In progress",
                          "In review",
                          "Done",
                          "Changes requested",
                        ].includes(statusFilter) && (
                          <option value={statusFilter}>
                            {statusFilter === "Changes requested"
                              ? "In revision"
                              : statusFilter}
                          </option>
                        )}
                        {workflowOptions.map((option) => (
                          <option
                            key={option.name}
                            value={`label:${option.name}`}
                          >
                            {option.name}
                          </option>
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
                              owner: taskAssignees(t)
                                .map(personName)
                                .join(", "),
                              business: businessName(t.businessId),
                            })),
                          )
                        }
                      >
                        Export CSV
                      </button>
                    </div>
                  </div>
                  {["List", "Imported tasks", "Archived"].includes(view) ? (
                    taskTable(filteredTasks)
                  ) : view === "Timeline" ? (
                    <ol className="work-timeline">
                      {[...filteredTasks]
                        .sort((a, b) =>
                          (a.dueDate ?? "9999").localeCompare(
                            b.dueDate ?? "9999",
                          ),
                        )
                        .map((task) => (
                          <li key={task.id}>
                            <button onClick={() => setTaskId(task.id)}>
                              <strong>
                                {task.dueDate?.slice(0, 10) || "Unscheduled"}
                              </strong>
                              <span>{task.title}</span>
                              <small>
                                {taskAssignees(task).map(personName).join(", ")}{" "}
                                · {task.statusLabel || task.status}
                              </small>
                            </button>
                          </li>
                        ))}
                      {!filteredTasks.length && (
                        <li>No assignments match this view.</li>
                      )}
                    </ol>
                  ) : view === "Board" ? (
                    <div className="board">
                      {workflowOptions
                        .filter((option) => option.state !== "Cancelled")
                        .map(({ name: s }) => (
                          <section className="board-column" key={s}>
                            <h3>
                              {s}
                              <span>
                                {
                                  filteredTasks.filter(
                                    (t) => (t.statusLabel || t.status) === s,
                                  ).length
                                }
                              </span>
                            </h3>
                            {filteredTasks
                              .filter((t) => (t.statusLabel || t.status) === s)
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
                                    <Avatar
                                      person={person(t.assigneeId)}
                                      small
                                    />
                                    <span
                                      className={overdue(t) ? "danger" : ""}
                                    >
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
                      {(personalWork ? [u] : team).map((p) => {
                        const work = filteredTasks.filter(
                            (t) =>
                              taskAssignees(t).includes(p.id) &&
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
                      {profile.id === u.id && (
                        <button onClick={() => navigate("Settings")}>
                          Edit my profile
                        </button>
                      )}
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
                        taskAssignees(t).includes(p.id) &&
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
                  <p>
                    Your permitted deadlines and scheduled activities across
                    centers.
                  </p>
                  <div className="row">
                    <label>
                      Center
                      <select
                        aria-label="Calendar center"
                        value={calendarCenter}
                        onChange={(e) => setCalendarCenter(e.target.value)}
                      >
                        <option value="">All permitted centers</option>
                        {[
                          ...new Set([
                            ...roleCenters,
                            ...data.tasks.map((task) => task.center),
                            ...data.records.map((record) => record.center),
                          ]),
                        ].map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Show
                      <select
                        aria-label="Calendar layer"
                        value={calendarLayer}
                        onChange={(e) => setCalendarLayer(e.target.value)}
                      >
                        {[
                          "All",
                          "Assignments",
                          "Scheduled records",
                          "Business dates",
                          "Availability",
                          "Customer follow-ups",
                        ].map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                  </div>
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
                                ["All", "Business dates"].includes(
                                  calendarLayer,
                                ) && !calendarCenter
                                  ? data.scheduleSeries
                                  : [],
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
                              {data.tasks
                                .filter(
                                  (t) =>
                                    ["All", "Assignments"].includes(
                                      calendarLayer,
                                    ) &&
                                    (!calendarCenter ||
                                      t.center === calendarCenter) &&
                                    dateValue(t.dueDate) === d,
                                )
                                .map((t) => (
                                  <button
                                    key={t.id}
                                    onClick={() => setTaskId(t.id)}
                                    className="calendar-event"
                                  >
                                    {t.title}
                                  </button>
                                ))}
                              {["All", "Customer follow-ups"].includes(
                                calendarLayer,
                              ) &&
                                (!calendarCenter ||
                                  ["Operations", "Marketing"].includes(
                                    calendarCenter,
                                  )) &&
                                data.contacts
                                  .filter(
                                    (c) =>
                                      !c.archived &&
                                      String(c.followUpAt ?? "").slice(
                                        0,
                                        10,
                                      ) === d,
                                  )
                                  .map((contact) => (
                                    <button
                                      className="calendar-event"
                                      key={`contact-${contact.id}`}
                                      onClick={() => openCustomer(contact)}
                                    >
                                      Follow up: {contact.name}
                                    </button>
                                  ))}
                              {data.records
                                .filter(
                                  (r) =>
                                    (["All", "Scheduled records"].includes(
                                      calendarLayer,
                                    ) ||
                                      (calendarLayer === "Availability" &&
                                        r.module === "Workforce")) &&
                                    (!calendarCenter ||
                                      r.center === calendarCenter) &&
                                    !r.archived &&
                                    (String(
                                      r.fields.scheduledAt ||
                                        r.fields.plannedOn ||
                                        "",
                                    ).slice(0, 10) === d ||
                                      dateValue(r.dueDate) === d ||
                                      (r.module === "Workforce" &&
                                      r.fields.start &&
                                      r.fields.end
                                        ? String(r.fields.start) <= d &&
                                          String(r.fields.end) >= d
                                        : String(r.fields.start ?? "").slice(
                                            0,
                                            10,
                                          ) === d)),
                                )
                                .map((r) => (
                                  <button
                                    key={r.id}
                                    onClick={() => openSourceRecord(r)}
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
          {executiveGoalPage && (
            <ExecutiveGoals
              key={`${data.activeBusinessId}-${goalFocus ?? "goals"}`}
              data={data}
              busy={busy}
              error={error}
              save={save}
              initialGoalId={goalFocus}
              openTask={setTaskId}
              openRecord={openSourceRecord}
            />
          )}
          {executiveDecisionPage && (
            <ExecutiveDecisions
              key={data.activeBusinessId}
              data={data}
              busy={busy}
              error={error}
              save={save}
              request={() => setDialog({ kind: "approval" })}
              review={(approval) =>
                setDialog({ kind: "decision", item: approval })
              }
              openRecord={openSourceRecord}
              openTask={setTaskId}
              focusId={decisionFocus}
            />
          )}
          {page === "Inbox" && (
            <ZohoMailbox
              key={`zoho-inbox-${data.activeBusinessId}`}
              data={data}
            />
          )}
          {page === "Inbox" && (
            <>
              {operationalPages.includes("Company Communications") && (
                <details className="function-tools">
                  <summary>Business communication tools</summary>
                  <button onClick={() => navigate("Company Communications")}>
                    Company email activity
                  </button>
                </details>
              )}
              <div className="tabs" aria-label="Inbox views">
                <button
                  className={inboxTab !== "Notifications" ? "active" : ""}
                  aria-pressed={inboxTab !== "Notifications"}
                  onClick={() => setInboxTab("Received")}
                >
                  Messages
                </button>
                <button
                  className={inboxTab === "Notifications" ? "active" : ""}
                  aria-pressed={inboxTab === "Notifications"}
                  onClick={() => setInboxTab("Notifications")}
                >
                  Notifications
                </button>
              </div>
              {inboxTab !== "Notifications" && (
                <div className="row">
                  {["Received", "Sent"].map((value) => (
                    <button
                      key={value}
                      aria-pressed={inboxTab === value}
                      onClick={() => setInboxTab(value)}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              )}
              <section className="panel">
                {inboxTab === "Notifications" && (
                  <div className="padded">
                    <button
                      onClick={() =>
                        save("read", {}, "Notifications marked as read")
                      }
                    >
                      Mark all as read
                    </button>
                    {data.notifications.map((notification) => (
                      <button
                        className={`notification-item ${notification.readAt ? "" : "unread"}`}
                        key={notification.id}
                        onClick={() => openNotification(notification)}
                      >
                        <p>{notification.title}</p>
                        <small>{timeLabel(notification.createdAt)}</small>
                      </button>
                    ))}
                    {!data.notifications.length && <p>No notifications.</p>}
                  </div>
                )}
                {data.messages
                  .filter(
                    (m) =>
                      inboxTab !== "Notifications" &&
                      (inboxTab === "Received"
                        ? m.recipientId === u.id
                        : m.senderId === u.id),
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
          {page === "Reports" && !financePrimary && (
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
                          open: openTasks.filter((t) =>
                            taskAssignees(t).includes(p.id),
                          ).length,
                          completed: centerTasks.filter(
                            (t) =>
                              taskAssignees(t).includes(p.id) &&
                              t.status === "Done",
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
                              openTasks.filter((t) =>
                                taskAssignees(t).includes(p.id),
                              ).length
                            }
                          </td>
                          <td>
                            {
                              centerTasks.filter(
                                (t) =>
                                  taskAssignees(t).includes(p.id) &&
                                  t.status === "Done",
                              ).length
                            }
                          </td>
                          <td>
                            {
                              openTasks.filter(
                                (t) =>
                                  taskAssignees(t).includes(p.id) && overdue(t),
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
            <WorkspaceConfiguration
              key={`${data.activeBusinessId}-${data.businesses.find((b) => b.id === data.activeBusinessId)?.workspaceVersion}`}
              data={data}
              save={save}
              busy={busy}
              open={(item, draft) => setDialog({ kind: "record", item, draft })}
            />
          )}
          {page === "Settings" && (
            <div className="settings-grid">
              <PersonalProfile data={data} save={save} busy={busy} />
              <TaskIntegrationSettings
                key={data.activeBusinessId}
                data={data}
                save={save}
                busy={busy}
              />
              <ZohoMailbox
                key={`zoho-settings-${data.activeBusinessId}`}
                data={data}
                settingsOnly
              />
              {data.isBusinessOwner && businessProfile.key === "tax" && (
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
                  Connect your personal Zoho inbox above. Asset fields link to
                  your hosted files; external publishing, payroll, and calendar
                  connections are configured separately.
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
              onClick={() => openNotification(n)}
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
              <Badge value={activeTask.statusLabel || activeTask.status} />
              {activeTask.archived && (
                <span className="subtle-tag">Archived</span>
              )}
              <span className="subtle-tag">{activeTask.center} Center</span>
            </div>
            <h2>{activeTask.title}</h2>
            <p className="preserve">
              {activeTask.description || "No delivery notes added yet."}
            </p>
            <dl className="detail-grid">
              <div>
                <dt>Assigned to</dt>
                <dd>{taskAssignees(activeTask).map(personName).join(", ")}</dd>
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
              {!activeTask.archived && (
                <button
                  className="primary"
                  onClick={() => {
                    setDialog({ kind: "task", item: activeTask });
                    setTaskId(null);
                  }}
                >
                  Update assignment
                </button>
              )}
              {!activeTask.archived &&
                activeTask.status === "In review" &&
                (exec || canAcceptTask(u, activeTask)) && (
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
                disabled={busy || !!activeTimer || activeTask.archived}
                onClick={() =>
                  save("time", { taskId: activeTask.id }, "Timer started")
                }
              >
                ◷ Track time
              </button>
            </div>
            <TaskCollaboration
              key={`collaboration-${activeTask.id}-${activeTask.version}`}
              task={activeTask}
              data={data}
              busy={busy}
              save={save}
              openTask={setTaskId}
            />
            {!activeTask.archived && (
              <TaskProcessChecklist
                key={`${activeTask.id}-${activeTask.version}`}
                task={activeTask}
                busy={busy}
                error={error}
                save={save}
              />
            )}
            {data.records.some(
              (record) =>
                isProject(record) &&
                linkedIds(record.fields.linkedTaskIds).includes(activeTask.id),
            ) && (
              <section className="panel padded">
                <h3>Supporting projects</h3>
                <div className="row">
                  {data.records
                    .filter(
                      (record) =>
                        isProject(record) &&
                        linkedIds(record.fields.linkedTaskIds).includes(
                          activeTask.id,
                        ),
                    )
                    .map((record) => (
                      <button
                        key={record.id}
                        onClick={() => {
                          setTaskId(null);
                          openOperationsRecord(record);
                        }}
                      >
                        {record.title}
                      </button>
                    ))}
                </div>
              </section>
            )}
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
                    {!!c.mentionIds?.length && (
                      <small>
                        Mentioned: {c.mentionIds.map(personName).join(", ")}
                      </small>
                    )}
                  </div>
                </article>
              ))}
              {!activeTask.archived && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const values = new FormData(form);
                    const body = values.get("body");
                    const result = await save(
                      "comments",
                      {
                        taskId: activeTask.id,
                        body,
                        mentionIds: values.getAll("mentionIds"),
                      },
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
                  <Input
                    label="Mention team members"
                    hint="Select one or more people who can access this task. Emojis can be included in your update."
                  >
                    <select
                      multiple
                      name="mentionIds"
                      aria-label="Mention team members"
                    >
                      {data.users
                        .filter(
                          (member) =>
                            member.active &&
                            member.id !== u.id &&
                            canTask(member, activeTask),
                        )
                        .map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                          </option>
                        ))}
                    </select>
                  </Input>
                  <button className="primary" disabled={busy}>
                    Post update
                  </button>
                </form>
              )}
            </section>
          </div>
        </SidePanel>
      )}
      {dialog && (
        <SidePanel
          title={
            dialog.kind === "approval" && dialog.requestKind === "Escalation"
              ? "Request executive decision"
              : dialog.kind === "goal-progress"
                ? "Goal progress"
                : dialog.kind === "task"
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
          {dialog.kind === "goal-progress" ? (
            <GoalProgress
              record={dialog.item as WorkRecord}
              busy={busy}
              save={save}
            />
          ) : (
            <FormContent
              key={`${dialog.kind}-${dialog.item?.id ?? dialog.draft?.module ?? "new"}`}
              kind={dialog.kind}
              item={dialog.item}
              draft={dialog.draft}
              sourceProject={dialog.project}
              sourceProcess={dialog.process}
              processRunKey={dialog.processRunKey}
              requestKind={dialog.requestKind}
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
          )}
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
  sourceProject,
  sourceProcess,
  processRunKey,
  requestKind,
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
  sourceProject?: WorkRecord;
  sourceProcess?: WorkRecord;
  processRunKey?: string;
  requestKind?: string;
  openRelated: (item?: WorkRecord, draft?: RecordDraft) => void;
  data: Workspace;
  center: string;
  page: string;
  busy: boolean;
  onSave: (action: string, body: unknown, message?: string) => Promise<unknown>;
  close: () => void;
}) {
  const [selectedCenter, setSelectedCenter] = useState(
      (item as Task)?.center ??
        (draft
          ? modules[center]?.includes(draft.module)
            ? center
            : (Object.entries(modules).find(([, items]) =>
                items.includes(draft.module),
              )?.[0] ?? center)
          : center),
    ),
    [approvalSource, setApprovalSource] = useState(""),
    [approvalKind, setApprovalKind] = useState(requestKind ?? "Approval"),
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
  const reviewers = data.users.filter(
    (person) =>
      person.active &&
      person.id !== u.id &&
      (person.role === "EXECUTIVE" ||
        (approvalKind === "Approval" &&
          r?.center === "Marketing" &&
          r?.module !== "Email Campaigns" &&
          person.role === "OPERATIONS_MANAGER")),
  );
  const locked =
    kind === "record" &&
    (!canAction(u, r?.center ?? selectedCenter, r ? "edit" : "create") ||
      !moduleEnabled(
        data.businesses.find((b) => b.id === data.activeBusinessId)
          ?.workspaceConfig,
        recordModule,
      ) ||
      (!!r &&
        (["In review", "Approved"].includes(r.status) ||
          r.fields?.publicationStatus === "Posted" ||
          !canCenter(u, r.center))));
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
      b.assigneeIds =
        t && !taskManager
          ? taskAssignees(t)
          : [
              ...new Set([
                String(b.assigneeId),
                ...form.getAll("assigneeIds").map(String),
              ]),
            ];
      b.status = submissionStatus(
        String(b.status),
        data.taskStatusOptions ?? defaultStatusOptions,
        u,
        t,
      );
      if (!t && sourceProcess)
        Object.assign(b, {
          processId: sourceProcess.id,
          processVersion: sourceProcess.version,
          processRunKey,
        });
      if (!t && sourceProject)
        Object.assign(b, {
          projectId: sourceProject.id,
          projectVersion: sourceProject.version,
        });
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
      for (const field of moduleFields[recordModule] ?? [])
        if (["task-links", "initiative-links"].includes(field.type ?? ""))
          fields[field.key] = form.getAll(`field:${field.key}`);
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
        {
          ...b,
          recordId: r?.module
            ? r.id
            : approvalSource.startsWith("record:")
              ? approvalSource.slice(7)
              : undefined,
          taskId:
            !r?.module && approvalSource.startsWith("task:")
              ? approvalSource.slice(5)
              : undefined,
        },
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
          {sourceProcess && (
            <p className="info">
              Starting {sourceProcess.title}, revision{" "}
              {sourceProcess.fields.revision}. Its steps and instructions are
              saved with this assignment.
            </p>
          )}
          {sourceProject && (
            <p className="info">
              This assignment will support {sourceProject.title}.
            </p>
          )}
          <Input label="Assignment title">
            <input
              name="title"
              defaultValue={t?.title ?? sourceProcess?.title}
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
              defaultValue={t?.description ?? sourceProject?.description}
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
            <Input label="Assigned to">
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
          {(!t || taskManager) && (
            <Input
              label="Additional assignees"
              hint="Collaborators can be in other centers. The task appears in each person's work list."
            >
              <select
                multiple
                name="assigneeIds"
                defaultValue={
                  t ? taskAssignees(t).filter((id) => id !== t.assigneeId) : []
                }
              >
                {data.users
                  .filter((member) => member.active)
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name} · {member.center}
                    </option>
                  ))}
              </select>
            </Input>
          )}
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
              <select
                name="status"
                defaultValue={
                  t?.statusLabel ||
                  t?.status ||
                  (data.taskStatusOptions ?? defaultStatusOptions).find(
                    (option) => option.state === "To do",
                  )?.name ||
                  "To do"
                }
              >
                {(data.taskStatusOptions ?? defaultStatusOptions).map(
                  (option) => (
                    <option key={option.name} value={option.name}>
                      {option.name}
                      {option.state === "Done" &&
                      t?.status !== "Done" &&
                      !(t?.status === "In review" && canAcceptTask(u, t))
                        ? " — submit for review"
                        : ""}
                    </option>
                  ),
                )}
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
                  ) : [
                      "task-links",
                      "initiative-links",
                      "record-link",
                      "task-link",
                    ].includes(f.type ?? "") ? (
                    <select
                      name={`field:${f.key}`}
                      multiple={["task-links", "initiative-links"].includes(
                        f.type ?? "",
                      )}
                      defaultValue={
                        ["task-links", "initiative-links"].includes(
                          f.type ?? "",
                        )
                          ? linkedIds(recordFields[f.key])
                          : String(recordFields[f.key] ?? "")
                      }
                    >
                      {!["task-links", "initiative-links"].includes(
                        f.type ?? "",
                      ) && <option value="">No linked source</option>}
                      {(f.type === "task-links" || f.type === "task-link"
                        ? data.tasks
                        : data.records.filter(
                            (record) =>
                              record.id !== r?.id &&
                              (f.type !== "initiative-links" ||
                                record.module === "Projects & Initiatives"),
                          )
                      ).map((source) => (
                        <option key={source.id} value={source.id}>
                          {source.title}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "user" ? (
                    <select
                      name={`field:${f.key}`}
                      defaultValue={
                        recordFields[f.key] ?? (f.required ? u.id : "")
                      }
                      required={f.required}
                    >
                      {!f.required && (
                        <option value="">No linked account</option>
                      )}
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
                      {f.options
                        .filter(
                          (o) =>
                            recordModule !== "Finance Register" ||
                            f.key !== "kind" ||
                            o !== "Investment" ||
                            moduleEnabled(
                              data.businesses.find(
                                (b) => b.id === data.activeBusinessId,
                              )?.workspaceConfig,
                              "Money & Investments",
                            ),
                        )
                        .filter(
                          (o) =>
                            recordModule !== "Talent Management" ||
                            f.key !== "stage" ||
                            o !== "Hired" ||
                            r?.fields.stage === "Hired",
                        )
                        .map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                    </select>
                  ) : f.type === "worker" ? (
                    <select
                      name={`field:${f.key}`}
                      defaultValue={recordFields[f.key] ?? ""}
                    >
                      <option value="">No working profile selected</option>
                      {data.peopleIdentities?.map((person) => (
                        <option value={person.id} key={person.id}>
                          {person.title}
                        </option>
                      ))}
                    </select>
                  ) : f.type === "contact" ? (
                    <select
                      name={`field:${f.key}`}
                      defaultValue={String(recordFields[f.key] ?? "")}
                    >
                      <option value="">No linked customer</option>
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
                  ) : f.type === "textarea" || f.type === "milestones" ? (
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
          {!item && (
            <>
              <Input label="Team size">
                <select name="teamSize">
                  {["Solo", "2–10", "11–50", "51+", "Unspecified"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Input>
              <Input label="Operating model">
                <select name="operatingModel">
                  {["In person", "Online", "Hybrid", "Unspecified"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Input>
            </>
          )}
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
          <div className="form-grid">
            <Input label="Request type">
              <select
                name="kind"
                value={approvalKind}
                onChange={(event) => {
                  setApprovalKind(event.target.value);
                  setApprovalSource("");
                }}
              >
                {decisionKinds.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Input>
            <Input label="Priority">
              <select name="priority" defaultValue="Normal">
                {executivePriorities.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Input>
          </div>
          {!r?.module && (
            <Input label="Supporting source">
              <select
                value={approvalSource}
                onChange={(event) => setApprovalSource(event.target.value)}
              >
                <option value="">No linked source</option>
                <optgroup label="Assignments">
                  {data.tasks.map((task) => (
                    <option key={task.id} value={`task:${task.id}`}>
                      {task.title} · {task.center}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Business records">
                  {data.records
                    .filter(
                      (record) =>
                        !record.archived &&
                        (approvalKind !== "Approval" ||
                          (!["In review", "Approved"].includes(record.status) &&
                            record.fields.publicationStatus !== "Posted")),
                    )
                    .map((record) => (
                      <option key={record.id} value={`record:${record.id}`}>
                        {record.title} · {record.center}
                      </option>
                    ))}
                </optgroup>
              </select>
            </Input>
          )}
          <Input label="Request title">
            <input
              name="title"
              defaultValue={
                r?.module
                  ? `${approvalKind === "Escalation" ? "Escalation" : "Review"}: ${r.title}`
                  : ""
              }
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
              approvalKind === "Approval" &&
              r?.center === "Marketing" &&
              r?.module !== "Email Campaigns"
                ? "Executive or operations reviewer"
                : "Executive reviewer"
            }
          >
            <select name="approverId" required>
              {!reviewers.length && (
                <option value="">No other reviewer is available</option>
              )}
              {reviewers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Input>
          {!reviewers.length && (
            <p className="info">
              {exec
                ? "No other authorized reviewer is available. You can record a decision directly from Decisions."
                : "Ask the business owner to assign an executive reviewer."}
            </p>
          )}
          {r?.module && approvalKind === "Approval" && (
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
          <p>
            {(item as Approval)?.kind ?? "Approval"} ·{" "}
            {(item as Approval)?.priority ?? "Normal"}
          </p>
          {(item as Approval)?.taskId && (
            <div className="info">
              {(() => {
                const task = data.tasks.find(
                  (entry) => entry.id === (item as Approval)?.taskId,
                );
                return task ? (
                  <>
                    <strong>{task.title}</strong>
                    <p>{task.description}</p>
                    <p>
                      {task.center} · {task.status}
                      {task.delayReason ? ` · ${task.delayReason}` : ""}
                    </p>
                  </>
                ) : (
                  "The source assignment is no longer available."
                );
              })()}
            </div>
          )}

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
