"use client";
import { DateInput } from "./date-input";
import { useState, useEffect, type FormEvent } from "react";
import {
  useOperations,
  OperationsFrame,
  currency,
  Badge,
  formatDate,
} from "./operations-shared";
import { TaxWorkspace } from "./tax-workspace";
import { SourceOperations } from "./source-operations";

type Home = {
  actor: {
    membershipId: string;
    name: string;
    role: string;
    teamId: string | null;
  };
  scope: string;
  totals: {
    clients: number;
    statuses: { status: string; count: number }[];
    preparationFeesCents: number;
  };
  lead: null | {
    year: number;
    totals: { clients: number; totalReturns: number; needsAttention: number };
    financials: {
      collectionsCents: number;
      personalEarningsPaidCents: number;
      teamSharePaidCents: number;
    };
    members: {
      id: string;
      name: string;
      clients: number;
      returns: number;
      filed: number;
      paidCommissionCents: number;
    }[];
  };
  features: {
    team: boolean;
    marketing: boolean;
    resources: boolean;
    manageResources: boolean;
    support: boolean;
    referrals: boolean;
  };
};
export function TeamPortalWorkspace({
  businessId,
  requestedSection,
}: {
  businessId: string;
  requestedSection?: string;
}) {
  const home = useOperations<Home>(businessId, "portal"),
    [section, setSection] = useState("Home");
  useEffect(() => {
    if (requestedSection === "Home" || requestedSection === "Clients & returns")
      setSection(requestedSection);
  }, [requestedSection]);
  const data = home.data;
  const sections = [
    "Home",
    "Clients & returns",
    ...(data?.features.team ? ["Team"] : []),
    ...(data?.features.marketing ? ["Email marketing"] : []),
    ...(data?.features.resources ? ["Resources", "Training"] : []),
    ...(data?.features.referrals ? ["Referrals"] : []),
    ...(data?.features.support ? ["Support"] : []),
  ];
  return (
    <>
      <OperationsFrame
        title="Your team workspace"
        description={
          data
            ? `${data.actor.role.replaceAll("_", " ")} · ${data.scope}`
            : "Your verified role determines your access."
        }
        {...home}
        retry={() => void home.reload()}
      >
        <nav className="portal-sections" aria-label="Team portal sections">
          {sections.map((s) => (
            <button
              key={s}
              aria-current={section === s ? "page" : undefined}
              onClick={() => setSection(s)}
            >
              {s}
            </button>
          ))}
        </nav>
        {data && section === "Home" && (
          <>
            <div className="portal-metrics">
              <article className="panel">
                <span>Clients in scope</span>
                <strong>{data.totals.clients}</strong>
              </article>
              <article className="panel">
                <span>Returns in scope</span>
                <strong>
                  {data.totals.statuses.reduce((n, s) => n + s.count, 0)}
                </strong>
              </article>
              <article className="panel">
                <span>Recorded preparation fees</span>
                <strong>{currency(data.totals.preparationFeesCents)}</strong>
                <small>
                  Fee values across visible returns; not cash collected or
                  personal earnings.
                </small>
              </article>
            </div>
            <section className="panel padded">
              <h3>Return workload · all visible years</h3>
              {data.totals.statuses.map((s) => (
                <p key={s.status}>
                  {s.status.replaceAll("_", " ")}: <b>{s.count}</b>
                </p>
              ))}
              {!data.totals.statuses.length && (
                <p>No returns are assigned in your scope.</p>
              )}
            </section>
            {data.lead && (
              <section className="panel padded">
                <h3>Team and personal figures · {data.lead.year}</h3>
                <p>
                  Team collections:{" "}
                  {currency(data.lead.financials.collectionsCents)} · Personal
                  earnings paid:{" "}
                  {currency(data.lead.financials.personalEarningsPaidCents)} ·
                  Team share paid:{" "}
                  {currency(data.lead.financials.teamSharePaidCents)}
                </p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Clients</th>
                        <th>Returns</th>
                        <th>Filed</th>
                        <th>Commission paid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.lead.members.map((m) => (
                        <tr key={m.id}>
                          <td>
                            {m.name}
                            {m.id === data.actor.membershipId ? " (you)" : ""}
                          </td>
                          <td>{m.clients}</td>
                          <td>{m.returns}</td>
                          <td>{m.filed}</td>
                          <td>{currency(m.paidCommissionCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </OperationsFrame>
      {data && section === "Clients & returns" && (
        <TaxWorkspace
          portal
          data={{
            activeBusinessId: businessId,
            businesses: [],
            contacts: [],
            isBusinessOwner: false,
          }}
          onSetup={() => void home.reload()}
        />
      )}
      {data && section === "Team" && data.features.team && (
        <SourceOperations businessId={businessId} kind="members" />
      )}
      {data &&
        [
          "Resources",
          "Training",
          "Email marketing",
          "Support",
          "Referrals",
        ].includes(section) && (
          <PortalActivities
            key={`${businessId}:${section}`}
            businessId={businessId}
            section={section}
            manageResources={data.features.manageResources}
            role={data.actor.role}
          />
        )}
    </>
  );
}
type Resource = {
  id: string;
  title: string;
  description: string;
  section: string;
  category: string;
  kind: string;
};
type Campaign = {
  id: string;
  name: string;
  subject: string;
  status: string;
  revision: number;
  sent: number;
  total: number;
  teamReview?: { teamName: string; submittedBy: string };
};
type Ticket = {
  id: string;
  subject: string;
  status: string;
  revision: number;
  preview?: string;
};
type ActivityData = {
  rows?: Resource[] | Campaign[] | Ticket[];
  items?: Ticket[];
  tickets?: Ticket[];
  partners?: { id: string; name?: string; code: string }[];
  referrals?: {
    id: string;
    status?: string;
    progress?: string;
    clientName?: string;
  }[];
  messages?: { id: string; body: string; author: string; createdAt: string }[];
  subject?: string;
  revision?: number;
  status?: string;
  id?: string;
  olderCursor?: string | null;
  nextCursor?: string | null;
  total?: number;
  page?: number;
  pageSize?: number;
};
function PortalActivities({
  businessId,
  section,
  manageResources,
  role,
}: {
  businessId: string;
  section: string;
  manageResources: boolean;
  role: string;
}) {
  const [ticket, setTicket] = useState(""),
    [invitationUrl, setInvitationUrl] = useState(""),
    [supportPage, setSupportPage] = useState(1),
    [before, setBefore] = useState(""),
    [resourceUrl, setResourceUrl] = useState(""),
    [resourceError, setResourceError] = useState("");
  const remoteSection =
    section === "Email marketing"
      ? "marketing"
      : section === "Referrals"
        ? "referrals"
        : section === "Support"
          ? ticket
            ? "ticket"
            : "support"
          : "resources";
  const state = useOperations<ActivityData>(
    businessId,
    "portal",
    new URLSearchParams({
      section: remoteSection,
      page: String(supportPage),
      ...(before ? { before } : {}),
      ...(ticket ? { id: ticket } : {}),
    }).toString(),
  );
  async function command(input: unknown) {
    return state.call<{ status: string; portalUrl?: string }>(
      "remote-command",
      {
        commandId: crypto.randomUUID(),
        operation: "portal.action",
        targetId: ticket || "staff-portal",
        input,
      },
    );
  }
  async function submit(e: FormEvent<HTMLFormElement>, kind: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    let input: unknown;
    if (kind === "support.create")
      input = {
        action: kind,
        values: { ...values, requestId: crypto.randomUUID() },
      };
    else if (kind === "support.update")
      input = {
        action: kind,
        id: ticket,
        values: {
          action: "reply",
          body: values.body,
          revision: state.data?.revision,
          requestId: crypto.randomUUID(),
        },
      };
    else if (kind === "resource.save")
      input = { action: kind, values: { ...values, published: "true" } };
    else
      input = {
        action: "marketing.save",
        values: {
          name: values.name,
          subject: values.subject,
          audience: values.audience,
          document: {
            year: new Date().getFullYear(),
            previewText: "",
            title: values.subject,
            tone: "blue",
            headerUrl: "",
            blocks: [
              {
                id: crypto.randomUUID(),
                type: "text",
                text: values.body,
                url: "",
              },
            ],
          },
        },
      };
    const result = await command(input);
    if (result?.status === "Confirmed") form.reset();
  }
  async function openResource(id: string) {
    setResourceError("");
    setResourceUrl("");
    try {
      const r = await fetch(
        `/api/operations/portal?section=resource&id=${encodeURIComponent(id)}`,
        { headers: { "X-BizCore-Business": businessId }, cache: "no-store" },
      );
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      const url = new URL(body.url);
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw new Error("Unsupported resource link");
      setResourceUrl(url.href);
    } catch (e) {
      setResourceError((e as Error).message);
    }
  }
  const resources = (state.data?.rows ?? []) as Resource[];
  const campaigns = (state.data?.rows ?? []) as Campaign[];
  const tickets = (state.data?.items ??
    state.data?.tickets ??
    state.data?.rows ??
    []) as Ticket[];
  return (
    <OperationsFrame
      title={section}
      description="Work directly here. Changes use your verified source identity and its permissions."
      {...state}
      retry={() => void state.reload()}
    >
      {(section === "Resources" || section === "Training") && (
        <>
          {resources
            .filter((r) =>
              section === "Training"
                ? r.section === "training"
                : r.section !== "training",
            )
            .map((r) => (
              <article className="panel padded" key={r.id}>
                <h3>{r.title}</h3>
                <p>{r.description}</p>
                <small>
                  {r.category} · {r.kind}
                </small>
                <p>
                  <button onClick={() => void openResource(r.id)}>
                    Open {section === "Training" ? "training" : "resource"}
                  </button>
                </p>
              </article>
            ))}
          {!resources.filter((r) =>
            section === "Training"
              ? r.section === "training"
              : r.section !== "training",
          ).length && (
            <p>No published {section.toLowerCase()} are available.</p>
          )}
          {resourceError && (
            <p className="error" role="alert">
              {resourceError}
            </p>
          )}
          {resourceUrl && (
            <p>
              <a href={resourceUrl} target="_blank" rel="noopener noreferrer">
                View authorized material
              </a>
            </p>
          )}
          {manageResources && (
            <form
              className="panel padded edit-form"
              onSubmit={(e) => void submit(e, "resource.save")}
            >
              <h3>Publish a resource</h3>
              <label className="field">
                Title
                <input name="title" required maxLength={180} />
              </label>
              <label className="field">
                Description
                <textarea name="description" maxLength={1000} />
              </label>
              <label className="field">
                Category
                <input name="category" required maxLength={100} />
              </label>
              <input
                type="hidden"
                name="section"
                value={section === "Training" ? "training" : "guides"}
              />
              <label className="field">
                Format
                <select name="kind">
                  <option value="DOCUMENT">Document</option>
                  <option value="VIDEO">Video</option>
                  <option value="PRESENTATION">Presentation</option>
                </select>
              </label>
              <label className="field">
                HTTPS material URL
                <input type="url" name="url" required pattern="https://.*" />
              </label>
              <button disabled={state.busy}>Publish resource</button>
            </form>
          )}
        </>
      )}
      {section === "Email marketing" && (
        <>
          <form
            className="panel padded edit-form"
            onSubmit={(e) => void submit(e, "marketing.save")}
          >
            <h3>Create campaign</h3>
            <label className="field">
              Campaign name
              <input name="name" required maxLength={120} />
            </label>
            <label className="field">
              Subject
              <input name="subject" required maxLength={200} />
            </label>
            <label className="field">
              Audience
              <select name="audience">
                <option value="CLIENTS">Clients in my authorized scope</option>
                <option value="DOCTORS">
                  Tax doctors in my authorized scope
                </option>
              </select>
            </label>
            <label className="field">
              Message
              <textarea name="body" required maxLength={4000} />
            </label>
            <p>
              Saving creates a draft. Source consent, review, testing, and
              scheduling rules still apply.
            </p>
            <button disabled={state.busy}>Save campaign draft</button>
          </form>
          <p>Up to 100 recent campaigns per source scope and review queue.</p>
          {campaigns.map((c) => (
            <article className="panel padded" key={c.id}>
              <h3>{c.name}</h3>
              <p>
                {c.subject} · <Badge>{c.status}</Badge> · {c.sent}/{c.total}{" "}
                sent
              </p>
              {c.teamReview && <p>Team review · {c.teamReview.submittedBy}</p>}
              <div className="row">
                {["review", "approve", "changes", "cancel"].map(
                  (transition) => (
                    <button
                      disabled={state.busy}
                      key={transition}
                      onClick={() =>
                        void command({
                          action: "marketing.transition",
                          id: c.id,
                          revision: c.revision,
                          transition,
                        })
                      }
                    >
                      {
                        {
                          review: "Request review",
                          approve: "Approve",
                          changes: "Request changes",
                          cancel: "Cancel",
                        }[transition]
                      }
                    </button>
                  ),
                )}
              </div>
              <form
                className="edit-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void command({
                    action: "marketing.test",
                    id: c.id,
                    email: f.get("email"),
                  });
                }}
              >
                <label className="field">
                  Approved preview email
                  <input type="email" name="email" required />
                </label>
                <button disabled={state.busy}>Send preview</button>
              </form>
              <form
                className="edit-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void command({
                    action: "marketing.transition",
                    id: c.id,
                    revision: c.revision,
                    transition: "schedule",
                    schedule: {
                      at: new Date(String(f.get("at"))).toISOString(),
                      timeZone:
                        Intl.DateTimeFormat().resolvedOptions().timeZone,
                    },
                  });
                }}
              >
                <label className="field">
                  Send at (your local time)
                  <DateInput type="datetime-local" name="at" required />
                </label>
                <button disabled={state.busy}>
                  Schedule approved campaign
                </button>
              </form>
            </article>
          ))}
        </>
      )}
      {section === "Support" && (
        <>
          {ticket ? (
            <>
              <button
                onClick={() => {
                  setBefore("");
                  setTicket("");
                }}
              >
                Back to conversations
              </button>
              {before && (
                <button onClick={() => setBefore("")}>Latest messages</button>
              )}
              <h3>{state.data?.subject}</h3>
              <Badge>{state.data?.status}</Badge>
              {state.data?.messages?.map((m) => (
                <article className="panel padded" key={m.id}>
                  <b>{m.author}</b>
                  <small>{formatDate(m.createdAt)}</small>
                  <p className="portal-content">{m.body}</p>
                </article>
              ))}
              {state.data?.olderCursor && (
                <button onClick={() => setBefore(state.data!.olderCursor!)}>
                  Earlier messages
                </button>
              )}
              <form
                className="edit-form"
                onSubmit={(e) => void submit(e, "support.update")}
              >
                <label className="field">
                  Reply
                  <textarea name="body" required maxLength={4000} />
                </label>
                <button disabled={state.busy}>Send reply</button>
              </form>
              {["CEO", "TAX_AIDE"].includes(role) && (
                <div className="row">
                  {["claim", "status"].map((action) => (
                    <button
                      key={action}
                      disabled={state.busy}
                      onClick={() =>
                        void command({
                          action: "support.update",
                          id: ticket,
                          values: {
                            action,
                            revision: state.data?.revision,
                            ...(action === "status"
                              ? {
                                  status:
                                    state.data?.status === "RESOLVED"
                                      ? "OPEN"
                                      : "RESOLVED",
                                }
                              : {}),
                          },
                        })
                      }
                    >
                      {action === "claim"
                        ? "Claim conversation"
                        : state.data?.status === "RESOLVED"
                          ? "Reopen"
                          : "Resolve"}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {tickets.map((t) => (
                <article className="panel padded" key={t.id}>
                  <button
                    onClick={() => {
                      setBefore("");
                      setTicket(t.id);
                    }}
                  >
                    {t.subject}
                  </button>{" "}
                  <Badge>{t.status}</Badge>
                  <p>{t.preview}</p>
                </article>
              ))}
              {!tickets.length && state.data && (
                <p>No support conversations.</p>
              )}
              {state.data && (
                <div className="row">
                  <button
                    disabled={supportPage === 1}
                    onClick={() => setSupportPage((p) => p - 1)}
                  >
                    Previous conversations
                  </button>
                  <span>
                    Page {supportPage} · {state.data.total ?? tickets.length}{" "}
                    conversations
                  </span>
                  <button
                    disabled={
                      supportPage * (state.data.pageSize ?? 20) >=
                      (state.data.total ?? tickets.length)
                    }
                    onClick={() => setSupportPage((p) => p + 1)}
                  >
                    Next conversations
                  </button>
                </div>
              )}
              {!["CEO", "TAX_AIDE"].includes(role) && (
                <form
                  className="panel padded edit-form"
                  onSubmit={(e) => void submit(e, "support.create")}
                >
                  <h3>Ask for support</h3>
                  <label className="field">
                    Subject
                    <input
                      name="subject"
                      minLength={3}
                      maxLength={120}
                      required
                    />
                  </label>
                  <label className="field">
                    Question
                    <textarea
                      name="question"
                      minLength={10}
                      maxLength={2000}
                      required
                    />
                  </label>
                  <button disabled={state.busy}>Submit support question</button>
                </form>
              )}
            </>
          )}
        </>
      )}
      {section === "Referrals" && (
        <>
          <form
            className="panel padded edit-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const result = await command({
                action: "referral.invite",
                name: f.get("name"),
                email: f.get("email"),
              });
              if (result?.status === "Confirmed" && result.portalUrl)
                setInvitationUrl(result.portalUrl);
            }}
          >
            <h3>Invite a referral partner</h3>
            <label className="field">
              Partner name
              <input name="name" required maxLength={120} />
            </label>
            <label className="field">
              Partner email
              <input name="email" type="email" required />
            </label>
            <p>
              Create an invitation link to share with the partner. This does not
              send email.
            </p>
            <button disabled={state.busy}>Create partner invitation</button>
          </form>
          {invitationUrl && (
            <p className="info">
              Partner invitation:{" "}
              <a href={invitationUrl} target="_blank" rel="noopener noreferrer">
                Open invitation link
              </a>
            </p>
          )}
          <h3>Referral partners</h3>
          {state.data?.partners?.map((p) => (
            <article className="panel padded" key={p.id}>
              <b>{p.name ?? "Partner"}</b>
              <p>Referral code: {p.code}</p>
            </article>
          ))}
          <h3>Referral activity</h3>
          {state.data?.referrals?.map((r) => (
            <p key={r.id}>
              {r.clientName ?? r.id} · {r.progress ?? r.status}
            </p>
          ))}
          {!state.data?.partners?.length && !state.data?.referrals?.length && (
            <p>No referral partners or activity in your source scope.</p>
          )}
        </>
      )}
    </OperationsFrame>
  );
}
