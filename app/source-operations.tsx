"use client";
import { useState, type FormEvent } from "react";
import {
  useOperations,
  OperationsFrame,
  Badge,
  formatDate,
} from "./operations-shared";
type Member = {
  id: string;
  role: string;
  status: string;
  teamId: string | null;
  user: { name: string };
  team: { name: string; leadMembershipId: string } | null;
  taxDoctorOnboarding: { completedAt: string | null } | null;
};
type Delivery = {
  id: string;
  title: string;
  emailStatus: string;
  emailAttempts: number;
  emailHeldReason: string | null;
  emailedAt: string | null;
  readAt: string | null;
  createdAt: string;
  recipient?: string | null;
  providerId?: string | null;
  events?: { type: string; occurredAt: string }[];
};
export function SourceOperations({
  businessId,
  kind,
}: {
  businessId: string;
  kind: "members" | "deliveries";
}) {
  const [cursors, setCursors] = useState([""]),
    [page, setPage] = useState(0),
    [pipeline, setPipeline] = useState("notifications"),
    [outcome, setOutcome] = useState("");
  const state = useOperations<{
    rows: (Member & Delivery)[];
    nextCursor: string | null;
    paused?: boolean;
    companyPaused?: boolean;
    pipeline?: string;
    pipelines?: string[];
    statusSemantics?: string;
    tenantId?: string;
    operations?: string[];
  }>(
    businessId,
    `source-${kind}`,
    `after=${encodeURIComponent(cursors[page] ?? "")}&limit=30${kind === "deliveries" ? `&pipeline=${pipeline}` : ""}`,
  );
  async function command(operation: string, targetId: string, input: unknown) {
    const r = await state.call<{ status: string }>("remote-command", {
      operation,
      targetId,
      input,
      commandId: crypto.randomUUID(),
    });
    if (r) setOutcome(r.status);
  }
  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await command("team.invite", "new-invitation", {
      name: f.get("name"),
      email: f.get("email"),
      role: f.get("role"),
    });
  }
  return (
    <OperationsFrame
      title={
        kind === "members"
          ? "Live ATD staff roster"
          : "ATD company delivery activity"
      }
      description={
        kind === "members"
          ? "Source membership and onboarding, under your mapped member’s permissions."
          : "Source communication history and delivery evidence, under your mapped member’s permissions."
      }
      {...state}
      retry={() => {
        setOutcome("");
        void state.reload();
      }}
    >
      {state.data && (
        <>
          <fieldset
            disabled={state.busy || outcome === "Needs review"}
            className="return-operation-fields"
          >
            {kind === "members" ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Role / team</th>
                        <th>Access / onboarding</th>
                        <th>Manage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.data.rows.map((m) => (
                        <tr key={m.id}>
                          <td>
                            {m.user.name}
                            <small>{m.id}</small>
                          </td>
                          <td>
                            {m.role}
                            <small>{m.team?.name ?? "No team"}</small>
                          </td>
                          <td>
                            {m.status} ·{" "}
                            {m.taxDoctorOnboarding?.completedAt
                              ? "Complete"
                              : "Incomplete"}
                          </td>
                          <td>
                            {["TAX_DOCTOR", "TAX_AIDE"].includes(m.role) &&
                              state.data?.operations?.includes(
                                "team.access",
                              ) && (
                                <button
                                  onClick={() =>
                                    void command("team.access", m.id, {
                                      status:
                                        m.status === "ACTIVE"
                                          ? "SUSPENDED"
                                          : "ACTIVE",
                                    })
                                  }
                                >
                                  {m.status === "ACTIVE"
                                    ? "Suspend access"
                                    : "Restore access"}
                                </button>
                              )}
                            {m.role === "TAX_DOCTOR" &&
                              m.status === "ACTIVE" &&
                              state.data?.operations?.includes(
                                "team.assign",
                              ) && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const teamId = String(
                                      new FormData(e.currentTarget).get(
                                        "teamId",
                                      ) ?? "",
                                    );
                                    void command("team.assign", m.id, {
                                      teamId: teamId || null,
                                    });
                                  }}
                                >
                                  <label>
                                    Source team ID
                                    <input
                                      name="teamId"
                                      defaultValue={m.teamId ?? ""}
                                    />
                                  </label>
                                  <button>Save team</button>
                                </form>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details>
                  <summary>Invite a source professional</summary>
                  <form className="edit-form" onSubmit={invite}>
                    <label className="field">
                      <span>Name</span>
                      <input name="name" required minLength={2} />
                    </label>
                    <label className="field">
                      <span>Email</span>
                      <input type="email" name="email" required />
                    </label>
                    <label className="field">
                      <span>Portal role</span>
                      <select name="role">
                        <option value="TAX_DOCTOR">Tax Doctor</option>
                        <option value="TAX_AIDE">Tax Aide</option>
                      </select>
                    </label>
                    <p>
                      The source queues the invitation using its existing
                      policies. Queued is not delivered.
                    </p>
                    <button>Queue ATD invitation</button>
                  </form>
                </details>
              </>
            ) : (
              <>
                {state.data.pipelines && (
                  <label>
                    Delivery pipeline
                    <select
                      aria-label="ATD delivery pipeline"
                      value={pipeline}
                      onChange={(e) => {
                        setPipeline(e.target.value);
                        setPage(0);
                        setCursors([""]);
                        setOutcome("");
                      }}
                    >
                      {state.data.pipelines.map((p) => (
                        <option key={p} value={p}>
                          {(
                            {
                              notifications: "Notifications",
                              invitations: "Invitations",
                              marketing: "Marketing",
                              onboarding: "Professional onboarding",
                              provider: "Provider attempts & delivery events",
                            } as Record<string, string>
                          )[p] ?? p}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>{state.data.statusSemantics}</p>
                {state.data.operations?.includes("communication.pause") &&
                  state.data.tenantId && (
                    <button
                      onClick={() =>
                        void command(
                          "communication.pause",
                          state.data!.tenantId!,
                          { paused: !state.data!.companyPaused },
                        )
                      }
                    >
                      {state.data.companyPaused
                        ? "Resume company email claims"
                        : "Pause company email claims"}
                    </button>
                  )}
                <p>
                  New notification email claims are{" "}
                  {state.data.paused ? "paused" : "enabled"}. In-flight messages
                  cannot be recalled.
                </p>
                {state.data.tenantId &&
                  state.data.operations?.includes("notification.pause") && (
                    <button
                      onClick={() =>
                        void command(
                          "notification.pause",
                          state.data!.tenantId!,
                          { paused: !state.data!.paused },
                        )
                      }
                    >
                      {state.data.paused
                        ? "Resume notification emails"
                        : "Pause notification emails"}
                    </button>
                  )}
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Message / source</th>
                        <th>Email state</th>
                        <th>Acceptance / read</th>
                        <th>Source controls</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.data.rows.map((m) => (
                        <tr key={m.id}>
                          <td>
                            {m.title}
                            {m.recipient && <small>{m.recipient}</small>}
                            <small>{formatDate(m.createdAt)}</small>
                          </td>
                          <td>
                            <Badge>{m.emailStatus}</Badge>
                            {m.providerId && (
                              <small>Provider: {m.providerId}</small>
                            )}
                            {m.events?.map((event, index) => (
                              <small key={`${event.type}-${index}`}>
                                {(
                                  {
                                    "email.delivered":
                                      "Delivered to recipient mail server",
                                    "email.bounced": "Bounced",
                                    "email.complained": "Spam complaint",
                                    "email.failed": "Provider failure",
                                    "email.delivery_delayed":
                                      "Delivery delayed",
                                    "sms.delivered": "Text delivered",
                                  } as Record<string, string>
                                )[event.type] ?? event.type}{" "}
                                · {formatDate(event.occurredAt)}
                              </small>
                            ))}
                            <small>
                              {m.emailHeldReason} · attempts {m.emailAttempts}
                            </small>
                          </td>
                          <td>
                            {formatDate(m.emailedAt)}
                            <small>In-app read: {formatDate(m.readAt)}</small>
                          </td>
                          <td>
                            {(state.data?.pipeline === undefined ||
                              state.data?.pipeline === "notifications") &&
                              state.data?.operations?.includes(
                                "notification.cancel",
                              ) &&
                              m.emailStatus === "PENDING" &&
                              m.emailAttempts === 0 && (
                                <button
                                  onClick={() =>
                                    void command(
                                      "notification.cancel",
                                      m.id,
                                      {},
                                    )
                                  }
                                >
                                  Cancel pending email
                                </button>
                              )}
                            {(state.data?.pipeline === undefined ||
                              state.data?.pipeline === "notifications") &&
                              state.data?.operations?.includes(
                                "notification.retry",
                              ) &&
                              m.emailStatus === "FAILED" && (
                                <button
                                  onClick={() =>
                                    void command("notification.retry", m.id, {})
                                  }
                                >
                                  Request source retry
                                </button>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </fieldset>
          <div className="toolbar">
            <button disabled={!page} onClick={() => setPage(page - 1)}>
              Previous source page
            </button>
            <span>Page {page + 1}</span>
            <button
              disabled={!state.data.nextCursor}
              onClick={() => {
                setCursors([
                  ...cursors.slice(0, page + 1),
                  state.data!.nextCursor!,
                ]);
                setPage(page + 1);
              }}
            >
              Next source page
            </button>
          </div>
        </>
      )}
    </OperationsFrame>
  );
}
