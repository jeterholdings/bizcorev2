import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type { User } from "@prisma/client";
import { reportFixture } from "./fixtures/atd-ceo/reports";

// All database reads and HTTP requests are intercepted. No source or local records are changed.
test("CEO reads enforce the local owner, mapped actor, source capabilities and response identity", async (t) => {
  const globals = globalThis as unknown as { prisma?: unknown };
  const previousPrisma = globals.prisma;
  const unused = async () => {
    throw Error("Unexpected database call");
  };
  globals.prisma = {
    business: { findMany: unused, findUnique: unused },
    user: { findMany: unused, findUnique: unused },
    businessMembership: { findUnique: unused },
    atdConnection: { findUnique: unused, update: unused },
    atdActorGrant: { findUnique: unused, upsert: unused },
    audit: { create: async () => ({}) },
    operationalSettings: { findUnique: async () => ({ taxPreview: false }) },
    $transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      run(globals.prisma),
    $disconnect: async () => {},
  };
  const { db } = await import("../lib/db");
  const { withBusiness } = await import("../lib/business-context");
  const { seal } = await import("../lib/atd-connection");
  const { readCeoDashboard } = await import("../lib/atd-ceo");
  const { readCeoReport, readCeoAccess } =
    await import("../lib/atd-ceo-reports");
  const { operationalConnect } = await import("../lib/atd-operational");
  const raw = JSON.parse(
    fs.readFileSync(
      new URL("./fixtures/atd-ceo/dashboard.json", import.meta.url),
      "utf8",
    ),
  );
  const user = {
    id: "local-ceo",
    active: true,
    role: "EXECUTIVE",
    email: "ceo@example.test",
  } as User;
  const business = {
    id: "local-business",
    ownerId: user.id,
    workspaceConfig: {},
  };
  const c = {
    businessId: business.id,
    tenantId: raw.tenantId,
    remoteBusinessId: raw.businessId,
    origin: "https://www.americastaxdr.com",
    revision: 1,
    state: "Connected",
    protocolVersion: 1,
  };
  const names = [
    "TAXCORE_ORIGIN",
    "ATD_ENCRYPTION_KEY",
    "ATD_BUSINESS_ID",
    "ATD_TENANT_ID",
    "ATD_REMOTE_BUSINESS_ID",
    "ATD_CEO_DASHBOARD_ENABLED",
  ];
  const saved = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  process.env.TAXCORE_ORIGIN = c.origin;
  process.env.ATD_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  for (const name of names.slice(2)) delete process.env[name];
  const token = "x".repeat(43);
  const grant = {
    id: "grant",
    connectionRevision: 1,
    revision: 1,
    actorMappingId: raw.actorMappingId,
    sourceMembershipId: raw.actor.membershipId,
    sealedToken: await seal(token, {
      ...c,
      businessId: `${business.id}:${user.id}:${raw.actorMappingId}`,
    }),
  };
  let mode = "ok",
    calls = 0;
  const fetchBefore = globalThis.fetch;
  t.mock.method(db.business, "findMany", async () => [business]);
  t.mock.method(db.business, "findUnique", async () => business);
  t.mock.method(db.user, "findUnique", async () => user);
  t.mock.method(db.atdConnection, "findUnique", async () => c);
  t.mock.method(db.atdActorGrant, "findUnique", async () => grant);
  let savedGrants = 0,
    protocolChanges = 0;
  t.mock.method(db.atdConnection, "update", async () => {
    protocolChanges++;
    return c;
  });
  t.mock.method(db.atdActorGrant, "upsert", async (args: any) => {
    savedGrants++;
    assert.equal(args.where.businessId_userId.userId, user.id);
    assert(!args.create.sealedToken.includes(token));
    return grant;
  });
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      `Bearer ${token}`,
    );
    assert.equal(
      new Headers(init?.headers).get("x-bizcore-business"),
      raw.businessId,
    );
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    const resource = new URL(String(url)).searchParams.get("resource");
    if (mode === "denied") return Response.json({}, { status: 403 });
    const payload =
      resource?.startsWith("ceo-") && resource !== "ceo-dashboard"
        ? reportFixture(resource.slice(4))
        : structuredClone(raw);
    if (resource === "capabilities")
      Object.assign(payload, {
        scopes: mode === "no-scope" ? [] : ["tax.ceo.read"],
        resources:
          mode === "old-source"
            ? []
            : [
                "ceo-dashboard",
                "ceo-company-numbers",
                "ceo-financial-report",
                "ceo-doctor-stats",
              ],
      });
    if (mode === "staff") payload.actor.role = "TAX_DOCTOR";
    if (mode === "wrong-dashboard" && resource === "ceo-dashboard")
      payload.actorMappingId = "another-mapping";
    return Response.json(payload);
  };
  const read = (query = "year=2026") =>
    withBusiness(user, business.id, (actor) =>
      readCeoDashboard(actor, new URLSearchParams(query)),
    );
  try {
    const result = await read();
    assert.equal(result.financials.earningsCents, 100000);
    assert.equal(c.protocolVersion, 1);
    assert(!JSON.stringify(result).includes(token));
    assert.equal(calls, 2);
    await withBusiness(user, business.id, (actor) =>
      operationalConnect(
        actor,
        {
          userId: user.id,
          tenantId: c.tenantId,
          remoteBusinessId: c.remoteBusinessId,
          token,
        },
        { preserveLegacy: true, requireCeo: true },
      ),
    );
    assert.equal(savedGrants, 1);
    assert.equal(protocolChanges, 0);
    for (const next of ["staff", "no-scope"]) {
      mode = next;
      await assert.rejects(() =>
        withBusiness(user, business.id, (actor) =>
          operationalConnect(
            actor,
            {
              userId: user.id,
              tenantId: c.tenantId,
              remoteBusinessId: c.remoteBusinessId,
              token,
            },
            { preserveLegacy: true, requireCeo: true },
          ),
        ),
      );
      assert.equal(savedGrants, 1);
    }
    for (const next of [
      "denied",
      "no-scope",
      "old-source",
      "staff",
      "wrong-dashboard",
    ]) {
      mode = next;
      await assert.rejects(() => read());
    }
    mode = "ok";
    const report = await withBusiness(user, business.id, (actor) =>
      readCeoReport(
        actor,
        new URLSearchParams("kind=financial-report&year=2026"),
      ),
    );
    assert.equal(report.kind, "financial-report");
    const access = await withBusiness(user, business.id, readCeoAccess);
    assert.equal(access.taxPreview, false);
    assert.equal(
      access.features.find((f) => f.label === "Client and return workspace")
        ?.authorized,
      false,
    );
    mode = "no-scope";
    const reportBefore = calls;
    await assert.rejects(
      () =>
        withBusiness(user, business.id, (actor) =>
          readCeoReport(actor, new URLSearchParams("kind=financial-report")),
        ),
      (e: unknown) => (e as { status: number }).status === 403,
    );
    assert.equal(calls, reportBefore + 1); // Only capabilities; no unauthorized report fetch.
    mode = "ok";
    const before = calls;
    await assert.rejects(() => read("year=bad"));
    assert.equal(calls, before);
    process.env.ATD_CEO_DASHBOARD_ENABLED = "false";
    await assert.rejects(() => read());
    assert.equal(calls, before);
    delete process.env.ATD_CEO_DASHBOARD_ENABLED;
    business.ownerId = "someone-else";
    // Directly exercise the handler under a member business context.
    t.mock.method(db.businessMembership, "findUnique", async () => ({
      active: true,
      role: "EXECUTIVE",
      center: "Executive",
      centerAccess: [],
    }));
    t.mock.method(db.user, "findMany", async () => []);
    await assert.rejects(
      () => read(),
      (error: unknown) => (error as { status: number }).status === 403,
    );
    assert.equal(calls, before);
  } finally {
    globalThis.fetch = fetchBefore;
    t.mock.restoreAll();
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await db.$disconnect();
    globals.prisma = previousPrisma;
  }
});
