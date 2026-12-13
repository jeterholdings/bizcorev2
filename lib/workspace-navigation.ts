/** Navigation groups organize only the pages already authorized by the workspace. */
export const workspaceAreaPages = {
  Overview: ["Overview", "Management Overview"],
  CRM: [
    "Leads",
    "Clients",
    "Tax Clients",
    "Communication Log",
    "Service Workflows",
  ],
  Finance: [
    "Tax Finance",
    "Invoices & Reconciliation",
    "Integration Handoffs",
    "Finance Register",
    "Money & Investments",
  ],
  "Company operations": [
    "Team Portals",
    "Company Communications",
    "Integration Controls",
  ],
  "Work and planning": [
    "Tasks & Workload",
    "Cross-center Work",
    "Import Assignments",
    "Sprint Planning",
    "Projects & Initiatives",
    "Weekly Delivery",
    "Planning Horizon",
  ],
  Calendar: ["Calendar", "Calendar Planning"],
  Marketing: [
    "Content Calendar",
    "Email Marketing",
    "Social Marketing",
    "Marketing Tools",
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
} as const;
export function workspaceNavigation(
  pages: readonly string[],
  current: string,
  center: string,
) {
  const allowed = [...new Set(pages)];
  const groups = Object.entries(workspaceAreaPages)
    .map(([label, items]) => ({
      label,
      pages: allowed.filter((p) => (items as readonly string[]).includes(p)),
    }))
    .filter((g) => g.pages.length);
  const grouped = new Set(groups.flatMap((g) => g.pages));
  const remaining = allowed.filter((p) => !grouped.has(p));
  if (remaining.length)
    groups.push({ label: `${center} workspace`, pages: remaining });
  const active = groups.find((g) => g.pages.includes(current));
  return { groups, active };
}
