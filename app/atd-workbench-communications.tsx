"use client";
import { useState } from "react";
import { nativeAtdDestination } from "@/lib/atd-native-navigation";
import type { CeoWorkspaceView } from "@/lib/atd-workspace";
import { useCeoRead } from "./atd-ceo-read";
import { useCeoAction } from "./atd-ceo-action";
import {
  row,
  rows,
  str,
  number,
  date,
  NativeForm,
  DataTable,
  values,
  type Field,
} from "./atd-workbench-shared";
import type { SectionProps } from "./atd-workbench-content";
import { currency } from "./operations-shared";
export function NotificationSection({
  view,
  action,
  onOpen,
}: { onOpen: (href: string) => void } & SectionProps) {
  const data = row(view.data);
  return (
    <DataTable
      items={rows(data.rows)}
      columns={[
        {
          label: "Notification",
          cell: (r) => (
            <>
              <strong>{str(r.title)}</strong>
              <p>{str(r.detail)}</p>
            </>
          ),
        },
        { label: "Received", cell: (r) => date(r.createdAt) },
        { label: "Read", cell: (r) => (r.readAt ? date(r.readAt) : "Unread") },
        {
          label: "Actions",
          cell: (r) => (
            <div className="row">
              {nativeAtdDestination(str(r.href), view.sourceOrigin) && (
                <button onClick={() => onOpen(str(r.href))}>
                  Open related work
                </button>
              )}
              {!r.readAt &&
                view.operations.includes("ceo.notifications.read") && (
                  <button
                    disabled={action.blocked}
                    onClick={() =>
                      void action.send(
                        "ceo.notifications.read",
                        view.identity.membershipId,
                        { ids: [str(r.id)] },
                      )
                    }
                  >
                    Mark read
                  </button>
                )}
            </div>
          ),
        },
      ]}
    />
  );
}
export function AuditSection({ view }: SectionProps) {
  const audit = row(row(view.data).audit);
  return (
    <>
      <p>
        {number(audit.total)} audit events. Search matches actors, actions and
        resource types.
      </p>
      <DataTable
        items={rows(audit.events)}
        columns={[
          { label: "When", cell: (r) => date(r.createdAt) },
          { label: "Actor", cell: (r) => str(r.actor) },
          { label: "Action", cell: (r) => str(r.action) },
          { label: "Resource", cell: (r) => str(r.resourceType) },
        ]}
      />
    </>
  );
}
export function CareSection({ view, action, target, choose }: SectionProps) {
  const data = row(view.data);
  if (!target)
    return (
      <DataTable
        items={rows(data.items)}
        columns={[
          {
            label: "Conversation",
            cell: (r) => (
              <button onClick={() => choose(str(r.id))}>
                {str(r.subject)}
              </button>
            ),
          },
          {
            label: "Requester",
            cell: (r) => (
              <>
                {str(row(r.requester).name)}
                <p>{str(row(r.requester).email)}</p>
              </>
            ),
          },
          { label: "Status", cell: (r) => str(r.status) },
          {
            label: "Assigned",
            cell: (r) => str(row(r.assigned).name) || "Unassigned",
          },
          { label: "Updated", cell: (r) => date(r.updatedAt) },
        ]}
      />
    );
  return (
    <>
      <h3>{str(data.subject)}</h3>
      <p>
        {str(row(data.requester).name)} · {str(data.status)} · Assigned to{" "}
        {str(row(data.assigned).name) || "No one"}
      </p>
      <ol>
        {rows(data.messages).map((m) => (
          <li key={str(m.id)}>
            <strong>{str(m.author)}</strong> · {date(m.createdAt)}
            <p className="preserve">{str(m.body)}</p>
          </li>
        ))}
      </ol>
      {view.operations.includes("ceo.request.update") && (
        <>
          {!data.assignedToMe && (
            <button
              disabled={action.blocked}
              onClick={() =>
                void action.send("ceo.request.update", target, {
                  action: data.assigned ? "takeover" : "claim",
                  revision: number(data.revision),
                })
              }
            >
              {data.assigned ? "Take over conversation" : "Claim conversation"}
            </button>
          )}
          {data.assignedToMe && (
            <>
              <NativeForm
                title="Reply to request"
                fields={[
                  {
                    name: "body",
                    label: "Reply",
                    type: "textarea",
                    required: true,
                  },
                ]}
                submit="Send reply"
                disabled={action.blocked}
                onSubmit={(f) =>
                  action.send("ceo.request.update", target, {
                    action: "reply",
                    requestId: crypto.randomUUID(),
                    revision: number(data.revision),
                    body: str(f.get("body")),
                  })
                }
              />
              <button
                disabled={action.blocked}
                onClick={() =>
                  void action.send("ceo.request.update", target, {
                    action: "status",
                    revision: number(data.revision),
                    status: data.status === "RESOLVED" ? "OPEN" : "RESOLVED",
                  })
                }
              >
                {data.status === "RESOLVED"
                  ? "Reopen request"
                  : "Resolve request"}
              </button>
            </>
          )}
        </>
      )}
    </>
  );
}
export function ClientRequestsSection({ view, choose }: SectionProps) {
  const data = row(view.data);
  return (
    <DataTable
      items={rows(data.rows)}
      columns={[
        {
          label: "Request",
          cell: (r) => (
            <>
              <strong>{str(r.title)}</strong>
              <p>{str(r.detail)}</p>
            </>
          ),
        },
        { label: "Type", cell: (r) => str(r.kind) },
        { label: "Status", cell: (r) => str(r.status) },
        { label: "Due", cell: (r) => date(r.dueAt) },
        {
          label: "Items and responses",
          cell: (r) => (
            <ul>
              {rows(r.items).map((i) => (
                <li key={str(i.id)}>
                  {str(i.label)} · {str(i.status)}
                  {i.response && <p>{str(i.response)}</p>}
                </li>
              ))}
            </ul>
          ),
        },
        {
          label: "Client",
          cell: (r) => (
            <button onClick={() => choose(str(r.clientMembershipId))}>
              Open client
            </button>
          ),
        },
      ]}
    />
  );
}
function MessageThread({
  businessId,
  threadId,
}: {
  businessId: string;
  threadId: string;
}) {
  const [before, setBefore] = useState(""),
    [reply, setReply] = useState("");
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=ceo-messages&threadId=${encodeURIComponent(threadId)}${before ? `&before=${encodeURIComponent(before)}` : ""}${reply ? `&replyToId=${encodeURIComponent(reply)}` : ""}`,
  );
  const action = useCeoAction(businessId, state.data, state.refresh),
    data = row(state.data?.data),
    items = rows(data.messages);
  return (
    <section>
      <div className="row">
        {reply && (
          <button
            onClick={() => {
              setReply("");
              setBefore("");
            }}
          >
            Back to conversation
          </button>
        )}
        <button
          onClick={() => {
            setBefore("");
            state.refresh();
          }}
        >
          Latest messages
        </button>
        {data.hasMore && (
          <button onClick={() => setBefore(str(data.olderCursor))}>
            Older messages
          </button>
        )}
      </div>
      {state.loading && <p role="status">Loading messages…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {action.error && <p role="alert">{action.error}</p>}
      {action.notice && <p role="status">{action.notice}</p>}
      {action.receipt && action.receipt.status !== "Confirmed" && (
        <button disabled={action.busy} onClick={() => void action.reconcile()}>
          Check message outcome
        </button>
      )}
      {data.pinned && (
        <aside className="info">
          <strong>Pinned message</strong>
          <p className="preserve">{str(row(data.pinned).body)}</p>
        </aside>
      )}
      <ol>
        {items.map((m) => (
          <li className="panel padded" key={str(m.id)}>
            <strong>{str(m.sender)}</strong> · {date(m.createdAt)}
            <p className="preserve">{str(m.body)}</p>
            <div className="row">
              {!reply && (
                <button
                  onClick={() => {
                    setReply(str(m.id));
                    setBefore("");
                  }}
                >
                  Replies ({number(m.replyCount)})
                </button>
              )}
              {state.data?.operations.includes("ceo.message.pin") && (
                <button
                  disabled={action.blocked}
                  onClick={() =>
                    void action.send("ceo.message.pin", threadId, {
                      messageId: str(m.id),
                      pinned: !m.pinned,
                    })
                  }
                >
                  {m.pinned ? "Unpin message" : "Pin message"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {state.data?.operations.includes("ceo.message.send") && (
        <NativeForm
          title={reply ? "Reply in thread" : "Send ATD message"}
          fields={[
            {
              name: "body",
              label: "Message",
              type: "textarea",
              required: true,
            },
          ]}
          submit="Send message"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.message.send", threadId, {
              body: str(f.get("body")),
              ...(reply ? { replyToId: reply } : {}),
            })
          }
        />
      )}
      {state.data?.operations.includes("ceo.message.read") &&
        data.readThroughId && (
          <button
            disabled={action.blocked}
            onClick={() =>
              void action.send("ceo.message.read", threadId, {
                throughMessageId: str(data.readThroughId),
              })
            }
          >
            Mark conversation read
          </button>
        )}
    </section>
  );
}
function GroupMembers({ businessId }: { businessId: string }) {
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    "ceo-workspace?resource=ceo-group-members",
  );
  return (
    <details>
      <summary>Group members</summary>
      {state.error && <p role="alert">{state.error}</p>}
      {state.loading && <p role="status">Loading members…</p>}
      <DataTable
        items={rows(row(state.data?.data).rows)}
        columns={[
          { label: "Name", cell: (r) => str(r.name) || str(row(r.user).name) },
          { label: "Role", cell: (r) => str(r.role) },
        ]}
      />
    </details>
  );
}
export function MessagesSection(props: SectionProps & { businessId: string }) {
  const { view, action, businessId } = props,
    group = row(row(view.data).group);
  return group.id ? (
    <>
      <h3>{str(group.name) || "Tax Doctors group"}</h3>
      <GroupMembers businessId={businessId} />
      <MessageThread
        key={`${businessId}:${str(group.id)}`}
        businessId={businessId}
        threadId={str(group.id)}
      />
    </>
  ) : (
    <>
      <p>The Tax Doctors group has not been initialized.</p>
      {view.operations.includes("ceo.message.initialize") && (
        <button
          disabled={action.blocked}
          onClick={() =>
            void action.send(
              "ceo.message.initialize",
              view.identity.tenantId,
              {},
            )
          }
        >
          Create Tax Doctors group
        </button>
      )}
    </>
  );
}
export function ConnectSection(
  props: SectionProps & { onFinance?: () => void },
) {
  const { view, action, onFinance } = props,
    data = row(view.data),
    partners = rows(data.partners),
    referrals = rows(data.referrals),
    [partner, setPartner] = useState(""),
    [referral, setReferral] = useState("");
  const selected = referrals.find((r) => r.id === referral);
  const qualifyFields: Field[] = [
    {
      name: "kind",
      label: "Qualifying event",
      type: "select",
      required: true,
      options: [
        { value: "VERIFIED_LEAD", label: "Verified lead" },
        { value: "FUNDED_RETURN", label: "Funded return" },
      ],
    },
    {
      name: "returnProfileId",
      label: "Related return",
      type: "select",
      options: rows(selected?.returns).map((r) => ({
        value: str(r.id),
        label: `${str(r.taxYear)} · ${str(r.status)}`,
      })),
    },
    { name: "eventReference", label: "Event reference", required: true },
    { name: "evidence", label: "Evidence", type: "textarea", required: true },
    {
      name: "supplementConfirmed",
      label: "Supplement confirmed",
      type: "checkbox",
    },
  ];
  return (
    <>
      {view.operations.includes("ceo.connect.invite") && (
        <NativeForm
          title="Invite a Connect partner"
          fields={[
            { name: "name", label: "Partner name", required: true },
            { name: "email", label: "Email", type: "email", required: true },
          ]}
          submit="Send Connect invitation"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.connect.invite", view.identity.tenantId, values(f))
          }
        />
      )}
      <h3>Partners</h3>
      <DataTable
        items={partners}
        columns={[
          {
            label: "Partner",
            cell: (r) => (
              <button onClick={() => setPartner(str(r.id))}>
                {str(r.name)}
              </button>
            ),
          },
          { label: "Email", cell: (r) => str(r.email) },
          { label: "Relationship", cell: (r) => str(r.relationship) },
          { label: "Tax Doctor", cell: (r) => str(r.doctorName) || "Company" },
          {
            label: "Agreements",
            cell: (r) => (
              <ul>
                {rows(r.agreements).map((a) => (
                  <li key={str(a.id)}>
                    {currency(number(a.verifiedLeadCents))} verified lead ·{" "}
                    {currency(number(a.fundedReturnCents))} funded return ·{" "}
                    {currency(number(a.supplementCents))} supplement
                    <p>{str(a.terms)}</p>
                    <p>{str(a.evidence)}</p>
                  </li>
                ))}
              </ul>
            ),
          },
        ]}
      />
      {partner && view.operations.includes("ceo.connect.supplement") && (
        <NativeForm
          key={partner}
          title="Record supplement agreement"
          fields={[
            {
              name: "amount",
              label: "Supplement amount (USD)",
              type: "number",
              min: 0,
              max: 1000000,
              step: "0.01",
              required: true,
            },
            {
              name: "payerMembershipId",
              label: "Payer",
              type: "select",
              required: true,
              options: rows(data.doctors).map((d) => ({
                value: str(d.id),
                label: str(d.name),
              })),
            },
            { name: "approverName", label: "Approver name", required: true },
            {
              name: "terms",
              label: "Agreement terms",
              type: "textarea",
              required: true,
            },
            {
              name: "evidence",
              label: "Approval evidence",
              type: "textarea",
              required: true,
            },
          ]}
          submit="Record agreement"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.connect.supplement", partner, {
              partnerId: partner,
              amountCents: Math.round(Number(f.get("amount")) * 100),
              payerMembershipId: str(f.get("payerMembershipId")),
              approverName: str(f.get("approverName")),
              terms: str(f.get("terms")),
              evidence: str(f.get("evidence")),
            })
          }
        />
      )}
      <h3>Referrals</h3>
      <DataTable
        items={referrals}
        columns={[
          {
            label: "Client",
            cell: (r) => (
              <button onClick={() => setReferral(str(r.id))}>
                {str(r.clientName)}
              </button>
            ),
          },
          { label: "Partner", cell: (r) => str(r.partnerName) },
          { label: "Progress", cell: (r) => str(r.progress) },
          {
            label: "Compensation",
            cell: (r) => (
              <ul>
                {rows(r.entries).map((e) => (
                  <li key={str(e.id)}>
                    {str(e.component)} · {currency(number(e.amountCents))} ·{" "}
                    {e.payment
                      ? `Recorded paid ${date(row(e.payment).paidAt)}`
                      : "Not recorded paid"}
                  </li>
                ))}
              </ul>
            ),
          },
        ]}
      />
      {selected && view.operations.includes("ceo.connect.qualify") && (
        <NativeForm
          key={referral}
          title={`Record qualifying event for ${str(selected.clientName)}`}
          fields={qualifyFields}
          submit="Record qualification"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.connect.qualify", referral, {
              referralId: referral,
              kind: str(f.get("kind")),
              ...(f.get("returnProfileId")
                ? { returnProfileId: str(f.get("returnProfileId")) }
                : {}),
              eventReference: str(f.get("eventReference")),
              evidence: str(f.get("evidence")),
              supplementConfirmed: f.has("supplementConfirmed"),
            })
          }
        />
      )}
      {onFinance && (
        <button onClick={onFinance}>Open Tax Finance confirmations</button>
      )}
      <h3>Connect invitations</h3>
      <DataTable
        items={rows(data.invitations)}
        columns={[
          { label: "Name", cell: (r) => str(r.name) },
          { label: "Email", cell: (r) => str(r.email) },
          { label: "Status", cell: (r) => str(r.status) },
          { label: "Expires", cell: (r) => date(r.expiresAt) },
          {
            label: "Actions",
            cell: (r) =>
              r.canResend && view.operations.includes("ceo.connect.resend") ? (
                <button
                  disabled={action.blocked}
                  onClick={() =>
                    void action.send("ceo.connect.resend", str(r.id), {})
                  }
                >
                  Resend Connect invitation
                </button>
              ) : (
                ""
              ),
          },
        ]}
      />
    </>
  );
}
