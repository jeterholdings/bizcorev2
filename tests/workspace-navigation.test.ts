import test from "node:test";
import assert from "node:assert/strict";
import {
  workspaceNavigation,
  workspaceAreaPages,
  sidebarWorkspaceGroups,
} from "../lib/workspace-navigation.ts";
test("Overview contains only its related views and all authorized modules remain reachable", () => {
  const pages = [
    "Overview",
    "Management Overview",
    "Leads",
    "Clients",
    "Tax Clients",
    "Tax Finance",
    "Content Calendar",
    "Payroll & Compensation",
    "Overview",
  ];
  const result = workspaceNavigation(pages, "Overview", "Executive");
  assert.deepEqual(result.active?.pages, ["Overview", "Management Overview"]);
  assert.deepEqual(
    new Set(result.groups.flatMap((g) => g.pages)),
    new Set(pages),
  );
  assert.equal(
    result.groups.flatMap((g) => g.pages).length,
    new Set(pages).size,
  );
});
test("CRM, finance and marketing keep distinct context", () => {
  const pages = [
    "Overview",
    "Leads",
    "Clients",
    "Tax Clients",
    "Tax Finance",
    "Content Calendar",
  ];
  assert.deepEqual(
    workspaceNavigation(pages, "Clients", "Executive").active?.pages,
    ["Leads", "Clients", "Tax Clients"],
  );
  assert.equal(
    workspaceNavigation(pages, "Tax Finance", "Executive").active?.label,
    "Finance",
  );
  assert.equal(
    workspaceNavigation(pages, "Content Calendar", "Marketing").active?.label,
    "Marketing",
  );
});
test("Navigation never introduces a page absent from business and role authorization", () => {
  const result = workspaceNavigation(
    ["Overview", "Clients"],
    "Clients",
    "Marketing",
  );
  assert.ok(!result.groups.flatMap((g) => g.pages).includes("Tax Clients"));
  assert.equal(
    workspaceNavigation(["Overview"], "Payroll & Compensation", "Technology")
      .active,
    undefined,
  );
});
test("Integration Controls belongs to CRM rather than a separate operations group", () => {
  const nav = workspaceNavigation(
    ["Overview", "Clients", "Integration Controls", "Team Portals"],
    "Integration Controls",
    "Executive",
  );
  assert.equal(nav.active?.label, "CRM");
  assert.ok(
    !nav.groups
      .find((g) => g.label === "Company operations")
      ?.pages.includes("Integration Controls"),
  );
});
test("every dropdown destination has a primary, CRM, or sidebar group home", () => {
  const pages = [
    ...new Set([
      ...Object.values(workspaceAreaPages).flat(),
      "Business Portfolio",
      "Payroll & Compensation",
      "Infrastructure",
    ]),
  ];
  const grouped = workspaceNavigation(pages, "Overview", "Executive").groups;
  const sidebar = sidebarWorkspaceGroups(pages, "Executive");
  const represented = [
    "Overview",
    "Management Overview",
    "Tasks & Workload",
    "Calendar",
    ...grouped.find((g) => g.label === "CRM")!.pages,
    ...sidebar.flatMap((g) => g.pages),
  ];
  assert.deepEqual(new Set(represented), new Set(pages));
  assert.equal(represented.length, new Set(pages).size);
  for (const page of [
    "Tax Finance",
    "Team Portals",
    "Company Communications",
    "Import Assignments",
    "Content Calendar",
    "Payroll & Compensation",
  ])
    assert.ok(sidebar.some((g) => g.pages.includes(page)));
});
test("sidebar groups never introduce owner or industry destinations absent from authorization", () => {
  const pages = [
    "Overview",
    "Management Overview",
    "Clients",
    "Leads",
    "Content Calendar",
  ];
  const shown = sidebarWorkspaceGroups(pages, "Marketing").flatMap(
    (g) => g.pages,
  );
  for (const page of [
    "Integration Controls",
    "Tax Finance",
    "Tax Clients",
    "Payroll & Compensation",
  ])
    assert.ok(!shown.includes(page));
  assert.ok(shown.includes("Content Calendar"));
});
