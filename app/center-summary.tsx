"use client";
import { financeSummary } from "@/lib/finance-center";
import {
  isProject,
  projectModule,
  processModule,
} from "@/lib/operations-center";
import type { Workspace, WorkRecord } from "@/lib/types";
const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
export function CenterSummary({
  data,
  center,
  openRecord,
  openPage,
  openLegacy,
}: {
  data: Workspace;
  center: string;
  openRecord: (record: WorkRecord) => void;
  openPage: (page: string) => void;
  openLegacy: (page: string) => void;
}) {
  const records = data.records.filter(
    (record) =>
      (record.center === center ||
        (center === "Operations" && isProject(record))) &&
      !record.archived,
  );
  const finance = financeSummary(data.records);
  const facts: { label: string; value: string | number; page: string }[] =
    center === "HR"
      ? [
          {
            label: "Working relationships",
            value:
              records.filter((r) => r.module === "People Directory").length +
              data.users.filter(
                (u) =>
                  u.active &&
                  !records.some(
                    (r) =>
                      r.module === "People Directory" &&
                      r.fields.userId === u.id,
                  ),
              ).length,
            page: "People Directory",
          },
          {
            label: "Hiring records",
            value: records.filter(
              (record) => record.module === "Talent Management",
            ).length,
            page: "Talent Management",
          },
        ]
      : center === "Finance"
        ? [
            {
              label: "Recorded cash",
              value: money(finance.cash),
              page: "Cash Movements",
            },
            {
              label: "Outstanding register balances",
              value: money(
                finance.balances.reduce((n, b) => n + b.outstanding, 0),
              ),
              page: "Balances Due",
            },
          ]
        : center === "Marketing"
          ? [
              {
                label: "Growth activities",
                value: records.filter(
                  (record) => record.module === "Campaign Studio",
                ).length,
                page: "Campaign Studio",
              },
              {
                label: "Prospects",
                value: data.contacts.filter(
                  (contact) =>
                    !contact.archived &&
                    contact.stage !== "Client" &&
                    contact.stage !== "Closed",
                ).length,
                page: "Leads",
              },
            ]
          : center === "Operations"
            ? [
                {
                  label: "Active projects",
                  value: records.filter(
                    (record) =>
                      isProject(record) && record.status !== "Completed",
                  ).length,
                  page: projectModule,
                },
                {
                  label: "Open issues & risks",
                  value: records.filter(
                    (record) =>
                      record.module === "Risks & Issues" &&
                      record.status !== "Completed",
                  ).length,
                  page: "Risks & Issues",
                },
              ]
            : [
                {
                  label: "Registered systems",
                  value: records.filter(
                    (record) => record.module === "Infrastructure",
                  ).length,
                  page: "Infrastructure",
                },
                {
                  label: "Open support items",
                  value: records.filter(
                    (record) =>
                      record.module === "Technology Support" &&
                      record.status !== "Completed",
                  ).length,
                  page: "Technology Support",
                },
              ];
  return (
    <section className="panel padded">
      <h2>{center === "HR" ? "People" : center} health</h2>
      <div className="row">
        {facts.map((fact) => (
          <button key={fact.label} onClick={() => openPage(fact.page)}>
            {fact.label}: <strong>{fact.value}</strong>
          </button>
        ))}
      </div>
      {center === "Finance" && (
        <button onClick={() => openLegacy("Money & Investments")}>
          Financial planning records
        </button>
      )}
      {center === "Operations" && (
        <button onClick={() => openPage(projectModule)}>
          Strategic initiatives
        </button>
      )}
      {center === "Finance" && (
        <p>
          These totals reflect recorded invoices and receipts, rather than a
          live bank balance.
        </p>
      )}
      {records.length > 0 && (
        <details>
          <summary>Supporting center records ({records.length})</summary>
          <div className="row">
            {records.slice(0, 10).map((record) => (
              <button key={record.id} onClick={() => openRecord(record)}>
                {record.title} · {record.status}
              </button>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
