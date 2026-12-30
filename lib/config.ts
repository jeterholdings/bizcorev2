export const centers = [
  "Executive",
  "Operations",
  "Technology",
  "Marketing",
  "HR",
  "Finance",
] as const;
export const roles = [
  "EXECUTIVE",
  "OPERATIONS_MANAGER",
  "TECHNOLOGY_LEAD",
  "MARKETING_LEAD",
  "HR_MANAGER",
  "FINANCE_MANAGER",
  "TEAM_MEMBER",
] as const;
export const roleCenter: Record<string, string> = {
  EXECUTIVE: "Executive",
  OPERATIONS_MANAGER: "Operations",
  TECHNOLOGY_LEAD: "Technology",
  MARKETING_LEAD: "Marketing",
  HR_MANAGER: "HR",
  FINANCE_MANAGER: "Finance",
};
export const socialPlatforms = [
  "Instagram",
  "Facebook",
  "LinkedIn",
  "TikTok",
  "YouTube",
  "Email",
  "Website",
  "Other",
] as const;
export const modules: Record<string, string[]> = {
  Executive: [
    "Business Portfolio",
    "Money & Investments",
    "Business Strategy",
    "Leadership & Accountability",
    "Executive Affairs",
    "Projects & Initiatives",
  ],
  Operations: [
    "Business Operations",
    "Service Delivery",
    "Projects & Initiatives",
    "Processes & SOPs",
    "Meetings",
    "Training & Development",
    "Risks & Issues",
  ],
  Technology: [
    "Product Portfolio",
    "Sprint Planning",
    "Releases & Deployments",
    "Bugs & Incidents",
    "Technical Documentation",
    "Infrastructure",
    "System Access",
    "Technology Support",
  ],
  Marketing: [
    "Brand Portfolio",
    "Campaign Studio",
    "Content Studio",
    "Advertising & Growth",
    "Influencer Marketing",
    "Creative Library",
    "Analytics & Insights",
    "Content Plans",
    "Creator Deliverables",
    "Email Campaigns",
    "Email Templates",
  ],
  Finance: [
    "Finance Register",
    "Balances Due",
    "Cash Movements",
    "Budget Plans",
  ],
  HR: [
    "People Directory",
    "People Transitions",
    "Hiring Roles",
    "Talent Management",
    "Workforce",
    "Pay Arrangements",
    "Payroll & Compensation",
    "Performance & Growth",
    "Policies & Documents",
  ],
};
export type Field = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
  required?: boolean;
  linkedModule?: string;
};
export const moduleFields: Record<string, Field[]> = {
  "Money & Investments": [
    {
      key: "kind",
      label: "Record type",
      options: ["Budget", "Investment", "Revenue", "Expense", "Obligation"],
    },
    { key: "amount", label: "Amount (USD)", type: "number", required: true },
    { key: "period", label: "Reporting month", type: "month", required: true },
  ],
  "Business Strategy": [
    {
      key: "kind",
      label: "Type",
      options: ["Objective", "Opportunity", "Business plan", "Idea"],
    },
    { key: "target", label: "Measurable target" },
    { key: "progress", label: "Progress (%)", type: "number" },
  ],
  "Leadership & Accountability": [
    { key: "outcome", label: "Expected outcome" },
    { key: "rating", label: "Rating (1–5)", type: "number" },
  ],
  "Executive Affairs": [
    {
      key: "kind",
      label: "Type",
      options: ["Decision", "Risk", "Governance", "Escalation"],
    },
    { key: "rationale", label: "Rationale / mitigation", required: true },
  ],
  "Projects & Initiatives": [
    { key: "milestone", label: "Next milestone" },
    { key: "budget", label: "Budget (USD)", type: "number" },
    { key: "progress", label: "Progress (%)", type: "number" },
  ],
  "Business Portfolio": [
    { key: "target", label: "Business target" },
    { key: "metric", label: "Success metric" },
  ],
  "Business Operations": [
    { key: "department", label: "Department" },
    { key: "outcome", label: "Operating target" },
  ],
  "Service Delivery": [
    { key: "contactId", label: "Customer", type: "contact" },
    { key: "client", label: "Client / account", required: true },
    { key: "service", label: "Service", required: true },
    { key: "reference", label: "Case reference" },
  ],
  "Processes & SOPs": [
    {
      key: "steps",
      label: "Procedure steps",
      type: "textarea",
      required: true,
    },
    { key: "revision", label: "Revision", required: true },
  ],
  Meetings: [
    { key: "start", label: "Start", type: "datetime-local", required: true },
    { key: "end", label: "End", type: "datetime-local", required: true },
    { key: "location", label: "Location / meeting URL" },
    { key: "outcomes", label: "Agenda and outcomes", type: "textarea" },
  ],
  "Training & Development": [
    { key: "course", label: "Course / resource", required: true },
    { key: "hours", label: "Training hours", type: "number" },
    { key: "evidence", label: "Completion evidence URL", type: "url" },
  ],
  "Risks & Issues": [
    {
      key: "severity",
      label: "Severity",
      options: ["Low", "Medium", "High", "Critical"],
    },
    { key: "mitigation", label: "Mitigation", required: true },
  ],
  "Product Portfolio": [
    {
      key: "stage",
      label: "Stage",
      options: ["Discovery", "Development", "Testing", "Live", "Retired"],
    },
    { key: "repository", label: "Repository URL", type: "url" },
    { key: "roadmap", label: "Roadmap", type: "textarea" },
  ],
  "Sprint Planning": [
    { key: "start", label: "Sprint start", type: "date", required: true },
    { key: "end", label: "Sprint end", type: "date", required: true },
    { key: "capacity", label: "Capacity (hours)", type: "number" },
    { key: "goal", label: "Sprint goal", required: true },
  ],
  "Releases & Deployments": [
    { key: "version", label: "Release version", required: true },
    {
      key: "environment",
      label: "Environment",
      options: ["Development", "Staging", "Production"],
    },
    {
      key: "checks",
      label: "Verification and rollback plan",
      type: "textarea",
      required: true,
    },
    { key: "url", label: "Deployment URL", type: "url" },
  ],
  "Bugs & Incidents": [
    {
      key: "severity",
      label: "Severity",
      options: ["Low", "Medium", "High", "Critical"],
    },
    {
      key: "reproduction",
      label: "Reproduction / incident timeline",
      type: "textarea",
      required: true,
    },
    { key: "resolution", label: "Resolution", type: "textarea" },
  ],
  "Technical Documentation": [
    { key: "url", label: "Document URL", type: "url" },
    {
      key: "content",
      label: "Document content",
      type: "textarea",
      required: true,
    },
  ],
  Infrastructure: [
    { key: "provider", label: "Provider", required: true },
    { key: "environment", label: "Environment" },
    { key: "cost", label: "Monthly cost (USD)", type: "number" },
    { key: "renewal", label: "Renewal date", type: "date" },
  ],
  "Brand Portfolio": [
    { key: "audience", label: "Audience", required: true },
    { key: "positioning", label: "Positioning", required: true },
    { key: "voice", label: "Brand voice" },
    { key: "website", label: "Website URL", type: "url" },
  ],
  "Campaign Studio": [
    { key: "objective", label: "Objective", required: true },
    { key: "channel", label: "Channels" },
    { key: "budget", label: "Budget (USD)", type: "number" },
    { key: "target", label: "Target conversions", type: "number" },
  ],
  "Content Studio": [
    {
      key: "channel",
      label: "Channel",
      options: [
        "Instagram",
        "TikTok",
        "LinkedIn",
        "Facebook",
        "YouTube",
        "Email",
        "Website",
        "Other",
      ],
    },
    { key: "copy", label: "Content copy", type: "textarea", required: true },
    { key: "asset", label: "Asset URL", type: "url" },
    {
      key: "published",
      label: "Published URL (enter after publishing)",
      type: "url",
    },
  ],
  "Advertising & Growth": [
    { key: "platform", label: "Platform", required: true },
    { key: "spend", label: "Actual spend (USD)", type: "number" },
    { key: "impressions", label: "Impressions", type: "number" },
    { key: "clicks", label: "Clicks", type: "number" },
    { key: "conversions", label: "Conversions", type: "number" },
  ],
  "Influencer Marketing": [
    { key: "contact", label: "Contact email", type: "email" },
    { key: "deliverables", label: "Agreed deliverables", required: true },
    { key: "fee", label: "Fee (USD)", type: "number" },
    { key: "url", label: "Portfolio URL", type: "url" },
  ],
  "Creative Library": [
    { key: "url", label: "Asset URL", type: "url", required: true },
    { key: "rights", label: "Usage rights", required: true },
    { key: "format", label: "Format" },
  ],
  "Analytics & Insights": [
    { key: "period", label: "Reporting month", type: "month", required: true },
    { key: "revenue", label: "Attributed revenue (USD)", type: "number" },
    { key: "leads", label: "Leads", type: "number" },
    { key: "source", label: "Measurement source", required: true },
  ],
  "Talent Management": [
    { key: "candidate", label: "Candidate name", required: true },
    { key: "email", label: "Candidate email", type: "email", required: true },
    { key: "position", label: "Position", required: true },
    {
      key: "stage",
      label: "Stage",
      options: [
        "Applied",
        "Screening",
        "Interview",
        "Offer",
        "Hired",
        "Rejected",
      ],
    },
  ],
  Workforce: [
    { key: "employeeId", label: "Team member", type: "user", required: true },
    {
      key: "kind",
      label: "Type",
      options: ["Leave request", "Schedule", "Attendance"],
    },
    { key: "start", label: "Start date", type: "date", required: true },
    { key: "end", label: "End date", type: "date", required: true },
    { key: "hours", label: "Hours", type: "number" },
  ],
  "Payroll & Compensation": [
    { key: "employeeId", label: "Team member", type: "user", required: true },
    {
      key: "kind",
      label: "Type",
      options: ["Compensation rate", "Payroll calculation", "Payment record"],
    },
    {
      key: "period",
      label: "Period / effective date",
      type: "date",
      required: true,
    },
    { key: "rate", label: "Hourly rate (USD)", type: "number", required: true },
    { key: "hours", label: "Hours", type: "number", required: true },
    { key: "reference", label: "Payment reference (record only)" },
  ],
  "Performance & Growth": [
    { key: "employeeId", label: "Team member", type: "user", required: true },
    { key: "period", label: "Review month", type: "month", required: true },
    { key: "rating", label: "Rating (1–5)", type: "number", required: true },
    {
      key: "goals",
      label: "Development goals",
      type: "textarea",
      required: true,
    },
  ],
  "Policies & Documents": [
    {
      key: "content",
      label: "Policy / document text",
      type: "textarea",
      required: true,
    },
    { key: "revision", label: "Revision", required: true },
    { key: "url", label: "Source URL", type: "url" },
  ],
};
// Preserve legacy goal modules while giving all goals the same planning fields.
for (const module of [
  "Business Strategy",
  "Business Portfolio",
  "Leadership & Accountability",
]) {
  const common: Field[] = [
    { key: "target", label: "Measurable target" },
    { key: "metric", label: "Success measure" },
    { key: "progress", label: "Reported progress (%)", type: "number" },
    {
      key: "priority",
      label: "Priority",
      options: ["Low", "Normal", "High", "Critical"],
    },
    { key: "linkedTaskIds", label: "Linked assignments", type: "task-links" },
    {
      key: "linkedInitiativeIds",
      label: "Linked initiatives",
      type: "initiative-links",
    },
  ];
  moduleFields[module].push(
    ...common.filter(
      (field) =>
        !moduleFields[module].some((existing) => existing.key === field.key),
    ),
  );
}
moduleFields["Executive Affairs"].push(
  { key: "outcome", label: "Decision outcome", type: "textarea" },
  {
    key: "priority",
    label: "Priority",
    options: ["Low", "Normal", "High", "Critical"],
  },
  { key: "sourceRecordId", label: "Source record", type: "record-link" },
  { key: "sourceTaskId", label: "Source assignment", type: "task-link" },
);
for (const module of ["Business Operations", "Service Delivery"])
  moduleFields[module].push({
    key: "linkedTaskIds",
    label: "Supporting assignments",
    type: "task-links",
  });
moduleFields["Projects & Initiatives"].push(
  { key: "milestones", label: "Milestones", type: "milestones" },
  { key: "linkedTaskIds", label: "Supporting assignments", type: "task-links" },
);
moduleFields["Processes & SOPs"].push(
  { key: "roles", label: "Responsible roles" },
  { key: "documentation", label: "Supporting document URL", type: "url" },
  {
    key: "evidenceRequired",
    label: "Require step evidence",
    options: ["No", "Yes"],
  },
);
moduleFields["Risks & Issues"].push(
  { key: "kind", label: "Type", options: ["Issue", "Risk"] },
  {
    key: "resolution",
    label: "Resolution or closure rationale",
    type: "textarea",
  },
  { key: "reviewOn", label: "Next review", type: "date" },
  { key: "linkedTaskIds", label: "Affected assignments", type: "task-links" },
  {
    key: "projectId",
    label: "Affected project",
    linkedModule: "Projects & Initiatives",
  },
);
export const taskStatuses = [
  "To do",
  "In progress",
  "Blocked",
  "In review",
  "Done",
  "Cancelled",
];
export const recordStatuses = [
  "Draft",
  "Active",
  "In review",
  "Approved",
  "Rejected",
  "Completed",
];
export type CenterPermission = {
  view?: boolean;
  create?: boolean;
  edit?: boolean;
  approve?: boolean;
  administer?: boolean;
  scope?: "own" | "assigned" | "team" | "business";
};
export type Actor = {
  centerPermissions?: Record<string, CenterPermission>;
  teamIds?: string[];
  id: string;
  role: string;
  center: string;
  centerAccess?: string[];
};
export const isExecutive = (u: Actor) => u.role === "EXECUTIVE";
export const canAction = (
  u: Actor,
  c: string,
  action: "view" | "create" | "edit" | "approve" | "administer",
) =>
  u.centerPermissions?.[c]?.view !== false &&
  u.centerPermissions?.[c]?.[action] !== false;
export const scopeAllows = (
  u: Actor,
  c: string,
  r: {
    ownerId?: string;
    creatorId?: string;
    assigneeId?: string;
    assigneeIds?: string[];
  },
) => {
  const scope = u.centerPermissions?.[c]?.scope;
  if (!scope || scope === "business") return true;
  if (scope === "own") return r.ownerId === u.id || r.creatorId === u.id;
  if (scope === "assigned")
    return (
      r.ownerId === u.id ||
      r.assigneeId === u.id ||
      !!r.assigneeIds?.includes(u.id)
    );
  return [u.id, ...(u.teamIds ?? [])].some((id) =>
    [r.ownerId, r.assigneeId, r.creatorId, ...(r.assigneeIds ?? [])].includes(
      id,
    ),
  );
};
export const canCenter = (u: Actor, c: string) =>
  canAction(u, c, "view") &&
  (isExecutive(u) || u.center === c || !!u.centerAccess?.includes(c));
export const manages = (u: Actor) => u.role !== "TEAM_MEMBER";
/** Shared task visibility has no assignment or onboarding-date restriction.
 * Explicit owner-configured view/scope restrictions still apply. */
export const canViewTask = (
  u: Actor,
  t: {
    center: string;
    assigneeId: string;
    assigneeIds?: string[];
    creatorId: string;
  },
) =>
  isExecutive(u) ||
  (canAction(u, t.center, "view") && scopeAllows(u, t.center, t));

export const canTask = (
  u: Actor,
  t: {
    center: string;
    assigneeId: string;
    assigneeIds?: string[];
    creatorId: string;
  },
) =>
  canAction(u, t.center, "view") &&
  scopeAllows(u, t.center, t) &&
  (isExecutive(u) ||
    t.assigneeId === u.id ||
    !!t.assigneeIds?.includes(u.id) ||
    (manages(u) &&
      [t.assigneeId, ...(t.assigneeIds ?? [])].some((id) =>
        u.teamIds?.includes(id),
      )) ||
    t.creatorId === u.id ||
    (manages(u) &&
      (canCenter(u, t.center) ||
        (u.role === "OPERATIONS_MANAGER" &&
          !["Executive", "HR", "Finance"].includes(t.center)))));

moduleFields["Finance Register"] = moduleFields["Money & Investments"];
moduleFields["Brand Portfolio"].push(
  { key: "logo", label: "Logo URL", type: "url" },
  { key: "brandKit", label: "Brand kit / editable design URL", type: "url" },
);
moduleFields["Content Studio"].push(
  {
    key: "assetType",
    label: "Asset format",
    options: ["Image", "Video", "Link"],
  },
  { key: "hashtags", label: "Hashtags" },
  { key: "leadMagnet", label: "Lead magnet URL", type: "url" },
  { key: "cta", label: "Call to action / keyword" },
  { key: "editable", label: "Editable design URL", type: "url" },
  {
    key: "reviewStage",
    label: "Review stage",
    options: ["Script", "Finished creative"],
  },
  {
    key: "scheduledAt",
    label: "Planned posting time (optional)",
    type: "datetime-local",
  },
  {
    key: "publicationStatus",
    label: "Publication plan",
    options: ["Draft", "Scheduled"],
  },
);
moduleFields["Influencer Marketing"].push(
  { key: "social", label: "Social profile URL", type: "url" },
  { key: "video", label: "Delivered video URL", type: "url" },
  { key: "views", label: "Video views", type: "number" },
  { key: "engagements", label: "Engagements", type: "number" },
  { key: "paid", label: "Amount paid (USD)", type: "number" },
  { key: "paymentReference", label: "Payment reference" },
);
moduleFields["Campaign Studio"].push(
  { key: "audience", label: "Target audience" },
  { key: "offer", label: "Offer" },
  { key: "brand", label: "Brand profile", linkedModule: "Brand Portfolio" },
);
moduleFields["Content Studio"].push(
  { key: "pillar", label: "Content pillar" },
  { key: "plannedOn", label: "Planned post date", type: "date" },
  { key: "platforms", label: "Platforms", type: "platforms" },
  { key: "campaign", label: "Campaign", linkedModule: "Campaign Studio" },
  {
    key: "plan",
    label: "Content calendar plan",
    linkedModule: "Content Plans",
  },
  { key: "expiresOn", label: "Content expires on", type: "date" },
);
moduleFields["Content Plans"] = [
  { key: "start", label: "First day", type: "date", required: true },
  { key: "end", label: "Last day", type: "date", required: true },
];
moduleFields["Influencer Marketing"].push(
  { key: "youtube", label: "YouTube profile", type: "url" },
  {
    key: "rate",
    label: "Requested rate per deliverable (USD)",
    type: "number",
  },
  { key: "perMonth", label: "Deliverables per month", type: "number" },
);
moduleFields["Creator Deliverables"] = [
  {
    key: "creator",
    label: "Creator profile",
    linkedModule: "Influencer Marketing",
    required: true,
  },
  { key: "campaign", label: "Campaign", linkedModule: "Campaign Studio" },
  { key: "asset", label: "Delivered asset URL", type: "url" },
  { key: "views", label: "Views", type: "number" },
  { key: "engagements", label: "Engagements", type: "number" },
  { key: "paid", label: "Amount paid (USD)", type: "number" },
  { key: "paymentReference", label: "Payment reference" },
];
const emailContentFields: Field[] = [
  { key: "subject", label: "Subject", required: true },
  { key: "preview", label: "Inbox preview text" },
  { key: "body", label: "Email body", type: "textarea", required: true },
  { key: "cta", label: "Button label" },
  { key: "ctaUrl", label: "Button URL", type: "url" },
];
moduleFields["Email Templates"] = emailContentFields;
moduleFields["Email Campaigns"] = [
  ...emailContentFields,
  {
    key: "audience",
    label: "Audience",
    options: [
      "All subscribed contacts",
      "Subscribed leads",
      "Subscribed clients",
      "Subscribed TaxCore clients",
    ],
    required: true,
  },
];
export const guidedMarketingModules = [
  "Content Plans",
  "Creator Deliverables",
  "Email Campaigns",
  "Email Templates",
];
export const availableCenters = (u: Actor) =>
  centers.filter((c) => canCenter(u, c));
export const crmAccess = (u: Actor) =>
  canCenter(u, "Operations") || canCenter(u, "Marketing");
export const serviceAccess = (u: Actor) => canCenter(u, "Operations");
export const financeAccess = (u: Actor) => canCenter(u, "Finance");

moduleFields["Content Studio"] = moduleFields["Content Studio"].filter(
  (f) => !["published", "publicationStatus"].includes(f.key),
);

moduleFields["Brand Portfolio"].push(
  { key: "needs", label: "Customer needs", type: "textarea" },
  { key: "offer", label: "Offer", type: "textarea" },
  { key: "evidence", label: "Audience research / evidence", type: "textarea" },
);
moduleFields["Campaign Studio"].push(
  {
    key: "activityKind",
    label: "Activity type",
    options: [
      "Campaign",
      "Event",
      "Partnership",
      "Referral",
      "Community",
      "Other",
    ],
  },
  { key: "successMeasure", label: "Success measure" },
);
moduleFields["Analytics & Insights"].push(
  {
    key: "campaign",
    label: "Growth activity",
    linkedModule: "Campaign Studio",
  },
  { key: "metric", label: "Outcome measure" },
  { key: "unit", label: "Unit" },
  { key: "actual", label: "Reported result", type: "number" },
  { key: "target", label: "Target", type: "number" },
  {
    key: "attribution",
    label: "Attribution method / limitations",
    type: "textarea",
  },
);

moduleFields["Infrastructure"].push(
  { key: "purpose", label: "Business purpose", type: "textarea" },
  {
    key: "category",
    label: "Type",
    options: ["Software", "Service", "Equipment", "Other"],
  },
  {
    key: "financeRecord",
    label: "Financial record",
    linkedModule: "Finance Register",
  },
);
moduleFields["People Directory"] = [
  {
    key: "relationship",
    label: "Relationship",
    options: ["Employee", "Contractor", "Temporary", "Other"],
    required: true,
  },
  { key: "email", label: "Contact email", type: "email" },
  { key: "position", label: "Position / responsibilities" },
  { key: "department", label: "Department" },
  { key: "startsOn", label: "Start date", type: "date" },
  { key: "endsOn", label: "End date", type: "date" },
  { key: "userId", label: "Optional BizCore account", type: "user" },
];
moduleFields["People Transitions"] = [
  {
    key: "person",
    label: "Person",
    linkedModule: "People Directory",
    required: true,
  },
  {
    key: "kind",
    label: "Transition",
    options: ["Onboarding", "Offboarding"],
    required: true,
  },
  {
    key: "checklist",
    label: "Required steps",
    type: "textarea",
    required: true,
  },
  {
    key: "linkedTaskIds",
    label: "Assigned transition work",
    type: "task-links",
  },
  { key: "documents", label: "Restricted document reference", type: "url" },
  {
    key: "accessStatus",
    label: "Access administration",
    options: ["Not required", "Requested", "Confirmed"],
  },
  {
    key: "confirmation",
    label: "Confirmation / completion evidence",
    type: "textarea",
  },
];
moduleFields["System Access"] = [
  {
    key: "system",
    label: "Tool or system",
    linkedModule: "Infrastructure",
    required: true,
  },
  { key: "person", label: "Person", type: "user", required: true },
  {
    key: "kind",
    label: "Action",
    options: [
      "Request access",
      "Review access",
      "Remove access",
      "Security concern",
    ],
    required: true,
  },
  {
    key: "externalStatus",
    label: "External change",
    options: ["Requested", "In progress", "Confirmed", "Not required"],
    required: true,
  },
  {
    key: "confirmation",
    label: "Provider confirmation / evidence",
    type: "textarea",
  },
  { key: "reviewOn", label: "Review date", type: "date" },
  { key: "linkedTaskIds", label: "Supporting work", type: "task-links" },
];
moduleFields["Technology Support"] = [
  {
    key: "system",
    label: "Affected system",
    linkedModule: "Infrastructure",
    required: true,
  },
  {
    key: "kind",
    label: "Type",
    options: ["Problem", "Interruption", "Maintenance"],
    required: true,
  },
  {
    key: "severity",
    label: "Priority",
    options: ["Low", "Normal", "High", "Critical"],
  },
  {
    key: "resolution",
    label: "Resolution / maintenance outcome",
    type: "textarea",
  },
  { key: "linkedTaskIds", label: "Supporting work", type: "task-links" },
  {
    key: "issue",
    label: "Significant operational issue",
    linkedModule: "Risks & Issues",
  },
];

moduleFields["Finance Register"].push(
  { key: "counterparty", label: "Counterparty" },
  { key: "supportingDocument", label: "Supporting document", type: "url" },
);
moduleFields["Balances Due"] = [
  {
    key: "direction",
    label: "Balance type",
    options: ["Receivable", "Payable"],
    required: true,
  },
  { key: "counterparty", label: "Counterparty", required: true },
  { key: "amount", label: "Amount owed (USD)", type: "number", required: true },
  {
    key: "incomeExpense",
    label: "Related earned / incurred record",
    linkedModule: "Finance Register",
  },
  { key: "reference", label: "Supporting reference", required: true },
  { key: "document", label: "Optional invoice / bill document", type: "url" },
];
moduleFields["Cash Movements"] = [
  {
    key: "direction",
    label: "Cash direction",
    options: ["In", "Out"],
    required: true,
  },
  { key: "amount", label: "Amount (USD)", type: "number", required: true },
  { key: "date", label: "Movement date", type: "date", required: true },
  { key: "account", label: "Cash / bank account", required: true },
  {
    key: "reference",
    label: "Unique payment / opening balance reference",
    required: true,
  },
  { key: "counterparty", label: "Counterparty" },
  {
    key: "incomeExpense",
    label: "Earned / incurred source",
    linkedModule: "Finance Register",
  },
  {
    key: "balance",
    label: "Optional outstanding balance",
    linkedModule: "Balances Due",
  },
  { key: "statementReference", label: "Reconciled statement reference" },
  { key: "reconciledOn", label: "Reconciled date", type: "date" },
];
moduleFields["Budget Plans"] = [
  { key: "period", label: "Budget month", type: "month", required: true },
  {
    key: "amount",
    label: "Spending plan (USD)",
    type: "number",
    required: true,
  },
  {
    key: "scope",
    label: "Comparison scope",
    options: ["All expenses"],
    required: true,
  },
];

moduleFields["Pay Arrangements"] = [
  {
    key: "person",
    label: "Person",
    linkedModule: "People Directory",
    required: true,
  },
  {
    key: "basis",
    label: "Pay basis",
    options: ["Salary", "Hourly", "Contract", "Other"],
    required: true,
  },
  {
    key: "amount",
    label: "Agreed amount (USD)",
    type: "number",
    required: true,
  },
  { key: "frequency", label: "Period / terms", required: true },
  { key: "effectiveOn", label: "Effective date", type: "date", required: true },
  { key: "endsOn", label: "End date", type: "date" },
  {
    key: "changeReason",
    label: "Change reason",
    type: "textarea",
    required: true,
  },
  { key: "financeReference", label: "Finance handoff reference" },
];

moduleFields["Hiring Roles"] = [
  { key: "department", label: "Department" },
  {
    key: "requirements",
    label: "Role requirements",
    type: "textarea",
    required: true,
  },
  { key: "openings", label: "Openings", type: "number" },
];
moduleFields["Talent Management"].push(
  { key: "role", label: "Open role", linkedModule: "Hiring Roles" },
  { key: "interviewOn", label: "Interview date", type: "date" },
  { key: "interviewNotes", label: "Interview notes", type: "textarea" },
  { key: "offer", label: "Offer terms", type: "textarea" },
);
moduleFields["People Directory"].push({
  key: "sourceCandidate",
  label: "Hiring source",
  linkedModule: "Talent Management",
});
moduleFields["Workforce"]
  .find((f) => f.key === "kind")!
  .options!.push("Absence");

moduleFields["System Access"].find((f) => f.key === "person")!.required = false;
moduleFields["System Access"].find((f) => f.key === "person")!.label =
  "Optional BizCore account";
moduleFields["System Access"].push({
  key: "worker",
  label: "Working profile (including people without logins)",
  type: "worker",
});
