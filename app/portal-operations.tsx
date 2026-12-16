"use client";
import { SourceOperations } from "./source-operations";
import { useState, type FormEvent } from "react";
import type { Workspace } from "@/lib/types";
import type { TeamView, PortalMember } from "@/lib/operations-types";
import { SidePanel } from "./side-panel";
import {
  useOperations,
  OperationsFrame,
  Badge,
  Empty,
} from "./operations-shared";
export function PortalOperations({ data }: { data: Workspace }) {
  const state = useOperations<TeamView>(data.activeBusinessId, "team"),
    [editor, setEditor] = useState(false),
    [editing, setEditing] = useState<PortalMember | null>(null),
    [request, setRequest] = useState(false),
    [routing, setRouting] = useState<TeamView["inbox"][number] | null>(null),
    [routeCommand, setRouteCommand] = useState("");
  async function member(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (
      await state.call("portal-member", {
        ...Object.fromEntries(f),
        active: f.has("active"),
        version: editing?.version,
      })
    )
      setEditor(false);
  }
  async function makeRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (routing) {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      const result = await state.call<{ status: string; error?: string }>(
        "route-intake",
        {
          ...body,
          id: routing.id,
          version: routing.version,
          commandId: routeCommand,
        },
      );
      if (result) {
        setRequest(false);
        setRouting(null);
      }
      return;
    }
    if (
      await state.call(
        "portal-request",
        Object.fromEntries(new FormData(e.currentTarget)),
      )
    )
      setRequest(false);
  }
  return (
    <OperationsFrame
      title="Team portals and intake routing"
      description="Review onboarding, map external team identities, and prepare controlled routing handoffs."
      {...state}
      retry={() => void state.reload()}
      actions={
        <>
          <a
            href={`/team?businessId=${encodeURIComponent(data.activeBusinessId)}`}
          >
            Open working team portal
          </a>
          <button
            onClick={() => {
              setEditing(null);
              setEditor(true);
            }}
          >
            Map portal member
          </button>
          <button
            onClick={() => {
              setRouting(null);
              setRequest(true);
            }}
          >
            Prepare source request
          </button>
        </>
      }
    >
      <SourceOperations businessId={data.activeBusinessId} kind="members" />
      {state.data && (
        <>
          <div className="info">
            The live source roster above uses ATD permissions. Mappings below
            are local references; older prepared requests remain separate from
            acknowledged source operations.
          </div>
          <section className="panel">
            <div className="panel-heading">
              <h3>Portal identity mappings</h3>
            </div>
            {state.data.members.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Leader</th>
                      <th>Team</th>
                      <th>State</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.members.map((m) => (
                      <tr key={m.id}>
                        <td>
                          {m.name}
                          <small>{m.externalMemberId}</small>
                        </td>
                        <td>
                          {state.data?.members.find(
                            (p) => p.externalMemberId === m.leaderMemberId,
                          )?.name || "No leader mapped"}
                        </td>
                        <td>{m.teamId || "Not mapped"}</td>
                        <td>
                          <Badge>
                            {m.active ? "Active mapping" : "Inactive mapping"}
                          </Badge>
                        </td>
                        <td>
                          <button
                            onClick={() => {
                              setEditing(m);
                              setEditor(true);
                            }}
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
              <Empty title="No portal identities mapped">
                Use the verified source membership IDs. Mapping a contractor
                does not create a BizCore account.
              </Empty>
            )}
          </section>
          <section className="panel padded">
            <h3>Tax doctor onboarding · latest source snapshot</h3>
            {state.data.onboarding.map((m) => (
              <article className="communication-entry" key={m.id}>
                <b>{m.name}</b> <Badge>{m.status}</Badge>
                <p>
                  {m.steps
                    ?.map((s) => `${s.complete ? "✓" : "○"} ${s.label}`)
                    .join(" · ")}
                </p>
              </article>
            ))}
            {!state.data.onboarding.length && (
              <p>
                No onboarding summaries were included in the latest ATD
                snapshot.
              </p>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h3>Intake inbox</h3>
            </div>
            {state.data.inbox.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Submitted intake</th>
                      <th>Preferred professional</th>
                      <th>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.inbox.map((i) => (
                      <tr key={i.id}>
                        <td>{i.intakeId}</td>
                        <td>{i.preferredMemberId || "Not selected"}</td>
                        <td>
                          <Badge>{i.status}</Badge>
                          {state.data?.liveAssignments &&
                            ["Pending review", "Rejected"].includes(
                              i.status,
                            ) && (
                              <button
                                onClick={() => {
                                  setRouting(i);
                                  setRouteCommand(crypto.randomUUID());
                                  setRequest(true);
                                }}
                              >
                                Route submitted intake
                              </button>
                            )}
                          {i.localCommandId &&
                            ["Routing", "Needs review"].includes(i.status) && (
                              <button
                                disabled={state.busy}
                                onClick={() =>
                                  void state.call("reconcile-remote", {
                                    id: i.localCommandId,
                                  })
                                }
                              >
                                Check source receipt
                              </button>
                            )}
                          {i.sourceCommandId && (
                            <small>Source command: {i.sourceCommandId}</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No connected intake events">
                Configure the reference-only intake receiver and its authorized
                sender. Life profile data is not imported here.
              </Empty>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h3>Source handoff requests</h3>
            </div>
            {state.data.requests.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Request</th>
                      <th>Target / member</th>
                      <th>Leader routing</th>
                      <th>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.requests.map((r) => (
                      <tr key={r.id}>
                        <td>{r.type}</td>
                        <td>
                          {r.targetId}
                          <small>{r.memberId}</small>
                        </td>
                        <td>{r.leaderMemberId || "No leader"}</td>
                        <td>
                          <Badge>{r.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty">
                No routing, invitation, or access requests recorded.
              </p>
            )}
          </section>
        </>
      )}
      {editor && (
        <SidePanel
          title={editing ? "Edit portal identity" : "Map portal identity"}
          close={() => setEditor(false)}
        >
          <form className="edit-form" onSubmit={member}>
            {state.error && (
              <p className="error" role="alert">
                {state.error}
              </p>
            )}
            <label className="field">
              <span>Source membership ID</span>
              <input
                name="externalMemberId"
                required
                maxLength={100}
                defaultValue={editing?.externalMemberId}
                readOnly={!!editing}
              />
            </label>
            <label className="field">
              <span>Display name</span>
              <input
                name="name"
                required
                maxLength={200}
                defaultValue={editing?.name}
              />
            </label>
            <label className="field">
              <span>Source team ID (optional)</span>
              <input
                name="teamId"
                maxLength={100}
                defaultValue={editing?.teamId}
              />
            </label>
            <label className="field">
              <span>Mapped leader</span>
              <select
                name="leaderMemberId"
                defaultValue={editing?.leaderMemberId ?? ""}
              >
                <option value="">No leader</option>
                {state.data?.members
                  .filter(
                    (m) =>
                      m.active &&
                      m.externalMemberId !== editing?.externalMemberId,
                  )
                  .map((m) => (
                    <option key={m.id} value={m.externalMemberId}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="crm-checkbox">
              <input
                name="active"
                type="checkbox"
                defaultChecked={editing?.active ?? true}
              />
              Active local mapping
            </label>
            <p>
              This saves a local reference. It does not change source access,
              agreements, or onboarding.
            </p>
            <button className="primary" disabled={state.busy}>
              Save identity mapping
            </button>
          </form>
        </SidePanel>
      )}
      {request && (
        <SidePanel
          title={
            routing ? "Route submitted intake" : "Prepare a source handoff"
          }
          close={() => setRequest(false)}
        >
          <form className="edit-form" onSubmit={makeRequest}>
            {state.error && (
              <p className="error" role="alert">
                {state.error}
              </p>
            )}
            {!routing && (
              <label className="field">
                <span>Request type</span>
                <select name="type">
                  <option value="assignment">Return assignment</option>
                  <option value="invitation">Portal invitation</option>
                  <option value="access">Portal access</option>
                </select>
              </label>
            )}
            <label className="field">
              <span>
                {routing
                  ? "Source return ID for this intake"
                  : "Return ID or invitation target"}
              </span>
              <input
                name={routing ? "returnId" : "targetId"}
                required
                maxLength={160}
              />
            </label>
            <label className="field">
              <span>Mapped member</span>
              <select
                name="memberId"
                defaultValue={routing?.preferredMemberId ?? ""}
                required={!!routing}
              >
                <option value="">No existing member</option>
                {state.data?.members
                  .filter((m) => m.active)
                  .map((m) => (
                    <option key={m.id} value={m.externalMemberId}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
            <p>
              {routing
                ? "The current source return is checked against this submitted intake before assignment. Only a confirmed ATD receipt marks the inbox item Assigned. No client profile is duplicated."
                : "This saves a local handoff reference. Use the live roster controls above for source invitations and access, or route an inbox submission when your mapped source member supports assignment."}
            </p>
            <button className="primary" disabled={state.busy}>
              {routing ? "Assign in ATD" : "Save pending handoff"}
            </button>
          </form>
        </SidePanel>
      )}
    </OperationsFrame>
  );
}
