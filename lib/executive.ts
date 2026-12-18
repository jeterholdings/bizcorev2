import type { Approval, WorkRecord, Workspace } from "./types";
import { HttpError } from "./errors";

export const goalModules = [
  "Business Strategy",
  "Business Portfolio",
  "Leadership & Accountability",
];
export const decisionKinds = ["Approval", "Decision", "Escalation"];
export const executivePriorities = ["Low", "Normal", "High", "Critical"];
export const isGoal = (record: WorkRecord) =>
  record.center === "Executive" && goalModules.includes(record.module);
export function linkedIds(value: unknown): string[] {
  if (value === undefined || value === null || value === "") return [];
  const ids = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : null;
  if (
    !ids ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== "string" || id.length > 200)
  )
    throw new HttpError(400, "Choose up to 50 linked work items");
  return [...new Set((ids as string[]).map((id) => id.trim()).filter(Boolean))];
}
export function goalValues(record?: WorkRecord) {
  const fields = record?.fields ?? {};
  return {
    target: String(fields.target ?? fields.outcome ?? ""),
    metric: String(fields.metric ?? ""),
    progress: fields.progress === undefined ? "" : String(fields.progress),
    priority: String(fields.priority ?? "Normal"),
    taskIds: linkedIds(fields.linkedTaskIds),
    initiativeIds: linkedIds(fields.linkedInitiativeIds),
  };
}
export type DecisionItem = {
  id: string;
  title: string;
  description: string;
  kind: string;
  status: string;
  center: string;
  responsibleId: string;
  priority: string;
  date: string;
  approval?: Approval;
  record?: WorkRecord;
  sourceRecordId?: string | null;
  sourceTaskId?: string | null;
};
export function executiveDecisions(
  data: Pick<Workspace, "approvals" | "records" | "tasks" | "users">,
): DecisionItem[] {
  const sourceIds = new Set(
    data.approvals.map((approval) => approval.recordId),
  );
  const requests: DecisionItem[] = data.approvals.map((approval) => ({
    id: `request:${approval.id}`,
    title: approval.title,
    description: approval.description,
    kind: approval.kind ?? "Approval",
    status: approval.status,
    priority: approval.priority ?? "Normal",
    center:
      data.records.find((record) => record.id === approval.recordId)?.center ??
      data.tasks.find((task) => task.id === approval.taskId)?.center ??
      approval.center ??
      data.users.find((person) => person.id === approval.requesterId)?.center ??
      "Executive",
    responsibleId: approval.approverId,
    date: approval.createdAt,
    approval,
    sourceRecordId: approval.recordId,
    sourceTaskId: approval.taskId,
  }));
  const recorded: DecisionItem[] = data.records
    .filter(
      (record) =>
        record.center === "Executive" &&
        record.module === "Executive Affairs" &&
        !record.archived &&
        !sourceIds.has(record.id),
    )
    .map((record) => ({
      id: `record:${record.id}`,
      title: record.title,
      description: record.description,
      kind: String(record.fields.kind ?? "Decision"),
      status: ["Completed", "Approved"].includes(record.status)
        ? "Recorded"
        : "Open",
      center: "Executive",
      responsibleId: record.ownerId,
      priority: String(record.fields.priority ?? "Normal"),
      date: record.updatedAt,
      record,
      sourceRecordId: String(record.fields.sourceRecordId ?? "") || null,
      sourceTaskId: String(record.fields.sourceTaskId ?? "") || null,
    }));
  return [...requests, ...recorded].sort((a, b) => {
    const pending = (item: DecisionItem) =>
      ["Pending", "Open"].includes(item.status);
    return (
      Number(pending(b)) - Number(pending(a)) ||
      executivePriorities.indexOf(b.priority) -
        executivePriorities.indexOf(a.priority) ||
      b.date.localeCompare(a.date)
    );
  });
}
