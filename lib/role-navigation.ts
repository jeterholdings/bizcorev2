/** Presentation only: callers must supply destinations authorized for the business. */
export type FunctionLink = { page: string; label: string; related: string[] };
const functions: Record<string, { label: string; pages: string[] }[]> = {
  Executive: [
    {
      label: "Goals & priorities",
      pages: [
        "Business Strategy",
        "Business Portfolio",
        "Leadership & Accountability",
      ],
    },
    { label: "Decisions", pages: ["Approvals", "Executive Affairs"] },
  ],
  Operations: [
    {
      label: "Work & delivery",
      pages: [
        "Tasks & Workload",
        "Business Operations",
        "Service Delivery",
        "Service Workflows",
        "Projects & Initiatives",
        "Cross-center Work",
        "Weekly Delivery",
        "Planning Horizon",
        "Import Assignments",
      ],
    },
    { label: "Processes", pages: ["Processes & SOPs"] },
    { label: "Issues & risks", pages: ["Risks & Issues"] },
    {
      label: "Tax delivery",
      pages: ["Tax Clients", "Team Portals", "ATD Operations"],
    },
  ],
  Marketing: [
    { label: "Audience & offer", pages: ["Brand Portfolio"] },
    {
      label: "Growth activities",
      pages: [
        "Campaign Studio",
        "Content Studio",
        "Advertising & Growth",
        "Influencer Marketing",
        "Creative Library",
        "Content Calendar",
        "Email Marketing",
        "Marketing Tools",
      ],
    },
    { label: "Results", pages: ["Analytics & Insights"] },
  ],
  HR: [
    {
      label: "People",
      pages: [
        "People Directory",
        "People Transitions",
        "Policies & Documents",
        "Team",
      ],
    },
    { label: "Hiring", pages: ["Talent Management", "Hiring Roles"] },
    { label: "Availability", pages: ["Workforce"] },
    {
      label: "Compensation",
      pages: ["Pay Arrangements", "Payroll & Compensation"],
    },
  ],
  Finance: [
    {
      label: "Income & expenses",
      pages: ["Finance Register", "Money & Investments"],
    },
    {
      label: "Receivables & payables",
      pages: [
        "Balances Due",
        "Invoices & Reconciliation",
        "Integration Handoffs",
      ],
    },
    { label: "Cash & budgets", pages: ["Cash Movements", "Budget Plans"] },
    { label: "Tax finance", pages: ["Tax Finance"] },
    { label: "Reports", pages: ["Reports"] },
  ],
  Technology: [
    {
      label: "Tools & systems",
      pages: ["Infrastructure", "Technical Documentation"],
    },
    { label: "Access & security", pages: ["System Access"] },
    {
      label: "Support & maintenance",
      pages: ["Technology Support", "Bugs & Incidents", "Tasks & Workload"],
    },
  ],
};
export const customerPages = ["Clients", "Leads", "Communication Log"];
export function centerFunctionLinks(
  center: string,
  authorized: readonly string[],
): FunctionLink[] {
  return (functions[center] ?? []).flatMap((item) => {
    const related = item.pages.filter((page) => authorized.includes(page));
    return related.length
      ? [{ page: related[0], label: item.label, related }]
      : [];
  });
}
export function relatedFunction(
  center: string,
  current: string,
  authorized: readonly string[],
) {
  if (customerPages.includes(current)) {
    return {
      label: "Customers",
      pages: customerPages.filter((p) => authorized.includes(p)),
    };
  }
  const match = centerFunctionLinks(center, authorized).find((item) =>
    item.related.includes(current),
  );
  return match ? { label: match.label, pages: match.related } : undefined;
}
