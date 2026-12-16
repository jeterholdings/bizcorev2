"use client";
import { SourceOperations } from "./source-operations";
import { useState } from "react";
import type { Workspace } from "@/lib/types";
import type { CommunicationView } from "@/lib/operations-types";
import {
  useOperations,
  OperationsFrame,
  Badge,
  Empty,
  formatDate,
} from "./operations-shared";
export function CompanyCommunications({ data }: { data: Workspace }) {
  const [page, setPage] = useState(0),
    [tab, setTab] = useState("Email"),
    [search, setSearch] = useState("");
  const state = useOperations<CommunicationView>(
    data.activeBusinessId,
    "communications",
    `page=${page}`,
  );
  const matches = (v: string) => v.toLowerCase().includes(search.toLowerCase());
  const deliveries =
    state.data?.deliveries.filter((r) =>
      matches(`${r.email} ${r.subject} ${r.status}`),
    ) ?? [];
  return (
    <OperationsFrame
      title="Company communication activity"
      description="See recorded company email, internal notifications, and completed communication across this business."
      {...state}
      retry={() => void state.reload()}
    >
      <div className="info">
        Accepted means the email provider accepted the request, not mailbox
        delivery. A read receipt applies only to an in-app notification. ATD
        communication history is loaded below when your mapped member and source
        release permit it. Invitation state, provider acceptance, and provider
        delivery events remain distinct.
      </div>
      <SourceOperations businessId={data.activeBusinessId} kind="deliveries" />
      {state.data && (
        <section className="panel">
          <div
            className="tabs"
            role="tablist"
            aria-label="Communication channel"
          >
            {["Email", "Notifications", "Communication log"].map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                className={tab === t ? "active" : ""}
                onClick={() => {
                  setTab(t);
                  setSearch("");
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="crm-filters">
            <input
              aria-label="Search communication activity"
              placeholder="Filter this page"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {tab === "Email" &&
            (deliveries.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Recipient / subject</th>
                      <th>Recorded state</th>
                      <th>Scheduled / accepted</th>
                      <th>Provider reference / issue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.map((r) => (
                      <tr key={r.id}>
                        <td>
                          {r.email}
                          <small>{r.subject}</small>
                        </td>
                        <td>
                          <Badge>{r.status}</Badge>
                        </td>
                        <td>
                          {formatDate(r.scheduledAt)}
                          <small>{formatDate(r.sentAt)}</small>
                        </td>
                        <td>
                          {r.error ||
                            r.providerId ||
                            "No provider acknowledgment"}
                          {data.isBusinessOwner && r.status === "Queued" && (
                            <button
                              disabled={state.busy}
                              onClick={() =>
                                void state.call("cancel-email", {
                                  campaignId: r.campaignId,
                                })
                              }
                            >
                              Cancel remaining queued campaign email
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No matching email activity">
                Campaign delivery records appear after messages are queued in
                Email Marketing.
              </Empty>
            ))}
          {tab === "Notifications" && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Notification</th>
                    <th>Recipient</th>
                    <th>Created</th>
                    <th>In-app read state</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.notifications
                    .filter((r) => matches(r.title))
                    .map((r) => (
                      <tr key={r.id}>
                        <td>{r.title}</td>
                        <td>
                          {data.users.find((u) => u.id === r.userId)?.name ??
                            "Former member"}
                        </td>
                        <td>{formatDate(r.createdAt)}</td>
                        <td>
                          {r.readAt ? `Read ${formatDate(r.readAt)}` : "Unread"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          {tab === "Communication log" && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Completed communication</th>
                    <th>Channel</th>
                    <th>Direction</th>
                    <th>Occurred</th>
                    <th>External reference</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data.logs
                    .filter((r) => matches(`${r.subject} ${r.channel}`))
                    .map((r) => (
                      <tr key={r.id}>
                        <td>{r.subject}</td>
                        <td>{r.channel}</td>
                        <td>{r.direction}</td>
                        <td>{formatDate(r.occurredAt)}</td>
                        <td>{r.providerReference}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="toolbar">
            <button disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>Page {page + 1} · up to 30 per channel</span>
            <button
              disabled={
                Math.max(
                  state.data.deliveries.length,
                  state.data.notifications.length,
                  state.data.logs.length,
                ) < 30
              }
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </section>
      )}
    </OperationsFrame>
  );
}
