"use client";
import { formatDate } from "../lib/date-format";
import type { FormEvent } from "react";
import type { WorkRecord } from "@/lib/types";
import { goalValues } from "@/lib/executive";
import type { ExecutiveSave } from "./executive-goals";
export function GoalProgress({
  record,
  busy,
  save,
}: {
  record: WorkRecord;
  busy: boolean;
  save: ExecutiveSave;
}) {
  const values = goalValues(record),
    locked =
      record.archived ||
      ["In review", "Approved", "Completed"].includes(record.status);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await save(
      "goal-progress",
      {
        id: record.id,
        version: record.version,
        progress: form.get("progress"),
      },
      "Goal progress reported",
    );
  }
  return (
    <form onSubmit={submit} className="edit-form executive-form">
      <h3>{record.title}</h3>
      <p>{record.description}</p>
      <dl className="executive-facts">
        <div>
          <dt>Target</dt>
          <dd>{values.target || "Not yet defined"}</dd>
        </div>
        <div>
          <dt>Success measure</dt>
          <dd>{values.metric || "Not yet defined"}</dd>
        </div>
        <div>
          <dt>Target date</dt>
          <dd>{formatDate(record.dueDate)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{record.status}</dd>
        </div>
      </dl>
      <p>
        An executive maintains the goal definition. You can report progress as
        its accountable owner.
      </p>
      {locked ? (
        <p className="info">This goal is closed or locked for review.</p>
      ) : (
        <>
          <label>
            Reported progress (%)
            <input
              name="progress"
              type="number"
              min={0}
              max={100}
              step="any"
              required
              defaultValue={values.progress || 0}
            />
          </label>
          <div className="form-actions">
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : "Report progress"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
