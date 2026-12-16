import type { WorkRecord } from "./types";
export const financeModules = [
  "Finance Register",
  "Balances Due",
  "Cash Movements",
  "Budget Plans",
];
export const posted = (r: WorkRecord) =>
  !r.archived && ["Active", "Approved", "Completed"].includes(r.status);
export const cents = (v: unknown) => Math.round(Number(v || 0) * 100);
export function financeSummary(records: WorkRecord[], period = "") {
  const all = records.filter((r) => r.center === "Finance" && posted(r));
  const inPeriod = (r: WorkRecord) =>
    !period ||
    String(r.fields.period || r.fields.date || r.dueDate || "").startsWith(
      period,
    );
  const entries = all.filter(
    (r) => r.module === "Finance Register" && inPeriod(r),
  );
  const movements = all.filter((r) => r.module === "Cash Movements");
  const balances = all
    .filter((r) => r.module === "Balances Due")
    .map((r) => {
      const paid = movements
        .filter((m) => m.fields.balance === r.id)
        .reduce((n, m) => n + cents(m.fields.amount), 0);
      return {
        record: r,
        paid,
        outstanding: Math.max(0, cents(r.fields.amount) - paid),
      };
    });
  const sum = (kind: string) =>
    entries
      .filter((r) => r.fields.kind === kind)
      .reduce((n, r) => n + cents(r.fields.amount), 0);
  const cash = (items: WorkRecord[]) =>
    items.reduce(
      (n, r) =>
        n + (r.fields.direction === "In" ? 1 : -1) * cents(r.fields.amount),
      0,
    );
  return {
    income: sum("Revenue"),
    expenses: sum("Expense"),
    cash: cash(movements),
    periodCash: cash(movements.filter(inPeriod)),
    balances,
    budgets: all.filter((r) => r.module === "Budget Plans" && inPeriod(r)),
    entries,
    movements,
  };
}
