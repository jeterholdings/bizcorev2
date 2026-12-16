import test from "node:test";
import assert from "node:assert/strict";
import {
  initialWorkspaceConfig,
  moduleEnabled,
} from "../lib/workspace-capabilities";
import { canAction, canCenter, scopeAllows } from "../lib/config";
import { previousResult } from "../lib/marketing-results";
import type { WorkRecord } from "../lib/types";
test("profile defaults are reviewable and role restrictions never add centers", () => {
  const config = initialWorkspaceConfig({
    teamSize: "Solo",
    operatingModel: "Online",
  });
  assert.equal(moduleEnabled(config, "Talent Management"), false);
  assert.equal(moduleEnabled(config, "Email Marketing"), true);
  const actor = {
    id: "a",
    role: "TEAM_MEMBER",
    center: "HR",
    centerPermissions: {
      HR: { edit: false, scope: "team" as const },
      Finance: { view: true },
    },
    teamIds: ["b"],
  };
  assert.equal(canAction(actor, "HR", "edit"), false);
  assert.equal(canCenter(actor, "Finance"), false);
  assert.equal(scopeAllows(actor, "HR", { ownerId: "b" }), true);
  assert.equal(scopeAllows(actor, "HR", { ownerId: "c" }), false);
});
test("result trends compare the same activity, measure and unit only", () => {
  const r = (
    id: string,
    period: string,
    actual: number,
    unit = "bookings",
    campaign = "event",
  ): WorkRecord => ({
    id,
    module: "Analytics & Insights",
    center: "Marketing",
    title: id,
    description: "",
    ownerId: "a",
    creatorId: "a",
    businessId: "biz",
    status: "Active",
    dueDate: null,
    fields: { period, actual, unit, campaign, metric: "Consultations" },
    version: 1,
    archived: false,
    updatedAt: "2027-01-01",
  });
  const now = r("now", "2027-02", 7);
  assert.equal(
    previousResult(now, [
      r("previous", "2027-01", 4),
      r("wrong-unit", "2027-01", 99, "USD"),
      r("wrong-campaign", "2027-01", 12, "bookings", "other"),
    ])?.id,
    "previous",
  );
});
