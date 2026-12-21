"use client";
import { formatDateText } from "../lib/date-format";
import { DateInput } from "./date-input";
import { usePageHeroActions } from "./page-hero";
import { canAction } from "@/lib/config";
import { useState } from "react";
import type { Workspace } from "@/lib/types";
import type { OpenRecord } from "./marketing-workspace";
import { financeSummary } from "@/lib/finance-center";
const money = (v: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    v / 100,
  );
export function FinanceCenter({
  data,
  page,
  open,
  navigate,
}: {
  data: Workspace;
  page: string;
  open: OpenRecord;
  navigate: (p: string) => void;
}) {
  const [period, setPeriod] = useState("");
  const [view, setView] = useState("All");
  const summary = financeSummary(data.records, period),
    cash = ["Cash Movements", "Budget Plans"].includes(page),
    balances = page === "Balances Due",
    reports = page === "Reports";
  const heroActive = usePageHeroActions({
    primary:
      !reports && canAction(data.user, "Finance", "create")
        ? {
            label: balances
              ? "New balance"
              : cash
                ? "Record cash movement"
                : "Record income or expense",
            icon: "plus",
            onClick: () =>
              open(undefined, {
                module: balances
                  ? "Balances Due"
                  : cash
                    ? "Cash Movements"
                    : "Finance Register",
                fields: !balances && !cash ? { kind: "Revenue" } : undefined,
              }),
          }
        : undefined,
    secondary: {
      label: cash ? "New spending plan" : "View invoices",
      onClick: cash
        ? () => open(undefined, { module: "Budget Plans" })
        : () => navigate("Invoices & Reconciliation"),
    },
  });
  const records = cash
    ? data.records.filter(
        (r) =>
          !r.archived &&
          ["Cash Movements", "Budget Plans"].includes(r.module) &&
          (!period ||
            String(r.fields.date || r.fields.period).startsWith(period)),
      )
    : balances
      ? summary.balances.map((x) => x.record)
      : summary.entries;
  return (
    <>
      <section className="panel function-panel">
        <h2>
          {cash
            ? "Understand cash and planned spending"
            : balances
              ? "Track outstanding balances"
              : reports
                ? "Financial analysis"
                : "Record earned and incurred amounts"}
        </h2>
        <p>
          {cash
            ? "Actual cash uses recorded movements only. Expected movements use unpaid balances and are forecasts. Record opening cash as an explicitly referenced movement. Budgets compare against incurred expenses."
            : balances
              ? "Track money owed to us and money we owe. Payments link to the same balance and reduce its outstanding amount; they do not create another income or expense."
              : "Track earned revenue, incurred expenses, and recorded cash with links to their supporting sources."}
        </p>
        <div className="row">
          {!reports &&
            canAction(data.user, "Finance", "create") &&
            !heroActive && (
              <button
                onClick={() =>
                  open(undefined, {
                    module: balances
                      ? "Balances Due"
                      : cash
                        ? "Cash Movements"
                        : "Finance Register",
                    fields:
                      !balances && !cash ? { kind: "Revenue" } : undefined,
                  })
                }
              >
                {balances
                  ? "New balance"
                  : cash
                    ? "Record cash movement"
                    : "Record income or expense"}
              </button>
            )}
          {cash && canAction(data.user, "Finance", "create") && (
            <button onClick={() => open(undefined, { module: "Budget Plans" })}>
              New spending plan
            </button>
          )}
          {balances && (
            <button onClick={() => navigate("Invoices & Reconciliation")}>
              Existing invoice workflows
            </button>
          )}
        </div>
      </section>
      <section className="panel function-panel">
        <div className="toolbar">
          <label>
            Period{" "}
            <DateInput
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            />
          </label>
          {cash && (
            <label>
              View{" "}
              <select value={view} onChange={(e) => setView(e.target.value)}>
                {["All", "Cash movements", "Budgets", "Reconciliation"].map(
                  (v) => (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
            </label>
          )}
        </div>
        <p>
          Earned revenue: {money(summary.income)} · Incurred expenses:{" "}
          {money(summary.expenses)} · Operating difference:{" "}
          {money(summary.income - summary.expenses)}
        </p>
        <p>
          Recorded cash balance, all dates: {money(summary.cash)} · Net movement
          in selected period: {money(summary.periodCash)}
        </p>
        <p>
          Forecast from outstanding balances, all due dates:{" "}
          {money(
            summary.balances.reduce(
              (n, x) =>
                n +
                (x.record.fields.direction === "Receivable" ? 1 : -1) *
                  x.outstanding,
              0,
            ),
          )}
        </p>
        <p>
          Existing invoice workflow balances are shown in their original
          workflow and are excluded from these register totals. Link supporting
          references rather than recording the same obligation twice.
        </p>
      </section>
      {balances && data.invoices.length > 0 && (
        <section className="panel function-panel">
          <h3>Existing invoices & commission payables</h3>
          {data.invoices.map((invoice) => (
            <article className="workflow-step" key={invoice.id}>
              <h4>
                {invoice.externalReference} · {invoice.clientName}
              </h4>
              <p>
                Receivable:{" "}
                {money(
                  Math.max(
                    0,
                    invoice.expectedCents -
                      invoice.receivedCents -
                      invoice.offsetCents,
                  ),
                )}{" "}
                · {invoice.status}
              </p>
              <p>
                Commission payable:{" "}
                {money(invoice.commissionPaidAt ? 0 : invoice.commissionCents)}
              </p>
              <button onClick={() => navigate("Invoices & Reconciliation")}>
                Open invoice workflow
              </button>
            </article>
          ))}
        </section>
      )}
      {reports ? (
        <section className="panel function-panel">
          <h3>Supporting earned / incurred records</h3>
          {summary.entries.map((r) => (
            <p key={r.id}>
              <button onClick={() => open(r)}>
                {r.title} · {r.fields.kind} ·{" "}
                {money(Math.round(Number(r.fields.amount || 0) * 100))}
              </button>
            </p>
          ))}
        </section>
      ) : (
        <section className="panel function-panel">
          {records
            .filter(
              (r) =>
                !cash ||
                view === "All" ||
                (view === "Budgets" && r.module === "Budget Plans") ||
                (["Cash movements", "Reconciliation"].includes(view) &&
                  r.module === "Cash Movements"),
            )
            .map((r) => {
              const balance = summary.balances.find(
                (x) => x.record.id === r.id,
              );
              return (
                <article className="workflow-step" key={r.id}>
                  <h3>{r.title}</h3>
                  <p>
                    {r.status} ·{" "}
                    {r.fields.direction || r.fields.kind || "Spending plan"} ·{" "}
                    {money(Math.round(Number(r.fields.amount || 0) * 100))} ·{" "}
                    {formatDateText(
                      r.fields.period || r.fields.date || r.dueDate,
                    )}
                  </p>
                  <p>
                    {r.fields.counterparty} {r.fields.reference}
                  </p>
                  {balance && (
                    <p>
                      Paid: {money(balance.paid)} · Outstanding:{" "}
                      {money(balance.outstanding)}
                    </p>
                  )}
                  {r.module === "Budget Plans" && (
                    <p>
                      Incurred expenses for this month:{" "}
                      {money(
                        financeSummary(data.records, String(r.fields.period))
                          .expenses,
                      )}{" "}
                      · Remaining plan:{" "}
                      {money(
                        Math.round(Number(r.fields.amount) * 100) -
                          financeSummary(data.records, String(r.fields.period))
                            .expenses,
                      )}
                    </p>
                  )}
                  {r.module === "Cash Movements" && (
                    <p>
                      {r.fields.account} ·{" "}
                      {r.fields.reconciledOn
                        ? `Reconciled ${formatDateText(r.fields.reconciledOn)} · ${r.fields.statementReference}`
                        : "Not reconciled"}
                    </p>
                  )}
                  <button onClick={() => open(r)}>Open record</button>
                  {balance && balance.outstanding > 0 && (
                    <button
                      onClick={() =>
                        open(undefined, {
                          module: "Cash Movements",
                          fields: {
                            balance: r.id,
                            direction:
                              r.fields.direction === "Receivable"
                                ? "In"
                                : "Out",
                            amount: balance.outstanding / 100,
                            ...(r.fields.incomeExpense
                              ? { incomeExpense: r.fields.incomeExpense }
                              : {}),
                          },
                        })
                      }
                    >
                      Record payment
                    </button>
                  )}
                </article>
              );
            })}
          {!records.length && <p>No records for this view.</p>}
        </section>
      )}
    </>
  );
}
