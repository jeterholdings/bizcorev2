import test from "node:test";
import assert from "node:assert/strict";
import {
  centerFunctionLinks,
  relatedFunction,
} from "../lib/role-navigation.ts";

test("HR functions omit deferred development and keep documents inside People", () => {
  const links = centerFunctionLinks("HR", [
    "Team",
    "Talent Management",
    "Workforce",
    "Payroll & Compensation",
    "Performance & Growth",
    "Policies & Documents",
  ]);
  assert.deepEqual(
    links.map((item) => item.label),
    ["People", "Hiring", "Availability", "Compensation"],
  );
  assert.deepEqual(links[0].related, ["Policies & Documents", "Team"]);
});
test("role navigation never adds unauthorized or disabled destinations", () => {
  for (const center of [
    "Executive",
    "HR",
    "Operations",
    "Marketing",
    "Finance",
    "Technology",
  ]) {
    assert.deepEqual(centerFunctionLinks(center, []), []);
    const allowed = [
      "Tasks & Workload",
      "Clients",
      "Processes & SOPs",
      "Finance Register",
    ];
    const links = centerFunctionLinks(center, allowed);
    assert.ok(
      links.every(
        (item) =>
          allowed.includes(item.page) &&
          item.related.every((page) => allowed.includes(page)),
      ),
    );
  }
});
test("marketing channel tools are nested inside one growth function", () => {
  const links = centerFunctionLinks("Marketing", [
    "Brand Portfolio",
    "Campaign Studio",
    "Content Studio",
    "Email Marketing",
    "Content Calendar",
    "Analytics & Insights",
  ]);
  assert.deepEqual(
    links.map((item) => item.label),
    ["Audience & offer", "Growth activities", "Results"],
  );
  assert.equal(links[1].related.length, 4);
});
test("tax tools are absent unless included by industry and role authorization", () => {
  assert.ok(
    !centerFunctionLinks("Operations", ["Tasks & Workload"]).some(
      (item) => item.label === "Tax delivery",
    ),
  );
  assert.deepEqual(
    centerFunctionLinks("Operations", ["Tax Clients", "Team Portals"])[0]
      .related,
    ["Tax Clients", "Team Portals"],
  );
  assert.ok(
    !centerFunctionLinks("Finance", ["Finance Register"]).some(
      (item) => item.label === "Tax finance",
    ),
  );
});
test("software development stays out of default Technology navigation", () => {
  const links = centerFunctionLinks("Technology", [
    "Infrastructure",
    "Technical Documentation",
    "Product Portfolio",
    "Sprint Planning",
    "Releases & Deployments",
    "Bugs & Incidents",
    "Tasks & Workload",
  ]);
  assert.deepEqual(
    links.map((item) => item.label),
    ["Tools & systems", "Support & maintenance"],
  );
});
test("Customers has one contextual group without introducing tax or integration tools", () => {
  assert.deepEqual(
    relatedFunction("Marketing", "Leads", [
      "Leads",
      "Clients",
      "Communication Log",
      "Tax Clients",
      "Integration Controls",
    ]),
    { label: "Customers", pages: ["Clients", "Leads", "Communication Log"] },
  );
});

test("executive goals do not duplicate finance or project destinations", () => {
  const goals = centerFunctionLinks("Executive", [
    "Business Strategy",
    "Money & Investments",
    "Projects & Initiatives",
  ]);
  assert.deepEqual(goals[0].related, ["Business Strategy"]);
});
