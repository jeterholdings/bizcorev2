"use client";
import { formatDateText, formatDate } from "../lib/date-format";
import { DateInput } from "./date-input";
import { usePageHeroActions } from "./page-hero";

import { useState, type FormEvent } from "react";
import type { WorkRecord, Workspace } from "@/lib/types";
import { SidePanel } from "./side-panel";
import {
  calendarDays,
  today,
  addDays,
  scheduleOccurrences,
} from "@/lib/schedule";
import { canCenter, manages } from "@/lib/config";
import { creativeAsset, drivePreviewUrl } from "@/lib/creative-media";

export type RecordDraft = {
  module: string;
  title?: string;
  dueDate?: string;
  fields?: WorkRecord["fields"];
};

export type OpenRecord = (record?: WorkRecord, draft?: RecordDraft) => void;
export type Save = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;

export function ContentPreview({ record }: { record: WorkRecord }) {
  const f = record.fields;
  const asset = creativeAsset(f.asset);
  const drivePreview = drivePreviewUrl(asset);
  const [failedAsset, setFailedAsset] = useState("");
  return (
    <div className="creative-preview">
      {asset && (
        <div className="media-preview">
          {f.assetType === "Link" ? (
            <a href={asset} target="_blank" rel="noreferrer">
              Open creative ↗
            </a>
          ) : drivePreview ? (
            <iframe
              src={drivePreview}
              title={`Preview ${record.title}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              allowFullScreen
            />
          ) : failedAsset === asset ? (
            <p role="status">
              Preview unavailable. Use Open original to view the asset.
            </p>
          ) : f.assetType === "Video" ? (
            <video
              key={asset}
              controls
              preload="none"
              src={asset}
              onError={() => setFailedAsset(asset)}
            />
          ) : (
            <img
              src={asset}
              alt={record.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailedAsset(asset)}
            />
          )}
        </div>
      )}
      {asset && f.assetType !== "Link" && (
        <a href={asset} target="_blank" rel="noreferrer">
          Open original ↗
        </a>
      )}
      <p className="preserve">{f.copy || record.description}</p>
      {f.hashtags && <p>{f.hashtags}</p>}
      {f.cta && (
        <p>
          <strong>Call to action</strong> {f.cta}
        </p>
      )}
      <div className="row">
        {(
          [
            ["editable", "Edit design"],
            ["leadMagnet", "Lead magnet"],
            ["published", "Published post"],
          ] as const
        ).map(
          ([key, label]) =>
            /^https?:\/\//.test(String(f[key] ?? "")) && (
              <a
                key={key}
                href={String(f[key])}
                target="_blank"
                rel="noreferrer"
              >
                {label} ↗
              </a>
            ),
        )}
      </div>
    </div>
  );
}

export function RecordLinks({
  record,
  data,
  open,
}: {
  record: WorkRecord;
  data: Workspace;
  open?: OpenRecord;
}) {
  if (!["Campaign Studio", "Influencer Marketing"].includes(record.module))
    return null;
  const campaign = record.module === "Campaign Studio";
  const related = data.records.filter(
    (item) =>
      !item.archived &&
      (campaign
        ? item.fields.campaign === record.id
        : item.fields.creator === record.id),
  );
  const brand = data.records.find((item) => item.id === record.fields.brand);
  return (
    <section className="linked-records">
      <h3>
        {campaign
          ? "Campaign content and branding"
          : "Creator deliverables and payments"}
      </h3>
      {brand && (
        <div className="row">
          <strong>{brand.title}</strong>
          {brand.fields.brandKit && (
            <a
              href={String(brand.fields.brandKit)}
              target="_blank"
              rel="noreferrer"
            >
              Brand kit ↗
            </a>
          )}
          {brand.fields.logo && (
            <a
              href={String(brand.fields.logo)}
              target="_blank"
              rel="noreferrer"
            >
              Logo ↗
            </a>
          )}
        </div>
      )}
      {!campaign && (
        <p>
          Recorded payments{" "}
          {new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
          }).format(
            related.reduce(
              (total, item) => total + Number(item.fields.paid ?? 0),
              Number(record.fields.paid ?? 0),
            ),
          )}
        </p>
      )}
      {!related.length && (
        <p>
          {campaign
            ? "No linked campaign content yet."
            : "No linked deliverables yet."}
        </p>
      )}
      {related.map((item) => (
        <article key={item.id} className="campaign-linked-item">
          <div className="row between">
            <button type="button" onClick={() => open?.(item)}>
              {item.title}
            </button>
            <small>
              {item.status} · {formatDate(item.dueDate, "No target date")}
            </small>
          </div>
          {item.module === "Content Studio" && <ContentPreview record={item} />}
          {item.module === "Creator Deliverables" && (
            <div className="row">
              {item.fields.asset && (
                <a
                  href={String(item.fields.asset)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Delivered asset ↗
                </a>
              )}
              <small>
                {item.fields.views ?? 0} views · {item.fields.engagements ?? 0}{" "}
                engagements
              </small>
              {item.fields.paymentReference && (
                <small>
                  Paid ${item.fields.paid} · {item.fields.paymentReference}
                </small>
              )}
            </div>
          )}
        </article>
      ))}
      {open && (
        <button
          type="button"
          onClick={() =>
            open(undefined, {
              module: campaign ? "Content Studio" : "Creator Deliverables",
              fields: campaign
                ? { campaign: record.id }
                : { creator: record.id },
            })
          }
        >
          {campaign ? "Add campaign content" : "Add deliverable"}
        </button>
      )}
    </section>
  );
}

function reviewStatus(record: WorkRecord) {
  return record.fields.publicationStatus === "Posted" ||
    record.fields.publicationStatus === "Scheduled"
    ? String(record.fields.publicationStatus)
    : record.status === "Rejected"
      ? "Revisions requested"
      : record.status;
}

export function ContentPlanner({
  data,
  save,
  openRecord,
  openApproval,
  busy,
  error,
}: {
  data: Workspace;
  save: Save;
  openRecord: OpenRecord;
  openApproval: (record: WorkRecord) => void;
  busy: boolean;
  error: string;
}) {
  usePageHeroActions({
    primary: {
      label: "Create content",
      icon: "plus",
      onClick: () => draft(),
      disabled: !(canCenter(data.user, "Marketing") && manages(data.user)),
    },
    secondary: {
      label: "This week",
      onClick: () => {
        setWeek(sunday(today()));
        setMonth(today().slice(0, 7));
        setView("Week");
      },
    },
  });
  const [month, setMonth] = useState(today().slice(0, 7));
  const [view, setView] = useState<"Week" | "Month">("Week");
  const sunday = (day: string) =>
    addDays(day, -new Date(`${day}T00:00:00Z`).getUTCDay());
  const [week, setWeek] = useState(() => sunday(today()));
  const [planId, setPlanId] = useState("");
  const [filter, setFilter] = useState("");
  const [publish, setPublish] = useState<{
    record: WorkRecord;
    mode: "schedule" | "publication";
  }>();
  const plans = data.records.filter(
    (r) => r.module === "Content Plans" && !r.archived,
  );
  const plan = plans.find((r) => r.id === planId);
  const selected = data.records.filter(
    (r) =>
      r.module === "Content Studio" &&
      !r.archived &&
      (!plan || r.fields.plan === plan.id) &&
      (!filter || reviewStatus(r) === filter),
  );
  const mayEdit = canCenter(data.user, "Marketing") && manages(data.user);
  const mayAddToPlan =
    mayEdit && (!plan || !["In review", "Approved"].includes(plan.status));
  const draft = (day?: string) =>
    openRecord(undefined, {
      module: "Content Studio",
      fields: {
        ...(day ? { plannedOn: day } : {}),
        ...(plan ? { plan: plan.id } : {}),
      },
    });
  function pickPlan(id: string) {
    setPlanId(id);
    const firstDay = plans.find((item) => item.id === id)?.fields.start;
    if (firstDay) {
      setMonth(String(firstDay).slice(0, 7));
      setWeek(sunday(String(firstDay)));
    }
  }
  const visibleDays =
    view === "Week"
      ? Array.from({ length: 7 }, (_, index) => ({
          date: addDays(week, index),
          inMonth: true,
        }))
      : calendarDays(month);
  const events = visibleDays.length
    ? scheduleOccurrences(
        data.scheduleSeries,
        visibleDays[0].date,
        visibleDays[visibleDays.length - 1].date,
      )
    : [];
  const postDay = (record: WorkRecord) =>
    String(
      record.fields.scheduledAt ||
        record.fields.plannedOn ||
        record.fields.plannedAt ||
        record.dueDate ||
        "",
    ).slice(0, 10);
  const ordered = [...selected].sort(
    (a, b) =>
      String(a.fields.scheduledAt ?? "").localeCompare(
        String(b.fields.scheduledAt ?? ""),
      ) || a.title.localeCompare(b.title),
  );
  async function savePublication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!publish) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const timeKey = publish.mode === "schedule" ? "scheduledAt" : "publishedAt";
    const entered = new Date(String(values[timeKey]));
    const result = await save(`content-${publish.mode}`, {
      ...values,
      [timeKey]: entered.toISOString(),
      id: publish.record.id,
      version: publish.record.version,
    });
    if (result) setPublish(undefined);
  }
  return (
    <section className="panel marketing-panel">
      <div className="panel-heading">
        <div>
          <h2>Content Calendar</h2>
          <p>Plan by date, review creative, and track what goes live.</p>
        </div>
        {mayEdit && (
          <button
            className="primary"
            onClick={() =>
              openRecord(undefined, {
                module: "Content Plans",
                fields: {
                  start: view === "Week" ? week : `${month}-01`,
                  end:
                    view === "Week"
                      ? addDays(week, 6)
                      : addDays(`${month}-01`, 13),
                },
              })
            }
          >
            New calendar plan
          </button>
        )}
      </div>
      <div className="toolbar planner-toolbar">
        <div className="row" aria-label="Calendar view">
          <button
            aria-pressed={view === "Week"}
            onClick={() => setView("Week")}
          >
            Week
          </button>
          <button
            aria-pressed={view === "Month"}
            onClick={() => setView("Month")}
          >
            Month
          </button>
        </div>
        {view === "Week" ? (
          <div className="row">
            <button
              aria-label="Previous week"
              onClick={() => setWeek(addDays(week, -7))}
            >
              ‹
            </button>
            <label className="field">
              Week of{" "}
              <DateInput
                type="date"
                value={week}
                onChange={(event) => {
                  if (event.target.value) {
                    setWeek(sunday(event.target.value));
                    setMonth(event.target.value.slice(0, 7));
                  }
                }}
              />
            </label>
            <button
              aria-label="Next week"
              onClick={() => setWeek(addDays(week, 7))}
            >
              ›
            </button>
          </div>
        ) : (
          <label className="field">
            Month{" "}
            <DateInput
              type="month"
              value={month}
              onChange={(event) => {
                if (event.target.value) {
                  setMonth(event.target.value);
                  setWeek(sunday(`${event.target.value}-01`));
                }
              }}
            />
          </label>
        )}
        <label className="field">
          Calendar plan{" "}
          <select
            value={plan?.id ?? ""}
            onChange={(event) => pickPlan(event.target.value)}
          >
            <option value="">All posts</option>
            {plans.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} · {item.status}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Status{" "}
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            {[
              "Draft",
              "Active",
              "Completed",
              "In review",
              "Revisions requested",
              "Approved",
              "Scheduled",
              "Posted",
            ].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
        {mayAddToPlan && !plan && (
          <button onClick={() => draft()}>New unscheduled post</button>
        )}
      </div>
      {plan && (
        <div className="info inset row between">
          <div>
            <strong>{plan.title}</strong>
            <p>
              {formatDate(String(plan.fields.start ?? ""))} –{" "}
              {formatDate(String(plan.fields.end ?? ""))} · {plan.status}
            </p>
          </div>
          <div className="row">
            <button onClick={() => openRecord(plan)}>
              {mayAddToPlan ? "Edit plan" : "View plan"}
            </button>
            {mayAddToPlan && (
              <button className="primary" onClick={() => openApproval(plan)}>
                Submit calendar for approval
              </button>
            )}
            {mayEdit && plan.status === "Approved" && (
              <button
                disabled={busy}
                onClick={() =>
                  void save(
                    "content-reopen-plan",
                    { id: plan.id, version: plan.version },
                    "Calendar plan reopened",
                  )
                }
              >
                Revise plan
              </button>
            )}
          </div>
        </div>
      )}
      <div className="calendar-grid planner-grid">
        {(view === "Week"
          ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        ).map((day) => (
          <b key={day}>{day}</b>
        ))}
        {visibleDays.map(({ date, inMonth }) => (
          <div
            className={`calendar-day ${inMonth ? "" : "outside"}`}
            key={date}
          >
            {inMonth && (
              <>
                <div className="row between">
                  <span>
                    {view === "Week" ? formatDate(date) : Number(date.slice(8))}
                  </span>
                  {mayAddToPlan &&
                    (!plan ||
                      (date >= String(plan.fields.start) &&
                        date <= String(plan.fields.end))) && (
                      <button
                        className="day-add"
                        aria-label={`Draft post for ${date}`}
                        onClick={() => draft(date)}
                      >
                        +
                      </button>
                    )}
                </div>
                {events
                  .filter((event) => event.day === date)
                  .map((event) => (
                    <small
                      className="calendar-event planning-event"
                      key={event.id}
                    >
                      {event.title}
                    </small>
                  ))}
                {ordered
                  .filter((post) => postDay(post) === date)
                  .map((post) => (
                    <button
                      className="calendar-event"
                      key={post.id}
                      onClick={() => openRecord(post)}
                    >
                      {post.title}
                      {post.fields.pillar && (
                        <small>{post.fields.pillar}</small>
                      )}
                      <small>
                        {post.fields.platforms || post.fields.channel}
                      </small>
                      <small>{reviewStatus(post)}</small>
                    </button>
                  ))}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="panel-heading">
        <div>
          <h3>Drafts and creative</h3>
          <p>Unscheduled posts stay visible here.</p>
        </div>
      </div>
      <div className="content-preview-grid">
        {ordered.map((r) => (
          <article className="content-preview-card padded" key={r.id}>
            <div className="row between">
              <h3>{r.title}</h3>
              <span className="badge">{reviewStatus(r)}</span>
            </div>
            <small>
              {r.fields.platforms || r.fields.channel || "Channel pending"} ·{" "}
              {formatDateText(
                r.fields.scheduledAt ||
                  r.fields.plannedOn ||
                  r.fields.plannedAt ||
                  r.dueDate ||
                  "Unscheduled",
              )}
            </small>
            {r.fields.pillar && (
              <p>
                <strong>Content pillar</strong> {r.fields.pillar}
              </p>
            )}
            <ContentPreview record={r} />
            <div className="row">
              <button onClick={() => openRecord(r)}>Open post</button>
              {mayEdit &&
                !["In review", "Approved"].includes(r.status) &&
                r.fields.publicationStatus !== "Posted" && (
                  <button onClick={() => openApproval(r)}>
                    Request approval
                  </button>
                )}
              {mayEdit &&
                r.status === "Approved" &&
                r.fields.reviewStage === "Script" && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={async () => {
                      const result = await save(
                        "content-next-stage",
                        { id: r.id, version: r.version },
                        "Creative draft is ready",
                      );
                      if (result) setFilter("");
                    }}
                  >
                    Start finished creative
                  </button>
                )}
              {mayEdit &&
                r.status === "Approved" &&
                r.fields.reviewStage !== "Script" &&
                r.fields.publicationStatus !== "Posted" && (
                  <>
                    <button
                      onClick={() =>
                        setPublish({ record: r, mode: "schedule" })
                      }
                    >
                      Record schedule
                    </button>
                    <button
                      onClick={() =>
                        setPublish({ record: r, mode: "publication" })
                      }
                    >
                      Record publication
                    </button>
                  </>
                )}
            </div>
            {data.approvals
              .filter(
                (approval) =>
                  approval.recordId === r.id && approval.decisionNote,
              )
              .map((approval) => (
                <p className="decision-note" key={approval.id}>
                  {approval.status} · {approval.decisionNote}
                </p>
              ))}
          </article>
        ))}
      </div>
      {!selected.length && <p className="empty">No posts match this view.</p>}
      {error && !publish && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {publish && (
        <SidePanel
          title={
            publish.mode === "schedule"
              ? "Record external schedule"
              : "Record external publication"
          }
          close={() => setPublish(undefined)}
        >
          <form className="edit-form" onSubmit={savePublication}>
            <h3>{publish.record.title}</h3>
            {publish.mode === "schedule" ? (
              <>
                <label className="field">
                  Scheduled publication time
                  <DateInput
                    type="datetime-local"
                    name="scheduledAt"
                    required
                  />
                </label>
                <label className="field">
                  Provider scheduling reference
                  <input name="providerReference" required />
                </label>
              </>
            ) : (
              <>
                <label className="field">
                  Actual publication time
                  <DateInput
                    type="datetime-local"
                    name="publishedAt"
                    required
                  />
                </label>
                <label className="field">
                  Published post URL
                  <input type="url" name="publishedUrl" required />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button className="primary" disabled={busy}>
                Save publication record
              </button>
            </div>
          </form>
        </SidePanel>
      )}
    </section>
  );
}
