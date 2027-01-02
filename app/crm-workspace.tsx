"use client";
import { formatDateTime } from "../lib/date-format";
import { usePageHeroActions } from "./page-hero";

import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Search,
  Users,
  UserPlus,
  X,
} from "lucide-react";
import type { Workspace } from "@/lib/types";
import type { Contact } from "@/lib/revision-types";
import { serviceAccess } from "@/lib/config";
import { followUpBucket, leadStages } from "@/lib/lead-policy";
import { industryProfile } from "@/lib/industries";
import { SidePanel } from "./side-panel";

type Props = {
  initialContactId?: string;
  data: Workspace;
  mode: "leads" | "clients";
  busy: boolean;
  error: string;
  save: (action: string, body: unknown, message?: string) => Promise<unknown>;
  edit: (contactId?: string) => void;
  communicate: (contactId: string) => void;
  startService: (contactId: string) => void;
};
const date = (value: string | null) =>
  value ? formatDateTime(new Date(value)) : "No follow-up scheduled";

export function CrmWorkspace({
  data,
  mode,
  busy,
  error,
  save,
  edit,
  communicate,
  startService,
  initialContactId,
}: Props) {
  const heroActive = usePageHeroActions({
    primary: {
      label: mode === "leads" ? "Add lead" : "Add client",
      icon: "plus",
      onClick: () => edit(),
    },
    secondary: { label: "My relationships", onClick: () => setMine(true) },
  });
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [mine, setMine] = useState(false);
  const [selected, setSelected] = useState(initialContactId ?? "");
  const [conversion, setConversion] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const business = data.businesses.find((b) => b.id === data.activeBusinessId);
  const profile = industryProfile(business ?? { industry: "" });
  const isLeads = mode === "leads";
  const all = data.contacts.filter(
    (c) =>
      !c.archived && (isLeads ? c.stage !== "Client" : c.stage === "Client"),
  );
  const now = new Date();
  const live = all.filter((c) => c.stage === "Lead");
  const overdue = live.filter(
    (c) => followUpBucket(c.followUpAt, now) === "Overdue",
  ).length;
  const person = (id: string) =>
    data.users.find((p) => p.id === id)?.name ?? "Former team member";
  const filtered = all
    .filter(
      (c) =>
        (!search ||
          `${c.name} ${c.email} ${c.phone} ${c.source}`
            .toLowerCase()
            .includes(search.toLowerCase())) &&
        (!stage || (c.lead?.stage ?? "New") === stage) &&
        (!followUp ||
          (c.stage === "Lead" &&
            followUpBucket(c.followUpAt, now) === followUp)) &&
        (!mine || c.ownerId === data.user.id),
    )
    .sort((a, b) => {
      if (!isLeads) return a.name.localeCompare(b.name);
      if ((a.stage === "Closed") !== (b.stage === "Closed"))
        return a.stage === "Closed" ? 1 : -1;
      return (
        (a.followUpAt ? +new Date(a.followUpAt) : Infinity) -
          (b.followUpAt ? +new Date(b.followUpAt) : Infinity) ||
        a.name.localeCompare(b.name)
      );
    });
  const contact = all.find((c) => c.id === selected);
  const templates = data.workflowTemplates.filter(
    (t) => !t.archived && t.businessId === data.activeBusinessId,
  );
  const canConvert = serviceAccess(data.user);
  const open = (c: Contact) => {
    setSelected(c.id);
    setConversion(false);
  };
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!contact?.lead || submitting) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setSubmitting(true);
    try {
      const result = await save(
        conversion ? "lead-convert" : "lead-update",
        {
          ...fields,
          contactId: contact.id,
          version: contact.lead.version,
        },
        conversion
          ? "Client converted and service workflow opened"
          : "Pipeline updated",
      );
      if (result && conversion) {
        setSelected("");
        setConversion(false);
      }
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <div className="crm-workspace">
      <section className="crm-header">
        <div>
          <span className="crm-eyebrow">
            {business?.name} · {profile.label}
          </span>
          <h2>{isLeads ? "Lead pipeline" : profile.clientLabel}</h2>
          <p>
            {isLeads
              ? "Prioritize follow-ups, build relationships, and move qualified leads into service."
              : "Manage active relationships, service delivery, and client communication in one place."}
          </p>
        </div>
        {(isLeads || canConvert) && !heroActive && (
          <button className="primary" onClick={() => edit()}>
            <UserPlus size={16} /> {isLeads ? "Add lead" : "Add client"}
          </button>
        )}
      </section>
      <div className="crm-metrics">
        <div>
          <Users size={18} />
          <span>{isLeads ? "Open leads" : "Active clients"}</span>
          <strong>{isLeads ? live.length : all.length}</strong>
        </div>
        <div>
          <CalendarClock size={18} />
          <span>{isLeads ? "Overdue follow-ups" : "Open service cases"}</span>
          <strong>
            {isLeads
              ? overdue
              : data.serviceCases.filter(
                  (c) =>
                    c.status !== "Completed" &&
                    all.some((p) => p.id === c.contactId),
                ).length}
          </strong>
        </div>
        <div>
          <CheckCircle2 size={18} />
          <span>{isLeads ? "Qualified" : "Completed service cases"}</span>
          <strong>
            {isLeads
              ? live.filter((c) => c.lead?.stage === "Qualified").length
              : data.serviceCases.filter(
                  (c) =>
                    c.status === "Completed" &&
                    all.some((p) => p.id === c.contactId),
                ).length}
          </strong>
        </div>
      </div>
      <section className="panel">
        <div className="crm-filters">
          <label className="crm-search">
            <Search size={16} />
            <input
              aria-label={isLeads ? "Search leads" : "Search clients"}
              placeholder="Search name, email, phone, or source"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          {isLeads && (
            <>
              <select
                aria-label="Pipeline stage"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
              >
                <option value="">All stages</option>
                {leadStages
                  .filter((s) => s !== "Converted")
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
              <select
                aria-label="Follow-up timing"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
              >
                <option value="">All follow-ups</option>
                {["Overdue", "Today", "Upcoming", "Unscheduled"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </>
          )}
          <label className="crm-checkbox">
            <input
              type="checkbox"
              checked={mine}
              onChange={(e) => setMine(e.target.checked)}
            />{" "}
            Assigned to me
          </label>
          {(search || stage || followUp || mine) && (
            <button
              onClick={() => {
                setSearch("");
                setStage("");
                setFollowUp("");
                setMine(false);
              }}
            >
              <X size={14} /> Clear filters
            </button>
          )}
        </div>
        <p className="crm-count" role="status">
          {filtered.length} {isLeads ? "leads" : "clients"}
          {filtered.length !== all.length ? ` of ${all.length}` : ""}
        </p>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="crm-table">
              <caption className="sr-only">
                {isLeads ? "Lead follow-up queue" : "Active client directory"}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{isLeads ? "Lead" : "Client"}</th>
                  <th scope="col">{isLeads ? "Stage" : "Service cases"}</th>
                  <th scope="col">Relationship owner</th>
                  <th scope="col">{isLeads ? "Next follow-up" : "Source"}</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <button className="title-button" onClick={() => open(c)}>
                        {c.name}
                      </button>
                      <small>{c.email}</small>
                    </td>
                    <td>
                      {isLeads ? (
                        <span
                          className={`badge ${c.stage === "Closed" ? "closed" : "in-progress"}`}
                        >
                          {c.lead?.stage ?? "New"}
                        </span>
                      ) : (
                        data.serviceCases.filter((s) => s.contactId === c.id)
                          .length
                      )}
                    </td>
                    <td>{person(c.ownerId)}</td>
                    <td>
                      {isLeads ? (
                        <>
                          <span
                            className={
                              c.stage === "Lead" &&
                              followUpBucket(c.followUpAt, now) === "Overdue"
                                ? "crm-overdue"
                                : ""
                            }
                          >
                            {c.stage === "Closed"
                              ? "Closed"
                              : followUpBucket(c.followUpAt, now)}
                          </span>
                          <small>{date(c.followUpAt)}</small>
                        </>
                      ) : (
                        c.source || "Not recorded"
                      )}
                    </td>
                    <td>
                      <button
                        aria-label={`Edit ${c.name}`}
                        onClick={() => edit(c.id)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <Users size={28} />
            <h3>
              {all.length
                ? "No matching records"
                : isLeads
                  ? "Your next relationship starts here"
                  : "No active clients yet"}
            </h3>
            <p>
              {all.length
                ? "Try another search or clear your filters."
                : isLeads
                  ? "Add a lead, assign an owner, and schedule the first follow-up."
                  : "Convert a qualified lead into service, or add an existing client."}
            </p>
          </div>
        )}
      </section>
      {contact && (
        <SidePanel
          title={conversion ? `Convert ${contact.name}` : contact.name}
          close={() => {
            if (!submitting) setSelected("");
          }}
        >
          <div className="crm-detail">
            <span className="crm-eyebrow">
              {conversion
                ? "Start client service"
                : isLeads
                  ? "Relationship overview"
                  : "Client overview"}
            </span>
            <p>
              {contact.email}
              {contact.phone ? ` · ${contact.phone}` : ""}
            </p>
            <dl className="crm-facts">
              <div>
                <dt>Owner</dt>
                <dd>{person(contact.ownerId)}</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>{contact.source || "Not recorded"}</dd>
              </div>
              <div>
                <dt>Tags</dt>
                <dd>{contact.tags?.join(", ") || "None"}</dd>
              </div>
              <div>
                <dt>Follow-up</dt>
                <dd>{date(contact.followUpAt)}</dd>
              </div>
            </dl>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {isLeads && contact.lead ? (
              <form
                onSubmit={update}
                className="edit-form"
                key={`${contact.id}-${conversion}`}
              >
                {conversion ? (
                  <>
                    <p>
                      Confirm the handoff. This creates one service case and
                      moves the relationship into Clients. Intake submission
                      alone does not confirm a conversion.
                    </p>
                    <label className="field">
                      <span>Service title</span>
                      <input
                        name="title"
                        required
                        maxLength={200}
                        placeholder="e.g. 2026 tax preparation"
                      />
                    </label>
                    <label className="field">
                      <span>Service workflow</span>
                      <select name="templateId" required defaultValue="">
                        <option value="" disabled>
                          Select a workflow
                        </option>
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Service owner</span>
                      <select name="ownerId" defaultValue={data.user.id}>
                        {data.users
                          .filter(
                            (u) =>
                              u.active &&
                              serviceAccess(u) &&
                              (data.user.role !== "TEAM_MEMBER" ||
                                u.id === data.user.id),
                          )
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {!templates.length && (
                      <p role="status">
                        Create a service workflow in Service Workflows before
                        converting this lead.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <label className="field">
                      <span>Pipeline stage</span>
                      <select name="stage" defaultValue={contact.lead.stage}>
                        {leadStages
                          .filter((s) => s !== "Converted")
                          .map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Outcome / loss reason</span>
                      <textarea
                        name="outcome"
                        defaultValue={contact.lead.outcome}
                        maxLength={1000}
                        rows={3}
                      />
                      <small>Required when marking a lead lost.</small>
                    </label>
                  </>
                )}
                <div className="row">
                  <button
                    className="primary"
                    disabled={
                      busy || submitting || (conversion && !templates.length)
                    }
                  >
                    {submitting
                      ? "Saving…"
                      : conversion
                        ? "Convert and start service"
                        : "Save pipeline"}
                  </button>
                  {conversion && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConversion(false)}
                    >
                      Back
                    </button>
                  )}
                </div>
              </form>
            ) : null}
            {!conversion && (
              <>
                <div className="crm-detail-actions">
                  <button
                    onClick={() => {
                      setSelected("");
                      edit(contact.id);
                    }}
                  >
                    Edit profile
                  </button>
                  <button
                    onClick={() => {
                      setSelected("");
                      communicate(contact.id);
                    }}
                  >
                    Log communication
                  </button>
                  {isLeads &&
                    contact.stage === "Lead" &&
                    canConvert &&
                    contact.lead && (
                      <button
                        className="primary"
                        disabled={busy || submitting}
                        onClick={() => setConversion(true)}
                      >
                        Convert to client <ArrowRight size={15} />
                      </button>
                    )}
                  {!isLeads && canConvert && (
                    <button
                      onClick={() => {
                        setSelected("");
                        startService(contact.id);
                      }}
                    >
                      Start service workflow
                    </button>
                  )}
                </div>
                {contact.notes && (
                  <>
                    <h3>Operations notes</h3>
                    <p className="preserve">{contact.notes}</p>
                  </>
                )}
                <h3>Communication history</h3>
                {contact.communications.length ? (
                  contact.communications.map((c) => (
                    <article className="communication-entry" key={c.id}>
                      <b>
                        {c.channel} · {c.subject}
                      </b>
                      <p className="preserve">{c.body}</p>
                      <small>
                        {date(c.occurredAt)} · {c.direction} ·{" "}
                        {person(c.actorId)}
                      </small>
                    </article>
                  ))
                ) : (
                  <p>No communications recorded yet.</p>
                )}
                {serviceAccess(data.user) && (
                  <>
                    <h3>Service cases</h3>
                    {data.serviceCases
                      .filter((c) => c.contactId === contact.id)
                      .map((c) => (
                        <p key={c.id}>
                          {c.title} · <span className="badge">{c.status}</span>
                        </p>
                      ))}
                    {!data.serviceCases.some(
                      (c) => c.contactId === contact.id,
                    ) && <p>No service cases started.</p>}
                  </>
                )}
              </>
            )}
          </div>
        </SidePanel>
      )}
    </div>
  );
}
