import type { WorkRecord } from "./types";
export function previousResult(record: WorkRecord, records: WorkRecord[]) {
  if (
    record.module !== "Analytics & Insights" ||
    !record.fields.metric ||
    record.fields.actual === undefined
  )
    return undefined;
  return records
    .filter(
      (r) =>
        r.module === record.module &&
        !r.archived &&
        ["Active", "Approved", "Completed"].includes(r.status) &&
        r.id !== record.id &&
        r.fields.metric === record.fields.metric &&
        String(r.fields.unit || "") === String(record.fields.unit || "") &&
        String(r.fields.campaign || "") ===
          String(record.fields.campaign || "") &&
        String(r.fields.period) < String(record.fields.period) &&
        r.fields.actual !== undefined,
    )
    .sort(
      (a, b) =>
        String(b.fields.period).localeCompare(String(a.fields.period)) ||
        b.updatedAt.localeCompare(a.updatedAt),
    )[0];
}
