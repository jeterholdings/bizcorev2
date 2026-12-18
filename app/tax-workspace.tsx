"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { Workspace } from "@/lib/types";
import type { TaxView, TaxRow } from "@/lib/operations-types";
import { canonicalTaxStatuses } from "@/lib/operations-policy";
import { ReturnOperations } from "./return-operations";
import { SidePanel } from "./side-panel";
import {
  useOperations,
  OperationsFrame,
  Empty,
  Badge,
  formatDate,
} from "./operations-shared";
export function TaxWorkspace({
  data,
  onSetup,
  portal = false,
}: {
  data: Pick<
    Workspace,
    "activeBusinessId" | "businesses" | "contacts" | "isBusinessOwner"
  >;
  onSetup: () => void;
  portal?: boolean;
}) {
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(0),
    [cursors, setCursors] = useState<string[]>([""]),
    [selected, setSelected] = useState<TaxRow | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search);
      setPage(0);
      setCursors([""]);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const state = useOperations<TaxView>(
    data.activeBusinessId,
    "tax",
    new URLSearchParams({
      q: query,
      status,
      page: String(page),
      after: cursors[page] ?? "",
    }).toString(),
  );
  async function link(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    const form = new FormData(e.currentTarget);
    await state.call("link-contact", {
      intakeId: selected.intakeId,
      returnId: selected.externalId,
      contactId: form.get("contactId"),
    });
  }
  return (
    <OperationsFrame
      title="Tax client workspace"
      description="Client relationships and return-year activity, with clear source status and controlled access."
      {...state}
      retry={() => void state.reload()}
      actions={
        state.data &&
        !state.data.setup && (
          <button
            disabled={state.busy}
            onClick={() =>
              state.data?.source.limited
                ? void state.call("project-tax")
                : void state.reload()
            }
          >
            {state.busy
              ? "Updating…"
              : state.data?.source.limited
                ? "Load verified snapshot"
                : "Refresh live source"}
          </button>
        )
      }
    >
      {state.data?.setup && (
        <section className="panel padded" aria-labelledby="tax-setup-title">
          <span className="crm-eyebrow">SETUP REQUIRED</span>
          <h3 id="tax-setup-title">Set up your tax workspace</h3>
          <p>
            The tax workspace has not been enabled for{" "}
            {data.businesses.find((b) => b.id === data.activeBusinessId)
              ?.name ?? "this business"}
            .
          </p>
          {state.data.setup.canManage ? (
            <>
              <p>
                In Integration Controls, verify your ATD member connection, then
                enable “Enable the tax client workspace preview” under Rollout
                switches. Your existing records will be preserved.
              </p>
              <button className="primary" onClick={onSetup}>
                Open Integration Controls
              </button>
            </>
          ) : (
            <p>
              Ask the business owner to verify the ATD connection and enable the
              tax workspace. Once setup is complete, select Refresh to load the
              latest state.
            </p>
          )}
        </section>
      )}
      {state.data && !state.data.setup && (
        <>
          <div className="info">
            {state.data.source.limited
              ? "Summary preview · up to 1,000 recent clients."
              : "Live return feed · your mapped ATD member’s scope."}{" "}
            Missing records are not deletions. Source checked{" "}
            {formatDate(state.data.source.lastSyncedAt)} ·{" "}
            {state.data.source.state}.
          </div>
          <section className="panel">
            <div className="crm-filters">
              <input
                aria-label="Search tax clients"
                placeholder="Search client names"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Return status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                  setCursors([""]);
                }}
              >
                <option value="">
                  {state.data?.source.limited
                    ? "All return statuses"
                    : "All statuses on this page"}
                </option>
                {canonicalTaxStatuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <p className="crm-count" role="status">
              {state.data.total} return profiles{" "}
              {state.data.source.limited
                ? "in the imported preview"
                : "on this source page"}
            </p>
            {state.data.rows.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Tax year</th>
                      <th>Return status</th>
                      <th>Source updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <button
                            className="title-button"
                            onClick={() => setSelected(r)}
                          >
                            {r.clientName || "Unnamed client"}
                          </button>
                          {!portal && (
                            <small>
                              {data.contacts.find(
                                (c) =>
                                  c.id ===
                                  state.data?.links.find(
                                    (l) => l.externalId === r.intakeId,
                                  )?.localId,
                              )?.name ?? "Contact link needs review"}
                            </small>
                          )}
                        </td>
                        <td>{r.taxYear}</td>
                        <td>
                          <Badge>{r.status}</Badge>
                        </td>
                        <td>{formatDate(r.sourceUpdatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No matching return profiles">
                Refresh ATD in Settings, then load its verified snapshot. Adjust
                filters if you have already imported records.
              </Empty>
            )}
            <div className="toolbar">
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>Page {page + 1}</span>
              <button
                disabled={
                  state.data.source.limited
                    ? (page + 1) * 30 >= state.data.total
                    : !state.data.nextCursor
                }
                onClick={() => {
                  if (!state.data?.source.limited)
                    setCursors([
                      ...cursors.slice(0, page + 1),
                      state.data?.nextCursor ?? "",
                    ]);
                  setPage(page + 1);
                }}
              >
                Next
              </button>
            </div>
          </section>
        </>
      )}
      {selected && (
        <SidePanel
          title={`${selected.clientName} · ${selected.taxYear}`}
          close={() => setSelected(null)}
        >
          <div className="crm-detail">
            <span className="crm-eyebrow">RETURN WORKSPACE</span>
            <h3>Overview</h3>
            <dl className="crm-facts">
              <div>
                <dt>Return state</dt>
                <dd>{selected.status}</dd>
              </div>
              <div>
                <dt>Source updated</dt>
                <dd>{formatDate(selected.sourceUpdatedAt)}</dd>
              </div>
              <div>
                <dt>Last observed</dt>
                <dd>{formatDate(selected.observedAt)}</dd>
              </div>
            </dl>
            {!portal && <h3>Client identity</h3>}
            {!portal && (
              <p>
                Link an existing business contact after reviewing the source
                identity. Shared email addresses never trigger automatic merges.
              </p>
            )}
            {data.isBusinessOwner && (
              <form className="edit-form" onSubmit={link}>
                <label className="field">
                  <span>BizCore contact</span>
                  <select
                    name="contactId"
                    required
                    defaultValue={
                      state.data?.links.find(
                        (l) => l.externalId === selected.intakeId,
                      )?.localId ?? ""
                    }
                  >
                    <option value="" disabled>
                      Select a reviewed contact
                    </option>
                    {data.contacts
                      .filter((c) => !c.archived)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.email}
                        </option>
                      ))}
                  </select>
                </label>
                <button disabled={state.busy} className="primary">
                  Save identity link
                </button>
              </form>
            )}
            {!state.data?.source.limited ? (
              <ReturnOperations
                key={selected.externalId}
                businessId={data.activeBusinessId}
                returnId={selected.externalId}
              />
            ) : (
              <p>
                Detailed return actions require your own verified operational
                actor connection in Integration Controls.
              </p>
            )}
          </div>
        </SidePanel>
      )}
    </OperationsFrame>
  );
}
