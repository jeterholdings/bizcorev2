export const leadStages = [
  "New",
  "Contacted",
  "Qualified",
  "Lost",
  "Converted",
] as const;
export type LeadStage = (typeof leadStages)[number];
export function isLeadStage(value: unknown): value is LeadStage {
  return typeof value === "string" && leadStages.includes(value as LeadStage);
}

export function followUpBucket(
  value: string | null,
  now = new Date(),
): "Overdue" | "Today" | "Upcoming" | "Unscheduled" {
  if (!value) return "Unscheduled";
  const due = new Date(value);
  if (!Number.isFinite(+due)) return "Unscheduled";
  if (+due < +now) return "Overdue";
  return due.toDateString() === now.toDateString() ? "Today" : "Upcoming";
}
