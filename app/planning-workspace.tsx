"use client";
import { dateEntryText, formatDate, parseDateEntry } from "../lib/date-format";
import { DateInput } from "./date-input";
import { usePageHeroActions } from "./page-hero";

import { useState, type FormEvent } from "react";
import { canCenter, centers, isExecutive } from "@/lib/config";
import { parseCsv } from "@/lib/csv";
import {
  addDays,
  calendarDays,
  frequencies,
  parseCalendar,
  scheduleOccurrences,
  today,
  type ScheduleEntry,
} from "@/lib/schedule";
import technologyBacklog from "@/lib/technology-backlog.json";
import type { Workspace } from "@/lib/types";
import type { Save } from "./marketing-workspace";
import { SidePanel } from "./side-panel";

type Props = { data: Workspace; save: Save; busy: boolean; error: string };

export function ScheduleWorkspace({ data, save, busy, error }: Props) {
  const heroActive = usePageHeroActions({
    primary: {
      label: "New calendar series",
      icon: "plus",
      onClick: () => setEditor("new"),
    },
    secondary: {
      label: "This month",
      onClick: () => setMonth(today().slice(0, 7)),
    },
  });
  const [editor, setEditor] = useState<ScheduleEntry | "new">();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [source, setSource] = useState("");
  const [parsed, setParsed] = useState<ReturnType<typeof parseCalendar>>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [fileError, setFileError] = useState("");
  const [message, setMessage] = useState("");
  const dates = calendarDays(month).filter((cell) => cell.inMonth);
  const occurrences = dates.length
    ? scheduleOccurrences(
        data.scheduleSeries,
        dates[0].date,
        dates[dates.length - 1].date,
      )
    : [];
  const entry = typeof editor === "object" ? editor : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const result = await save(
      "calendar-series",
      { ...values, id: entry?.id, version: entry?.version },
      "Calendar series saved",
    );
    if (result) setEditor(undefined);
  }
  async function loadCalendar(file?: File) {
    setSource("");
    setParsed([]);
    setSelected([]);
    setFileError("");
    setMessage("");
    if (!file) return;
    try {
      if (file.size > 80_000)
        throw new Error("Choose an iCalendar file under 80 KB");
      const text = await file.text();
      const events = parseCalendar(text);
      setSource(text);
      setParsed(events);
      setSelected(events.map((item) => item.uid));
    } catch (failure) {
      setFileError((failure as Error).message);
    }
  }
  return (
    <section className="panel marketing-panel">
      <div className="panel-heading">
        <div>
          <h2>Calendar Planning</h2>
          <p>Set up recurring events, preparation deadlines, and key dates.</p>
        </div>
        <button
          hidden={heroActive}
          className="primary"
          onClick={() => setEditor("new")}
        >
          New calendar series
        </button>
      </div>
      <div className="padded">
        <label className="field">
          Month
          <DateInput
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        {occurrences.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Work</th>
                  <th>Series</th>
                </tr>
              </thead>
              <tbody>
                {occurrences.map((item) => (
                  <tr key={item.id}>
                    <td>{formatDate(item.day)}</td>
                    <td>{item.title}</td>
                    <td>
                      <button
                        onClick={() =>
                          setEditor(
                            data.scheduleSeries.find(
                              (series) => series.id === item.seriesId,
                            ),
                          )
                        }
                      >
                        Open series
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No recurring work or preparation dates this month.</p>
        )}
        <h3>Calendar series</h3>
        <div className="linked-records">
          {data.scheduleSeries
            .filter((item) => !item.archived)
            .map((item) => (
              <div className="row between" key={item.id}>
                <button onClick={() => setEditor(item)}>{item.title}</button>
                <small>
                  {item.frequency} · Starts {formatDate(item.startsOn)}
                </small>
              </div>
            ))}
        </div>
        <h3>Import key dates</h3>
        <p>
          Choose an .ics export from the main calendar, then select which events
          to add.
        </p>
        <label className="field">
          Main calendar file
          <input
            type="file"
            accept=".ics,text/calendar"
            onChange={(event) => void loadCalendar(event.target.files?.[0])}
          />
        </label>
        {fileError && (
          <p className="error" role="alert">
            {fileError}
          </p>
        )}
        {!!parsed.length && (
          <div className="linked-records">
            {parsed.map((event) => (
              <label className="checkbox-row" key={event.uid}>
                <input
                  type="checkbox"
                  checked={selected.includes(event.uid)}
                  onChange={(change) =>
                    setSelected((current) =>
                      change.target.checked
                        ? [...current, event.uid]
                        : current.filter((id) => id !== event.uid),
                    )
                  }
                />
                {event.title} · {formatDate(event.startsOn)}
              </label>
            ))}
            <button
              disabled={!selected.length || busy}
              onClick={async () => {
                const result = (await save("calendar-import", {
                  ical: source,
                  include: selected,
                })) as { imported: number; skipped: number } | null;
                if (result)
                  setMessage(
                    `Added ${result.imported} events, skipped ${result.skipped} duplicates.`,
                  );
              }}
            >
              Import selected dates
            </button>
          </div>
        )}
        {message && <p role="status">{message}</p>}
        {error && !editor && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
      {editor && (
        <SidePanel
          title={entry ? "Edit calendar series" : "New calendar series"}
          close={() => setEditor(undefined)}
        >
          <form className="edit-form" onSubmit={submit}>
            <label className="field">
              Event title
              <input
                name="title"
                defaultValue={entry?.title}
                required
                maxLength={200}
              />
            </label>
            <label className="field">
              Starts on
              <DateInput
                name="startsOn"
                type="date"
                defaultValue={entry?.startsOn ?? `${month}-01`}
                required
              />
            </label>
            <label className="field">
              Ends on
              <DateInput
                name="endsOn"
                type="date"
                defaultValue={entry?.endsOn ?? ""}
              />
            </label>
            <label className="field">
              Repeat
              <select name="frequency" defaultValue={entry?.frequency}>
                {frequencies.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Preparation days before each event
              <input
                name="preparationDays"
                type="number"
                min="0"
                max="60"
                defaultValue={entry?.preparationDays ?? 0}
                required
              />
            </label>
            <label className="field">
              Notes
              <textarea name="notes" defaultValue={entry?.notes} rows={4} />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              {entry && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await save(
                        "calendar-series",
                        { ...entry, archived: true },
                        "Calendar series archived",
                      )
                    )
                      setEditor(undefined);
                  }}
                >
                  Archive series
                </button>
              )}
              <button className="primary" type="submit" disabled={busy}>
                Save calendar series
              </button>
            </div>
          </form>
        </SidePanel>
      )}
    </section>
  );
}

export function BacklogImport({ data, save, busy, error }: Props) {
  const [center, setCenter] = useState("Technology");
  const [source, setSource] = useState("BizCore Technology Center v2");
  const [rows, setRows] = useState(technologyBacklog);
  const [assignees, setAssignees] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [fileError, setFileError] = useState("");
  const people = data.users.filter(
    (person) =>
      person.active && (isExecutive(data.user) || canCenter(person, center)),
  );
  const ready = rows.filter((row) => assignees[row.reference]);
  async function read(file?: File) {
    setFileError("");
    setNotice("");
    if (!file) return;
    try {
      if (file.size > 80_000) throw new Error("Choose a CSV under 80 KB");
      const values = parseCsv(await file.text());
      if (
        !values.length ||
        values.length > 100 ||
        values.some((row) => !row.title || !row.reference)
      )
        throw new Error("Use 1–100 rows with title and reference columns");
      if (new Set(values.map((row) => row.reference)).size !== values.length)
        throw new Error("Assignment references must be unique within the file");
      setRows(
        values.map((row) => {
          const dueDate = parseDateEntry(dateEntryText(row.due_date || ""));
          if (dueDate === null)
            throw new Error("Use MM/DD/YYYY for a valid due date");
          return {
            reference: row.reference,
            title: row.title,
            sourceOwner: row.owner || "Unconfirmed",
            sourceStatus: row.status || "Verify",
            description: row.description || "",
            dueDate,
          };
        }),
      );
      setAssignees({});
      setSource(file.name);
    } catch (failure) {
      setFileError((failure as Error).message);
    }
  }
  return (
    <section className="panel padded">
      <h2>Import assignments</h2>
      <p>
        The Technology prototype’s assignments are ready to review. The original
        owner and status are preserved, and only rows with a confirmed BizCore
        assignee are imported.
      </p>
      <div className="form-grid">
        <label className="field">
          Source
          <input
            value={source}
            onChange={(event) => setSource(event.target.value)}
          />
        </label>
        <label className="field">
          Center
          <select
            value={center}
            onChange={(event) => {
              setCenter(event.target.value);
              setAssignees({});
            }}
          >
            {centers
              .filter(
                (value) =>
                  canCenter(data.user, value) ||
                  (data.user.role === "OPERATIONS_MANAGER" &&
                    value === "Marketing") ||
                  (data.user.role === "OPERATIONS_MANAGER" &&
                    value === "Technology"),
              )
              .map((value) => (
                <option key={value}>{value}</option>
              ))}
          </select>
        </label>
      </div>
      <label className="field">
        Or open an assignment CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => void read(event.target.files?.[0])}
        />
      </label>
      <p>
        CSV columns are reference, title, owner, status, description, and
        due_date. Use MM/DD/YYYY for a due date.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Assignment</th>
              <th>Original owner</th>
              <th>Original status</th>
              <th>BizCore assignee</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.reference}>
                <td>{row.title}</td>
                <td>{row.sourceOwner}</td>
                <td>{row.sourceStatus}</td>
                <td>
                  <select
                    aria-label={`Assignee for ${row.title}`}
                    value={assignees[row.reference] ?? ""}
                    onChange={(event) => {
                      const id = event.target.value;
                      setAssignees((current) => ({
                        ...current,
                        [row.reference]: id,
                      }));
                    }}
                  >
                    <option value="">Skip until confirmed</option>
                    {people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(error || fileError) && (
        <p className="error" role="alert">
          {error || fileError}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="form-actions">
        <button
          className="primary"
          disabled={busy || !source.trim() || !ready.length}
          onClick={async () => {
            const result = (await save("backlog-import", {
              source,
              center,
              rows: ready.map((row) => ({
                ...row,
                assigneeId: assignees[row.reference],
              })),
            })) as { imported: number; skipped: number } | null;
            if (result) {
              setNotice(
                `Imported ${result.imported} assignments, skipped ${result.skipped} already imported.`,
              );
              setAssignees({});
            }
          }}
        >
          Import {ready.length} confirmed assignments
        </button>
      </div>
    </section>
  );
}
