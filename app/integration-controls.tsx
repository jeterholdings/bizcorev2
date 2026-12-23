"use client";
import { useState, type FormEvent } from "react";
import type { Workspace } from "@/lib/types";
import type { AccessView } from "@/lib/operations-types";
import { capabilities, commandContracts } from "@/lib/operations-policy";
import { useOperations, OperationsFrame, Badge } from "./operations-shared";
export function IntegrationControls({ data }: { data: Workspace }) {
  const state = useOperations<AccessView>(data.activeBusinessId, "access"),
    [member, setMember] = useState("");
  async function settings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await state.call("settings", {
      version: state.data?.settings.version,
      taxPreview: f.has("taxPreview"),
      financeSync: f.has("financeSync"),
    });
  }
  async function grant(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await state.call("grant", {
      userId: member,
      version:
        state.data?.grants.find((g) => g.userId === member)?.version ?? 0,
      capabilities: new FormData(e.currentTarget).getAll("capabilities"),
    });
  }
  return (
    <OperationsFrame
      title="Integration controls"
      description="Roll out capabilities by business and role. External credentials stay in the verified ATD connection."
      {...state}
      retry={() => void state.reload()}
    >
      {state.data && (
        <>
          <section className="panel padded">
            <h3>CEO dashboard connection</h3>
            <p>
              Connect your Executive account ({data.user.email}) to your own ATD
              CEO membership. Create a mapped CEO grant in ATD with
              tax.ceo.read. This preserves the existing legacy summary and
              finance protocol.
            </p>
            <form
              className="edit-form"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const result = await state.call(
                  "connect-ceo",
                  Object.fromEntries(new FormData(form)),
                );
                if (result) form.reset();
              }}
            >
              <label className="field">
                ATD tenant ID
                <input name="tenantId" required autoComplete="off" />
              </label>
              <label className="field">
                ATD grant business UUID
                <input name="remoteBusinessId" required autoComplete="off" />
              </label>
              <label className="field">
                Your CEO-scoped ATD token
                <input
                  name="token"
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={43}
                  maxLength={43}
                />
              </label>
              <button disabled={state.busy}>Verify CEO connection</button>
            </form>
          </section>
          <section className="panel padded">
            <h3>Team portal accounts</h3>
            <p>
              Practitioners, tax leads, and aides sign in to BizCore and work at{" "}
              <a
                href={`/team?businessId=${encodeURIComponent(data.activeBusinessId)}`}
              >
                /team
              </a>
              . Each account must use its own verified ATD grant. Existing
              internal staff retain their management workspace.
            </p>
            <form
              className="edit-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const result = await state.call(
                  "portal-access",
                  Object.fromEntries(new FormData(form)),
                );
                if (result) form.reset();
              }}
            >
              <label className="field">
                Staff name
                <input name="name" required maxLength={100} />
              </label>
              <label className="field">
                Staff email
                <input name="email" type="email" required />
              </label>
              <label className="field">
                Initial password (new accounts only)
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete="new-password"
                />
              </label>
              <label className="field">
                ATD tenant ID
                <input name="tenantId" required autoComplete="off" />
              </label>
              <label className="field">
                ATD grant business UUID
                <input name="remoteBusinessId" required autoComplete="off" />
              </label>
              <label className="field">
                Member-scoped ATD token
                <input
                  name="token"
                  type="password"
                  required
                  autoComplete="off"
                />
              </label>
              <button disabled={state.busy}>
                Verify and enable team portal
              </button>
            </form>
            {state.data.portalAccounts?.map((account) => (
              <p key={account.userId}>
                {account.user.name} · {account.user.email} ·{" "}
                {account.enabled ? "Enabled" : "Disabled"}{" "}
                <button
                  disabled={state.busy}
                  onClick={() =>
                    void state.call("portal-access", {
                      userId: account.userId,
                      disable: account.enabled,
                    })
                  }
                >
                  {account.enabled ? "Disable portal" : "Enable portal"}
                </button>
              </p>
            ))}
          </section>
          <section className="panel padded">
            <h3>ATD member connections</h3>
            <p>
              {state.data.connection
                ? `Existing ATD connection: ${state.data.connection.state} · protocol ${state.data.connection.protocolVersion}. `
                : "No ATD connection is configured for this business. "}
              {state.data.connection?.protocolVersion === 1
                ? "The legacy connection remains available. V2 actions require verified member grants. Switching to v2 makes finance use mapped-member authorization; configure the required owner and Finance members before switching. "
                : ""}
              Map each BizCore member to their own active ATD member and scoped
              token. Local capabilities and source permissions both apply.
              Tokens are encrypted and never shown again.
            </p>
            <form
              className="edit-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const result = await state.call(
                  "connect-actor",
                  Object.fromEntries(new FormData(form)),
                );
                if (result) form.reset();
              }}
            >
              <label className="field">
                <span>BizCore member</span>
                <select name="userId" required>
                  {data.users
                    .filter((u) => u.active)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="field">
                <span>ATD tenant ID</span>
                <input name="tenantId" required autoComplete="off" />
              </label>
              <label className="field">
                <span>ATD grant business UUID</span>
                <input name="remoteBusinessId" required autoComplete="off" />
              </label>
              <label className="field">
                <span>Member-scoped ATD token</span>
                <input
                  name="token"
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={43}
                  maxLength={43}
                />
              </label>
              <button disabled={state.busy}>Verify member connection</button>
            </form>
            {state.data.actorGrants?.map((g) => (
              <div key={g.userId}>
                <p>
                  {data.users.find((u) => u.id === g.userId)?.name ?? g.userId}{" "}
                  · source member {g.sourceMembershipId}
                </p>
                <small>{g.scopes.join(", ")}</small>
                <button
                  disabled={state.busy}
                  onClick={() =>
                    void state.call("revoke-actor", { userId: g.userId })
                  }
                >
                  Revoke member connection
                </button>
              </div>
            ))}
          </section>
          <section className="panel padded">
            <h3>Rollout switches</h3>
            <form
              className="edit-form"
              key={state.data.settings.version}
              onSubmit={settings}
            >
              <label className="crm-checkbox">
                <input
                  name="taxPreview"
                  type="checkbox"
                  defaultChecked={state.data.settings.taxPreview}
                />
                Enable the tax client workspace preview
              </label>
              <label className="crm-checkbox">
                <input
                  name="financeSync"
                  type="checkbox"
                  defaultChecked={state.data.settings.financeSync}
                />
                Enable finance imports and confirmation processing
              </label>
              <p>
                Disabling finance pauses dispatch. It preserves invoices,
                evidence, and command history. Configure the ATD grant in
                Settings before enabling connected work.
              </p>
              <button className="primary" disabled={state.busy}>
                Save rollout controls
              </button>
            </form>
          </section>
          <section className="panel padded">
            <h3>Business-specific access</h3>
            <p>
              Capabilities add access only within a member’s existing authorized
              center. Revoked business memberships cannot use these grants.
            </p>
            <label className="field">
              <span>Team member</span>
              <select
                value={member}
                onChange={(e) => setMember(e.target.value)}
              >
                <option value="">Select an active member</option>
                {data.users
                  .filter((u) => u.active && u.id !== data.user.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.center}
                    </option>
                  ))}
              </select>
            </label>
            {member && (
              <form
                className="edit-form"
                key={`${member}-${state.data.grants.find((g) => g.userId === member)?.capabilities.join(",")}`}
                onSubmit={grant}
              >
                {capabilities.map((c) => (
                  <label className="crm-checkbox" key={c}>
                    <input
                      type="checkbox"
                      name="capabilities"
                      value={c}
                      defaultChecked={state.data?.grants
                        .find((g) => g.userId === member)
                        ?.capabilities.includes(c)}
                    />
                    {c}
                  </label>
                ))}
                <button disabled={state.busy} className="primary">
                  Save member access
                </button>
              </form>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h3>Source capability registry</h3>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th>Required capability</th>
                    <th>Source contract support</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(commandContracts).map(([name, c]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{c.capability}</td>
                      <td>
                        <Badge>
                          {c.supported
                            ? "Requires verified member capability"
                            : "Source API required"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </OperationsFrame>
  );
}
