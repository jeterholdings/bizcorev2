import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCeoDashboard, verifyCeoIdentity } from "../lib/atd-ceo-contract";
const fixture = () =>
  JSON.parse(
    fs.readFileSync(
      new URL("./fixtures/atd-ceo/dashboard.json", import.meta.url),
      "utf8",
    ),
  );
const identity = {
  tenantId: "demo-tenant",
  businessId: "00000000-0000-4000-8000-000000000002",
  actorMappingId: "00000000-0000-4000-8000-000000000003",
  membershipId: "demo-ceo",
};
test("CEO projection preserves source cents and full totals while discarding unapproved fields", () => {
  const raw = fixture();
  raw.token = "private";
  raw.financials.records[0].metadata = { private: "hidden" };
  const view = parseCeoDashboard(raw, identity);
  assert.equal(view.financials.earningsCents, 100000);
  assert.equal(view.financials.allTimeCollectionsCents, 240000);
  assert.equal(
    view.financials.fees.reduce((sum, row) => sum + row.cents, 0),
    7500,
  );
  assert.equal(
    view.workspace.statuses.reduce((sum, row) => sum + row.count, 0),
    5,
  );
  assert.equal(view.workspace.attentionCount, 1);
  assert.equal(view.workspace.attention[0].issues.length, 2);
  assert(!JSON.stringify(view).includes("private"));
});
test("CEO identity rejects mismatched tenant, business, mapping, member, role and protocol", () => {
  for (const field of ["tenantId", "businessId", "actorMappingId"]) {
    const raw = fixture();
    raw[field] = "wrong";
    assert.throws(() => verifyCeoIdentity(raw, identity));
  }
  for (const change of [{ membershipId: "other" }, { role: "TAX_DOCTOR" }]) {
    const raw = fixture();
    Object.assign(raw.actor, change);
    assert.throws(() => verifyCeoIdentity(raw, identity));
  }
  const raw = fixture();
  raw.protocolVersion = 1;
  assert.throws(() => verifyCeoIdentity(raw, identity));
});
test("CEO dashboard rejects malformed money, invalid dates, wrong schema and oversized previews", () => {
  for (const mutate of [
    (r: any) => (r.financials.earningsCents = 1.5),
    (r: any) => (r.financials.earningsCents = Number.MAX_SAFE_INTEGER + 1),
    (r: any) => (r.financials.year = 2024),
    (r: any) => (r.generatedAt = "invalid"),
    (r: any) => (r.schemaVersion = 2),
    (r: any) => (r.resource = "finance"),
    (r: any) =>
      (r.workspace.attention = Array(6).fill(r.workspace.attention[0])),
    (r: any) => (r.workspace.statuses.IN_PREP = -1),
  ]) {
    const raw = fixture();
    mutate(raw);
    assert.throws(() => parseCeoDashboard(raw, identity));
  }
});
test("empty queues, unknown statuses and source-resolved years remain usable", () => {
  const raw = fixture();
  raw.financials.year = 2025;
  raw.workspace.statuses = { NEW_SOURCE_STATUS: 0 };
  raw.workspace.attention = [];
  raw.workspace.appointments = [];
  raw.workspace.activity = [];
  raw.workspace.workload = [];
  raw.financials.records = [];
  const view = parseCeoDashboard(raw, identity);
  assert.equal(view.financials.year, 2025);
  assert.deepEqual(view.workspace.statuses, [
    { status: "NEW_SOURCE_STATUS", count: 0 },
  ]);
});
