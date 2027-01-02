"use client";
import { FunnelBuilder } from "./funnel-builder";
import { DateInput } from "./date-input";
import { formatDateTime } from "../lib/date-format";
import { usePageHeroActions } from "./page-hero";

import { useState, type FormEvent } from "react";
import { canCenter, isExecutive, manages } from "@/lib/config";
import type { WorkRecord, Workspace } from "@/lib/types";
import { type OpenRecord, type Save } from "./marketing-workspace";
import { SidePanel } from "./side-panel";

const templateCopy = (record: WorkRecord) => {
  const { subject, preview, body, cta, ctaUrl } = record.fields;
  return { subject, preview, body, cta, ctaUrl };
};

export function EmailMarketing({
  data,
  openRecord,
  openApproval,
  save,
  busy,
  error,
}: {
  data: Workspace;
  openRecord: OpenRecord;
  openApproval: (record: WorkRecord) => void;
  save: Save;
  busy: boolean;
  error: string;
}) {
  const heroActive = usePageHeroActions({
    primary: {
      label: "New email campaign",
      disabled: !(canCenter(data.user, "Marketing") && manages(data.user)),
      icon: "plus",
      onClick: () => openRecord(undefined, { module: "Email Campaigns" }),
    },
    secondary: { label: "Email templates", onClick: () => setTab("Templates") },
  });
  const [tab, setTab] = useState("Campaigns");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [preview, setPreview] = useState<WorkRecord>();
  const [delivery, setDelivery] =
    useState<Workspace["emailDeliveries"][number]>();
  const [schedule, setSchedule] = useState<WorkRecord>();
  const [previewSize, setPreviewSize] = useState("Desktop");
  const [csv, setCsv] = useState("");
  const [fileError, setFileError] = useState("");
  const [deliveryFilter, setDeliveryFilter] = useState("");
  const campaigns = data.records.filter(
    (r) => r.module === "Email Campaigns" && !r.archived,
  );
  const templates = data.records.filter(
    (r) => r.module === "Email Templates" && !r.archived,
  );
  const canManage = canCenter(data.user, "Marketing") && manages(data.user);
  const canSend = isExecutive(data.user);
  const subscribers = data.contacts.filter(
    (contact) =>
      contact.marketingOptIn && !contact.archived && contact.stage !== "Closed",
  );
  const visible = campaigns.filter(
    (record) =>
      (!status || record.status === status) &&
      `${record.title} ${record.fields.subject}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const accepted = data.emailDeliveries.filter(
    (item) => item.status === "Accepted",
  ).length;

  async function importFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csv) return;
    const form = event.currentTarget;
    if (
      await save("email-audience-import", { csv }, "TaxCore audience imported")
    ) {
      form.reset();
      setCsv("");
    }
  }

  async function queue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!schedule) return;
    const instant = new FormData(event.currentTarget).get("scheduledAt");
    const scheduledAt = instant
      ? new Date(String(instant)).toISOString()
      : undefined;
    if (
      await save(
        "email-queue",
        { id: schedule.id, scheduledAt },
        scheduledAt ? "Campaign scheduled" : "Campaign queued",
      )
    )
      setSchedule(undefined);
  }

  if (!manages(data.user))
    return (
      <FunnelBuilder
        key={data.activeBusinessId}
        businessId={data.activeBusinessId}
      />
    );

  return (
    <section className="panel marketing-panel">
      <div className="panel-heading">
        <div>
          <h2>Email Marketing</h2>
          <p>
            Manage campaigns, review copy, and see what each recipient was sent.
          </p>
        </div>
        {canManage && !heroActive && (
          <button
            className="primary"
            onClick={() => openRecord(undefined, { module: "Email Campaigns" })}
          >
            Create campaign
          </button>
        )}
      </div>
      <div className="email-metrics" aria-label="Email marketing overview">
        <div>
          <span>Campaigns</span>
          <strong>{campaigns.length}</strong>
        </div>
        <div>
          <span>In review</span>
          <strong>
            {campaigns.filter((record) => record.status === "In review").length}
          </strong>
        </div>
        <div>
          <span>Subscribed contacts</span>
          <strong>{subscribers.length}</strong>
        </div>
        <div>
          <span>Accepted in latest delivery history</span>
          <strong>{accepted}</strong>
        </div>
      </div>
      <div className="toolbar email-tabs" aria-label="Email marketing sections">
        {["Campaigns", "Templates", "Audience", "Delivery", "Funnels"].map(
          (label) => (
            <button
              key={label}
              type="button"
              className={tab === label ? "selected" : ""}
              aria-pressed={tab === label}
              onClick={() => setTab(label)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      {canManage && !data.emailConfigured && (
        <p className="info inset">
          Email delivery needs a configured sender. Drafts, approvals,
          templates, and audience management are available.
        </p>
      )}
      {tab === "Funnels" && (
        <FunnelBuilder
          key={data.activeBusinessId}
          businessId={data.activeBusinessId}
        />
      )}
      {tab === "Campaigns" && (
        <>
          <div className="toolbar planner-toolbar">
            <label className="field">
              Search campaigns
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label className="field">
              Review status
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                {["Draft", "In review", "Approved", "Rejected"].map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          {visible.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Audience</th>
                    <th>Review</th>
                    <th>Delivery</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((record) => (
                    <tr key={record.id}>
                      <td>
                        <strong>{record.title}</strong>
                        <br />
                        <small>{record.fields.subject}</small>
                      </td>
                      <td>{record.fields.audience}</td>
                      <td>
                        <span className="badge">{record.status}</span>
                      </td>
                      <td>
                        {record.fields.queuedAt ? (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryFilter(record.id);
                              setTab("Delivery");
                            }}
                          >
                            View delivery
                          </button>
                        ) : (
                          "Unscheduled"
                        )}
                      </td>
                      <td>
                        <div className="row">
                          <button onClick={() => setPreview(record)}>
                            Preview
                          </button>
                          <button onClick={() => openRecord(record)}>
                            {["Approved", "In review"].includes(record.status)
                              ? "View"
                              : "Edit"}
                          </button>
                          {canManage &&
                            !["Approved", "In review"].includes(
                              record.status,
                            ) && (
                              <button onClick={() => openApproval(record)}>
                                Request approval
                              </button>
                            )}
                          {canSend &&
                            record.status === "Approved" &&
                            !record.fields.queuedAt && (
                              <button
                                className="primary"
                                disabled={!data.emailConfigured}
                                onClick={() => setSchedule(record)}
                              >
                                Send or schedule
                              </button>
                            )}
                          {canSend &&
                            data.emailDeliveries.some(
                              (item) =>
                                item.campaignId === record.id &&
                                item.status === "Queued",
                            ) && (
                              <button
                                disabled={busy}
                                onClick={() =>
                                  void save(
                                    "email-cancel",
                                    { id: record.id },
                                    "Canceled unsent recipients",
                                  )
                                }
                              >
                                Cancel unsent
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">No campaigns match this view.</p>
          )}
        </>
      )}
      {tab === "Templates" && (
        <section className="padded">
          <div className="row between">
            <h3>Reusable templates</h3>
            <button
              onClick={() =>
                openRecord(undefined, { module: "Email Templates" })
              }
            >
              Create template
            </button>
          </div>
          <div className="email-template-grid">
            {templates.map((record) => (
              <article key={record.id} className="campaign-linked-item">
                <h4>{record.title}</h4>
                <p>{record.fields.subject}</p>
                <div className="row">
                  <button
                    onClick={() =>
                      openRecord(undefined, {
                        module: "Email Campaigns",
                        title: record.title,
                        fields: templateCopy(record),
                      })
                    }
                  >
                    Use template
                  </button>
                  <button onClick={() => openRecord(record)}>
                    Edit template
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!templates.length && (
            <p>
              Save a campaign as a template from its preview, or create one
              here.
            </p>
          )}
        </section>
      )}
      {tab === "Audience" && (
        <section className="padded">
          <h3>Subscribed audiences</h3>
          <p>
            {subscribers.filter((item) => item.stage === "Lead").length} leads ·{" "}
            {subscribers.filter((item) => item.stage === "Client").length}{" "}
            clients ·{" "}
            {
              subscribers.filter(
                (item) => item.taxcoreAudience && item.stage === "Client",
              ).length
            }{" "}
            TaxCore clients
          </p>
          <form className="linked-records" onSubmit={importFile}>
            <h4>Import a TaxCore audience</h4>
            <p>
              Use a CSV with name, email, and marketing_opt_in. Only contacts
              with recorded consent can receive a campaign.
            </p>
            <label className="field">
              TaxCore contacts CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  setFileError(
                    file && file.size > 80_000
                      ? "Choose a CSV under 80 KB"
                      : "",
                  );
                  setCsv(file && file.size <= 80_000 ? await file.text() : "");
                }}
              />
            </label>
            {fileError && (
              <p className="error" role="alert">
                {fileError}
              </p>
            )}
            <button type="submit" disabled={busy || !csv}>
              Import audience
            </button>
          </form>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Audience</th>
                  <th>Subscription</th>
                </tr>
              </thead>
              <tbody>
                {data.contacts
                  .filter((item) => !item.archived)
                  .map((contact) => (
                    <tr key={contact.id}>
                      <td>{contact.name}</td>
                      <td>{contact.email}</td>
                      <td>
                        {contact.taxcoreAudience ? "TaxCore" : contact.stage}
                      </td>
                      <td>
                        {contact.marketingOptIn ? "Subscribed" : "Excluded"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {tab === "Delivery" && (
        <section className="padded">
          <div className="row between">
            <h3>Latest delivery activity</h3>
            {canSend && (
              <button
                disabled={busy || !data.emailConfigured}
                onClick={() =>
                  void save("email-run", {}, "Due email deliveries processed")
                }
              >
                Process due deliveries
              </button>
            )}
          </div>
          <label className="field">
            Campaign
            <select
              value={deliveryFilter}
              onChange={(event) => setDeliveryFilter(event.target.value)}
            >
              <option value="">All campaigns</option>
              {campaigns.map((record) => (
                <option key={record.id} value={record.id}>
                  {record.title}
                </option>
              ))}
            </select>
          </label>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th>Sent / scheduled</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {data.emailDeliveries
                  .filter(
                    (item) =>
                      !deliveryFilter || item.campaignId === deliveryFilter,
                  )
                  .map((item) => (
                    <tr key={item.id}>
                      <td>{item.email}</td>
                      <td>{item.subject}</td>
                      <td>{item.status}</td>
                      <td>
                        {formatDateTime(
                          new Date(item.sentAt ?? item.scheduledAt),
                        )}
                      </td>
                      <td>
                        <button onClick={() => setDelivery(item)}>
                          View message
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!data.emailDeliveries.length && (
            <p>No campaign delivery activity yet.</p>
          )}
        </section>
      )}
      {preview && (
        <SidePanel title="Email preview" close={() => setPreview(undefined)}>
          <div className="edit-form">
            <div className="row">
              {["Desktop", "Mobile"].map((size) => (
                <button
                  key={size}
                  aria-pressed={previewSize === size}
                  onClick={() => setPreviewSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
            <div
              className={`email-preview ${previewSize === "Mobile" ? "email-preview-mobile" : ""}`}
            >
              <small>{preview.fields.preview}</small>
              <h3>{preview.fields.subject}</h3>
              <p className="preserve">
                {String(preview.fields.body ?? "").replaceAll(
                  "{{firstName}}",
                  "Alex",
                )}
              </p>
              {preview.fields.cta && (
                <span className="email-cta">{preview.fields.cta}</span>
              )}
            </div>
            <div className="row">
              <button
                disabled={!data.emailConfigured || busy}
                onClick={() =>
                  void save(
                    "email-preview",
                    { id: preview.id },
                    "Preview sent to your work email",
                  )
                }
              >
                Send preview to me
              </button>
              <button
                onClick={() => {
                  setPreview(undefined);
                  openRecord(undefined, {
                    module: "Email Templates",
                    title: preview.title,
                    fields: templateCopy(preview),
                  });
                }}
              >
                Save as template
              </button>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
        </SidePanel>
      )}
      {schedule && (
        <SidePanel
          title="Send or schedule campaign"
          close={() => setSchedule(undefined)}
        >
          <form className="edit-form" onSubmit={queue}>
            <h3>{schedule.title}</h3>
            <p>{schedule.fields.audience}</p>
            <label className="field">
              Send at
              <DateInput type="datetime-local" name="scheduledAt" />
            </label>
            <p>
              Leave the date blank to queue delivery now. Unsubscribed
              recipients are excluded.
            </p>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button type="submit" className="primary" disabled={busy}>
                Queue campaign
              </button>
            </div>
          </form>
        </SidePanel>
      )}
      {delivery && (
        <SidePanel title="Delivery record" close={() => setDelivery(undefined)}>
          <div className="edit-form">
            <p>{delivery.email}</p>
            <h3>{delivery.subject}</h3>
            <p className="preserve">{delivery.body}</p>
            <p>
              {delivery.status} ·{" "}
              {formatDateTime(
                new Date(delivery.sentAt ?? delivery.scheduledAt),
              )}
            </p>
            {delivery.providerId && (
              <p>Provider reference {delivery.providerId}</p>
            )}
            {delivery.error && <p>{delivery.error}</p>}
          </div>
        </SidePanel>
      )}
      {error && !schedule && !preview && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
