"use client";
import { formatDate } from "../lib/date-format";
import type { Approval, Workspace } from "@/lib/types";
import { executiveDecisions, isGoal } from "@/lib/executive";
export function ExecutiveAttention({
  data,
  decisions,
  goal,
  review,
  task,
}: {
  data: Workspace;
  decisions: (id?: string) => void;
  goal: (id: string) => void;
  review: (approval: Approval) => void;
  task: (id: string) => void;
}) {
  const requests = executiveDecisions(data).filter(
    (item) =>
      ["Pending", "Open"].includes(item.status) &&
      item.responsibleId === data.user.id,
  );
  const taskReviews = data.tasks.filter(
    (item) => item.status === "In review" && item.reviewerId === data.user.id,
  );
  const exceptions = data.tasks.filter(
    (item) =>
      !["Done", "Cancelled"].includes(item.status) &&
      (item.status === "Blocked" ||
        (!!item.dueDate && +new Date(item.dueDate) < Date.now())),
  );
  const overdueGoals = data.records.filter(
    (record) =>
      isGoal(record) &&
      !record.archived &&
      record.status !== "Completed" &&
      record.dueDate &&
      +new Date(record.dueDate) < Date.now(),
  );
  return (
    <section className="panel padded">
      <div className="row between">
        <div>
          <h2>Needs your attention</h2>
          <p>
            Decisions awaiting you, delivery exceptions, and overdue outcomes.
          </p>
        </div>
        <button onClick={() => decisions()}>Review all decisions</button>
      </div>
      <div className="executive-attention-list">
        {taskReviews.map((item) => (
          <article className="business-line" key={`review-${item.id}`}>
            <div>
              <b>{item.title}</b>
              <small>Awaiting your review · {item.center}</small>
            </div>
            <button onClick={() => task(item.id)}>Review task</button>
          </article>
        ))}
        {requests.slice(0, 4).map((item) => (
          <article className="business-line" key={item.id}>
            <div>
              <b>{item.title}</b>
              <small>
                {item.kind} · {item.center} · {item.priority}
              </small>
            </div>
            <button
              onClick={() =>
                item.approval ? review(item.approval) : decisions(item.id)
              }
            >
              {item.approval ? "Review request" : "Record outcome"}
            </button>
          </article>
        ))}
        {exceptions.slice(0, 4).map((item) => (
          <article className="business-line" key={item.id}>
            <div>
              <b>{item.title}</b>
              <small>
                {item.center} ·{" "}
                {item.status === "Blocked" ? "Blocked" : "Overdue"}
                {item.delayReason ? ` · ${item.delayReason}` : ""}
              </small>
            </div>
            <button onClick={() => task(item.id)}>Inspect work</button>
          </article>
        ))}
        {overdueGoals.slice(0, 3).map((item) => (
          <article className="business-line" key={item.id}>
            <div>
              <b>{item.title}</b>
              <small>
                Goal past its target date · {formatDate(item.dueDate)}
              </small>
            </div>
            <button onClick={() => goal(item.id)}>Review goal</button>
          </article>
        ))}
        {!taskReviews.length &&
          !requests.length &&
          !exceptions.length &&
          !overdueGoals.length && (
            <p>
              No pending decisions assigned to you, blocked assignments, or
              overdue commitments in this workspace.
            </p>
          )}
      </div>
    </section>
  );
}
