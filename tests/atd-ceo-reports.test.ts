import test from "node:test";
import assert from "node:assert/strict";
import { parseCeoReport, ceoReportKinds } from "../lib/atd-ceo-reports";
import { reportFixture, identity } from "./fixtures/atd-ceo/reports";
test("native CEO reports preserve source year, cents, unknown dates and full detail while filtering extra data", () => {
  for (const kind of ceoReportKinds) {
    const parsed = parseCeoReport(reportFixture(kind), kind, identity);
    assert.equal(parsed.kind, kind);
    assert(!JSON.stringify(parsed).includes("privateMetadata"));
    if (parsed.kind === "financial-report") {
      assert.equal(parsed.report.rows[0].taxYear, "2025");
      assert.equal(parsed.report.rows[0].collectedAt, null);
      assert.equal(parsed.report.rows[0].projectedCommissionCents, null);
      assert.equal(parsed.report.totalCollectedCents, 123456);
      assert(!JSON.stringify(parsed).includes("ssn"));
    }
  }
});
test("CEO reports reject foreign identity, wrong schema/resource and invalid financial values", () => {
  for (const field of ["tenantId", "businessId", "actorMappingId"]) {
    const payload = reportFixture("financial-report");
    (payload as Record<string, unknown>)[field] = "other";
    assert.throws(() => parseCeoReport(payload, "financial-report", identity));
  }
  for (const change of [
    (p: ReturnType<typeof reportFixture>) => {
      p.actor.role = "TAX_DOCTOR";
    },
    (p: ReturnType<typeof reportFixture>) => {
      p.actor.membershipId = "other";
    },
    (p: ReturnType<typeof reportFixture>) => {
      p.schemaVersion = 2;
    },
    (p: ReturnType<typeof reportFixture>) => {
      p.resource = "ceo-dashboard";
    },
    (p: ReturnType<typeof reportFixture>) => {
      p.report.rows[0].collectedCents = 1.1;
    },
    (p: ReturnType<typeof reportFixture>) => {
      p.report.totalCollectedCents = Number.MAX_SAFE_INTEGER + 1;
    },
  ]) {
    const p = reportFixture("financial-report");
    change(p);
    assert.throws(() => parseCeoReport(p, "financial-report", identity));
  }
});
