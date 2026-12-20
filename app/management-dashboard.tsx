"use client";
import { taskAssignees } from "../lib/task-collaboration";
import { useState } from "react";
import { industryProfile } from "@/lib/industries";
import type { Workspace } from "@/lib/types";
import type { DashboardView } from "@/lib/operations-types";
import {
  useOperations,
  OperationsFrame,
  Badge,
  formatDate,
  currency,
} from "./operations-shared";
const labels: Record<string, string> = {
  delivery: "Delivery and exceptions",
  capacity: "Assigned workload",
  "tax-queue": "Tax operations",
  finance: "Finance overview",
  communication: "Email activity",
};
export function ManagementDashboard({
  data,
  title = "Management overview",
}: {
  data: Workspace;
  title?: string;
}) {
  const state = useOperations<DashboardView>(
      data.activeBusinessId,
      "dashboard",
    ),
    [customize, setCustomize] = useState(false),
    [chosen, setChosen] = useState<string[]>([]),
    [sizes, setSizes] = useState<Record<string, string>>({}),
    [taskView, setTaskView] = useState("all");
  const person = (id: string) =>
    data.users.find((u) => u.id === id)?.name ?? "Former member";
  return (
    <OperationsFrame
      title={title}
      description="A focused operating review for weekly priorities, delivery exceptions, and business activity."
      {...state}
      retry={() => void state.reload()}
      actions={
        <button
          disabled={state.loading || !state.data}
          onClick={() => {
            setChosen(state.data?.widgets ?? []);
            setSizes(state.data?.layout ?? {});
            setTaskView(state.data?.filters.taskView ?? "all");
            setCustomize(!customize);
          }}
        >
          Customize dashboard
        </button>
      }
    >
      {state.data && (
        <>
          {customize && (
            <section className="panel padded">
              <h3>Your dashboard layout</h3>
              <p>
                Select widgets and arrange their order. Access is checked again
                every time the dashboard loads.
              </p>
              {state.data.permitted.map((w) => (
                <label className="crm-checkbox" key={w}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(w)}
                    onChange={(e) =>
                      setChosen(
                        e.target.checked
                          ? [...chosen, w]
                          : chosen.filter((v) => v !== w),
                      )
                    }
                  />
                  {labels[w]}
                </label>
              ))}
              <ol>
                {chosen.map((w, index) => (
                  <li key={w}>
                    {labels[w]}{" "}
                    <select
                      aria-label={`Width of ${labels[w]}`}
                      value={sizes[w] ?? "full"}
                      onChange={(e) =>
                        setSizes({ ...sizes, [w]: e.target.value })
                      }
                    >
                      <option value="full">Full width</option>
                      <option value="half">Half width</option>
                    </select>
                    <button
                      aria-label={`Move ${labels[w]} up`}
                      disabled={!index}
                      onClick={() => {
                        const copy = [...chosen];
                        [copy[index - 1], copy[index]] = [
                          copy[index],
                          copy[index - 1],
                        ];
                        setChosen(copy);
                      }}
                    >
                      Move up
                    </button>
                  </li>
                ))}
              </ol>
              <label className="field">
                <span>Task view</span>
                <select
                  value={taskView}
                  onChange={(e) => setTaskView(e.target.value)}
                >
                  <option value="all">All authorized tasks</option>
                  <option value="open">Open tasks</option>
                  <option value="exceptions">Blocked and overdue tasks</option>
                </select>
              </label>
              <button
                className="primary"
                disabled={state.busy}
                onClick={async () => {
                  if (
                    await state.call("dashboard", {
                      version: state.data?.preference?.version ?? 0,
                      widgets: chosen,
                      layout: Object.fromEntries(
                        chosen.map((w) => [w, sizes[w] ?? "full"]),
                      ),
                      filters: { taskView },
                    })
                  )
                    setCustomize(false);
                }}
              >
                Save dashboard layout
              </button>
            </section>
          )}
          <div className="info">
            Delivery and workload show up to 100 authorized assignments.
            Financial summaries reflect recorded invoices and receipts, rather
            than live bank balances.
            {industryProfile(
              data.businesses.find(
                (business) => business.id === data.activeBusinessId,
              ) ?? { industry: "" },
            ).key === "tax" && (
              <>
                {" "}
                Tax counts are a bounded preview, not complete company totals.{" "}
                {state.data.taxPreviewLimit
                  ? `The current source page contains at most ${state.data.taxPreviewLimit} returns. `
                  : "Legacy counts follow the connected snapshot limits. "}
                Last checked {formatDate(state.data.freshness)}.
              </>
            )}
          </div>
          {state.data.taxError && (
            <div className="info" role="status">
              {state.data.taxError}
            </div>
          )}
          <div className="operations-dashboard-grid">
            {state.data.widgets.map((w) => (
              <section
                className={`panel operations-widget ${state.data!.layout[w] ?? "full"}`}
                key={w}
              >
                <div className="panel-heading">
                  <h3>{labels[w]}</h3>
                </div>
                {w === "delivery" && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Assignment</th>
                          <th>Assigned to</th>
                          <th>Due</th>
                          <th>State</th>
                          <th>Blocker / evidence</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.data!.tasks.map((t) => (
                          <tr key={t.id}>
                            <td>{t.title}</td>
                            <td>{taskAssignees(t).map(person).join(", ")}</td>
                            <td>{formatDate(t.dueDate)}</td>
                            <td>
                              <Badge>{t.statusLabel || t.status}</Badge>
                            </td>
                            <td>
                              {t.delayReason ||
                                t.evidence ||
                                "No exception recorded"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!state.data!.tasks.length && (
                      <p className="empty">
                        No assignments in your authorized scope.
                      </p>
                    )}
                  </div>
                )}
                {w === "capacity" && (
                  <div className="operations-cards">
                    {[...new Set(state.data!.tasks.flatMap(taskAssignees))].map(
                      (id) => {
                        const tasks = state.data!.tasks.filter(
                          (t) =>
                            taskAssignees(t).includes(id) &&
                            !["Done", "Cancelled"].includes(t.status),
                        );
                        return (
                          <article key={id}>
                            <h4>{person(id)}</h4>
                            <strong>
                              {tasks.reduce(
                                (sum, t) => sum + t.estimatedHours,
                                0,
                              )}
                              h
                            </strong>
                            <p>
                              {tasks.length} open assignments · estimates, not
                              hours worked
                            </p>
                          </article>
                        );
                      },
                    )}
                  </div>
                )}
                {w === "tax-queue" && (
                  <div className="operations-cards">
                    {state.data!.tax.map((r) => (
                      <article key={r.status}>
                        <Badge>{r.status}</Badge>
                        <strong>{r._count}</strong>
                      </article>
                    ))}
                    {!state.data!.tax.length && (
                      <p className="empty">
                        No authorized tax preview is available.
                      </p>
                    )}
                  </div>
                )}
                {w === "finance" && (
                  <div className="operations-cards">
                    {state.data!.finance.map((r) => (
                      <article key={r.status}>
                        <Badge>{r.status}</Badge>
                        <strong>{currency(r._sum.expectedCents ?? 0)}</strong>
                        <p>
                          {r._count} invoices · received{" "}
                          {currency(r._sum.receivedCents ?? 0)}
                        </p>
                      </article>
                    ))}
                    {!state.data!.finance.length && (
                      <p className="empty">No invoices recorded.</p>
                    )}
                  </div>
                )}
                {w === "communication" && (
                  <div className="operations-cards">
                    {state.data!.communication.map((r) => (
                      <article key={r.status}>
                        <Badge>{r.status}</Badge>
                        <strong>{r._count}</strong>
                      </article>
                    ))}
                    {!state.data!.communication.length && (
                      <p className="empty">
                        No company email deliveries recorded.
                      </p>
                    )}
                  </div>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </OperationsFrame>
  );
}
