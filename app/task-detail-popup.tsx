"use client";
import { deletionLabel } from "../lib/deletion-label";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Link2,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  PanelRight,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Send,
  Star,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import type { Task, Workspace } from "../lib/types";
import {
  canAction,
  canCenter,
  canTask,
  isExecutive,
  manages,
} from "../lib/config";
import {
  canAcceptTask,
  taskAssignees,
  taskStatusLabel,
  type TaskItem,
} from "../lib/task-collaboration";
import {
  readTaskCustomization,
  type FieldValue,
} from "../lib/task-customization";
import { formatDate, formatDateTime } from "../lib/date-format";
import { DateInput } from "./date-input";
import { TaskStatusPicker } from "./task-status";
import { CustomFieldInput, TaskFieldManager } from "./task-properties";
import { TaskProcessChecklist } from "./task-process-checklist";
import { TaskDetailShell, type TaskPopupLayout } from "./task-detail-shell";
import { TaskReviewPanel } from "./task-review-panel";
import { TaskRichText, TaskTextEditor } from "./task-rich-text";

export type TaskPopupSave = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
type Draft = { value: unknown; base: string };
export type DraftStore = {
  get: <T>(key: string, fallback: T) => T;
  has: (key: string) => boolean;
  set: (key: string, value: unknown, base: unknown) => void;
  clear: (key: string, expected?: unknown) => void;
  conflict: (key: string, source: unknown) => boolean;
  rebase: (key: string, source: unknown) => void;
};
export function TaskSection({
  title,
  count,
  children,
  actions,
  open = true,
  id,
}: {
  id?: string;
  title: string;
  count?: string | number;
  children: ReactNode;
  actions?: ReactNode;
  open?: boolean;
}) {
  return (
    <details
      className="tp-section"
      open={open}
      id={id}
      tabIndex={id ? -1 : undefined}
    >
      <summary>
        <ChevronDown size={14} />
        <span>{title}</span>
        {count !== undefined && <small>{count}</small>}
      </summary>
      {actions && <div className="tp-section-actions">{actions}</div>}
      <div className="tp-section-body">{children}</div>
    </details>
  );
}
function InlineField({
  name,
  source,
  display,
  store,
  save,
  disabled,
  pending,
  editor,
  multiline = false,
}: {
  name: string;
  source: FieldValue;
  display?: ReactNode;
  store: DraftStore;
  save: (value: FieldValue) => Promise<boolean>;
  disabled?: boolean;
  pending?: boolean;
  editor?: (
    value: FieldValue,
    change: (value: FieldValue) => void,
  ) => ReactNode;
  multiline?: boolean;
}) {
  const [preview, setPreview] = useState(false);
  const active = store.has(name),
    value = store.get<FieldValue>(name, source),
    conflict = store.conflict(name, source);
  if (!active) {
    if (multiline && source)
      return (
        <div className="tp-description-display">
          {display}
          <button
            type="button"
            className="tp-description-edit"
            aria-label={`Edit ${name}`}
            disabled={disabled}
            onClick={() => store.set(name, source, source)}
          >
            <Pencil size={13} />
            Edit description
          </button>
        </div>
      );
    return (
      <button
        type="button"
        className={`tp-field-value ${multiline ? "tp-description-value" : ""}`}
        disabled={disabled}
        aria-label={`Edit ${name}`}
        onClick={() => store.set(name, source, source)}
      >
        {display ?? (String(source || "") || `Set ${name.toLowerCase()}`)}
        {!disabled && <Pencil size={12} className="tp-edit-icon" />}
      </button>
    );
  }
  return (
    <form
      className={`tp-inline-editor ${multiline ? "tp-wide-editor" : ""}`}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!conflict && (await save(value))) store.clear(name, value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          store.clear(name);
        }
      }}
    >
      {editor ? (
        editor(value, (next) => store.set(name, next, source))
      ) : multiline ? (
        <TaskTextEditor
          label={name}
          value={String(value ?? "")}
          onChange={(next) => store.set(name, next, source)}
          preview={preview}
          onPreview={() => setPreview(!preview)}
          maxLength={10000}
        />
      ) : (
        <input
          autoFocus
          aria-label={name}
          value={String(value ?? "")}
          maxLength={name === "Title" ? 200 : 2000}
          onChange={(event) => store.set(name, event.target.value, source)}
        />
      )}
      {conflict && (
        <div className="tp-conflict" role="alert">
          This field changed while you were editing.{" "}
          <button type="button" onClick={() => store.rebase(name, source)}>
            Keep my edit
          </button>
          <button type="button" onClick={() => store.clear(name)}>
            Use latest
          </button>
        </div>
      )}
      <div className="tp-editor-actions">
        <button
          type="submit"
          className="tp-primary"
          disabled={pending || conflict}
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => store.clear(name)}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function TaskDetailPopup({
  task,
  data,
  save,
  close,
  openTask,
  openProject,
  refresh,
  upload,
}: {
  task: Task;
  data: Workspace;
  save: TaskPopupSave;
  close: () => void;
  openTask: (id: string) => void;
  openProject?: (id: string) => void;
  refresh?: () => Promise<void>;
  upload?: (
    taskId: string,
    file: File,
    progress: (value: number) => void,
  ) => Promise<unknown>;
}) {
  const sectionPrefix = useId();
  const sectionId = (name: string) =>
    `${sectionPrefix}-${name.toLowerCase().replace(/\s+/g, "-")}`;
  const [reviewFormRequest, setReviewFormRequest] = useState(0);
  const [sectionTab, setSectionTab] = useState("Checklist");
  function showSection(name: string) {
    setSectionTab(name);
    setTab("Details");
  }
  const panel = (name: string, content: ReactNode) => (
    <div
      role="tabpanel"
      id={sectionId(name)}
      aria-labelledby={`${sectionId(name)}-tab`}
      hidden={sectionTab !== name}
      tabIndex={0}
      className="tp-section-panel"
    >
      {content}
    </div>
  );
  const [layout, setLayout] = useState<TaskPopupLayout>("modal"),
    [tab, setTab] = useState("Details"),
    [discussion, setDiscussion] = useState("Comments"),
    [menu, setMenu] = useState(false),
    [layoutMenu, setLayoutMenu] = useState(false),
    [manageFields, setManageFields] = useState(false),
    [confirmClose, setConfirmClose] = useState(false),
    [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [pending, setPending] = useState<string[]>([]),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [notice, setNotice] = useState(""),
    [paneWidth, setPaneWidth] = useState(350),
    [commentSearch, setCommentSearch] = useState(""),
    [activityFilter, setActivityFilter] = useState("All updates"),
    [replyTo, setReplyTo] = useState<string | null>(null),
    [commentPreview, setCommentPreview] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0),
    [failedUpload, setFailedUpload] = useState<{
      taskId: string;
      file: File;
    } | null>(null);
  const saving = useRef(new Set<string>()),
    current = useRef({ task, save }),
    fileInput = useRef<HTMLInputElement>(null),
    draftRef = useRef(drafts),
    layerWidth = useRef(0);
  current.current = { task, save };
  draftRef.current = drafts;
  const prefKey = `bizcore:task-popup:${data.user.id}`;
  useEffect(() => {
    try {
      const pref = JSON.parse(localStorage.getItem(prefKey) || "{}");
      if (["modal", "fullscreen", "sidebar"].includes(pref.layout))
        setLayout(pref.layout);
      if (pref.width >= 280 && pref.width <= 520) setPaneWidth(pref.width);
    } catch {}
  }, [prefKey]);
  const remember = (next: TaskPopupLayout, width = paneWidth) => {
    setLayout(next);
    try {
      localStorage.setItem(prefKey, JSON.stringify({ layout: next, width }));
    } catch {}
  };
  useEffect(() => {
    if (!Object.keys(drafts).length) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [drafts]);
  const exitAction = useRef(close);
  const requestExit = (action = close) => {
    exitAction.current = action;
    if (Object.keys(draftRef.current).length || saving.current.size)
      setConfirmClose(true);
    else action();
  };
  const requestClose = () => requestExit();
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  useEffect(() => {
    const handler = () => closeRef.current();
    window.addEventListener("bizcore:close-task", handler);
    return () => window.removeEventListener("bizcore:close-task", handler);
  }, []);
  useEffect(() => {
    setMenu(false);
    setLayoutMenu(false);
    setReplyTo(null);
    setCommentSearch("");
    setReviewFormRequest(0);
    setSectionTab("Checklist");
  }, [task.id]);
  const key = (field: string) => `${task.id}:${field}`;
  const store: DraftStore = {
    get: <T,>(field: string, fallback: T): T =>
      key(field) in drafts ? (drafts[key(field)].value as T) : fallback,
    has: (field) => key(field) in drafts,
    set: (field, value, base) =>
      setDrafts((prev) => ({
        ...prev,
        [key(field)]: {
          value,
          base: prev[key(field)]?.base ?? JSON.stringify(base),
        },
      })),
    clear: (field, expected) => {
      const id = key(field);
      setDrafts((prev) => {
        if (
          expected !== undefined &&
          JSON.stringify(prev[id]?.value) !== JSON.stringify(expected)
        )
          return prev[id]
            ? { ...prev, [id]: { ...prev[id], base: JSON.stringify(expected) } }
            : prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
    conflict: (field, source) =>
      !!drafts[key(field)] &&
      drafts[key(field)].base !== JSON.stringify(source),
    rebase: (field, source) =>
      setDrafts((prev) => ({
        ...prev,
        [key(field)]: { ...prev[key(field)], base: JSON.stringify(source) },
      })),
  };
  async function run(
    field: string,
    action: string,
    body: unknown,
    message = "Task updated",
  ): Promise<boolean> {
    const id = task.id,
      opKey = key(field);
    if (saving.current.has(id)) return false;
    saving.current.add(id);
    setPending((prev) => [...prev, opKey]);
    setErrors((prev) => ({ ...prev, [opKey]: "" }));
    try {
      const result = await current.current.save(action, body, message);
      if (result == null)
        throw new Error("Unable to save. Your draft is retained; try again.");
      setNotice(message);
      return true;
    } catch (error) {
      setErrors((prev) => ({ ...prev, [opKey]: (error as Error).message }));
      return false;
    } finally {
      saving.current.delete(id);
      setPending((prev) => prev.filter((item) => item !== opKey));
    }
  }
  const busy = pending.some((item) => item.startsWith(`${task.id}:`));
  const patch = (field: string, values: Record<string, unknown>) =>
    run(field, "tasks", { id: task.id, version: task.version, patch: values });
  const properties = (field: string, values: Record<string, unknown>) =>
    run(field, "task-properties", {
      id: task.id,
      version: task.version,
      ...values,
    });
  const manager =
    isExecutive(data.user) ||
    (manages(data.user) &&
      (canCenter(data.user, task.center) ||
        (data.user.role === "OPERATIONS_MANAGER" &&
          !["Executive", "HR", "Finance"].includes(task.center))));
  const editable =
    !task.archived &&
    !task.reviewAccessOnly &&
    canAction(data.user, task.center, "edit");
  const planning = (manager || task.creatorId === data.user.id) && editable;
  const locked =
    !editable || ["Done", "In review", "Cancelled"].includes(task.status);
  const person = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Former team member";
  const permittedPeople = data.users.filter(
    (user) => user.active && canTask(user, task),
  );
  const config = readTaskCustomization(data.taskCustomization);
  const assigned = taskAssignees(task),
    children = data.tasks.filter(
      (item) => item.parentTaskId === task.id && !item.archived,
    ),
    parent = data.tasks.find((item) => item.id === task.parentTaskId);
  const timer = data.timeEntries.find(
      (entry) => entry.userId === data.user.id && !entry.endedAt,
    ),
    tracked = data.timeEntries
      .filter((entry) => entry.taskId === task.id)
      .reduce((sum, entry) => sum + entry.minutes, 0);
  const taskErrors = Object.entries(errors).filter(
    ([id, message]) => id.startsWith(`${task.id}:`) && message,
  );
  const allDirty = Object.keys(drafts).length;
  const field = (
    name: string,
    source: FieldValue,
    values: (value: FieldValue) => Record<string, unknown>,
    options: {
      display?: ReactNode;
      editor?: (
        value: FieldValue,
        change: (value: FieldValue) => void,
      ) => ReactNode;
      disabled?: boolean;
      property?: boolean;
      multiline?: boolean;
      draftKey?: string;
    } = {},
  ) => (
    <InlineField
      key={`${task.id}:${name}`}
      name={name}
      source={source}
      store={
        options.draftKey
          ? {
              get: <T,>(_name: string, fallback: T) =>
                store.get(options.draftKey!, fallback),
              has: () => store.has(options.draftKey!),
              set: (_name, value, base) =>
                store.set(options.draftKey!, value, base),
              clear: (_name, expected) =>
                store.clear(options.draftKey!, expected),
              conflict: (_name, source) =>
                store.conflict(options.draftKey!, source),
              rebase: (_name, source) =>
                store.rebase(options.draftKey!, source),
            }
          : store
      }
      save={(value) =>
        options.property
          ? properties(name, values(value))
          : patch(name, values(value))
      }
      pending={busy}
      disabled={options.disabled ?? !planning}
      display={options.display}
      editor={options.editor}
      multiline={options.multiline}
    />
  );
  const summaryFields: Record<string, { source: unknown; field: string }> = {
    Title: { source: task.title, field: "title" },
    Description: { source: task.description, field: "description" },
    Assignees: { source: assigned, field: "assigneeIds" },
    Priority: { source: task.priority, field: "priority" },
    Repeat: { source: task.recurrence ?? "None", field: "recurrence" },
    "Due date": { source: task.dueDate?.slice(0, 10) || "", field: "dueDate" },
    "Start date": {
      source: task.startDate?.slice(0, 10) || "",
      field: "startDate",
    },
    Estimate: { source: task.estimatedHours, field: "estimatedHours" },
    "Task type": { source: task.taskType || "Task", field: "taskType" },
    Tags: { source: task.tags ?? [], field: "tags" },
    "Delivery link": { source: task.evidence, field: "evidence" },
    Checklist: { source: task.checklist ?? [], field: "checklist" },
    Milestones: { source: task.milestones ?? [], field: "milestones" },
    ...Object.fromEntries(
      config.fields.map((definition) => [
        `custom:${definition.id}`,
        {
          source: task.customFields?.[definition.id] ?? null,
          field: `custom:${definition.id}`,
        },
      ]),
    ),
  };
  const pendingSummary = Object.entries(summaryFields).filter(([name]) =>
    store.has(name),
  );
  const summaryConflict = pendingSummary.some(([name, definition]) =>
    store.conflict(name, definition.source),
  );
  async function saveSummary() {
    const changes: Record<string, unknown> = {};
    for (const [name, definition] of pendingSummary) {
      if (store.conflict(name, definition.source)) {
        setErrors((previous) => ({
          ...previous,
          [key("Summary")]:
            "A field changed while you were editing. Resolve its conflict before saving the update.",
        }));
        return;
      }
      const value = store.get(name, definition.source);
      if (definition.field.startsWith("custom:"))
        changes.customFields = {
          ...task.customFields,
          ...((changes.customFields as object) ?? {}),
          [definition.field.slice(7)]: value,
        };
      else changes[definition.field] = value;
    }
    const captured = pendingSummary.map(
      ([name, definition]) =>
        [name, store.get(name, definition.source)] as const,
    );
    if (
      captured.length &&
      (await run(
        "Summary",
        "task-summary",
        { id: task.id, version: task.version, patch: changes },
        "Task update saved",
      ))
    )
      for (const [name, value] of captured) store.clear(name, value);
  }
  const select =
    (
      label: string,
      options: { id: string; name: string }[],
      multiple = false,
    ) =>
    (value: FieldValue, change: (value: FieldValue) => void) => (
      <select
        autoFocus
        aria-label={label}
        multiple={multiple}
        value={
          multiple ? (Array.isArray(value) ? value : []) : String(value ?? "")
        }
        onChange={(event) =>
          change(
            multiple
              ? [...event.target.selectedOptions].map((option) => option.value)
              : event.target.value,
          )
        }
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    );
  async function copyLink() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("task", task.id);
      url.searchParams.set(
        "business",
        task.businessId || data.activeBusinessId,
      );
      await navigator.clipboard.writeText(url.toString());
      setNotice("Task link copied. Access permissions still apply.");
    } catch {
      setErrors((prev) => ({
        ...prev,
        [key("Copy link")]:
          "Unable to copy. Copy the task URL from your browser address bar.",
      }));
    }
  }
  const changePreference = (name: "favorite" | "following") =>
    run(
      name,
      "task-preference",
      { taskId: task.id, [name]: !task[name] },
      name === "favorite"
        ? task.favorite
          ? "Removed from favorites"
          : "Added to favorites"
        : task.following
          ? "Unfollowed task"
          : "Following task updates",
    );
  function commentAction(
    comment: Task["comments"][number],
    operation: string,
    values: Record<string, unknown> = {},
  ) {
    return run(
      `comment:${comment.id}`,
      "task-comment",
      {
        taskId: task.id,
        commentId: comment.id,
        version: comment.version ?? 1,
        operation,
        ...values,
      },
      "Comment updated",
    );
  }
  async function uploadFile(file: File) {
    const id = task.id,
      opKey = key("Upload");
    if (!upload || saving.current.has(id)) return;
    saving.current.add(id);
    setPending((prev) => [...prev, opKey]);
    setErrors((prev) => ({ ...prev, [opKey]: "" }));
    setUploadProgress(0);
    setFailedUpload(null);
    try {
      await upload(id, file, setUploadProgress);
      await refresh?.();
      setNotice("Attachment uploaded");
    } catch (error) {
      setFailedUpload({ taskId: id, file });
      setErrors((prev) => ({ ...prev, [opKey]: (error as Error).message }));
    } finally {
      saving.current.delete(id);
      setPending((prev) => prev.filter((item) => item !== opKey));
    }
  }
  function breakdown(title: "Checklist" | "Milestones", items: TaskItem[]) {
    const entries = store.get<TaskItem[]>(title, items),
      draftItem = store.get<string>(`${title} item`, ""),
      milestoneDate = store.get<string>("Milestone date", "");
    const commitItems = async (next: TaskItem[]) => {
      if (store.conflict(title, items)) return false;
      store.set(title, next, items);
      if (
        await run(
          title,
          "task-breakdown",
          {
            id: task.id,
            version: task.version,
            checklist: title === "Checklist" ? next : (task.checklist ?? []),
            milestones: title === "Milestones" ? next : (task.milestones ?? []),
          },
          `${title} saved`,
        )
      ) {
        store.clear(title, next);
        return true;
      }
      return false;
    };
    return (
      <TaskSection
        key={title}
        title={title}
        count={`${entries.filter((item) => item.done).length}/${entries.length}`}
      >
        {entries.map((item, index) => (
          <div className="tp-checklist-row" key={item.id}>
            <input
              type="checkbox"
              aria-label={`Complete ${item.title}`}
              checked={item.done}
              disabled={locked || busy || store.conflict(title, items)}
              onChange={(event) =>
                void commitItems(
                  entries.map((row) =>
                    row.id === item.id
                      ? { ...row, done: event.target.checked }
                      : row,
                  ),
                )
              }
            />
            <input
              aria-label={`${title} item ${index + 1}`}
              className={item.done ? "tp-checked" : ""}
              value={item.title}
              maxLength={500}
              disabled={locked}
              onChange={(event) =>
                store.set(
                  title,
                  entries.map((row) =>
                    row.id === item.id
                      ? { ...row, title: event.target.value }
                      : row,
                  ),
                  items,
                )
              }
            />
            {title === "Milestones" && (
              <DateInput
                type="date"
                aria-label={`Date for ${item.title}`}
                value={item.dueDate}
                disabled={locked}
                onChange={(event) =>
                  store.set(
                    title,
                    entries.map((row) =>
                      row.id === item.id
                        ? { ...row, dueDate: event.target.value }
                        : row,
                    ),
                    items,
                  )
                }
              />
            )}
            {!locked && (
              <button
                type="button"
                className="tp-icon"
                aria-label={`Remove ${item.title}`}
                disabled={busy}
                onClick={() =>
                  void commitItems(entries.filter((row) => row.id !== item.id))
                }
              >
                <X size={13} />
              </button>
            )}
          </div>
        ))}
        {!entries.length && (
          <p className="tp-empty">Break this task into smaller steps.</p>
        )}
        {store.has(title) && (
          <div className="tp-editor-actions">
            <button
              className="tp-primary"
              disabled={busy || store.conflict(title, items)}
              onClick={() => void commitItems(entries)}
            >
              Save {title.toLowerCase()}
            </button>
            <button onClick={() => store.clear(title)}>Cancel</button>
            {store.conflict(title, items) && (
              <span role="alert">
                These items changed.{" "}
                <button onClick={() => store.rebase(title, items)}>
                  Keep my edits
                </button>
              </span>
            )}
          </div>
        )}
        {!locked && (
          <form
            className="tp-add-row"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!draftItem.trim()) return;
              const next = [
                ...entries,
                {
                  id: crypto.randomUUID(),
                  title: draftItem.trim(),
                  done: false,
                  dueDate: title === "Milestones" ? milestoneDate : "",
                },
              ];
              if (await commitItems(next)) {
                store.clear(`${title} item`, draftItem);
                if (title === "Milestones")
                  store.clear("Milestone date", milestoneDate);
              }
            }}
          >
            <Plus size={14} />
            <input
              aria-label={`New ${title === "Checklist" ? "checklist item" : "milestone"}`}
              placeholder={`Add ${title === "Checklist" ? "a checklist item" : "a milestone"}…`}
              value={draftItem}
              maxLength={500}
              onChange={(event) =>
                event.target.value
                  ? store.set(`${title} item`, event.target.value, "")
                  : store.clear(`${title} item`)
              }
            />
            {title === "Milestones" && (
              <DateInput
                type="date"
                aria-label="New milestone date"
                value={milestoneDate}
                onChange={(event) =>
                  store.set("Milestone date", event.target.value, "")
                }
              />
            )}
            <button
              disabled={
                busy ||
                !draftItem.trim() ||
                entries.length >= 50 ||
                store.conflict(title, items)
              }
            >
              Add
            </button>
          </form>
        )}
      </TaskSection>
    );
  }
  const commentDraftKey = replyTo ? `Reply ${replyTo}` : "Comment",
    commentText = store.get<string>(commentDraftKey, ""),
    mentions = store.get<string[]>(`${commentDraftKey} mentions`, []),
    assignedComment = store.get<string>(`${commentDraftKey} assignee`, "");
  const mentionMatch = commentText.match(/(?:^|\s)@([^@\n]{0,40})$/),
    mentionOptions = mentionMatch
      ? permittedPeople
          .filter((user) =>
            user.name.toLowerCase().includes(mentionMatch[1].toLowerCase()),
          )
          .slice(0, 5)
      : [];
  const roots = task.comments.filter((comment) => !comment.parentId);
  const filteredRoots = roots.filter(
    (comment) =>
      !commentSearch ||
      [
        comment,
        ...task.comments.filter((reply) => reply.parentId === comment.id),
      ].some((entry) =>
        `${entry.body} ${person(entry.authorId)}`
          .toLowerCase()
          .includes(commentSearch.toLowerCase()),
      ),
  );
  type TimelineItem =
    | { type: "comment"; item: Task["comments"][number] }
    | { type: "event"; item: NonNullable<Task["history"]>[number] };
  const timeline: TimelineItem[] = [
    ...(discussion === "Comments" && activityFilter !== "Task changes"
      ? filteredRoots.map((item) => ({ type: "comment" as const, item }))
      : []),
    ...(task.history ?? [])
      .filter((event) => {
        if (
          discussion === "Comments" &&
          /^(Comment added|Reply added)$/.test(event.action)
        )
          return false;
        if (discussion === "Comments" && activityFilter === "Comments")
          return false;
        if (
          discussion === "Activity" &&
          activityFilter !== "All updates" &&
          (activityFilter === "Comments"
            ? !/comment|reply/i.test(event.action)
            : /comment|reply/i.test(event.action))
        )
          return false;
        return (
          discussion !== "Comments" ||
          !commentSearch ||
          `${event.action} ${person(event.actorId)} ${event.details}`
            .toLowerCase()
            .includes(commentSearch.toLowerCase())
        );
      })
      .map((item) => ({ type: "event" as const, item })),
  ].sort(
    (a, b) =>
      Date.parse(a.item.createdAt) - Date.parse(b.item.createdAt) ||
      a.item.id.localeCompare(b.item.id),
  );
  function commentCard(comment: Task["comments"][number], reply = false) {
    const editing = store.has(`Edit comment ${comment.id}`),
      commentVersion = comment.version ?? 1;
    return (
      <article
        className={`tp-comment ${reply ? "tp-reply" : ""}`}
        key={comment.id}
      >
        <div className="tp-comment-heading">
          <span className="tp-avatar">
            {person(comment.authorId)
              .split(" ")
              .map((part) => part[0])
              .slice(0, 2)
              .join("")}
          </span>
          <strong>{person(comment.authorId)}</strong>
          <time
            dateTime={comment.createdAt}
            title={formatDateTime(new Date(comment.createdAt))}
          >
            {formatDate(new Date(comment.createdAt))}
          </time>
          {comment.version && comment.version > 1 && <small>updated</small>}
        </div>
        {editing ? (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                !store.conflict(`Edit comment ${comment.id}`, comment.body) &&
                (await commentAction(comment, "edit", {
                  body: store.get(`Edit comment ${comment.id}`, comment.body),
                }))
              )
                store.clear(`Edit comment ${comment.id}`);
            }}
          >
            <textarea
              aria-label="Edit comment"
              value={store.get(`Edit comment ${comment.id}`, comment.body)}
              maxLength={5000}
              onChange={(event) =>
                store.set(
                  `Edit comment ${comment.id}`,
                  event.target.value,
                  comment.body,
                )
              }
            />
            <div className="tp-editor-actions">
              <button
                disabled={
                  busy ||
                  store.conflict(`Edit comment ${comment.id}`, comment.body)
                }
              >
                Save comment
              </button>
              <button
                type="button"
                onClick={() => store.clear(`Edit comment ${comment.id}`)}
              >
                Cancel
              </button>
            </div>
            {store.conflict(`Edit comment ${comment.id}`, comment.body) && (
              <p role="alert">
                This comment changed.{" "}
                <button
                  type="button"
                  onClick={() =>
                    store.rebase(`Edit comment ${comment.id}`, comment.body)
                  }
                >
                  Keep my edit
                </button>
              </p>
            )}
          </form>
        ) : (
          <TaskRichText text={comment.body} />
        )}
        {comment.assigneeId && (
          <div
            className={`tp-assigned-comment ${comment.resolvedAt ? "resolved" : ""}`}
          >
            <Check size={13} />
            <span>
              {comment.resolvedAt ? "Resolved" : "Assigned"} ·{" "}
              {person(comment.assigneeId)}
            </span>
            {editable && (
              <button
                disabled={
                  busy ||
                  !(
                    comment.assigneeId === data.user.id ||
                    comment.authorId === data.user.id ||
                    manager ||
                    task.creatorId === data.user.id
                  )
                }
                onClick={() =>
                  void commentAction(comment, "resolve", {
                    resolved: !comment.resolvedAt,
                  })
                }
              >
                {comment.resolvedAt ? "Reopen" : "Resolve"}
              </button>
            )}
          </div>
        )}
        <div className="tp-comment-actions">
          {editable && !reply && (
            <button
              onClick={() => {
                setReplyTo(comment.id);
                setDiscussion("Comments");
              }}
            >
              <MessageSquare size={12} />
              Reply
            </button>
          )}
          {editable && comment.authorId === data.user.id && (
            <button
              onClick={() =>
                store.set(
                  `Edit comment ${comment.id}`,
                  comment.body,
                  comment.body,
                )
              }
            >
              Edit
            </button>
          )}
          {editable &&
            (manager ||
              comment.authorId === data.user.id ||
              task.creatorId === data.user.id) && (
              <label className="tp-comment-assign">
                <span className="sr-only">
                  Assign comment by {person(comment.authorId)}
                </span>
                <select
                  aria-label={`Assign comment ${comment.id}`}
                  disabled={busy}
                  value={comment.assigneeId || ""}
                  onChange={(event) =>
                    void commentAction(comment, "assign", {
                      assigneeId: event.target.value,
                    })
                  }
                >
                  <option value="">Assign…</option>
                  {permittedPeople.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          {["👍", "❤️", "🎉", "👀"].map((emoji) => {
            const ids = comment.reactions?.[emoji] ?? [];
            return (
              <button
                key={emoji}
                className={ids.includes(data.user.id) ? "active" : ""}
                aria-label={`${emoji} reaction to comment ${comment.id}`}
                aria-pressed={ids.includes(data.user.id)}
                disabled={!editable || busy}
                onClick={() =>
                  void commentAction(
                    { ...comment, version: commentVersion },
                    "react",
                    { emoji },
                  )
                }
              >
                {emoji}
                {ids.length > 0 && <span>{ids.length}</span>}
              </button>
            );
          })}
        </div>
      </article>
    );
  }
  const header = (
    <header
      className="tp-header"
      onKeyDown={(event) => {
        if (event.key === "Escape" && (menu || layoutMenu)) {
          event.preventDefault();
          event.stopPropagation();
          setMenu(false);
          setLayoutMenu(false);
        }
      }}
    >
      <div className="tp-breadcrumb">
        {parent && (
          <button
            className="tp-icon"
            aria-label="Open parent task"
            onClick={() => openTask(parent.id)}
          >
            <ArrowLeft size={16} />
          </button>
        )}
        <span>
          {data.businesses.find((business) => business.id === task.businessId)
            ?.name ?? "Workspace"}
        </span>
        <span>/</span>
        <span>{task.center}</span>
        {parent && (
          <>
            <span>/</span>
            <button onClick={() => openTask(parent.id)}>{parent.title}</button>
          </>
        )}
      </div>
      <div className="tp-header-actions">
        <span className="tp-task-id" title={task.id}>
          #{task.id.slice(-8)}
        </span>
        <button
          className={`tp-icon ${task.favorite ? "active" : ""}`}
          title="Favorite task"
          aria-label={
            task.favorite ? "Remove from favorites" : "Add to favorites"
          }
          aria-pressed={!!task.favorite}
          disabled={busy}
          onClick={() => void changePreference("favorite")}
        >
          <Star size={16} fill={task.favorite ? "currentColor" : "none"} />
        </button>
        <button
          className={`tp-icon ${task.following ? "active" : ""}`}
          title="Follow task updates"
          aria-label={task.following ? "Unfollow task" : "Follow task"}
          aria-pressed={!!task.following}
          disabled={busy}
          onClick={() => void changePreference("following")}
        >
          <Bell size={16} />
        </button>
        <button
          className="tp-icon"
          aria-label="Copy task link"
          onClick={() => void copyLink()}
        >
          <Link2 size={16} />
        </button>
        <div className="tp-menu-anchor">
          <button
            className="tp-icon"
            aria-label="Task layout"
            aria-expanded={layoutMenu}
            onClick={() => {
              setLayoutMenu(!layoutMenu);
              setMenu(false);
            }}
          >
            <PanelRight size={16} />
          </button>
          {layoutMenu && (
            <div className="tp-menu" role="menu" aria-label="Task layout">
              {(["modal", "fullscreen", "sidebar"] as TaskPopupLayout[]).map(
                (mode) => (
                  <button
                    role="menuitemradio"
                    aria-checked={mode === layout}
                    key={mode}
                    onClick={() => {
                      remember(mode);
                      setLayoutMenu(false);
                    }}
                  >
                    {mode === "fullscreen" ? (
                      <Maximize2 size={14} />
                    ) : (
                      <PanelRight size={14} />
                    )}
                    {mode === "modal"
                      ? "Modal"
                      : mode === "fullscreen"
                        ? "Full screen"
                        : "Docked sidebar"}
                    {layout === mode && <Check size={13} />}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
        <div className="tp-menu-anchor">
          <button
            className="tp-icon"
            aria-label="Task actions"
            aria-expanded={menu}
            onClick={() => {
              setMenu(!menu);
              setLayoutMenu(false);
            }}
          >
            <MoreHorizontal size={18} />
          </button>
          {menu && (
            <div className="tp-menu" role="menu" aria-label="Task actions">
              <button
                role="menuitem"
                onClick={() => {
                  void copyLink();
                  setMenu(false);
                }}
              >
                <Link2 size={14} />
                Copy task link
              </button>
              {(isExecutive(data.user) ||
                data.user.role === "OPERATIONS_MANAGER") && (
                <button
                  role="menuitem"
                  onClick={() => {
                    setManageFields(true);
                    setMenu(false);
                  }}
                >
                  Manage custom fields
                </button>
              )}
              {manager && editable && (
                <button
                  role="menuitem"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await run(
                        "Duplicate",
                        "tasks",
                        {
                          title: `${task.title.slice(0, 180)} (copy)`,
                          description: task.description,
                          center: task.center,
                          businessId: task.businessId,
                          assigneeId: task.assigneeId,
                          assigneeIds: assigned,
                          status: "To do",
                          priority: task.priority,
                          estimatedHours: task.estimatedHours,
                          tags: task.tags,
                          taskType: task.taskType,
                          customFields: task.customFields,
                          checklist: (task.checklist ?? []).map((item) => ({
                            ...item,
                            id: crypto.randomUUID(),
                            done: false,
                          })),
                        },
                        "Task duplicated",
                      )
                    )
                      setMenu(false);
                  }}
                >
                  <Copy size={14} />
                  Duplicate task
                </button>
              )}
            </div>
          )}
        </div>
        <button
          className="tp-icon tp-close"
          aria-label="Close task"
          onClick={requestClose}
        >
          <X size={18} />
        </button>
      </div>
    </header>
  );
  return (
    <TaskDetailShell layout={layout} close={requestClose} header={header}>
      {confirmClose && (
        <div className="tp-close-confirm" role="alert">
          <strong>
            {busy ? "A change is still saving." : "Keep your unsaved changes?"}
          </strong>
          <span>
            {busy
              ? "Wait for saving to finish before closing."
              : `${allDirty} draft${allDirty === 1 ? "" : "s"} will be discarded if you close this task workspace.`}
          </span>
          <button
            onClick={() => {
              setConfirmClose(false);
              const url = new URL(window.location.href);
              url.searchParams.set("task", task.id);
              window.history.replaceState({}, "", url);
            }}
          >
            Keep editing
          </button>
          <button
            className="tp-danger"
            disabled={pending.length > 0}
            onClick={() => exitAction.current()}
          >
            Discard drafts and close
          </button>
        </div>
      )}
      {taskErrors.length > 0 && (
        <div className="tp-errors" role="alert">
          {taskErrors.map(([id, message]) => (
            <p key={id}>
              {message}
              <button
                aria-label="Dismiss error"
                onClick={() => setErrors((prev) => ({ ...prev, [id]: "" }))}
              >
                <X size={12} />
              </button>
            </p>
          ))}
        </div>
      )}
      {notice && (
        <div className="tp-notice" role="status">
          {notice}
          <button
            className="tp-icon"
            aria-label="Dismiss task notification"
            onClick={() => setNotice("")}
          >
            <X size={12} />
          </button>
        </div>
      )}
      <nav className="tp-mobile-tabs" aria-label="Task panels">
        {["Details", "Comments"].map((name) => (
          <button
            key={name}
            className={tab === name ? "active" : ""}
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
            {name === "Comments" && <small>{task.comments.length}</small>}
          </button>
        ))}
      </nav>
      <div
        className={`tp-body tp-tab-${tab.toLowerCase()}`}
        style={
          { "--tp-discussion-width": `${paneWidth}px` } as React.CSSProperties
        }
      >
        <main className="tp-main" aria-label="Task content">
          <section className="tp-summary" aria-label="Task summary">
            <div className="tp-title-meta">
              <span>{task.taskType || "Task"}</span>
              {task.archived && (
                <span className="tp-archived">Deleted · read only</span>
              )}
              <span>Created by {person(task.creatorId)}</span>
            </div>
            <div className="tp-title">
              {field("Title", task.title, (value) => ({ title: value }), {
                display: (
                  <span className="tp-task-title" role="heading" aria-level={1}>
                    {task.title}
                  </span>
                ),
              })}
            </div>
            <div className="tp-primary-actions">
              <TaskStatusPicker
                data={data}
                save={save}
                busy={busy}
                value={task.statusLabel || task.status}
                aria-label="Task status"
                disabled={!editable}
                onChange={(status) => void patch("Status", { status })}
              />
              {editable &&
                !["Done", "Cancelled"].includes(task.status) &&
                (manager || assigned.includes(data.user.id)) && (
                  <>
                    <button
                      className="tp-complete"
                      disabled={busy}
                      onClick={() => void patch("Complete", { status: "Done" })}
                    >
                      <Check size={15} />
                      Mark complete
                    </button>
                    {task.status !== "In review" && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          void patch("Review", { status: "In review" })
                        }
                      >
                        Submit for CEO review
                      </button>
                    )}
                  </>
                )}
              {editable && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setReviewFormRequest((value) => value + 1);
                    showSection("Reviews");
                  }}
                >
                  <MessageSquare size={14} />
                  Request review
                </button>
              )}
            </div>
            <dl className="tp-core-fields">
              <div>
                <dt>Assignees</dt>
                <dd>
                  {field(
                    "Assignees",
                    assigned,
                    (value) => ({
                      assigneeIds: value,
                      assigneeId: (value as string[])[0] || task.assigneeId,
                    }),
                    {
                      disabled: !manager || !editable,
                      display: (
                        <span className="tp-people">
                          {assigned.slice(0, 3).map((id) => (
                            <span
                              className="tp-avatar"
                              key={id}
                              title={person(id)}
                            >
                              {person(id)
                                .split(" ")
                                .map((part) => part[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                          ))}
                          <span>{assigned.map(person).join(", ")}</span>
                        </span>
                      ),
                      editor: select(
                        "Assignees",
                        permittedPeople.map((user) => ({
                          id: user.id,
                          name: user.name,
                        })),
                        true,
                      ),
                    },
                  )}
                </dd>
              </div>
              <div>
                <dt>
                  <Flag size={13} />
                  Priority
                </dt>
                <dd>
                  {field(
                    "Priority",
                    task.priority,
                    (value) => ({ priority: value }),
                    {
                      display: (
                        <span
                          className={`tp-priority tp-priority-${task.priority.toLowerCase()}`}
                        >
                          <Flag size={14} />
                          {task.priority}
                        </span>
                      ),
                      editor: select(
                        "Priority",
                        ["Low", "Normal", "High", "Critical"].map((name) => ({
                          id: name,
                          name,
                        })),
                      ),
                    },
                  )}
                </dd>
              </div>
              <div>
                <dt>Repeat</dt>
                <dd>
                  {field(
                    "Repeat",
                    task.recurrence ?? "None",
                    (value) => ({ recurrence: value }),
                    {
                      editor: select(
                        "Repeat",
                        ["None", "Daily", "Weekly", "Monthly"].map((name) => ({
                          id: name,
                          name,
                        })),
                      ),
                    },
                  )}
                </dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>
                  {field(
                    "Due date",
                    task.dueDate?.slice(0, 10) || "",
                    (value) => ({ dueDate: value || null }),
                    {
                      display: task.dueDate
                        ? formatDate(task.dueDate)
                        : "Set due date",
                      editor: (value, change) => (
                        <DateInput
                          autoFocus
                          type="date"
                          aria-label="Due date"
                          value={String(value)}
                          onChange={(event) => change(event.target.value)}
                        />
                      ),
                    },
                  )}
                </dd>
              </div>
            </dl>
            <TaskSection title="Description">
              {field(
                "Description",
                task.description,
                (value) => ({ description: value }),
                {
                  multiline: true,
                  display: task.description ? (
                    <TaskRichText text={task.description} />
                  ) : (
                    <span className="tp-empty">
                      Add a description, notes, or acceptance criteria…
                    </span>
                  ),
                },
              )}
            </TaskSection>
            <details className="tp-summary-more">
              <summary>
                <ChevronDown size={14} />
                <span className="tp-see-more-label">See more</span>
                <span className="tp-see-less-label">See less</span>
                <small>Additional task fields</small>
              </summary>
              <dl className="tp-core-fields">
                <div>
                  <dt>Start date</dt>
                  <dd>
                    {field(
                      "Start date",
                      task.startDate?.slice(0, 10) || "",
                      (value) => ({ startDate: value || null }),
                      {
                        property: true,
                        display: task.startDate
                          ? formatDate(task.startDate)
                          : "Set start date",
                        editor: (value, change) => (
                          <DateInput
                            type="date"
                            aria-label="Start date"
                            value={String(value)}
                            onChange={(event) => change(event.target.value)}
                          />
                        ),
                      },
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Estimate</dt>
                  <dd>
                    {field(
                      "Estimate",
                      task.estimatedHours,
                      (value) => ({ estimatedHours: Number(value) }),
                      {
                        display: `${task.estimatedHours} hours`,
                        editor: (value, change) => (
                          <input
                            autoFocus
                            aria-label="Estimate"
                            type="number"
                            min="0"
                            max="10000"
                            step="0.25"
                            value={Number(value)}
                            onChange={(event) =>
                              change(
                                event.target.value === ""
                                  ? 0
                                  : Number(event.target.value),
                              )
                            }
                          />
                        ),
                      },
                    )}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Timer size={13} />
                    Tracked time
                  </dt>
                  <dd>
                    <div className="tp-timer">
                      <span>
                        {Math.floor(tracked / 60)}h {tracked % 60}m
                      </span>
                      {editable && (
                        <button
                          disabled={
                            busy || (!!timer && timer.taskId !== task.id)
                          }
                          title={
                            timer && timer.taskId !== task.id
                              ? "Stop your other running timer first"
                              : undefined
                          }
                          onClick={() =>
                            void run(
                              "Timer",
                              "time",
                              timer
                                ? { id: timer.id, stop: true }
                                : { taskId: task.id },
                              timer ? "Timer stopped" : "Timer started",
                            )
                          }
                        >
                          <Timer size={13} />
                          {timer?.taskId === task.id
                            ? "Stop timer"
                            : "Start timer"}
                        </button>
                      )}
                    </div>
                  </dd>
                </div>
                <div>
                  <dt>Task type</dt>
                  <dd>
                    {field(
                      "Task type",
                      task.taskType || "Task",
                      (value) => ({ taskType: value }),
                      {
                        property: true,
                        disabled: !editable,
                        editor: select(
                          "Task type",
                          config.types.map((name) => ({ id: name, name })),
                        ),
                      },
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Tags</dt>
                  <dd>
                    {field(
                      "Tags",
                      task.tags ?? [],
                      (value) => ({ tags: Array.isArray(value) ? value : [] }),
                      {
                        property: true,
                        disabled: !editable,
                        display: task.tags?.length ? (
                          <span className="tp-tags">
                            {task.tags.map((tag) => (
                              <span key={tag}>{tag}</span>
                            ))}
                          </span>
                        ) : (
                          "Add tags"
                        ),
                        editor: (value, change) => (
                          <TagEditor
                            value={Array.isArray(value) ? value : []}
                            onChange={change}
                            suggestions={[
                              ...new Set(
                                data.tasks.flatMap((item) => item.tags ?? []),
                              ),
                            ]}
                          />
                        ),
                      },
                    )}
                  </dd>
                </div>
              </dl>
              <TaskSection
                title="Custom fields"
                count={config.fields.length}
                open={config.fields.length > 0}
              >
                <div className="tp-custom-fields">
                  {config.fields.map((definition) => (
                    <div className="tp-custom-field" key={definition.id}>
                      <span title={definition.description}>
                        {definition.name}
                        {definition.required && <small> *</small>}
                      </span>
                      {field(
                        definition.name,
                        task.customFields?.[definition.id] ?? null,
                        (value) => ({
                          customFields: {
                            ...task.customFields,
                            [definition.id]: value,
                          },
                        }),
                        {
                          property: true,
                          draftKey: `custom:${definition.id}`,
                          disabled: !editable || definition.type === "formula",
                          display: (
                            <CustomFieldDisplay
                              field={definition}
                              values={task.customFields ?? {}}
                              data={data}
                            />
                          ),
                          editor: (value, change) => (
                            <CustomFieldInput
                              field={definition}
                              value={value}
                              values={task.customFields}
                              data={data}
                              onChange={change}
                            />
                          ),
                        },
                      )}
                    </div>
                  ))}
                  {!config.fields.length && (
                    <p className="tp-empty">
                      No custom fields configured for this business.
                    </p>
                  )}
                </div>
              </TaskSection>
            </details>
          </section>
          <div
            className="tp-section-tabs"
            role="tablist"
            aria-label="Task sections"
          >
            {[
              {
                name: "Checklist",
                count: store.get<TaskItem[]>("Checklist", task.checklist ?? [])
                  .length,
              },
              {
                name: "Milestones",
                count: store.get<TaskItem[]>(
                  "Milestones",
                  task.milestones ?? [],
                ).length,
              },
              { name: "Subtasks", count: children.length },
              { name: "Reviews", count: task.reviewRequests?.length ?? 0 },
              ...(task.processSteps?.length
                ? [{ name: "Process steps", count: task.processSteps.length }]
                : []),
              {
                name: "Delivery link",
                count: store.get<string>("Delivery link", task.evidence)
                  ? 1
                  : 0,
              },
              { name: "Attachments", count: task.attachments?.length ?? 0 },
            ].map(({ name, count }) => (
              <button
                key={name}
                role="tab"
                id={`${sectionId(name)}-tab`}
                aria-controls={sectionId(name)}
                aria-selected={sectionTab === name}
                tabIndex={sectionTab === name ? 0 : -1}
                onClick={() => showSection(name)}
                onKeyDown={(event) => {
                  const tabs = Array.from(
                    event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
                      '[role="tab"]',
                    ),
                  );
                  const index = tabs.indexOf(event.currentTarget);
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % tabs.length
                      : event.key === "ArrowLeft"
                        ? (index - 1 + tabs.length) % tabs.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? tabs.length - 1
                            : -1;
                  if (next < 0) return;
                  event.preventDefault();
                  tabs[next].click();
                  tabs[next].focus();
                }}
              >
                {name} <span className="tp-tab-count">{count}</span>
              </button>
            ))}
          </div>
          {panel(
            "Subtasks",
            <TaskSection
              title="Subtasks"
              count={`${children.filter((item) => ["Done", "Cancelled"].includes(item.status)).length}/${children.length}`}
            >
              {children.map((child) => (
                <div className="tp-subtask" key={child.id}>
                  <span
                    className={`tp-subtask-dot ${child.status === "Done" ? "done" : ""}`}
                    title={taskStatusLabel(child.status)}
                  >
                    {child.status === "Done" && <Check size={11} />}
                  </span>
                  <button onClick={() => openTask(child.id)}>
                    {child.title}
                  </button>
                  <small>
                    {taskStatusLabel(child.statusLabel || child.status)}
                  </small>
                  <span
                    title={taskAssignees(child).map(person).join(", ")}
                    className="tp-avatar"
                  >
                    {person(child.assigneeId).slice(0, 1)}
                  </span>
                  <small>
                    {child.dueDate ? formatDate(child.dueDate) : "No date"}
                  </small>
                </div>
              ))}
              {!children.length && (
                <p className="tp-empty">
                  Split this task into smaller pieces of work.
                </p>
              )}
              {!locked && (
                <form
                  className="tp-add-row"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const title = store.get<string>("New subtask", "");
                    if (!title.trim()) return;
                    if (
                      await run(
                        "Subtask",
                        "tasks",
                        {
                          title,
                          description: "",
                          center: task.center,
                          businessId: task.businessId,
                          assigneeId: data.user.id,
                          parentTaskId: task.id,
                          status: "To do",
                          priority: task.priority,
                          estimatedHours: 0,
                        },
                        "Subtask created",
                      )
                    )
                      store.clear("New subtask", title);
                  }}
                >
                  <Plus size={14} />
                  <input
                    aria-label="New subtask"
                    placeholder="Add a subtask…"
                    maxLength={200}
                    value={store.get("New subtask", "")}
                    onChange={(event) =>
                      event.target.value
                        ? store.set("New subtask", event.target.value, "")
                        : store.clear("New subtask")
                    }
                  />
                  <button
                    disabled={
                      busy || !store.get<string>("New subtask", "").trim()
                    }
                  >
                    Add subtask
                  </button>
                </form>
              )}
            </TaskSection>,
          )}
          {panel("Checklist", breakdown("Checklist", task.checklist ?? []))}
          {panel("Milestones", breakdown("Milestones", task.milestones ?? []))}
          {panel(
            "Reviews",
            <TaskSection
              title="Review requests"
              count={
                (task.reviewRequests ?? []).filter(
                  (request) => request.status === "Pending",
                ).length
              }
            >
              <TaskReviewPanel
                task={task}
                data={data}
                canRequest={editable}
                store={store}
                run={run}
                busy={busy}
                openRequest={reviewFormRequest}
              />
            </TaskSection>,
          )}
          {task.processSteps?.length
            ? panel(
                "Process steps",
                <TaskSection
                  title="Process steps"
                  count={`${task.processSteps.filter((step) => step.done).length}/${task.processSteps.length}`}
                >
                  <TaskProcessChecklist
                    task={task}
                    evidenceDraft={store.get<Record<string, string>>(
                      "Process evidence",
                      {},
                    )}
                    onEvidenceChange={(values) =>
                      store.set("Process evidence", values, {})
                    }
                    busy={busy || !editable}
                    error=""
                    save={async (action, body, message) => {
                      const saved = await run(
                        "Process steps",
                        action,
                        body,
                        message,
                      );
                      if (saved) {
                        const changed = body as {
                          stepId: string;
                          evidence: string;
                        };
                        const draftKey = key("Process evidence");
                        setDrafts((previous) => {
                          const values = {
                            ...((previous[draftKey]?.value as Record<
                              string,
                              string
                            >) ?? {}),
                          };
                          if (values[changed.stepId] === changed.evidence)
                            delete values[changed.stepId];
                          const next = { ...previous };
                          if (Object.keys(values).length)
                            next[draftKey] = { value: values, base: "{}" };
                          else delete next[draftKey];
                          return next;
                        });
                      }
                      return saved;
                    }}
                  />
                </TaskSection>,
              )
            : null}
          {panel(
            "Delivery link",
            <TaskSection title="Delivery link">
              {field(
                "Delivery link",
                task.evidence,
                (value) => ({ evidence: value }),
                {
                  disabled: !editable,
                  display: task.evidence ? (
                    <span>{task.evidence}</span>
                  ) : (
                    "Add delivery link"
                  ),
                },
              )}
              {task.evidence && /^https?:\/\//.test(task.evidence) && (
                <a
                  className="tp-related-task"
                  href={task.evidence}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={14} />
                  Open delivery evidence
                </a>
              )}
            </TaskSection>,
          )}
          {panel(
            "Attachments",
            <TaskSection
              title="Attachments"
              count={task.attachments?.length ?? 0}
            >
              <div className="tp-attachments">
                {(task.attachments ?? []).map((file) => {
                  const url = `/api/task-files/${encodeURIComponent(file.id)}?businessId=${encodeURIComponent(data.activeBusinessId)}`;
                  return (
                    <div className="tp-attachment" key={file.id}>
                      {file.mime.startsWith("image/") ? (
                        <a
                          href={`${url}&preview=1`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Preview ${file.name}`}
                        >
                          <img
                            src={`${url}&preview=1`}
                            alt={file.name}
                            loading="lazy"
                          />
                        </a>
                      ) : (
                        <Paperclip size={22} />
                      )}
                      <span>
                        <strong>{file.name}</strong>
                        <small>
                          {Math.ceil(file.size / 1024)} KB ·{" "}
                          {person(file.uploadedBy)}
                        </small>
                      </span>
                      <a
                        className="tp-icon"
                        href={url}
                        aria-label={`Download ${file.name}`}
                      >
                        <Download size={15} />
                      </a>
                      {editable &&
                        (file.uploadedBy === data.user.id ||
                          manager ||
                          task.creatorId === data.user.id) && (
                          <button
                            className="tp-icon"
                            aria-label={`Remove attachment ${file.name}`}
                            disabled={busy}
                            onClick={() =>
                              void run(
                                "Attachment",
                                "task-attachment-remove",
                                { taskId: task.id, attachmentId: file.id },
                                "Attachment removed",
                              )
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                    </div>
                  );
                })}
              </div>
              {editable && upload && (
                <div
                  className={`tp-dropzone ${busy ? "pending" : ""}`}
                  onDragOver={(event) => {
                    if (!busy) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const file = event.dataTransfer.files[0];
                    if (file && !busy) void uploadFile(file);
                  }}
                >
                  <Paperclip size={16} />
                  <button
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    {pending.includes(key("Upload"))
                      ? "Uploading…"
                      : "Upload a file or drop it here"}
                  </button>
                  <small>PNG, JPG, PDF, TXT, CSV, DOCX · up to 3 MB</small>
                  {pending.includes(key("Upload")) && (
                    <progress
                      aria-label="Attachment upload progress"
                      max={100}
                      value={uploadProgress}
                    />
                  )}
                  {failedUpload?.taskId === task.id && !busy && (
                    <button
                      type="button"
                      onClick={() => void uploadFile(failedUpload.file)}
                    >
                      Retry upload: {failedUpload.file.name}
                    </button>
                  )}
                  <input
                    ref={fileInput}
                    type="file"
                    hidden
                    accept=".png,.jpg,.jpeg,.pdf,.txt,.csv,.docx"
                    aria-label="Upload task attachment"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadFile(file);
                      event.target.value = "";
                    }}
                  />
                </div>
              )}
            </TaskSection>,
          )}
          {editable &&
            task.status === "In review" &&
            canAcceptTask(data.user, task) && (
              <TaskSection title="Review delivery">
                <form
                  className="tp-review"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (
                      await run(
                        "Review delivery",
                        "task-review",
                        {
                          id: task.id,
                          version: task.version,
                          outcome: store.get("Review outcome", "Accepted"),
                          note: store.get("Review feedback", ""),
                        },
                        "Review recorded",
                      )
                    ) {
                      store.clear("Review outcome");
                      store.clear("Review feedback");
                    }
                  }}
                >
                  <label>
                    Review outcome
                    <select
                      aria-label="Review outcome"
                      value={store.get("Review outcome", "Accepted")}
                      onChange={(event) =>
                        store.set(
                          "Review outcome",
                          event.target.value,
                          "Accepted",
                        )
                      }
                    >
                      {["Accepted", "Changes requested", "Rejected"].map(
                        (outcome) => (
                          <option key={outcome}>{outcome}</option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    Review feedback
                    <textarea
                      aria-label="Review feedback"
                      maxLength={5000}
                      required={
                        store.get("Review outcome", "Accepted") !== "Accepted"
                      }
                      value={store.get("Review feedback", "")}
                      onChange={(event) =>
                        store.set("Review feedback", event.target.value, "")
                      }
                    />
                  </label>
                  <button className="tp-primary" disabled={busy}>
                    Record review
                  </button>
                </form>
              </TaskSection>
            )}
          {manager && editable && (
            <TaskSection title="Move task" open={false}>
              {field("Center", task.center, (value) => ({ center: value }), {
                editor: select(
                  "Center",
                  [
                    ...new Set(
                      data.tasks
                        .map((item) => item.center)
                        .concat([
                          "Executive",
                          "Operations",
                          "Technology",
                          "Marketing",
                          "HR",
                          "Finance",
                        ]),
                    ),
                  ]
                    .filter((center) => canCenter(data.user, center))
                    .map((name) => ({ id: name, name })),
                ),
              })}
              <p className="tp-empty">
                Assignees must have access to the destination center. Subtasks
                retain their parent’s center.
              </p>
            </TaskSection>
          )}
        </main>
        <div
          className="tp-divider"
          role="separator"
          aria-label="Comments pane width"
          aria-orientation="vertical"
          aria-valuemin={280}
          aria-valuemax={520}
          aria-valuenow={paneWidth}
          tabIndex={0}
          onKeyDown={(event) => {
            if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
              event.preventDefault();
              const next = Math.max(
                280,
                Math.min(
                  520,
                  paneWidth + (event.key === "ArrowLeft" ? 20 : -20),
                ),
              );
              setPaneWidth(next);
              remember(layout, next);
            }
          }}
          onPointerDown={(event) => {
            layerWidth.current =
              event.currentTarget.parentElement!.getBoundingClientRect().right;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              setPaneWidth(
                Math.max(
                  280,
                  Math.min(520, layerWidth.current - event.clientX),
                ),
              );
          }}
          onPointerUp={(event) => {
            event.currentTarget.releasePointerCapture(event.pointerId);
            remember(layout);
          }}
        />
        <aside className="tp-discussion" aria-label="Task comments">
          <div className="tp-discussion-header">
            <div className="tp-discussion-tabs">
              {["Comments", "Activity"].map((name) => (
                <button
                  className={discussion === name ? "active" : ""}
                  aria-pressed={discussion === name}
                  key={name}
                  onClick={() => setDiscussion(name)}
                >
                  {name}
                  {name === "Comments" && <small>{task.comments.length}</small>}
                </button>
              ))}
            </div>
            <div className="tp-feed-controls">
              {discussion === "Comments" && (
                <label className="tp-search">
                  <Search size={14} />
                  <input
                    aria-label="Search comments and updates"
                    placeholder="Search comments and updates"
                    value={commentSearch}
                    onChange={(event) => setCommentSearch(event.target.value)}
                  />
                </label>
              )}
              <select
                aria-label="Filter task activity"
                value={activityFilter}
                onChange={(event) => setActivityFilter(event.target.value)}
              >
                {["All updates", "Task changes", "Comments"].map((filter) => (
                  <option key={filter}>{filter}</option>
                ))}
              </select>
            </div>
          </div>
          <div
            className="tp-discussion-feed"
            aria-label={
              discussion === "Comments" ? "Comments" : "Task activity"
            }
          >
            {timeline.map((entry) =>
              entry.type === "comment" ? (
                <div className="tp-thread" key={`comment-${entry.item.id}`}>
                  {commentCard(entry.item)}
                  {task.comments
                    .filter((reply) => reply.parentId === entry.item.id)
                    .map((reply) => commentCard(reply, true))}
                </div>
              ) : (
                <article className="tp-activity" key={`event-${entry.item.id}`}>
                  <span className="tp-activity-dot" />
                  <strong>{deletionLabel(entry.item.action)}</strong>
                  <small>
                    {person(entry.item.actorId)} ·{" "}
                    {formatDateTime(new Date(entry.item.createdAt))}
                  </small>
                  <ActivityDetails details={entry.item.details} />
                </article>
              ),
            )}
            {!timeline.length && (
              <div className="tp-discussion-empty">
                <MessageSquare size={26} />
                <strong>
                  {commentSearch
                    ? "No matching comments or updates"
                    : "Start the conversation"}
                </strong>
                <p>
                  {commentSearch
                    ? "Try a different search."
                    : "Share an update, ask a question, or mention a teammate."}
                </p>
              </div>
            )}
          </div>
          {editable && (
            <form
              className="tp-composer"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!commentText.trim()) return;
                if (
                  await run(
                    "Post comment",
                    "comments",
                    {
                      taskId: task.id,
                      body: commentText,
                      mentionIds: mentions,
                      parentId: replyTo,
                      assigneeId: assignedComment || null,
                    },
                    replyTo ? "Reply posted" : "Comment posted",
                  )
                ) {
                  store.clear(commentDraftKey, commentText);
                  store.clear(`${commentDraftKey} mentions`);
                  store.clear(`${commentDraftKey} assignee`);
                  setReplyTo(null);
                  setCommentPreview(false);
                }
              }}
            >
              {replyTo && (
                <div className="tp-reply-context">
                  Replying to{" "}
                  {person(
                    task.comments.find((comment) => comment.id === replyTo)
                      ?.authorId ?? "",
                  )}
                  <button
                    type="button"
                    aria-label="Cancel reply"
                    onClick={() => setReplyTo(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              <TaskTextEditor
                label={replyTo ? "Reply" : "Comment"}
                value={commentText}
                onChange={(text) =>
                  text
                    ? store.set(commentDraftKey, text, "")
                    : store.clear(commentDraftKey)
                }
                preview={commentPreview}
                onPreview={() => setCommentPreview(!commentPreview)}
              />
              {mentionOptions.length > 0 && (
                <div
                  className="tp-mention-options"
                  aria-label="Mention suggestions"
                >
                  {mentionOptions.map((user) => (
                    <button
                      type="button"
                      key={user.id}
                      onClick={() => {
                        store.set(
                          commentDraftKey,
                          commentText.replace(
                            /@([^@\n]{0,40})$/,
                            `@${user.name} `,
                          ),
                          "",
                        );
                        store.set(
                          `${commentDraftKey} mentions`,
                          [...new Set([...mentions, user.id])],
                          [],
                        );
                      }}
                    >
                      {user.name}
                    </button>
                  ))}
                </div>
              )}
              {mentions.length > 0 && (
                <div className="tp-mentioned">
                  Notifying{" "}
                  {mentions.map((id) => (
                    <button
                      type="button"
                      key={id}
                      aria-label={`Remove mention ${person(id)}`}
                      onClick={() =>
                        store.set(
                          `${commentDraftKey} mentions`,
                          mentions.filter((value) => value !== id),
                          [],
                        )
                      }
                    >
                      @{person(id)} ×
                    </button>
                  ))}
                </div>
              )}
              <div className="tp-composer-actions">
                <select
                  aria-label="Assign new comment"
                  value={assignedComment}
                  onChange={(event) =>
                    event.target.value
                      ? store.set(
                          `${commentDraftKey} assignee`,
                          event.target.value,
                          "",
                        )
                      : store.clear(`${commentDraftKey} assignee`)
                  }
                >
                  <option value="">Assign comment…</option>
                  {permittedPeople.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
                <button
                  className="tp-primary"
                  disabled={busy || !commentText.trim()}
                >
                  <Send size={13} />
                  {pending.includes(key("Post comment")) ? "Sending…" : "Send"}
                </button>
              </div>
            </form>
          )}
        </aside>
      </div>
      <footer className="tp-task-footer">
        {(manager || task.creatorId === data.user.id) &&
          canAction(data.user, task.center, "edit") &&
          !task.reviewAccessOnly && (
            <button
              className={task.archived ? "tp-restore-task" : "tp-delete-task"}
              disabled={busy}
              onClick={() =>
                void run(
                  "Delete",
                  "task-archive",
                  {
                    id: task.id,
                    version: task.version,
                    archived: !task.archived,
                  },
                  task.archived ? "Task restored" : "Task deleted",
                )
              }
            >
              <Trash2 size={14} />
              {task.archived ? "Restore task" : "Delete task"}
            </button>
          )}
        <span>
          {pendingSummary.length
            ? `${pendingSummary.length} unsaved task field${pendingSummary.length === 1 ? "" : "s"}`
            : task.reviewAccessOnly
              ? "Shared access · task fields are read only"
              : "Task changes are saved"}
        </span>
        <button
          className="tp-primary"
          disabled={
            !editable || busy || !pendingSummary.length || summaryConflict
          }
          onClick={() => void saveSummary()}
        >
          {pending.includes(key("Summary")) ? "Saving…" : "Save update"}
        </button>
      </footer>
      {manageFields && (
        <TaskFieldManager
          data={data}
          save={save}
          busy={busy}
          close={() => setManageFields(false)}
        />
      )}
    </TaskDetailShell>
  );
}
function CustomFieldDisplay({
  field,
  values,
  data,
}: {
  field: ReturnType<typeof readTaskCustomization>["fields"][number];
  values: Record<string, FieldValue>;
  data: Workspace;
}) {
  if (field.type === "formula")
    return (
      <CustomFieldInput
        field={field}
        value={values[field.id]}
        values={values}
        data={data}
        disabled
        onChange={() => {}}
      />
    );
  const value = values[field.id];
  if (value == null || value === "" || (Array.isArray(value) && !value.length))
    return <span className="tp-empty">Set {field.name.toLowerCase()}</span>;
  if (field.type === "people" && Array.isArray(value))
    return (
      <>
        {value
          .map(
            (id) =>
              data.users.find((user) => user.id === id)?.name ??
              "Former team member",
          )
          .join(", ")}
      </>
    );
  if (field.type === "date") return <>{formatDate(String(value))}</>;
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  return <>{Array.isArray(value) ? value.join(", ") : String(value)}</>;
}
function TagEditor({
  value,
  onChange,
  suggestions,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  suggestions: string[];
}) {
  const [text, setText] = useState("");
  const add = (tag: string) => {
    const next = tag.trim().slice(0, 200);
    if (next && !value.includes(next) && value.length < 20)
      onChange([...value, next]);
    setText("");
  };
  return (
    <div className="tp-tag-editor">
      <div className="tp-tags">
        {value.map((tag) => (
          <button
            type="button"
            key={tag}
            onClick={() => onChange(value.filter((item) => item !== tag))}
          >
            {tag} ×
          </button>
        ))}
      </div>
      <div className="tp-add-row">
        <input
          autoFocus
          aria-label="New tag"
          placeholder="Add tag…"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add(text);
            }
          }}
        />
        <button type="button" disabled={!text.trim()} onClick={() => add(text)}>
          Add
        </button>
      </div>
      <div className="tp-tag-suggestions">
        {suggestions
          .filter(
            (tag) =>
              !value.includes(tag) &&
              tag.toLowerCase().includes(text.toLowerCase()),
          )
          .slice(0, 6)
          .map((tag) => (
            <button type="button" key={tag} onClick={() => add(tag)}>
              {tag}
            </button>
          ))}
      </div>
    </div>
  );
}
function ActivityDetails({ details }: { details: string }) {
  try {
    const parsed = JSON.parse(details);
    if (parsed.before && parsed.after) {
      const keys = Object.keys(parsed.after).filter(
        (key) =>
          JSON.stringify(parsed.before[key]) !==
          JSON.stringify(parsed.after[key]),
      );
      return (
        <p>
          {keys
            .map((key) => key.replace(/([A-Z])/g, " $1").toLowerCase())
            .join(", ")}{" "}
          updated
        </p>
      );
    }
  } catch {}
  return <p>{details.length > 250 ? `${details.slice(0, 250)}…` : details}</p>;
}
