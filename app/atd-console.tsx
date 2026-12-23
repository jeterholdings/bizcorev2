"use client";
import { formatDateTime } from "../lib/date-format";
import { useState, useEffect, useCallback, type FormEvent } from "react";
import type { AtdView, AtdPerson } from "@/lib/atd-types";
const when = (v: string | null | undefined) =>
  v ? formatDateTime(new Date(v)) : "Not yet checked";
export function AtdConsole({
  businessId,
  mode = "dashboard",
}: {
  businessId: string;
  mode?: "dashboard" | "settings";
}) {
  const [view, setView] = useState<AtdView | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [tab, setTab] = useState("Clients"),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(0),
    [pageSize, setPageSize] = useState(25),
    [token, setToken] = useState(""),
    [tenant, setTenant] = useState(""),
    [remoteBusiness, setRemoteBusiness] = useState("");
  const call = useCallback(
    async (path: string, body?: unknown) => {
      const response = await fetch(`/api/atd/${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "X-BizCore-Business": businessId,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        cache: "no-store",
      });
      const json = await response.json();
      if (!response.ok)
        throw new Error(json.error ?? "ATD connection could not be checked");
      return json as AtdView;
    },
    [businessId],
  );
  const load = useCallback(async () => {
    const result = await call("status");
    setView(result);
    return result;
  }, [call]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setView(null);
    setPage(0);
    setTab("Clients");
    setSearch("");
    setStatus("");
    setError("");
    call("status")
      .then((result) => {
        if (active) {
          setView(result);
          setTenant(
            result.connection?.tenantId ??
              result.configuration.expectedTenantId,
          );
          setRemoteBusiness(
            result.connection?.remoteBusinessId ??
              result.configuration.expectedRemoteBusinessId,
          );
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [call]);
  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setView(await call("refresh", {}));
    } catch (e) {
      setError((e as Error).message);
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }, [call, load]);
  useEffect(() => {
    if (
      mode !== "dashboard" ||
      !view?.connection ||
      view.connection.state === "Access denied" ||
      view.connection.state === "Configuration changed"
    )
      return;
    const tick = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    return () => clearInterval(tick);
  }, [mode, view?.connection?.state, refresh]);
  async function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setView(
        await call("connect", {
          token,
          tenantId: tenant,
          remoteBusinessId: remoteBusiness,
        }),
      );
      setToken("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const connection = view?.connection,
    data = view?.data,
    stale =
      !!connection?.lastSyncedAt &&
      Date.now() - new Date(connection.lastSyncedAt).getTime() > 5 * 60000;
  const people: AtdPerson[] = !data
    ? []
    : tab === "Clients"
      ? data.clients
      : tab === "Onboarding"
        ? data.onboarding
        : data.applications;
  const filtered = people.filter(
    (p) =>
      `${p.name} ${p.status}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()) &&
      (!status || p.status === status),
  );
  const returns = (data?.returnActivity ?? [])
    .flatMap((c) =>
      c.returns.map((r) => ({
        ...r,
        clientName: c.name,
        clientStatus: c.status,
      })),
    )
    .filter((r) =>
      `${r.clientName} ${r.clientStatus} ${r.taxYear} ${r.status}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    );
  const total = tab === "Return activity" ? returns.length : filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const start = currentPage * pageSize;
  const pagedPeople = filtered.slice(start, start + pageSize);
  const pagedReturns = returns.slice(start, start + pageSize);
  useEffect(() => {
    setPage((p) => Math.min(p, pageCount - 1));
  }, [pageCount]);
  return (
    <section
      className={`atd-console ${mode === "settings" ? "atd-settings" : ""}`}
      aria-label="ATD operations connection"
    >
      <section className="panel padded">
        <div className="row between">
          <div>
            <span className="eyebrow">AMERICA’S TAX DOCTOR</span>
            <h2>
              {mode === "settings"
                ? "ATD integration"
                : "ATD operations overview"}
            </h2>
            <p>
              {view?.businessName ?? "Selected business workspace"} · CEO access
            </p>
          </div>
          <span
            className={`badge ${connection?.state === "Connected" ? "connected" : "pending"}`}
          >
            {connection?.state ??
              (loading ? "Checking connection" : "Not connected")}
          </span>
        </div>
        <p>
          View operational activity from ATD’s existing bridge. Tax documents,
          SSNs, bank details, and staff credentials stay in ATD.
        </p>
        <div className="row atd-links">
          <a
            href="https://www.americastaxdr.com/settings/bizcore"
            target="_blank"
            rel="noreferrer"
          >
            Open ATD integration settings ↗
          </a>
          <a
            href="https://www.americastaxdr.com/"
            target="_blank"
            rel="noreferrer"
          >
            Open ATD ↗
          </a>
          {connection && (
            <button disabled={busy} onClick={() => void refresh()}>
              {busy ? "Checking ATD…" : "Refresh from ATD"}
            </button>
          )}
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {connection?.lastError && connection.lastError !== error && (
          <div className="error" role="status">
            {connection.lastError}
          </div>
        )}
        {connection && (
          <div className="atd-checked">
            <span>Source checked: {when(connection.lastCheckedAt)}</span>
            <span>
              Last successful snapshot: {when(connection.lastSyncedAt)}
            </span>
          </div>
        )}
        {stale && data && (
          <div className="info">
            Showing the last successful ATD snapshot. It is more than five
            minutes old; use Refresh from ATD to check for updates.
          </div>
        )}
        {loading && (
          <p role="status">Checking this business’s ATD connection…</p>
        )}
        {!loading && !connection && mode === "dashboard" && (
          <div className="empty">
            <h3>Connect the existing ATD workspace</h3>
            <p>
              Use Settings → ATD integration to verify a scoped connection
              token. Counts stay unavailable until ATD confirms the connection.
            </p>
          </div>
        )}
        {mode === "settings" && view && (
          <>
            <details open={!connection} className="atd-setup">
              <summary>
                {connection
                  ? "Replace or reconnect the ATD grant"
                  : "Connect ATD to this business"}
              </summary>
              <p>
                Sign in to ATD as <b>admin@americastaxdr.com</b> and use its CEO
                integration page. Paste the scoped grant token here, never in
                chat. This connects operational visibility to{" "}
                <b>{view.businessName}</b>.
              </p>
              <div className="info">
                BizCore workspace ID: <code>{view.businessId}</code>
                <br />
                The previous ATD grant uses its own business UUID. Enter that
                UUID below; it is mapped explicitly to this BizCore workspace.
                Do not change existing business IDs.
              </div>
              {!view.configuration.allowed && (
                <div className="error">
                  This workspace does not match the server’s configured ATD
                  scope.
                </div>
              )}
              <form onSubmit={connect}>
                <label className="field">
                  <span>ATD tenant ID</span>
                  <input
                    required
                    maxLength={160}
                    value={tenant}
                    onChange={(e) => setTenant(e.target.value)}
                    autoComplete="off"
                  />
                </label>
                <label className="field">
                  <span>ATD grant business UUID</span>
                  <input
                    required
                    value={remoteBusiness}
                    onChange={(e) => setRemoteBusiness(e.target.value)}
                    pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
                    autoComplete="off"
                  />
                </label>
                <label className="field">
                  <span>Scoped ATD connection token</span>
                  <input
                    type="password"
                    required
                    minLength={43}
                    maxLength={43}
                    pattern="[A-Za-z0-9_-]{43}"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <button
                  className="primary"
                  disabled={busy || !view.configuration.allowed}
                >
                  {busy ? "Verifying with ATD…" : "Verify and connect ATD"}
                </button>
              </form>
            </details>
            {connection && (
              <div className="atd-source">
                <h3>Verified source mapping</h3>
                <dl>
                  <dt>ATD tenant</dt>
                  <dd>{connection.tenantId}</dd>
                  <dt>ATD grant business</dt>
                  <dd>{connection.remoteBusinessId}</dd>
                  <dt>Source</dt>
                  <dd>{connection.origin}</dd>
                </dl>
                <p>
                  The scoped token is encrypted on the server and is never
                  returned to the browser. Disconnecting removes this local
                  connection and its cached details. Revoke the original grant
                  in ATD if it should no longer be usable elsewhere.
                </p>
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      setView(await call("disconnect", {}));
                      setToken("");
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Disconnect ATD from this business
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {mode === "dashboard" && data && (
        <>
          <div className="stats atd-stats">
            {[
              [
                "ATD clients",
                data.totals.clients,
                "ATD’s client-dashboard count",
              ],
              [
                "Registered client accounts",
                data.clientMetrics.registeredClients,
                "Client registrations in ATD",
              ],
              [
                "Returns in progress",
                data.clientMetrics.inProgress,
                "Active return profiles",
              ],
              [
                "Tax Doctor onboarding",
                data.totals.onboarding,
                `${data.totals.onboardingComplete} completed`,
              ],
              [
                "Recruitment applications",
                data.totals.applications,
                "Applications received in ATD",
              ],
            ].map(([label, value, detail]) => (
              <div className="stat" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <small>{detail}</small>
              </div>
            ))}
          </div>
          <section className="panel">
            <div className="tabs atd-tabs">
              {["Clients", "Onboarding", "Applications", "Return activity"].map(
                (t) => (
                  <button
                    className={tab === t ? "active" : ""}
                    key={t}
                    onClick={() => {
                      setTab(t);
                      setSearch("");
                      setStatus("");
                      setPage(0);
                    }}
                  >
                    {t}
                  </button>
                ),
              )}
            </div>
            <div className="toolbar">
              <div className="search">
                <input
                  aria-label="Search ATD activity"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Search names or statuses…"
                />
              </div>
              {tab !== "Return activity" && (
                <select
                  aria-label="ATD status filter"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">All statuses</option>
                  {Array.from(new Set(people.map((p) => p.status))).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>
            {tab !== "Return activity" ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Status</th>
                      {tab !== "Clients" && <th>Completion details</th>}
                      <th>Registered / started</th>
                      <th>Last updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPeople.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <b>{p.name}</b>
                          <small>{p.id}</small>
                        </td>
                        <td>
                          <span className="badge">{p.status}</span>
                        </td>
                        {tab !== "Clients" && (
                          <td>
                            <div className="atd-steps">
                              {p.steps?.map((s) => (
                                <span
                                  key={s.label}
                                  className={s.complete ? "complete" : ""}
                                >
                                  {s.complete ? "✓" : "○"} {s.label}
                                </span>
                              ))}
                            </div>
                          </td>
                        )}
                        <td>{when(p.createdAt)}</td>
                        <td>{when(p.updatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filtered.length && (
                  <div className="empty">
                    <h3>No matching ATD records</h3>
                    <p>
                      This reflects the verified snapshot and your current
                      filters.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Tax year</th>
                      <th>Return status</th>
                      <th>Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedReturns.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.clientName}</b>
                          <small>{r.clientStatus}</small>
                        </td>
                        <td>{r.taxYear}</td>
                        <td>{r.status}</td>
                        <td>{when(r.updatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!returns.length && (
                  <p className="empty">
                    No matching ATD return profiles. Adjust your search or
                    refresh the snapshot.
                  </p>
                )}
              </div>
            )}
            <nav className="atd-pagination" aria-label={`${tab} pagination`}>
              <p role="status" aria-live="polite">
                {total ? start + 1 : 0}–{Math.min(start + pageSize, total)} of{" "}
                {total} {tab === "Return activity" ? "returns" : "records"} in
                this snapshot
              </p>
              <label className="atd-page-size">
                Rows per page
                <select
                  aria-label="ATD rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(0);
                  }}
                >
                  {[10, 25, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <div className="row">
                <button
                  disabled={currentPage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </button>
                <span>
                  Page {currentPage + 1} of {pageCount}
                </span>
                <button
                  disabled={currentPage + 1 >= pageCount}
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                >
                  Next
                </button>
              </div>
            </nav>
            <p className="atd-limits">
              ATD supplies aggregate totals independently of these detail lists.
              Details include up to 1,000 recent records per category, so
              displayed rows may be fewer than the totals. Open ATD for the full
              source records. Refreshes run every minute while this view is
              open.
            </p>
          </section>
        </>
      )}
      {!loading && mode === "dashboard" && connection && !data && (
        <section className="panel">
          <div className="empty">
            <h3>ATD details are unavailable</h3>
            <p>
              This operational summary uses the separate legacy connection. A
              connected CEO dashboard does not authorize these details. Check
              Connection access in the CEO workspace and verify the intended
              operational grant in Integration Controls. No sample records are
              shown.
            </p>
          </div>
        </section>
      )}
    </section>
  );
}
