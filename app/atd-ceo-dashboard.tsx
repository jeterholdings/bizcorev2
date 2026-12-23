"use client";

import { useEffect, useRef, useState } from "react";
import type { CeoDashboardView } from "@/lib/atd-ceo-contract";
import { nativeAtdDestination } from "@/lib/atd-native-navigation";
import type { WorkbenchFeature } from "./atd-operations-workbench";
import { ceoFinancialCards } from "@/lib/atd-ceo-contract";

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
const utc = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value)) + " UTC";
const shortcuts = [
  ["Migration", "/migration"],
  ["Add Team Member", "/team"],
  ["Tax Dr Stats", "/tax-doctor-stats"],
  ["Open Messages", "/messages"],
  ["Company Numbers", "/company-numbers"],
  ["Audit Logs", "/audit-logs"],
  ["Open Client Search", "/clients"],
] as const;
const colors = [
  "#275a86",
  "#3d877c",
  "#b58334",
  "#8e659c",
  "#bb6257",
  "#5c7887",
  "#8b8b41",
];

export function AtdCeoDashboard({
  businessId,
  onSetup,
  onReport,
  onFeature,
}: {
  businessId: string;
  onSetup: () => void;
  onFeature?: (feature: WorkbenchFeature, target?: string) => void;
  onReport?: (
    kind: import("@/lib/atd-ceo-reports").CeoReportKind,
    year?: number,
  ) => void;
}) {
  const [year, setYear] = useState(""),
    [reload, setReload] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data: CeoDashboardView | null;
    loading: boolean;
    error: string;
  }>({ key: "", data: null, loading: true, error: "" });
  const [breakdown, setBreakdown] = useState(false);
  const [periods, setPeriods] = useState<{
    businessId: string;
    years: number[];
    resolved: number;
  } | null>(null);
  const request = useRef(0),
    dialog = useRef<HTMLDialogElement>(null);
  const key = `${businessId}:${year}:${reload}`;
  useEffect(() => {
    const controller = new AbortController(),
      version = ++request.current;
    setState({ key, data: null, loading: true, error: "" });
    setBreakdown(false);
    void (async () => {
      try {
        const response = await fetch(
          `/api/operations/ceo-dashboard${year ? `?year=${encodeURIComponent(year)}` : ""}`,
          {
            cache: "no-store",
            signal: controller.signal,
            headers: { "X-BizCore-Business": businessId },
          },
        );
        const result = await response.json();
        if (!response.ok)
          throw new Error(
            result.error || "The ATD CEO dashboard is unavailable.",
          );
        if (controller.signal.aborted || version !== request.current) return;
        setPeriods({
          businessId,
          years: result.financials.availableYears,
          resolved: result.financials.year,
        });
        setState({
          key,
          data: result as CeoDashboardView,
          loading: false,
          error: "",
        });
      } catch (error) {
        if (!controller.signal.aborted && version === request.current)
          setState({
            key,
            data: null,
            loading: false,
            error: (error as Error).message,
          });
      }
    })();
    return () => controller.abort();
  }, [businessId, year, reload, key]);
  const data = state.key === key ? state.data : null;
  const loading = state.key !== key || state.loading;
  useEffect(() => {
    if (breakdown && data && dialog.current && !dialog.current.open)
      dialog.current.showModal();
    else if (dialog.current?.open) dialog.current.close();
  }, [breakdown, data]);
  const origin = data?.sourceOrigin || "https://www.americastaxdr.com";
  const link = (path: string) => new URL(path, origin).href;
  const clientLink = (id: string, taxYear: string) =>
    link(
      `/clients/${encodeURIComponent(id)}?year=${encodeURIComponent(taxYear)}`,
    );
  const f = data?.financials,
    w = data?.workspace;
  const total = w?.statuses.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const filed =
    w?.statuses
      .filter((row) =>
        ["TRANSMITTED", "IRS_ACCEPTED", "IRS_REJECTED"].includes(row.status),
      )
      .reduce((sum, row) => sum + row.count, 0) ?? 0;
  let position = 0;
  const segments =
    w?.statuses
      .filter((row) => row.count > 0)
      .map((row, index) => {
        const start = position;
        position += (row.count / total) * 100;
        return `${colors[index % colors.length]} ${start}% ${position}%`;
      }) ?? [];
  const sourceLink = (path: string, label: string) => {
    const reports = {
      "/financials": "financial-report",
      "/company-numbers": "company-numbers",
      "/tax-doctor-stats": "doctor-stats",
    } as const;
    const report = reports[path.split("?")[0] as keyof typeof reports];
    const destination = nativeAtdDestination(path, origin);
    if (onFeature && destination)
      return (
        <button
          onClick={() =>
            onFeature(
              destination.feature as WorkbenchFeature,
              destination.target,
            )
          }
        >
          {label}
        </button>
      );
    return onReport && report ? (
      <button onClick={() => onReport(report, f?.year)}>{label}</button>
    ) : (
      <a href={link(path)} target="_blank" rel="noreferrer">
        {label} ↗
      </a>
    );
  };
  return (
    <section
      className="atd-ceo"
      aria-label="ATD CEO dashboard"
      aria-busy={loading}
    >
      <header className="panel padded row between">
        <div>
          <span className="eyebrow">AMERICA’S TAX DOCTOR</span>
          <h2>CEO dashboard</h2>
          <p>
            {data ? `Welcome, ${data.actorName}. ` : "Executive workspace · "}
            {new Intl.DateTimeFormat("en-US", {
              dateStyle: "full",
              timeZone: "UTC",
            }).format(new Date())}
          </p>
        </div>
        <div className="row">
          {periods?.businessId === businessId && (
            <label>
              Business Year{" "}
              <select
                value={data?.financials.year ?? (year || periods.resolved)}
                onChange={(event) => setYear(event.target.value)}
              >
                {periods.years.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            onClick={() => setReload((value) => value + 1)}
            disabled={loading}
          >
            Refresh CEO dashboard
          </button>
          {sourceLink(
            `/dashboard${f ? `?year=${f.year}` : ""}`,
            "Open ATD dashboard",
          )}
        </div>
      </header>
      {loading && <p role="status">Loading the verified ATD CEO dashboard…</p>}
      {!loading && state.error && (
        <section className="panel padded">
          <p role="alert">{state.error}</p>
          <button onClick={onSetup}>Open Integration Controls</button>
          <p>{sourceLink("/dashboard", "Continue in ATD")}</p>
        </section>
      )}
      {data && f && w && (
        <>
          <section className="panel padded">
            <div className="row between">
              <h3>Financial Overview</h3>
            </div>
            {year && Number(year) !== f.year && (
              <p role="status">ATD resolved the selected year to {f.year}.</p>
            )}
            <p>
              Financial activity for {f.year}. Earnings are gross collections
              before commissions.
            </p>
            <div className="atd-ceo-cards">
              {ceoFinancialCards.map(([field, label]) => (
                <article className="panel padded" key={field}>
                  <h4>{label}</h4>
                  <strong>{money(f[field])}</strong>
                </article>
              ))}
            </div>
            <div className="row">
              <button onClick={() => setBreakdown(true)}>View Breakdown</button>
              {sourceLink(
                `/financials?year=${f.year}`,
                "View Financial Report",
              )}
            </div>
            {f.undatedCollections > 0 && (
              <p role="status">
                {f.undatedCollections} collections use estimated dates. These
                dates do not confirm a deposit.
              </p>
            )}
            {(f.unitemizedCents !== 0 ||
              f.missingSplitCount > 0 ||
              f.incompletePayments > 0) && (
              <div className="info">
                <strong>Financial records need review</strong>
                <p>
                  Unitemized: {money(f.unitemizedCents)} · Missing splits:{" "}
                  {f.missingSplitCount} · Incomplete payments:{" "}
                  {f.incompletePayments}
                </p>
              </div>
            )}
          </section>
          <section className="panel padded">
            <h3>Quick actions</h3>
            <nav
              className="atd-ceo-shortcuts"
              aria-label="ATD CEO quick actions"
            >
              {shortcuts.map(([label, path]) => (
                <span key={path}>{sourceLink(path, label)}</span>
              ))}
            </nav>
            <p>
              Open reports and ATD work directly in this workspace. Navigation
              does not submit changes.
            </p>
          </section>
          <section className="panel padded">
            <h3>Current Workspace</h3>
            <p>
              Current assignments and status totals across all recorded periods.
            </p>
            <dl className="atd-ceo-cards">
              {[
                ["Total Clients", w.totals.clients],
                ["Returns Filed", filed],
                ["Needs Attention", w.attentionCount],
                ["Active Tax Doctors", w.totals.taxDoctors],
                ["Active Tax Aides", w.totals.taxAides],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="atd-ceo-columns">
            <section className="panel padded">
              <h3>Revenue Overview</h3>
              <p>All-time recorded ATD collections</p>
              <strong className="atd-ceo-amount">
                {money(f.allTimeCollectionsCents)}
              </strong>
              <p>{sourceLink("/company-numbers", "View Company Numbers")}</p>
            </section>
            <section className="panel padded">
              <h3>Returns By Status</h3>
              <div className="row">
                <div
                  className="atd-ceo-donut"
                  role="img"
                  aria-label={`${total} returns across all statuses`}
                  style={{
                    background: total
                      ? `conic-gradient(${segments.join(",")})`
                      : "#dce1e5",
                  }}
                >
                  <span>
                    {total}
                    <small>returns</small>
                  </span>
                </div>
                <ul>
                  {w.statuses.map((row) => (
                    <li key={row.status}>
                      {row.status.replaceAll("_", " ")}: {row.count} (
                      {total ? Math.round((row.count / total) * 100) : 0}%)
                    </li>
                  ))}
                </ul>
              </div>
              {total === 0 && <p>No recorded returns.</p>}
            </section>
          </div>
          <section className="panel padded">
            <div className="row between">
              <h3>Team Performance</h3>
              {sourceLink("/tax-doctor-stats", "View All")}
            </div>
            {w.workload.length ? (
              <div className="atd-ceo-table">
                <table>
                  <thead>
                    <tr>
                      <th>Team member</th>
                      <th>Role</th>
                      <th>Active cases</th>
                      <th>Needs attention</th>
                    </tr>
                  </thead>
                  <tbody>
                    {w.workload.map((row) => (
                      <tr key={row.id}>
                        <td>
                          {sourceLink(
                            `/team/${encodeURIComponent(row.id)}`,
                            row.name,
                          )}
                        </td>
                        <td>{row.role.replaceAll("_", " ")}</td>
                        <td>{row.activeCases}</td>
                        <td>{row.attentionCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>No active preparers.</p>
            )}
          </section>
          <div className="atd-ceo-columns">
            <section className="panel padded">
              <h3>Key Priorities</h3>
              <p>
                {w.attentionCount} profiles need attention. Showing up to five.
              </p>
              {w.attention.length ? (
                <ul>
                  {w.attention.map((row) => (
                    <li key={row.id}>
                      {onFeature ? (
                        <button
                          onClick={() =>
                            onFeature("clients", row.clientMembershipId)
                          }
                        >
                          {row.clientName} · {row.taxYear}
                        </button>
                      ) : (
                        <a
                          href={clientLink(row.clientMembershipId, row.taxYear)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {row.clientName} · {row.taxYear} ↗
                        </a>
                      )}
                      <p>
                        {row.status.replaceAll("_", " ")} ·{" "}
                        {row.issues.join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No returns need attention.</p>
              )}
            </section>
            <section className="panel padded">
              <h3>Upcoming Meetings</h3>
              {w.appointments.length ? (
                <ul>
                  {w.appointments.map((row) => (
                    <li key={row.id}>
                      {onFeature ? (
                        <button onClick={() => onFeature("appointments")}>
                          {row.title}
                        </button>
                      ) : (
                        <a
                          href={`${clientLink(row.clientMembershipId, row.taxYear)}#overview`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {row.title} ↗
                        </a>
                      )}
                      <p>{utc(row.at)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  No upcoming meetings. Use Client appointments to schedule one.
                </p>
              )}
            </section>
          </div>
          <section className="panel padded">
            <div className="row between">
              <h3>Recent Activity</h3>
              {sourceLink("/audit-logs", "View All")}
            </div>
            {w.activity.length ? (
              <ul>
                {w.activity.map((row) => (
                  <li key={row.id}>
                    {sourceLink(
                      "/audit-logs",
                      `${row.actor} · ${row.action.replaceAll("_", " ").replaceAll(".", " · ")}`,
                    )}
                    <p>{utc(row.createdAt)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No recorded activity.</p>
            )}
          </section>
          {f.records.length > 0 && (
            <section className="panel padded">
              <h3>Recent Financial Records · {f.year}</h3>
              <div className="atd-ceo-table">
                <table>
                  <thead>
                    <tr>
                      <th>Date (UTC)</th>
                      <th>Recorded by</th>
                      <th>Purpose / fee types</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.records.map((row) => (
                      <tr key={row.id}>
                        <td>{utc(row.at)}</td>
                        <td>{row.recordedBy}</td>
                        <td>
                          {row.purpose}
                          {row.feeTypes.length > 0 && (
                            <p>{row.feeTypes.join(" · ")}</p>
                          )}
                        </td>
                        <td>{money(row.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <footer className="panel padded row between">
            <p>Source updated: {utc(data.generatedAt)}</p>
            {sourceLink("/team", "Keep Building")}
          </footer>
          <dialog
            ref={dialog}
            className="atd-ceo-breakdown"
            aria-labelledby="atd-ceo-breakdown-title"
            onCancel={() => setBreakdown(false)}
            onClose={() => setBreakdown(false)}
          >
            <h3 id="atd-ceo-breakdown-title">
              Backend Fee Breakdown · {f.year}
            </h3>
            <dl>
              {f.fees.map((row) => (
                <div className="row between" key={row.key}>
                  <dt>{row.label}</dt>
                  <dd>{money(row.cents)}</dd>
                </div>
              ))}
              <div className="row between">
                <dt>Total backend fees</dt>
                <dd>{money(f.backendFeesCents)}</dd>
              </div>
            </dl>
            <button onClick={() => setBreakdown(false)}>Close breakdown</button>
          </dialog>
        </>
      )}
    </section>
  );
}
