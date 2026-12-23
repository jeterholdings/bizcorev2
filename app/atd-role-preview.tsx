"use client";
import { useState } from "react";
import type { CeoWorkspaceView } from "@/lib/atd-workspace";
import { useCeoRead } from "./atd-ceo-read";
import { row, rows, str } from "./atd-workbench-shared";
import { ReadFields } from "./atd-profile-fields";
const views = [
  ["CEO", "CEO"],
  ["TAX_AIDE", "Tax Aide"],
  ["TAX_DOCTOR", "Tax Doctor"],
  ["CLIENT", "Client"],
] as const;
export function AtdRolePreview({ businessId }: { businessId: string }) {
  const [view, setView] = useState("CEO"),
    [client, setClient] = useState(""),
    [clientSearch, setClientSearch] = useState("");
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=ceo-role-preview&view=${view}${client ? `&id=${encodeURIComponent(client)}` : ""}`,
  );
  const clients = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=ceo-clients&q=${encodeURIComponent(clientSearch)}`,
  );
  const data = row(state.data?.data);
  return (
    <section className="panel padded" aria-label="Read-only role previews">
      <h2>Role previews</h2>
      <p>
        You remain signed in as the CEO. These read-only previews show records
        authorized by your CEO grant, without impersonating a staff member or
        client. Write actions are disabled.
      </p>
      <label className="field">
        Preview role
        <select
          value={view}
          onChange={(e) => {
            setView(e.target.value);
            setClient("");
          }}
        >
          {views.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {view === "CLIENT" && (
        <>
          <label className="field">
            Search clients
            <input
              value={clientSearch}
              maxLength={200}
              onChange={(event) => {
                setClientSearch(event.target.value);
                setClient("");
              }}
            />
          </label>
          <label className="field">
            Client to preview
            <select value={client} onChange={(e) => setClient(e.target.value)}>
              <option value="">Choose an authorized client</option>
              {rows(row(clients.data?.data).rows).map((c) => (
                <option key={str(c.id)} value={str(c.id)}>
                  {str(row(c.user).name)} · {str(row(c.user).email)}
                </option>
              ))}
            </select>
          </label>
          {clients.error && <p role="alert">{clients.error}</p>}
        </>
      )}
      {state.loading && <p role="status">Loading read-only preview…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {state.data && (
        <>
          <h3>{views.find(([value]) => value === view)?.[1]} workspace</h3>
          <ul>
            {Array.isArray(data.modules) &&
              data.modules.map((v) => <li key={str(v)}>{str(v)}</li>)}
          </ul>
          {data.clientSelectionRequired && (
            <p>
              Select a client to preview their profile and tax-year records.
            </p>
          )}
          {rows(data.sections).map((section) => (
            <section key={str(section.resource)}>
              <h4>
                {str(section.resource)
                  .replace(/^ceo-/, "")
                  .replaceAll("-", " ")}
              </h4>
              {section.authorized ? (
                <ReadFields value={section.data} label="Authorized records" />
              ) : (
                <p>This section requires its dedicated read scope.</p>
              )}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
