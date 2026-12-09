"use client";
import { useState, type ReactNode, type FormEvent } from "react";
import {
  crmAccess,
  serviceAccess,
  financeAccess,
  isExecutive,
  manages,
} from "@/lib/config";
import type { Person, Workspace, WorkRecord } from "@/lib/types";
import type {
  Contact,
  WorkflowTemplate,
  ServiceCase,
  Invoice,
} from "@/lib/revision-types";
export function revisionPages(u: Person, center: string) {
  return [
    ...(crmAccess(u) &&
    ["Executive", "Operations", "Marketing"].includes(center)
      ? ["Leads & Clients", "Communication Log"]
      : []),
    ...(serviceAccess(u) && ["Executive", "Operations"].includes(center)
      ? ["Service Workflows"]
      : []),
    ...(financeAccess(u) && ["Executive", "Finance"].includes(center)
      ? ["Invoices & Reconciliation", "Integration Handoffs"]
      : []),
    ...(center === "Marketing" ? ["Content Calendar", "Marketing Tools"] : []),
    ...(isExecutive(u) || u.role === "OPERATIONS_MANAGER"
      ? ["Weekly Delivery", "Planning Horizon"]
      : []),
  ];
}
const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n / 100,
  );
const date = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Lagos",
      })
    : "Not set";
const inputDate = (d: string | null | undefined) => d?.slice(0, 10) ?? "";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Status({ value }: { value: string }) {
  return (
    <span className={`badge ${value.toLowerCase().replaceAll(" ", "-")}`}>
      {value}
    </span>
  );
}
function csv(name: string, rows: Record<string, unknown>[]) {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const q = (v: unknown) => {
    const s = typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
    return `"${(/^[=+@\-]/.test(s) ? "'" : "") + s.replaceAll('"', '""')}"`;
  };
  const url = URL.createObjectURL(
    new Blob(
      [
        [
          keys.map(q).join(","),
          ...rows.map((r) => keys.map((k) => q(r[k])).join(",")),
        ].join("\r\n"),
      ],
      { type: "text/csv" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function RevisionWorkspace({
  data,
  center,
  page,
  save,
  reload,
  workspaceError,
  busy,
}: {
  data: Workspace;
  center: string;
  page: string;
  save: (action: string, body: unknown, message?: string) => Promise<unknown>;
  reload: () => Promise<void>;
  workspaceError: string;
  busy: boolean;
}) {
  const [editor, setEditor] = useState(""),
    [editingId, setEditingId] = useState(""),
    [selectedContact, setSelectedContact] = useState(""),
    [selectedCase, setSelectedCase] = useState(""),
    [search, setSearch] = useState(""),
    [business, setBusiness] = useState(""),
    [filter, setFilter] = useState(""),
    [error, setError] = useState(""),
    [uploading, setUploading] = useState(false),
    [horizon, setHorizon] = useState(6);
  const u = data.user,
    contact = data.contacts.find((c) => c.id === editingId),
    template = data.workflowTemplates.find((t) => t.id === editingId),
    invoice = data.invoices.find((i) => i.id === editingId),
    content = data.records.find((r) => r.id === editingId);
  const person = (id: string) =>
      data.users.find((p) => p.id === id)?.name ?? "Former team member",
    brand = (id: string) =>
      data.businesses.find((b) => b.id === id)?.name ?? "Business";
  const open = (kind: string, id = "") => {
    setError("");
    setEditingId(id);
    setEditor(kind);
  };
  const contactOptions = data.contacts.filter((c) => !c.archived),
    businessOptions = (
      <>
        {data.businesses
          .filter((b) => b.id === data.activeBusinessId)
          .map((b) => (
            <option value={b.id} key={b.id}>
              {b.name}
            </option>
          ))}
      </>
    );
  const userOptions = (fn: (p: Person) => boolean = () => true) => (
    <>
      {data.users
        .filter((p) => p.active && fn(p))
        .map((p) => (
          <option value={p.id} key={p.id}>
            {p.name}
          </option>
        ))}
    </>
  );
  const activeContact = data.contacts.find((c) => c.id === selectedContact),
    activeCase = data.serviceCases.find((c) => c.id === selectedCase),
    clock = data.attendance.find((a) => a.userId === u.id && !a.endedAt);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      body: Record<string, unknown> = Object.fromEntries(f);
    let action = editor;
    if (editor === "contact") {
      action = "contacts";
      Object.assign(body, {
        id: contact?.id,
        version: contact?.version,
        archived: contact?.archived ?? false,
      });
    }
    if (editor === "communication") {
      action = "communications";
    }
    if (editor === "template") {
      action = "workflow-templates";
      Object.assign(body, {
        id: template?.id,
        version: template?.version,
        steps: String(body.stepsText)
          .split("\n")
          .filter((s) => s.trim())
          .map((s) => ({
            title: s.replace(/\*\s*$/, "").trim(),
            requiresEvidence: /\*\s*$/.test(s),
          })),
      });
    }
    if (editor === "case") action = "service-cases";
    if (editor === "invoice") {
      action = "invoices";
      try {
        body.items = String(body.lineItems)
          .split("\n")
          .filter((s) => s.trim())
          .map((s) => {
            const [label, amount, allocation] = s
              .split("|")
              .map((v) => v.trim());
            if (!label || !amount || !allocation)
              throw new Error(
                "Each line needs: fee label | amount in USD | allocation",
              );
            return {
              label,
              amountCents: Math.round(Number(amount) * 100),
              allocation,
            };
          });
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    if (editor === "reconcile") {
      action = "reconcile-invoice";
      Object.assign(body, {
        id: invoice!.id,
        version: invoice!.version,
        receivedCents: Math.round(Number(body.received) * 100),
        offsetCents: Math.round(Number(body.offset ?? 0) * 100),
      });
    }
    if (editor === "commission") {
      action = "commission-paid";
      Object.assign(body, { id: invoice!.id, version: invoice!.version });
    }
    if (editor === "schedule") {
      action = "content-schedule";
      Object.assign(body, { id: content!.id, version: content!.version });
    }
    if (editor === "publication") {
      action = "content-publication";
      Object.assign(body, { id: content!.id, version: content!.version });
    }
    if (editor === "report") action = "weekly-reports";
    const result = await save(action, body, "Shared workspace updated");
    if (result) setEditor("");
  }
  async function upload(file: File, c: ServiceCase, stepId: string) {
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("caseId", c.id);
      form.set("stepId", stepId);
      const r = await fetch("/api/files", {
        method: "POST",
        headers: { "X-BizCore-Business": data.activeBusinessId },
        body: form,
      });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }
  const filterBar = (
    <div className="toolbar">
      <div className="search">
        <input
          aria-label="Search this workspace"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search names, references, or work…"
        />
      </div>
      <select
        aria-label="Business"
        value={business}
        onChange={(e) => setBusiness(e.target.value)}
      >
        <option value="">All businesses</option>
        {businessOptions}
      </select>
    </div>
  );
  const toolbar = (title: string, button: string, kind: string) => (
    <div className="panel-heading">
      <div>
        <h2>{title}</h2>
        <p>{center} Center · Shared business records</p>
      </div>
      <button className="primary" onClick={() => open(kind)}>
        ＋ {button}
      </button>
    </div>
  );
  const contacts = data.contacts.filter(
    (c) =>
      !c.archived &&
      (!business || c.businessId === business) &&
      `${c.name} ${c.email} ${c.source}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <div className="revision-workspace">
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {page === "Leads & Clients" && (
        <>
          <section className="panel">
            {toolbar("Shared CRM", "Add lead / client", "contact")}
            {filterBar}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name / contact</th>
                    <th>Business</th>
                    <th>Lifecycle</th>
                    <th>Owner / next follow-up</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <button
                          className="title-button"
                          onClick={() => setSelectedContact(c.id)}
                        >
                          {c.name}
                        </button>
                        <small>
                          {c.email} · {c.phone}
                        </small>
                      </td>
                      <td>
                        {brand(c.businessId)}
                        <small>{c.source}</small>
                      </td>
                      <td>
                        <Status value={c.stage} />
                      </td>
                      <td>
                        {person(c.ownerId)}
                        <small>{date(c.followUpAt)}</small>
                      </td>
                      <td>
                        <button onClick={() => open("contact", c.id)}>
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!contacts.length && (
              <div className="empty">
                <h3>No contacts yet</h3>
                <p>
                  Add a lead or client and assign a follow-up owner. Conversion
                  is explicit; intake alone does not automatically classify a
                  client.
                </p>
              </div>
            )}
          </section>
          {activeContact && (
            <section className="panel padded">
              <div className="row between">
                <h2>{activeContact.name}</h2>
                <div className="row">
                  <button
                    onClick={() => {
                      setEditingId("");
                      setEditor("communication");
                    }}
                  >
                    Log communication
                  </button>
                  {serviceAccess(u) && (
                    <button onClick={() => open("case")}>
                      Start service workflow
                    </button>
                  )}
                </div>
              </div>
              <p>
                {activeContact.email} · {brand(activeContact.businessId)} ·{" "}
                {activeContact.stage}
              </p>
              {activeContact.notes && (
                <p className="preserve">{activeContact.notes}</p>
              )}
              <h3>Communication history</h3>
              {activeContact.communications.map((c) => (
                <article className="communication-entry" key={c.id}>
                  <b>
                    {c.channel} · {c.direction} · {c.subject}
                  </b>
                  <p>{c.body}</p>
                  <small>
                    {date(c.occurredAt)} · {c.providerReference} · logged by{" "}
                    {person(c.actorId)}
                  </small>
                </article>
              ))}
              {!activeContact.communications.length && (
                <p>No communications recorded.</p>
              )}
              {serviceAccess(u) && (
                <>
                  <h3>Service cases</h3>
                  {data.serviceCases
                    .filter((c) => c.contactId === activeContact.id)
                    .map((c) => (
                      <p key={c.id}>
                        {c.title} · {c.status}
                      </p>
                    ))}
                </>
              )}
            </section>
          )}
        </>
      )}
      {page === "Communication Log" && (
        <section className="panel">
          {toolbar(
            "Client communication register",
            "Log completed communication",
            "communication",
          )}
          <div className="info inset">
            Record emails, texts, and calls actually sent or received in your
            connected tools. This form does not send a message.
          </div>
          {filterBar}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Recipient / sender</th>
                  <th>Channel</th>
                  <th>Subject</th>
                  <th>When</th>
                  <th>Provider reference</th>
                </tr>
              </thead>
              <tbody>
                {contacts.flatMap((c) =>
                  c.communications.map((m) => (
                    <tr key={m.id}>
                      <td>
                        {c.name}
                        <small>{c.email}</small>
                      </td>
                      <td>
                        {m.channel} · {m.direction}
                      </td>
                      <td>
                        {m.subject}
                        <small>{m.body}</small>
                      </td>
                      <td>{date(m.occurredAt)}</td>
                      <td>{m.providerReference}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
          {!contacts.some((c) => c.communications.length) && (
            <p className="empty">
              No completed external communications logged.
            </p>
          )}
        </section>
      )}
      {page === "Service Workflows" && (
        <>
          <div className="revision-actions">
            <button className="primary" onClick={() => open("case")}>
              ＋ Open service case
            </button>
            {manages(u) && (
              <button onClick={() => open("template")}>
                ＋ Build reusable workflow
              </button>
            )}
          </div>
          <div className="workflow-layout">
            <section className="panel padded">
              <h2>Reusable workflows</h2>
              <p>
                Each case keeps a copy of its steps, so edits to a template do
                not change work already in progress.
              </p>
              {data.workflowTemplates
                .filter((t) => !t.archived)
                .map((t) => (
                  <div className="business-line" key={t.id}>
                    <div>
                      <b>{t.title}</b>
                      <small>
                        {brand(t.businessId)} · {t.steps.length} steps
                      </small>
                    </div>
                    {manages(u) && (
                      <button onClick={() => open("template", t.id)}>
                        Edit
                      </button>
                    )}
                  </div>
                ))}
              {!data.workflowTemplates.length && (
                <p>
                  Create a workflow to define the service steps and required
                  evidence.
                </p>
              )}
            </section>
            <section className="panel padded">
              <h2>Client service cases</h2>
              {data.serviceCases.map((c) => (
                <button
                  className={`case-row ${selectedCase === c.id ? "selected" : ""}`}
                  key={c.id}
                  onClick={() => setSelectedCase(c.id)}
                >
                  <b>{c.title}</b>
                  <span>
                    {data.contacts.find((p) => p.id === c.contactId)?.name} ·{" "}
                    {person(c.ownerId)}
                  </span>
                  <small>
                    {Object.values(c.progress).filter((s) => s.done).length}/
                    {c.steps.length} steps · {c.status}
                  </small>
                </button>
              ))}
              {!data.serviceCases.length && <p>No service cases opened yet.</p>}
            </section>
          </div>
          {activeCase && (
            <section className="panel padded">
              <div className="row between">
                <h2>{activeCase.title}</h2>
                <Status value={activeCase.status} />
              </div>
              <p>
                {data.contacts.find((c) => c.id === activeCase.contactId)?.name}{" "}
                · {person(activeCase.ownerId)}
              </p>
              {activeCase.steps.map((s, index) => {
                const progress = activeCase.progress[s.id];
                return (
                  <section className="workflow-step" key={s.id}>
                    <div className="row">
                      <span
                        className={`step-number ${progress?.done ? "done" : ""}`}
                      >
                        {progress?.done ? "✓" : index + 1}
                      </span>
                      <h3>{s.title}</h3>
                      {s.requiresEvidence && (
                        <span className="subtle-tag">Evidence required</span>
                      )}
                    </div>
                    {activeCase.attachments
                      .filter((a) => a.stepId === s.id)
                      .map((a) => (
                        <a
                          className="evidence-link"
                          href={`/api/files/${a.id}?businessId=${encodeURIComponent(data.activeBusinessId)}`}
                          key={a.id}
                        >
                          ↓ {a.name} · {Math.ceil(a.size / 1024)} KB
                        </a>
                      ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        save(
                          "service-progress",
                          {
                            id: activeCase.id,
                            version: activeCase.version,
                            stepId: s.id,
                            done: !progress?.done,
                            notes: new FormData(e.currentTarget).get("notes"),
                          },
                          "Workflow progress shared",
                        );
                      }}
                    >
                      <Field label={`Notes for ${s.title}`}>
                        <textarea
                          name="notes"
                          defaultValue={progress?.notes ?? ""}
                          rows={2}
                          disabled={activeCase.status === "Completed"}
                        />
                      </Field>
                      <div className="row">
                        {activeCase.status !== "Completed" && (
                          <>
                            <label className="upload-control">
                              {uploading ? "Uploading…" : "＋ Upload evidence"}
                              <input
                                type="file"
                                aria-label={`Upload evidence for ${s.title}`}
                                accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.docx"
                                disabled={uploading}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) upload(f, activeCase, s.id);
                                }}
                              />
                            </label>
                            <button
                              className={progress?.done ? "" : "primary"}
                              disabled={busy || uploading}
                            >
                              {progress?.done ? "Reopen step" : "Complete step"}
                            </button>
                          </>
                        )}
                      </div>
                    </form>
                    {progress?.done && (
                      <small>
                        Completed by {person(progress.by)} · {date(progress.at)}
                      </small>
                    )}
                  </section>
                );
              })}
              {activeCase.status === "Completed" && (
                <div className="info">
                  Completed and saved. Status and proof references are in the
                  integration handoff queue; external delivery depends on a
                  configured receiver.
                </div>
              )}
            </section>
          )}
        </>
      )}
      {page === "Invoices & Reconciliation" && (
        <section className="panel">
          {toolbar(
            "Invoice and commission register",
            "Record incoming invoice",
            "invoice",
          )}
          <div className="info inset">
            Reconcile actual deposits and record commission payments made
            outside BizCore. No money moves when you save these forms.
          </div>
          {filterBar}
          <div className="invoice-grid">
            {data.invoices
              .filter(
                (i) =>
                  (!business || i.businessId === business) &&
                  `${i.externalReference} ${i.clientName}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
              )
              .map((i) => (
                <article className="invoice-card" key={i.id}>
                  <div className="row between">
                    <h3>{i.externalReference}</h3>
                    <Status value={i.status} />
                  </div>
                  <p>
                    {i.clientName} · {brand(i.businessId)} · {i.paymentMethod}
                  </p>
                  {i.items.map((item, index) => (
                    <div className="invoice-line" key={index}>
                      <span>
                        {item.label} <small>{item.allocation}</small>
                      </span>
                      <b>{money(item.amountCents)}</b>
                    </div>
                  ))}
                  <div className="invoice-line total">
                    <b>Total expected</b>
                    <b>{money(i.expectedCents)}</b>
                  </div>
                  <div className="invoice-line">
                    <span>Received / offset</span>
                    <b>
                      {money(i.receivedCents)} / {money(i.offsetCents)}
                    </b>
                  </div>
                  <div className="invoice-line">
                    <span>Commission</span>
                    <b>{money(i.commissionCents)}</b>
                  </div>
                  {i.depositDate && (
                    <p>
                      Deposit {date(i.depositDate)} · {i.trackingReference}
                    </p>
                  )}
                  {i.commissionPaidAt && (
                    <p>
                      Commission paid {date(i.commissionPaidAt)} ·{" "}
                      {i.commissionReference}
                    </p>
                  )}
                  <div className="row">
                    {i.status === "Outstanding" && (
                      <button
                        className="primary"
                        onClick={() => open("reconcile", i.id)}
                      >
                        Match deposit
                      </button>
                    )}
                    {i.status === "Funded" && i.commissionCents > 0 && (
                      <button onClick={() => open("commission", i.id)}>
                        Record paid commission
                      </button>
                    )}
                  </div>
                </article>
              ))}
            {!data.invoices.length && (
              <div className="empty">
                <h3>No invoices received</h3>
                <p>
                  Record an invoice reference and actual itemized fees. No
                  assumed fee rates or commission percentages are used.
                </p>
              </div>
            )}
          </div>
        </section>
      )}
      {page === "Integration Handoffs" && (
        <section className="panel padded">
          <div className="row between">
            <h2>Outbound status and proof handoffs</h2>
            <button onClick={() => csv("bizcore-handoffs.csv", data.outbox)}>
              Export queue
            </button>
          </div>
          <p>
            Saved events wait here until a configured TaxCore or service
            receiver acknowledges delivery. Retried events keep the same
            idempotency key.
          </p>
          {data.outbox.map((e) => (
            <article className="communication-entry" key={e.id}>
              <div className="row between">
                <h3>{e.topic}</h3>
                <Status value={e.status} />
              </div>
              <small>
                {date(e.createdAt)} · {e.id}
              </small>
              <pre>{JSON.stringify(e.payload, null, 2)}</pre>
              {e.lastError && <p className="danger">{e.lastError}</p>}
            </article>
          ))}
          {!data.outbox.length && <p>No handoffs queued.</p>}
        </section>
      )}
      {page === "My Workday" && (
        <>
          <section className="panel padded">
            <div className="row between">
              <div>
                <h2>{clock ? "You are clocked in" : "Start your workday"}</h2>
                <p>
                  {clock
                    ? `Since ${date(clock.startedAt)}`
                    : "Clock-in tracks attendance independently of task timers."}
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
            </div>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>Attendance history</h2>
              <button
                onClick={() => csv("bizcore-attendance.csv", data.attendance)}
              >
                Export
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Clock in</th>
                    <th>Clock out</th>
                    <th>Hours</th>
                  </tr>
                </thead>
                <tbody>
                  {data.attendance.map((a) => (
                    <tr key={a.id}>
                      <td>{person(a.userId)}</td>
                      <td>{date(a.startedAt)}</td>
                      <td>{a.endedAt ? date(a.endedAt) : "Clocked in"}</td>
                      <td>
                        {a.endedAt
                          ? (
                              (+new Date(a.endedAt) - +new Date(a.startedAt)) /
                              3600000
                            ).toFixed(2)
                          : "In progress"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {page === "Weekly Delivery" && (
        <section className="panel">
          {toolbar(
            "Weekly delivery and exceptions",
            "Save weekly report",
            "report",
          )}
          <div className="info inset">
            Weekly handoff: Thursday 5:00 pm America/Chicago. Friday reporting
            captures owners, outstanding work, delivery evidence, and recorded
            delay reasons. No reminder emails are sent automatically.
          </div>
          {data.weeklyReports.map((r) => (
            <article className="weekly-report" key={r.id}>
              <div className="row between">
                <h3>Week of {inputDate(r.weekStart)}</h3>
                <button
                  onClick={() =>
                    csv(
                      `bizcore-week-${inputDate(r.weekStart)}.csv`,
                      r.snapshot.map((t) => ({
                        ...t,
                        owner: person(t.ownerId),
                        reportSummary: r.summary,
                      })),
                    )
                  }
                >
                  Download report
                </button>
              </div>
              <small>
                Saved by {person(r.authorId)} · {date(r.createdAt)}
              </small>
              <p className="preserve">{r.summary}</p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Work</th>
                      <th>Owner</th>
                      <th>Status</th>
                      <th>Delay / blocker reason</th>
                      <th>Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.snapshot.map((t) => (
                      <tr key={t.id}>
                        <td>{t.title}</td>
                        <td>{person(t.ownerId)}</td>
                        <td>{t.status}</td>
                        <td>{t.delayReason || "No delay reason recorded"}</td>
                        <td>
                          {t.evidence && (
                            <a
                              href={t.evidence}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Open evidence
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
          {!data.weeklyReports.length && (
            <p className="empty">
              Save a report to preserve the week’s delivery status for executive
              review.
            </p>
          )}
        </section>
      )}
      {page === "Planning Horizon" && (
        <section className="panel padded">
          <div className="row between">
            <div>
              <h2>Team planning horizon</h2>
              <p>
                Upcoming task deadlines and initiatives from the shared work
                register.
              </p>
            </div>
            <select
              aria-label="Planning horizon"
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
            >
              <option value={1}>Month at a glance</option>
              <option value={6}>6 months</option>
              <option value={12}>12 months</option>
            </select>
          </div>
          {Array.from({ length: horizon }, (_, index) => {
            const d = new Date();
            d.setDate(1);
            d.setMonth(d.getMonth() + index);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            const tasks = data.tasks.filter((t) => t.dueDate?.startsWith(key)),
              records = data.records.filter(
                (r) =>
                  r.dueDate?.startsWith(key) &&
                  !r.archived &&
                  [
                    "Projects & Initiatives",
                    "Sprint Planning",
                    "Campaign Studio",
                    "Meetings",
                  ].includes(r.module),
              );
            return (
              <div className="horizon-month" key={key}>
                <h3>
                  {d.toLocaleDateString("en-GB", {
                    month: "long",
                    year: "numeric",
                  })}
                </h3>
                {tasks.map((t) => (
                  <div key={t.id} className="horizon-item">
                    <span>{inputDate(t.dueDate)}</span>
                    <b>{t.title}</b>
                    <small>
                      {person(t.assigneeId)} · {t.center}
                    </small>
                    <Status value={t.status} />
                  </div>
                ))}
                {records.map((r) => (
                  <div key={r.id} className="horizon-item">
                    <span>{inputDate(r.dueDate)}</span>
                    <b>{r.title}</b>
                    <small>{r.module}</small>
                    <Status value={r.status} />
                  </div>
                ))}
                {!tasks.length && !records.length && (
                  <p>No dated work scheduled.</p>
                )}
              </div>
            );
          })}
        </section>
      )}
      {page === "Marketing Tools" && (
        <section className="panel padded">
          <h2>Connected work, practical tools</h2>
          <p>
            Open your existing tools to publish, design, or manage ads. Approval
            and publication records stay in BizCore.
          </p>
          <div className="tool-links">
            {[
              ["Meta Business Suite", "https://business.facebook.com/"],
              ["Google Ads", "https://ads.google.com/"],
              ["Canva", "https://www.canva.com/"],
              ["Zoho Mail", "https://mail.zoho.com/"],
            ].map(([name, url]) => (
              <a href={url} key={name} target="_blank" rel="noreferrer">
                {name} ↗
              </a>
            ))}
          </div>
        </section>
      )}
      {page === "Content Calendar" && (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Content review and publication</h2>
              <p>
                Preview creative, captions, hashtags, lead magnets, and approval
                status by brand.
              </p>
            </div>
          </div>
          {filterBar}
          <div className="toolbar">
            <select
              aria-label="Publication filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">All content</option>
              {[
                "Draft",
                "In review",
                "Rejected",
                "Approved",
                "Scheduled",
                "Posted",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <small>
              Posted status records publication completed in an external tool.
            </small>
          </div>
          <div className="content-preview-grid">
            {data.records
              .filter(
                (r) =>
                  r.center === "Marketing" &&
                  r.module === "Content Studio" &&
                  !r.archived &&
                  (!business || r.businessId === business) &&
                  r.title.toLowerCase().includes(search.toLowerCase()) &&
                  (!filter ||
                    r.status === filter ||
                    r.fields.publicationStatus === filter),
              )
              .sort((a, b) =>
                String(a.fields.scheduledAt ?? a.dueDate ?? "").localeCompare(
                  String(b.fields.scheduledAt ?? b.dueDate ?? ""),
                ),
              )
              .map((r) => (
                <article className="content-preview-card" key={r.id}>
                  {r.fields.asset &&
                  /^https?:\/\//.test(String(r.fields.asset)) ? (
                    <div className="media-preview">
                      {r.fields.assetType === "Video" ? (
                        <video
                          controls
                          preload="metadata"
                          src={String(r.fields.asset)}
                        />
                      ) : r.fields.assetType === "Image" ||
                        !r.fields.assetType ? (
                        <img
                          src={String(r.fields.asset)}
                          alt={r.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <a
                          href={String(r.fields.asset)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open creative ↗
                        </a>
                      )}
                    </div>
                  ) : (
                    <div className="media-preview">
                      <span>
                        No asset linked ·{" "}
                        {String(r.fields.reviewStage ?? "Creative")}
                      </span>
                    </div>
                  )}
                  <div className="padded">
                    <div className="row between">
                      <h3>{r.title}</h3>
                      <Status
                        value={
                          r.status === "Rejected"
                            ? "Revisions requested"
                            : String(r.fields.publicationStatus ?? r.status)
                        }
                      />
                    </div>
                    <small>
                      {brand(r.businessId ?? "")} ·{" "}
                      {String(r.fields.channel ?? "")} ·{" "}
                      {date(String(r.fields.scheduledAt ?? r.dueDate ?? ""))}
                    </small>
                    <p className="preserve">
                      {String(r.fields.copy ?? r.description)}
                    </p>
                    <p>{String(r.fields.hashtags ?? "")}</p>
                    <div className="row">
                      {r.fields.editable && (
                        <a
                          href={String(r.fields.editable)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Edit design ↗
                        </a>
                      )}
                      {r.fields.leadMagnet && (
                        <a
                          href={String(r.fields.leadMagnet)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Lead magnet ↗
                        </a>
                      )}
                      {r.fields.published && (
                        <a
                          href={String(r.fields.published)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View posted content ↗
                        </a>
                      )}
                    </div>
                    {r.status === "Approved" &&
                      r.fields.reviewStage !== "Script" && (
                        <div className="row">
                          <button onClick={() => open("schedule", r.id)}>
                            Record schedule
                          </button>
                          <button
                            className="primary"
                            onClick={() => open("publication", r.id)}
                          >
                            Record publication
                          </button>
                        </div>
                      )}
                    {data.approvals
                      .filter((a) => a.recordId === r.id && a.decisionNote)
                      .map((a) => (
                        <div className="decision-note" key={a.id}>
                          {a.status}: {a.decisionNote}
                        </div>
                      ))}
                  </div>
                </article>
              ))}
          </div>
          {!data.records.some(
            (r) => r.module === "Content Studio" && !r.archived,
          ) && (
            <p className="empty">
              Create content in Content Studio, then submit it for executive or
              operations review.
            </p>
          )}
        </section>
      )}
      {editor && (
        <section
          className="panel padded revision-editor"
          role="dialog"
          aria-label={
            editor === "invoice"
              ? "Record invoice"
              : editor === "contact"
                ? "Contact profile"
                : `Edit ${editor}`
          }
        >
          <div className="row between">
            <h2>
              {
                (
                  {
                    contact: "Lead / client profile",
                    template: "Reusable service workflow",
                    case: "Open a client service case",
                    communication: "Log completed external communication",
                    invoice: "Record incoming invoice",
                    reconcile: "Reconcile actual bank deposit",
                    commission: "Record an actual commission payment",
                    publication: "Record external publication",
                    schedule: "Record external schedule",
                    report: "Save weekly delivery report",
                  } as Record<string, string>
                )[editor]
              }
            </h2>
            <button onClick={() => setEditor("")} aria-label="Close editor">
              ×
            </button>
          </div>
          <form onSubmit={submit}>
            {editor === "contact" && (
              <>
                <div className="form-grid">
                  <Field label="Name">
                    <input name="name" defaultValue={contact?.name} required />
                  </Field>
                  <Field label="Email">
                    <input
                      name="email"
                      type="email"
                      defaultValue={contact?.email}
                      required
                    />
                  </Field>
                  <Field label="Phone">
                    <input name="phone" defaultValue={contact?.phone} />
                  </Field>
                  <Field label="Business">
                    <select
                      name="businessId"
                      defaultValue={contact?.businessId ?? business}
                      required
                    >
                      {businessOptions}
                    </select>
                  </Field>
                  <Field label="Lifecycle">
                    <select
                      name="stage"
                      defaultValue={contact?.stage ?? "Lead"}
                    >
                      {["Lead", "Client", "Closed"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Acquisition source / lead magnet">
                    <input name="source" defaultValue={contact?.source} />
                  </Field>
                  <Field label="Follow-up owner">
                    <select
                      name="ownerId"
                      defaultValue={contact?.ownerId ?? u.id}
                    >
                      {userOptions(crmAccess)}
                    </select>
                  </Field>
                  <Field label="Next follow-up">
                    <input
                      type="datetime-local"
                      name="followUpAt"
                      defaultValue={contact?.followUpAt?.slice(0, 16)}
                    />
                  </Field>
                </div>
                {serviceAccess(u) && (
                  <Field label="Operations notes">
                    <textarea
                      name="notes"
                      defaultValue={contact?.notes}
                      rows={4}
                    />
                  </Field>
                )}
              </>
            )}
            {editor === "communication" && (
              <>
                <Field label="Contact">
                  <select
                    name="contactId"
                    defaultValue={selectedContact}
                    required
                  >
                    {contactOptions.map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.name} · {c.email}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="form-grid">
                  <Field label="Channel">
                    <select name="channel">
                      {["Email", "SMS", "Phone", "Social", "Meeting"].map(
                        (s) => (
                          <option key={s}>{s}</option>
                        ),
                      )}
                    </select>
                  </Field>
                  <Field label="Direction">
                    <select name="direction">
                      <option>Outbound</option>
                      <option>Inbound</option>
                    </select>
                  </Field>
                </div>
                <Field label="Subject">
                  <input name="subject" required />
                </Field>
                <Field label="Communication details">
                  <textarea name="body" required rows={4} />
                </Field>
                <Field label="Actually sent / received at">
                  <input type="datetime-local" name="occurredAt" required />
                </Field>
                <Field label="Provider message ID / call reference">
                  <input name="providerReference" required />
                </Field>
              </>
            )}
            {editor === "template" && (
              <>
                <Field label="Workflow name">
                  <input name="title" defaultValue={template?.title} required />
                </Field>
                <Field label="Business">
                  <select
                    name="businessId"
                    defaultValue={template?.businessId}
                    required
                  >
                    {businessOptions}
                  </select>
                </Field>
                <Field label="Steps (one per line; end with * to require uploaded evidence)">
                  <textarea
                    name="stepsText"
                    rows={7}
                    defaultValue={template?.steps
                      .map((s) => s.title + (s.requiresEvidence ? " *" : ""))
                      .join("\n")}
                    required
                  />
                </Field>
              </>
            )}
            {editor === "case" && (
              <>
                <Field label="Service title">
                  <input name="title" required />
                </Field>
                <Field label="Client">
                  <select
                    name="contactId"
                    defaultValue={selectedContact}
                    required
                  >
                    {contactOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {brand(c.businessId)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Workflow template">
                  <select name="templateId" required>
                    {data.workflowTemplates
                      .filter((t) => !t.archived)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} · {brand(t.businessId)}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Service owner">
                  <select name="ownerId" defaultValue={u.id}>
                    {userOptions(serviceAccess)}
                  </select>
                </Field>
              </>
            )}
            {editor === "invoice" && (
              <>
                <Field label="Business">
                  <select name="businessId" required>
                    {businessOptions}
                  </select>
                </Field>
                <Field label="External invoice reference (unique)">
                  <input name="externalReference" required />
                </Field>
                <Field label="Client / account reference">
                  <input name="clientName" required />
                </Field>
                <Field label="Payment method">
                  <select name="paymentMethod">
                    <option>Refund</option>
                    <option>Up front</option>
                    <option>Payment plan</option>
                  </select>
                </Field>
                <Field label="Itemized fees: label | USD amount | allocation">
                  <textarea
                    name="lineItems"
                    rows={6}
                    required
                    placeholder="Use actual agreed fees. One fee per line."
                  />
                </Field>
                <p className="form-help">
                  Allocations: Company, Backend, Commission, Referral, Other.
                  Totals and commission are calculated from these line items.
                </p>
              </>
            )}
            {editor === "reconcile" && (
              <>
                <p>
                  {invoice?.externalReference} · Expected{" "}
                  {money(invoice?.expectedCents ?? 0)}
                </p>
                <div className="form-grid">
                  <Field label="Actual received amount (USD)">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      name="received"
                      required
                    />
                  </Field>
                  <Field label="Documented offset (USD)">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      name="offset"
                      defaultValue="0"
                    />
                  </Field>
                </div>
                <Field label="Offset reason (required if short)">
                  <textarea name="offsetReason" rows={2} />
                </Field>
                <Field label="Deposit date">
                  <input
                    type="date"
                    name="depositDate"
                    max={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </Field>
                <Field label="Bank tracking number / deposit reference">
                  <input name="trackingReference" required />
                </Field>
              </>
            )}
            {editor === "commission" && (
              <>
                <div className="info">
                  Record payment only after it has actually been made. This
                  action does not initiate a transfer.
                </div>
                <p>Commission: {money(invoice?.commissionCents ?? 0)}</p>
                <Field label="Actual payment reference">
                  <input name="commissionReference" required />
                </Field>
                <Field label="Date paid">
                  <input
                    type="date"
                    name="paidAt"
                    max={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </Field>
              </>
            )}
            {editor === "schedule" && (
              <>
                <p>{content?.title}</p>
                <Field label="Scheduled publication time">
                  <input type="datetime-local" name="scheduledAt" required />
                </Field>
                <Field label="Provider scheduling reference">
                  <input name="providerReference" required />
                </Field>
              </>
            )}
            {editor === "publication" && (
              <>
                <p>{content?.title}</p>
                <Field label="Published post URL">
                  <input type="url" name="publishedUrl" required />
                </Field>
                <Field label="Actual publication time">
                  <input type="datetime-local" name="publishedAt" required />
                </Field>
              </>
            )}
            {editor === "report" && (
              <>
                <Field label="Week starting (Monday)">
                  <input type="date" name="weekStart" required />
                </Field>
                <Field label="Delivery summary, risks, and follow-ups">
                  <textarea name="summary" rows={5} required />
                </Field>
                <p>
                  Saving freezes the current status of assignments due during
                  that week.
                </p>
              </>
            )}
            {(error || workspaceError) && (
              <div className="error" role="alert">
                {error || workspaceError}
              </div>
            )}
            <div className="form-actions">
              <button type="button" onClick={() => setEditor("")}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                Save {editor === "report" ? "report" : "record"}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
