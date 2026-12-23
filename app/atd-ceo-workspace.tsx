"use client";
import { useEffect, useRef, useState } from "react";
import { AtdCeoDashboard } from "./atd-ceo-dashboard";
import { ceoFinancialCards } from "@/lib/atd-ceo-contract";
import type {
  CeoReport,
  CeoReportKind,
  CeoAccess,
} from "@/lib/atd-ceo-reports";
import { currency } from "./operations-shared";

const titles: Record<CeoReportKind, string> = {
  "company-numbers": "Company Numbers",
  "financial-report": "Financial Reports",
  "doctor-stats": "Tax Doctor Statistics",
};
function useCeoRead<T>(businessId: string, path: string) {
  const [refresh, setRefresh] = useState(0);
  const key = `${businessId}:${path}:${refresh}`;
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ key: "", data: null, error: "", loading: true });
  const generation = useRef(0);
  useEffect(() => {
    const abort = new AbortController(),
      version = ++generation.current;
    setState({ key, data: null, error: "", loading: true });
    void (async () => {
      try {
        const r = await fetch(`/api/operations/${path}`, {
          headers: { "X-BizCore-Business": businessId },
          cache: "no-store",
          signal: abort.signal,
        });
        const data = await r.json();
        if (!r.ok)
          throw Error(
            data.error || "ATD is unavailable. Refresh to try again.",
          );
        if (!abort.signal.aborted && version === generation.current)
          setState({ key, data, loading: false, error: "" });
      } catch (error) {
        if (!abort.signal.aborted && version === generation.current)
          setState({
            key,
            data: null,
            loading: false,
            error: (error as Error).message,
          });
      }
    })();
    return () => abort.abort();
  }, [key, path, businessId]);
  return {
    data: state.key === key ? state.data : null,
    loading: state.key !== key || state.loading,
    error: state.key === key ? state.error : "",
    refresh: () => setRefresh((v) => v + 1),
  };
}
function Access({
  businessId,
  onSetup,
}: {
  businessId: string;
  onSetup: () => void;
}) {
  const state = useCeoRead<CeoAccess>(businessId, "ceo-access");
  return (
    <section className="panel padded" aria-label="ATD connection access">
      <div className="row between">
        <h3>ATD connection access</h3>
        <button disabled={state.loading} onClick={state.refresh}>
          Check access
        </button>
      </div>
      <p>
        A connected dashboard does not grant access to every ATD feature. ATD
        checks your own membership and grant for each request.
      </p>
      {state.loading && <p role="status">Checking live ATD permissions…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {state.data && (
        <>
          <p>
            Verified ATD role: {state.data.role}. Tax Client Workspace:{" "}
            {state.data.taxPreview ? "enabled" : "disabled in rollout controls"}
            .
          </p>
          <div className="atd-ceo-table">
            <table>
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Source access</th>
                  <th>Required scope</th>
                </tr>
              </thead>
              <tbody>
                {state.data.features.map((f) => (
                  <tr key={f.label}>
                    <td>{f.label}</td>
                    <td>
                      {!f.authorized
                        ? "Not authorized by current grant"
                        : !f.available
                          ? "Not exposed by this ATD release"
                          : f.rolloutRequired
                            ? "Authorized; rollout disabled"
                            : "Authorized by ATD"}
                    </td>
                    <td>
                      <code>{f.scope}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Enabling rollout controls alone cannot resolve an authorization
            error. An owner must verify an updated, individually mapped grant
            with the approved scopes. These checks do not change source
            permissions.
          </p>
        </>
      )}
      <button onClick={onSetup}>Open Integration Controls</button>
    </section>
  );
}
export function AtdCeoReport({
  businessId,
  kind,
  initialYear = "",
}: {
  businessId: string;
  kind: CeoReportKind;
  initialYear?: string;
}) {
  const [year, setYear] = useState(initialYear),
    [page, setPage] = useState(0);
  const state = useCeoRead<CeoReport>(
    businessId,
    `ceo-report?kind=${kind}${year ? `&year=${encodeURIComponent(year)}` : ""}`,
  );
  const d = state.data;
  const resolved =
    d?.kind === "company-numbers"
      ? d.financials.year
      : d?.kind === "financial-report"
        ? d.report.year
        : d?.stats.year;
  const years =
    d?.kind === "company-numbers"
      ? d.financials.availableYears
      : d?.kind === "financial-report"
        ? d.report.years
        : d?.stats.availableYears;
  return (
    <section
      className="atd-ceo"
      aria-label={titles[kind]}
      aria-busy={state.loading}
    >
      <header className="panel padded row between">
        <div>
          <h2>{titles[kind]}</h2>
          <p>Live ATD data for the verified CEO. Read-only in BizCore.</p>
        </div>
        <div className="row">
          {resolved !== undefined && (
            <label>
              Business Year{" "}
              <select
                value={resolved}
                onChange={(e) => {
                  setYear(e.target.value);
                  setPage(0);
                }}
              >
                {[...new Set([resolved, ...(years ?? [])])]
                  .sort((a, b) => b - a)
                  .map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button
            onClick={() => {
              setPage(0);
              state.refresh();
            }}
            disabled={state.loading}
          >
            Refresh report
          </button>
        </div>
      </header>
      {state.loading && <p role="status">Loading the verified CEO report…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {d && (
        <>
          {year && Number(year) !== resolved && (
            <p role="status">
              ATD returned business year {resolved} for this request.
            </p>
          )}
          {d.kind === "company-numbers" && (
            <section className="panel padded">
              <p>
                Business year {d.financials.year}. Gross collections before
                commissions.
              </p>
              <dl className="atd-ceo-cards">
                {ceoFinancialCards.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{currency(d.financials[key])}</dd>
                  </div>
                ))}
              </dl>
              <p>
                All-time collections:{" "}
                {currency(d.financials.allTimeCollectionsCents)}
              </p>
              {d.financials.undatedCollections > 0 && (
                <p>
                  {d.financials.undatedCollections} collections use estimated
                  dates; these do not confirm a deposit.
                </p>
              )}
              <p>
                Unitemized: {currency(d.financials.unitemizedCents)} · Missing
                splits: {d.financials.missingSplitCount} · Incomplete payments:{" "}
                {d.financials.incompletePayments}
              </p>
              <h3>Backend fee breakdown</h3>
              <dl>
                {d.financials.fees.map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>{currency(f.cents)}</dd>
                  </div>
                ))}
              </dl>
              <h3>Recent financial records</h3>
              <div className="atd-ceo-table">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Recorded by</th>
                      <th>Purpose</th>
                      <th>Fee types</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.financials.records.map((r) => (
                      <tr key={r.id}>
                        <td>
                          {new Date(r.at).toLocaleString("en-US", {
                            timeZone: "UTC",
                          })}{" "}
                          UTC
                        </td>
                        <td>{r.kind}</td>
                        <td>{r.recordedBy}</td>
                        <td>{r.purpose}</td>
                        <td>{r.feeTypes.join(", ")}</td>
                        <td>{currency(r.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {d.kind === "doctor-stats" && (
            <section className="panel padded">
              <p>
                Performance for {d.stats.year}. Assigned clients and active
                returns reflect the current workspace across years.
              </p>
              <div className="atd-ceo-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Tax Doctor",
                        "Email",
                        "Status",
                        "Assigned clients",
                        "Active returns",
                        "Returns filed",
                        "Fees collected",
                        "Commissions paid",
                        "Outstanding commission",
                        "Missing commission",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.stats.doctors.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td>{r.email}</td>
                        <td>{r.status}</td>
                        <td>{r.assignedClients}</td>
                        <td>{r.activeReturns}</td>
                        <td>{r.returnsFiled}</td>
                        <td>{currency(r.feesCollectedCents)}</td>
                        <td>{currency(r.commissionsPaidCents)}</td>
                        <td>{currency(r.outstandingCommissionCents)}</td>
                        <td>{r.missingCommissionCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!d.stats.doctors.length && (
                <p>No tax doctors are available in this source workspace.</p>
              )}
            </section>
          )}
          {d.kind === "financial-report" && (
            <section className="panel padded">
              <h3>Collections for {d.report.year}</h3>
              <p>
                Total collected: {currency(d.report.totalCollectedCents)} ·{" "}
                {d.report.rows.length} records
              </p>
              <h4>Income accounts</h4>
              <div className="atd-ceo-table">
                <table>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Subaccount</th>
                      <th>Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.report.accounts.map((a, i) => (
                      <tr key={i}>
                        <td>{a.accountName}</td>
                        <td>{a.subaccountName}</td>
                        <td>{currency(a.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details>
                <summary>Income account mappings</summary>
                <div className="atd-ceo-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Fee type</th>
                        <th>Account</th>
                        <th>Subaccount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.report.mappings.map((m) => (
                        <tr key={m.feeType}>
                          <td>{m.feeType}</td>
                          <td>{m.accountName}</td>
                          <td>{m.subaccountName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <h4>Collection records</h4>
              <div className="atd-ceo-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Client",
                        "Tax year",
                        "Tax Doctor",
                        "Collected",
                        "Amount",
                        "Itemized fees",
                        "Projected commission",
                        "Commission paid",
                        "ATD retained",
                        "Fee details",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.report.rows
                      .slice(page * 30, (page + 1) * 30)
                      .map((r) => (
                        <tr key={r.id}>
                          <td>{r.clientName}</td>
                          <td>{r.taxYear}</td>
                          <td>{r.doctorName}</td>
                          <td>
                            {r.collectedAt
                              ? new Date(r.collectedAt).toLocaleDateString(
                                  "en-US",
                                  { timeZone: "UTC" },
                                )
                              : "Estimated date; deposit not confirmed"}
                          </td>
                          <td>{currency(r.collectedCents)}</td>
                          <td>{currency(r.itemizedFeeCents)}</td>
                          <td>
                            {r.projectedCommissionCents === null
                              ? "Not recorded"
                              : currency(r.projectedCommissionCents)}
                          </td>
                          <td>{currency(r.commissionPaidCents)}</td>
                          <td>
                            {r.atdRetainedCents === null
                              ? "Not recorded"
                              : currency(r.atdRetainedCents)}
                          </td>
                          <td>
                            <details>
                              <summary>Fees and allocations</summary>
                              <ul>
                                {r.fees.map((f) => (
                                  <li key={f.key}>
                                    {f.label}: {currency(f.amountCents)}
                                  </li>
                                ))}
                              </ul>
                              <ul>
                                {r.allocations.map((a, i) => (
                                  <li key={i}>
                                    {a.feeType}: {currency(a.amountCents)}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {!d.report.rows.length && (
                <p>No collection records for this business year.</p>
              )}
              {d.report.rows.length > 30 && (
                <div className="row">
                  <button
                    disabled={page === 0}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous records
                  </button>
                  <span>
                    Page {page + 1} of {Math.ceil(d.report.rows.length / 30)}
                  </span>
                  <button
                    disabled={(page + 1) * 30 >= d.report.rows.length}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next records
                  </button>
                </div>
              )}
            </section>
          )}
          <p>
            Source updated:{" "}
            {new Date(d.generatedAt).toLocaleString("en-US", {
              timeZone: "UTC",
            })}{" "}
            UTC
          </p>
        </>
      )}
    </section>
  );
}
export function AtdCeoWorkspace({
  businessId,
  onSetup,
}: {
  businessId: string;
  onSetup: () => void;
}) {
  const [selection, setSelection] = useState<{
    businessId: string;
    view: CeoReportKind | "dashboard" | "access";
    year?: string;
  }>({ businessId, view: "dashboard" });
  const view =
    selection.businessId === businessId ? selection.view : "dashboard";
  const select = (view: typeof selection.view, year?: number) =>
    setSelection({ businessId, view, year: year ? String(year) : undefined });
  return (
    <div>
      <nav className="panel padded row" aria-label="ATD CEO workspace views">
        <button
          className={view === "dashboard" ? "primary" : undefined}
          aria-pressed={view === "dashboard"}
          onClick={() => select("dashboard")}
        >
          CEO dashboard
        </button>
        {(Object.entries(titles) as [CeoReportKind, string][]).map(
          ([kind, title]) => (
            <button
              key={kind}
              className={view === kind ? "primary" : undefined}
              aria-pressed={view === kind}
              onClick={() => select(kind)}
            >
              {title}
            </button>
          ),
        )}
        <button
          className={view === "access" ? "primary" : undefined}
          aria-pressed={view === "access"}
          onClick={() => select("access")}
        >
          Connection access
        </button>
      </nav>
      {view === "dashboard" ? (
        <AtdCeoDashboard
          key={businessId}
          businessId={businessId}
          onSetup={onSetup}
          onReport={select}
        />
      ) : view === "access" ? (
        <Access key={businessId} businessId={businessId} onSetup={onSetup} />
      ) : (
        <AtdCeoReport
          key={`${businessId}:${view}:${selection.year}`}
          businessId={businessId}
          kind={view}
          initialYear={selection.year}
        />
      )}
    </div>
  );
}
