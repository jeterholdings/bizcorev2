import test from "node:test";
import assert from "node:assert/strict";
import { workspaceNavigation } from "../lib/workspace-navigation.ts";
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
