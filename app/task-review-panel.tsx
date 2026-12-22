"use client";
import { useEffect, useState } from "react";
import { MessageSquare, Plus, X } from "lucide-react";
import type { Task, Workspace } from "../lib/types";
import { canReceiveTaskReview } from "../lib/task-review-access";
import { formatDate, formatDateTime } from "../lib/date-format";
import type { DraftStore } from "./task-detail-popup";
import { DateInput } from "./date-input";
import { TaskRichText, TaskTextEditor } from "./task-rich-text";

type Run = (
  field: string,
  action: string,
  body: unknown,
  message?: string,
) => Promise<boolean>;
export function TaskReviewPanel({
  task,
  data,
  canRequest,
  store,
  run,
  busy,
  openRequest = 0,
}: {
  task: Task;
  data: Workspace;
  canRequest: boolean;
  store: DraftStore;
  run: Run;
  busy: boolean;
  openRequest?: number;
}) {
  const [requesting, setRequesting] = useState(false),
    [preview, setPreview] = useState(false);
  useEffect(() => {
    setRequesting(false);
  }, [task.id]);
  const name = (id: string) =>
    data.users.find((person) => person.id === id)?.name ?? "Former team member";
  const candidates = data.users.filter(
    (person) =>
      person.id !== data.user.id &&
      data.memberships.find((membership) => membership.userId === person.id)
        ?.active !== false &&
      canReceiveTaskReview(person, task),
  );
  const requests = task.reviewRequests ?? [];
  const beginRequest = () => {
    setRequesting(true);
    if (!store.has("Review links")) {
      const url = new URL(window.location.href);
      url.searchParams.set("task", task.id);
      url.searchParams.set("business", data.activeBusinessId);
      store.set("Review links", task.evidence || url.href, "");
    }
  };
  useEffect(() => {
    if (openRequest) beginRequest();
  }, [openRequest]);
  return (
    <div className="tp-peer-reviews">
      <p className="tp-empty">
        Ask a teammate to look over the work. Include the links and what you
        want checked.
      </p>
      {requests.map((request) => (
        <article className="tp-peer-review" key={request.id}>
          <header>
            <MessageSquare size={14} />
            <strong>Review from {name(request.reviewerId)}</strong>
            <span
              className={`tp-review-status status-${request.status.toLowerCase()}`}
            >
              {request.status}
            </span>
          </header>
          <small>
            Requested by {name(request.requesterId)}
            {request.dueDate ? ` · Due ${formatDate(request.dueDate)}` : ""}
          </small>
          <TaskRichText text={request.instructions} />
          <div className="tp-review-links">
            {request.links.map((link, index) => (
              <a key={link} href={link} target="_blank" rel="noreferrer">
                {request.links.length === 1
                  ? "Open review link"
                  : `Review link ${index + 1}`}{" "}
                ↗
              </a>
            ))}
          </div>
          {request.response && (
            <div className="tp-review-response">
              <strong>
                {request.status === "Declined"
                  ? "Unable to review"
                  : "Review notes"}
              </strong>
              <TaskRichText text={request.response} />
              {request.respondedAt && (
                <small>{formatDateTime(new Date(request.respondedAt))}</small>
              )}
            </div>
          )}
          {request.status === "Pending" &&
            request.reviewerId === data.user.id &&
            !task.archived &&
            canReceiveTaskReview(data.user, task) && (
              <form
                className="tp-peer-response-form"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const response = store.get<string>(
                    `Review response ${request.id}`,
                    "",
                  );
                  const submitter = (event.nativeEvent as SubmitEvent)
                    .submitter as HTMLButtonElement | null;
                  const status =
                    submitter?.value === "Declined" ? "Declined" : "Reviewed";
                  if (
                    await run(
                      `Respond ${request.id}`,
                      "task-review-respond",
                      {
                        id: request.id,
                        taskId: task.id,
                        version: request.version,
                        status,
                        response,
                      },
                      status === "Reviewed"
                        ? "Review sent to the requester"
                        : "Requester notified that you cannot review",
                    )
                  )
                    store.clear(`Review response ${request.id}`, response);
                }}
              >
                <label>
                  Review notes
                  <textarea
                    aria-label={`Review notes ${request.id}`}
                    value={store.get(`Review response ${request.id}`, "")}
                    required
                    maxLength={5000}
                    rows={3}
                    placeholder="What did you check? Any suggestions or issues?"
                    onChange={(event) =>
                      event.target.value
                        ? store.set(
                            `Review response ${request.id}`,
                            event.target.value,
                            "",
                          )
                        : store.clear(`Review response ${request.id}`)
                    }
                  />
                </label>
                <div className="tp-editor-actions">
                  <button
                    className="tp-primary"
                    value="Reviewed"
                    disabled={busy}
                  >
                    Submit review
                  </button>
                  <button value="Declined" disabled={busy}>
                    Unable to review
                  </button>
                </div>
              </form>
            )}
          {request.status === "Pending" &&
            request.requesterId === data.user.id &&
            !task.archived && (
              <button
                className="tp-cancel-review"
                disabled={busy}
                onClick={() =>
                  void run(
                    `Cancel ${request.id}`,
                    "task-review-cancel",
                    {
                      id: request.id,
                      taskId: task.id,
                      version: request.version,
                    },
                    "Review request cancelled",
                  )
                }
              >
                Cancel request
              </button>
            )}
        </article>
      ))}
      {canRequest && !requesting && (
        <button className="tp-request-review" onClick={beginRequest}>
          <Plus size={14} />
          Request a teammate review
        </button>
      )}
      {canRequest && requesting && (
        <form
          className="tp-request-review-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const reviewerId = store.get("Review teammate", ""),
              instructions = store.get("Review instructions", ""),
              links = store.get<string>("Review links", ""),
              dueDate = store.get("Review due date", "");
            if (
              await run(
                "Request review",
                "task-review-request",
                {
                  taskId: task.id,
                  reviewerId,
                  instructions,
                  links: links
                    .split(/\n/)
                    .map((link) => link.trim())
                    .filter(Boolean),
                  dueDate,
                },
                "Review requested from your teammate",
              )
            ) {
              store.clear("Review teammate", reviewerId);
              store.clear("Review instructions", instructions);
              store.clear("Review links", links);
              store.clear("Review due date", dueDate);
              setRequesting(false);
            }
          }}
        >
          <div className="tp-peer-request-heading">
            <strong>Request a teammate review</strong>
            <button
              type="button"
              className="tp-icon"
              aria-label="Hide review request form"
              onClick={() => setRequesting(false)}
            >
              <X size={14} />
            </button>
          </div>
          <label>
            Team member
            <select
              aria-label="Review teammate"
              value={store.get("Review teammate", "")}
              required
              onChange={(event) =>
                store.set("Review teammate", event.target.value, "")
              }
            >
              <option value="">Choose a teammate…</option>
              {candidates.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name} · {person.center}
                </option>
              ))}
            </select>
          </label>
          {!candidates.length && (
            <p className="tp-empty">
              No eligible teammates are available in this business.
            </p>
          )}
          <label>
            Links to review
            <textarea
              aria-label="Review links"
              rows={2}
              required
              maxLength={20000}
              placeholder="One link per line"
              value={store.get("Review links", "")}
              onChange={(event) =>
                store.set("Review links", event.target.value, "")
              }
            />
          </label>
          <label>How to review</label>
          <TaskTextEditor
            label="Review instructions"
            value={store.get("Review instructions", "")}
            onChange={(value) => store.set("Review instructions", value, "")}
            preview={preview}
            onPreview={() => setPreview(!preview)}
          />
          <label>
            Due date (optional)
            <DateInput
              aria-label="Review due date"
              type="date"
              value={store.get("Review due date", "")}
              onChange={(event) =>
                store.set("Review due date", event.target.value, "")
              }
            />
          </label>
          <button
            className="tp-primary"
            disabled={
              busy ||
              !store.get<string>("Review instructions", "").trim() ||
              !store.get("Review teammate", "")
            }
          >
            Send review request
          </button>
        </form>
      )}
    </div>
  );
}
export function TaskReviewInbox({
  data,
  openTask,
}: {
  data: Workspace;
  openTask: (id: string) => void;
}) {
  const incoming = data.tasks.flatMap((task) =>
    (task.reviewRequests ?? [])
      .filter(
        (request) =>
          request.status === "Pending" && request.reviewerId === data.user.id,
      )
      .map((request) => ({ task, request })),
  );
  const outgoing = data.tasks.flatMap((task) =>
    (task.reviewRequests ?? [])
      .filter(
        (request) =>
          request.status === "Pending" && request.requesterId === data.user.id,
      )
      .map((request) => ({ task, request })),
  );
  if (!incoming.length && !outgoing.length) return null;
  const person = (id: string) =>
    data.users.find((user) => user.id === id)?.name ?? "Team member";
  return (
    <section
      className="panel padded task-review-inbox"
      aria-label="Teammate reviews"
    >
      <div className="row between">
        <h2>Teammate reviews</h2>
        <span className="count-badge">{incoming.length + outgoing.length}</span>
      </div>
      {[...incoming, ...outgoing].map(({ task, request }) => (
        <button
          className="task-review-inbox-row"
          key={request.id}
          onClick={() => openTask(task.id)}
        >
          <MessageSquare size={17} />
          <span>
            <strong>{task.title}</strong>
            <small>
              {request.reviewerId === data.user.id
                ? `${person(request.requesterId)} requested your review`
                : `Waiting for ${person(request.reviewerId)}`}
            </small>
          </span>
          <small>
            {request.dueDate
              ? `Due ${formatDate(request.dueDate)}`
              : "No due date"}
          </small>
        </button>
      ))}
    </section>
  );
}
