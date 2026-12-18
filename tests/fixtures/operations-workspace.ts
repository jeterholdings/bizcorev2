import { navigationWorkspace } from "./navigation-workspace";
import type { WorkRecord } from "../../lib/types";
export function operationsWorkspace() {
  const data = navigationWorkspace("OPERATIONS_MANAGER", "Operations");
  data.users.push(
    {
      ...data.user,
      id: "owner",
      name: "Business owner",
      role: "EXECUTIVE",
      center: "Executive",
    },
    {
      ...data.user,
      id: "member",
      name: "Operations member",
      role: "TEAM_MEMBER",
      center: "Operations",
    },
    {
      ...data.user,
      id: "tech",
      name: "Technical member",
      role: "TEAM_MEMBER",
      center: "Technology",
    },
  );
  const record = (
    id: string,
    module: string,
    title: string,
    fields: Record<string, string | number>,
    center = "Operations",
  ): WorkRecord => ({
    id,
    module,
    title,
    fields,
    center,
    ownerId: "me",
    creatorId: "me",
    businessId: data.activeBusinessId,
    description: "A clear operating outcome",
    dueDate: "2027-03-31T12:00:00.000Z",
    status: "Active",
    archived: false,
    version: 1,
    updatedAt: "2026-12-15T09:00:00.000Z",
  });
  data.records = [
    record(
      "project",
      "Projects & Initiatives",
      "Launch the new service",
      {
        budget: 1000,
        progress: 25,
        linkedTaskIds: "My cross-center assignment",
        milestones: JSON.stringify([
          {
            id: "plan",
            title: "Agree the plan",
            dueDate: "2027-01-01",
            done: true,
            dependsOn: "",
          },
          {
            id: "launch",
            title: "Launch",
            dueDate: "2027-03-01",
            done: false,
            dependsOn: "plan",
          },
        ]),
      },
      "Executive",
    ),
    record("process", "Processes & SOPs", "Check a delivery", {
      steps: "Confirm the request\nCheck the result",
      revision: "1",
      roles: "Delivery owner",
      evidenceRequired: "Yes",
    }),
    record("issue", "Risks & Issues", "Supplier delay", {
      kind: "Issue",
      severity: "High",
      mitigation: "Find another supplier",
      projectId: "project",
      linkedTaskIds: "My cross-center assignment",
    }),
    record("delivery", "Business Operations", "Complete the operating review", {
      outcome: "Confirm next week's commitments",
      linkedTaskIds: "My cross-center assignment",
    }),
  ];
  data.tasks.push({
    ...data.tasks[1],
    id: "run",
    title: "Run the delivery check",
    center: "Technology",
    assigneeId: "tech",
    processRecordId: "process",
    processRevision: "1",
    processContext: {
      instructions: "Follow the saved instructions",
      roles: "Delivery owner",
    },
    processSteps: [
      {
        id: "step-1",
        position: 0,
        title: "Confirm the request",
        done: false,
        evidence: "",
        requiresEvidence: true,
      },
      {
        id: "step-2",
        position: 1,
        title: "Check the result",
        done: false,
        evidence: "",
        requiresEvidence: true,
      },
    ],
  });
  data.contacts = [
    {
      id: "customer",
      businessId: data.activeBusinessId,
      name: "Example customer",
      email: "customer@example.test",
      phone: "",
      stage: "Client",
      marketingOptIn: false,
      taxcoreAudience: false,
      source: "Manual",
      ownerId: "me",
      followUpAt: null,
      notes: "",
      version: 1,
      archived: false,
      communications: [],
    },
  ];
  data.serviceCases = [
    {
      id: "case",
      contactId: "customer",
      title: "Support Example customer",
      ownerId: "me",
      steps: [
        {
          id: "case-step",
          title: "Confirm the request",
          requiresEvidence: false,
        },
      ],
      progress: {},
      status: "Open",
      version: 1,
      attachments: [],
    },
  ];
  return data;
}
