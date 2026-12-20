"use client";
import { usePageHeroActions } from "./page-hero";
import { useState } from "react";
import type { Workspace, WorkRecord } from "@/lib/types";
import type { OpenRecord, Save } from "./marketing-workspace";
import { manages, canAction } from "@/lib/config";
export function PeopleWorkflows({
  data,
  page,
  open,
  save,
  busy,
}: {
  data: Workspace;
  page: string;
  open: OpenRecord;
  save: Save;
  busy: boolean;
}) {
  const hiring = ["Talent Management", "Hiring Roles"].includes(page);
  const heroActive = usePageHeroActions({
    primary: canAction(data.user, "HR", "create")
      ? {
          label: hiring ? "New candidate" : "Record availability",
          icon: "plus",
          onClick: () =>
            open(undefined, {
              module: hiring ? "Talent Management" : "Workforce",
              fields: hiring ? undefined : { kind: "Schedule" },
            }),
        }
      : undefined,
    secondary: hiring
      ? { label: "Open roles", onClick: () => setView("Roles") }
      : { label: "Attendance", onClick: () => setView("Attendance") },
  });
  const [view, setView] = useState(hiring ? "Candidates" : "Leave request");
  const [search, setSearch] = useState("");
  const records = data.records.filter(
    (r) =>
      r.center === "HR" &&
      !r.archived &&
      (hiring
        ? r.module === (view === "Roles" ? "Hiring Roles" : "Talent Management")
        : r.module === "Workforce" && r.fields.kind === view) &&
      `${r.title} ${Object.values(r.fields).join(" ")}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <section className="panel function-panel">
        <h2>
          {hiring
            ? "Hire with a clear handoff into People."
            : "Plan availability and review attendance."}
        </h2>
        <p>
          {hiring
            ? "Keep roles, candidates, interviews, and offer terms together. Hiring creates a linked People profile once, preserving the candidate history. Account access remains a separate authorized action."
            : "Schedules, leave, absences, and clocked attendance are separate views. Clock entries retain their original identity; leave decisions use the existing approval workflow."}
        </p>
        {canAction(data.user, "HR", "create") && !heroActive && (
          <button
            onClick={() =>
              open(undefined, {
                module: hiring
                  ? view === "Roles"
                    ? "Hiring Roles"
                    : "Talent Management"
                  : "Workforce",
                fields: !hiring
                  ? { kind: view === "Attendance" ? "Schedule" : view }
                  : undefined,
              })
            }
          >
            {hiring
              ? view === "Roles"
                ? "New role"
                : "New candidate"
              : "Record availability"}
          </button>
        )}
      </section>
      <div className="tabs">
        {(hiring
          ? ["Candidates", "Roles"]
          : ["Schedule", "Leave request", "Absence", "Attendance"]
        ).map((v) => (
          <button
            className={view === v ? "active" : ""}
            key={v}
            onClick={() => setView(v)}
          >
            {v}
          </button>
        ))}
      </div>
      <section className="panel function-panel">
        <label>
          Search{" "}
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {view === "Attendance"
          ? data.attendance
              .filter(
                (a) =>
                  !search ||
                  data.users
                    .find((u) => u.id === a.userId)
                    ?.name.toLowerCase()
                    .includes(search.toLowerCase()),
              )
              .map((a) => (
                <article className="workflow-step" key={a.id}>
                  <strong>
                    {data.users.find((u) => u.id === a.userId)?.name}
                  </strong>
                  <p>
                    {new Date(a.startedAt).toLocaleString("en-GB", {
                      timeZone: "Africa/Lagos",
                    })}{" "}
                    ·{" "}
                    {a.endedAt
                      ? new Date(a.endedAt).toLocaleString("en-GB", {
                          timeZone: "Africa/Lagos",
                        })
                      : "Clocked in"}
                  </p>
                </article>
              ))
          : records.map((r) => (
              <article className="workflow-step" key={r.id}>
                <h3>{r.title}</h3>
                <p>
                  {hiring
                    ? `${r.fields.stage || r.status} · ${r.fields.position || r.fields.department || ""}`
                    : `${data.users.find((u) => u.id === r.fields.employeeId)?.name ?? "Account unavailable"} · ${r.fields.start} – ${r.fields.end} · ${r.status}`}
                </p>
                {r.fields.interviewOn && (
                  <p>Interview: {r.fields.interviewOn}</p>
                )}
                {r.fields.offer && <p>Offer: {r.fields.offer}</p>}
                <button onClick={() => open(r)}>Open record</button>
                {r.module === "Talent Management" &&
                  r.fields.stage === "Offer" &&
                  manages(data.user) &&
                  canAction(data.user, "HR", "edit") && (
                    <button
                      disabled={busy}
                      onClick={async () => {
                        const person = (await save(
                          "hire-candidate",
                          { id: r.id, version: r.version },
                          "Candidate added to People",
                        )) as WorkRecord | undefined;
                        if (person?.id) open(person);
                      }}
                    >
                      Hire & create People profile
                    </button>
                  )}
              </article>
            ))}
        {view !== "Attendance" && !records.length && (
          <p>No records in this view.</p>
        )}
      </section>
    </>
  );
}
