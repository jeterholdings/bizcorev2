import { navigationWorkspace } from "./navigation-workspace";
import type { WorkRecord } from "../../lib/types";
export function executiveWorkspace() {
  const data = navigationWorkspace("EXECUTIVE", "Executive");
  const record = (
    id: string,
    module: string,
    title: string,
    fields: Record<string, string | number>,
    status = "Active",
  ): WorkRecord => ({
    id,
    module,
    title,
    fields,
    status,
    center: "Executive",
    businessId: data.activeBusinessId,
    ownerId: data.user.id,
    creatorId: data.user.id,
    description: "A measurable business outcome",
    dueDate: "2027-03-31T12:00:00.000Z",
    archived: false,
    version: 1,
    updatedAt: "2026-12-15T09:00:00.000Z",
  });
  data.records = [
    record("goal", "Business Strategy", "Increase retention", {
      target: "Retain 90% of customers",
      metric: "Customers renewing this quarter",
      progress: 35,
      priority: "High",
      linkedTaskIds: "My cross-center assignment",
    }),
    record("portfolio", "Business Portfolio", "Improve collections", {
      target: "Reduce overdue balance",
      metric: "Overdue receivables",
    }),
    record(
      "accountability",
      "Leadership & Accountability",
      "Improve accountability",
      { outcome: "Meet delivery commitments" },
    ),
    record(
      "brief",
      "Executive Affairs",
      "Approval source brief",
      { kind: "Decision", rationale: "Review the delivery plan" },
      "In review",
    ),
    record(
      "recorded",
      "Executive Affairs",
      "Focus on retention",
      {
        kind: "Decision",
        rationale: "Existing customers need attention",
        outcome: "Prioritize retention this quarter",
      },
      "Completed",
    ),
    record("open-decision", "Executive Affairs", "Choose a supplier", {
      kind: "Escalation",
      rationale: "Need another supplier",
      sourceTaskId: "My cross-center assignment",
    }),
  ];
  data.approvals = [
    {
      id: "approval",
      kind: "Approval",
      priority: "High",
      center: "Executive",
      title: "Approve the delivery plan",
      description: "Review the supporting brief",
      requesterId: "other",
      approverId: "me",
      recordId: "brief",
      status: "Pending",
      decisionNote: "",
      createdAt: "2026-12-15T09:00:00.000Z",
    },
    {
      id: "escalation",
      kind: "Escalation",
      priority: "Critical",
      center: "Operations",
      title: "Resolve a delivery delay",
      description: "Authorize a different supplier",
      requesterId: "other",
      approverId: "me",
      recordId: null,
      taskId: "My cross-center assignment",
      status: "Pending",
      decisionNote: "",
      createdAt: "2026-12-15T10:00:00.000Z",
    },
  ];
  data.notifications = [
    {
      id: "decision-notice",
      title: "Escalation requested: Resolve a delivery delay",
      approvalId: "escalation",
      taskId: "My cross-center assignment",
      readAt: null,
      createdAt: "2026-12-15T10:00:00.000Z",
    },
  ];
  return data;
}
