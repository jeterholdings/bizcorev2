import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import { financeSummary } from "../lib/finance-center";
import type { WorkRecord } from "../lib/types";
import type { User } from "@prisma/client";

test("remaining centers preserve identity, financial distinctions, and workspace restrictions", async (t) => {
  const stamp = `refined-${Date.now()}`;
  const users = await Promise.all(
    [
      ["owner", "EXECUTIVE", "Executive"],
      ["hr", "HR_MANAGER", "HR"],
      ["tech", "TECHNOLOGY_LEAD", "Technology"],
      ["finance", "FINANCE_MANAGER", "Finance"],
      ["marketing", "MARKETING_LEAD", "Marketing"],
      ["worker", "TEAM_MEMBER", "HR"],
    ].map(([name, role, center]) =>
      db.user.create({
        data: {
          name,
          email: `${stamp}-${name}@example.test`,
          passwordHash: "fixture",
          role,
          center,
        },
      }),
    ),
  );
  const [owner, hr, tech, finance, marketing, worker] = users;
  const business = await db.business.create({
    data: { name: stamp, industry: "General", ownerId: owner.id },
  });
  await db.businessMembership.createMany({
    data: users.slice(1).map((u) => ({
      businessId: business.id,
      userId: u.id,
      role: u.role,
      center: u.center,
    })),
  });
  const call = (u: User, action: string, body: Record<string, unknown>) =>
    withBusiness(u, business.id, (actor) => mutate(actor, action, body));
  const rejects = (p: Promise<unknown>, status: number) =>
    assert.rejects(
      p,
      (e: unknown) =>
        !!e && typeof e === "object" && "status" in e && e.status === status,
    );
  const record = (
    u: User,
    module: string,
    fields: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) =>
    call(u, "records", {
      center: u.center,
      module,
      title: `${module} record`,
      ownerId: u.id,
      status: "Active",
      fields,
      ...extra,
    }) as Promise<WorkRecord>;
  try {
    await t.test(
      "People and pay arrangements need no login; transitions and effective dates validate",
      async () => {
        const count = await db.user.count();
        const person = await record(hr, "People Directory", {
          relationship: "Contractor",
          position: "Bookkeeper",
          startsOn: "2027-01-01",
        });
        assert.equal(await db.user.count(), count);
        await rejects(
          record(
            hr,
            "People Transitions",
            {
              person: person.id,
              kind: "Offboarding",
              checklist: "Remove provider access",
              accessStatus: "Requested",
              confirmation: "Pending",
            },
            { status: "Completed" },
          ),
          400,
        );
        await rejects(
          record(hr, "Pay Arrangements", {
            person: person.id,
            basis: "Hourly",
            amount: 25,
            frequency: "Per approved hour",
            effectiveOn: "2027-02-01",
            endsOn: "2027-01-01",
            changeReason: "New contract",
          }),
          400,
        );
        const pay = await record(hr, "Pay Arrangements", {
          person: person.id,
          basis: "Hourly",
          amount: 25,
          frequency: "Per approved hour",
          effectiveOn: "2027-02-01",
          changeReason: "New contract",
        });
        assert.equal(pay.fields.grossPay, undefined);
        const techView = await withBusiness(tech, business.id, snapshot);
        assert.ok(!techView.records.some((r) => r.id === pay.id));
      },
    );
    await t.test(
      "hiring creates one linked People profile and keeps the candidate",
      async () => {
        const candidate = await record(hr, "Talent Management", {
          candidate: "Future employee",
          email: "future@example.test",
          position: "Coordinator",
          stage: "Offer",
          offer: "Agreed terms",
        });
        const person = (await call(hr, "hire-candidate", {
          id: candidate.id,
          version: candidate.version,
        })) as WorkRecord;
        const retry = (await call(hr, "hire-candidate", {
          id: candidate.id,
          version: candidate.version,
        })) as WorkRecord;
        assert.equal(person.id, retry.id);
        assert.equal(person.fields.sourceCandidate, candidate.id);
        const source = await db.record.findUniqueOrThrow({
          where: { id: candidate.id },
        });
        assert.equal((source.fields as Record<string, string>).stage, "Hired");
        assert.equal(source.status, "Completed");
      },
    );
    await t.test(
      "external requests require confirmation; support closure requires resolution",
      async () => {
        const tool = await record(tech, "Infrastructure", {
          provider: "Example provider",
          purpose: "Business email",
        });
        const fields = {
          system: tool.id,
          person: worker.id,
          kind: "Remove access",
          externalStatus: "Confirmed",
        };
        await rejects(record(tech, "System Access", fields), 400);
        const access = await record(tech, "System Access", {
          ...fields,
          confirmation: "Provider audit reference 123",
        });
        assert.equal(access.fields.externalStatus, "Confirmed");
        const person = await db.record.findFirstOrThrow({
          where: { businessId: business.id, module: "People Directory" },
        });
        const request = await record(tech, "System Access", {
          system: tool.id,
          worker: person.id,
          kind: "Request access",
          externalStatus: "Requested",
        });
        assert.equal(request.fields.worker, person.id);
        const view = await withBusiness(tech, business.id, snapshot);
        assert.ok(view.peopleIdentities.some((p) => p.id === person.id));
        assert.ok(!view.records.some((r) => r.id === person.id));

        await rejects(
          record(
            tech,
            "Technology Support",
            { system: tool.id, kind: "Problem" },
            { status: "Completed" },
          ),
          400,
        );
        await record(
          tech,
          "Technology Support",
          {
            system: tool.id,
            kind: "Maintenance",
            resolution: "Backup restore verified",
          },
          { status: "Completed" },
        );
      },
    );
    await t.test(
      "marketing measures link to their original growth activity",
      async () => {
        const campaign = await record(marketing, "Campaign Studio", {
          objective: "Qualified conversations",
          activityKind: "Event",
          successMeasure: "Booked consultations",
        });
        const outcome = await record(marketing, "Analytics & Insights", {
          period: "2027-01",
          source: "Checked event register",
          campaign: campaign.id,
          metric: "Booked consultations",
          actual: 7,
          target: 10,
          unit: "bookings",
          attribution: "Self-reported event source",
        });
        assert.equal(outcome.fields.campaign, campaign.id);
        assert.equal(outcome.fields.actual, 7);
      },
    );
    await t.test(
      "earned income, balances and cash remain distinct; duplicates and overpayments reject",
      async () => {
        const income = await record(finance, "Finance Register", {
          kind: "Revenue",
          amount: 100,
          period: "2027-01",
        });
        const balance = await record(
          finance,
          "Balances Due",
          {
            direction: "Receivable",
            counterparty: "Customer",
            amount: 100,
            incomeExpense: income.id,
            reference: "B-1",
          },
          { dueDate: "2027-01-31" },
        );
        const payment = {
          direction: "In",
          amount: 40,
          date: "2027-01-10",
          account: "Bank",
          reference: "PAY-1",
          balance: balance.id,
          incomeExpense: income.id,
        };
        await record(finance, "Cash Movements", payment);
        await rejects(record(finance, "Cash Movements", payment), 409);
        await rejects(
          record(finance, "Cash Movements", {
            ...payment,
            reference: "PAY-2",
            amount: 61,
          }),
          409,
        );
        await rejects(
          record(finance, "Cash Movements", {
            ...payment,
            reference: "PAY-3",
            direction: "Out",
          }),
          400,
        );
        const view = await withBusiness(finance, business.id, snapshot);
        const totals = financeSummary(
          view.records as unknown as WorkRecord[],
          "2027-01",
        );
        assert.equal(totals.income, 10000);
        assert.equal(totals.cash, 4000);
        assert.equal(
          totals.balances.find((x) => x.record.id === balance.id)?.outstanding,
          6000,
        );
      },
    );
    await t.test(
      "capabilities flag outstanding work, preserve history and enforce disabled actions",
      async () => {
        const hiring = await record(hr, "Talent Management", {
          candidate: "Candidate",
          email: "candidate@example.test",
          position: "Assistant",
          stage: "Applied",
        });
        const config = {
          profile: { teamSize: "Solo", operatingModel: "Online" },
          disabled: ["hiring", "investments"],
          permissions: {},
        };
        await rejects(
          call(owner, "workspace-policy", {
            version: 1,
            config,
            reason: "Owner-approved test restriction",
          }),
          409,
        );
        await call(hr, "records", { ...hiring, status: "Completed" });
        const saved = (await call(owner, "workspace-policy", {
          version: 1,
          reason: "Owner-approved test restriction",
          config,
        })) as { workspaceVersion: number };
        assert.equal(saved.workspaceVersion, 2);
        await rejects(
          record(hr, "Talent Management", {
            candidate: "Another",
            email: "another@example.test",
            position: "Assistant",
          }),
          409,
        );
        await rejects(
          record(finance, "Finance Register", {
            kind: "Investment",
            amount: 10,
            period: "2027-01",
          }),
          409,
        );
        const view = await withBusiness(hr, business.id, snapshot);
        assert.ok(view.records.some((r) => r.id === hiring.id));
        await rejects(
          call(owner, "workspace-policy", {
            version: 1,
            config,
            reason: "Owner-approved test restriction",
          }),
          409,
        );
        await rejects(
          call(hr, "workspace-policy", {
            version: 2,
            config,
            reason: "Owner-approved test restriction",
          }),
          403,
        );
      },
    );
    await t.test(
      "member action and scope restrictions apply on reads and direct mutations",
      async () => {
        const own = await record(hr, "People Directory", {
          relationship: "Employee",
        });
        const config = {
          disabled: ["hiring"],
          permissions: { [hr.id]: { HR: { edit: false, scope: "assigned" } } },
        };
        await call(owner, "workspace-policy", {
          version: 2,
          config,
          reason: "Owner-approved test restriction",
        });
        await rejects(
          call(hr, "records", { ...own, title: "Forbidden edit" }),
          403,
        );
        const other = (await call(owner, "records", {
          center: "HR",
          module: "People Directory",
          title: "Worker-owned",
          ownerId: worker.id,
          status: "Active",
          fields: { relationship: "Employee" },
        })) as WorkRecord;
        let view = await withBusiness(hr, business.id, snapshot);
        assert.ok(!view.records.some((r) => r.id === other.id));
        await call(owner, "workspace-policy", {
          version: 3,
          reason: "Owner-approved test restriction",
          config: {
            ...config,
            permissions: { [hr.id]: { HR: { view: false } } },
          },
        });
        view = await withBusiness(hr, business.id, snapshot);
        assert.ok(!view.records.some((r) => r.center === "HR"));
      },
    );
  } finally {
    await db.audit.deleteMany({ where: { businessId: business.id } });
    await db.record.deleteMany({ where: { businessId: business.id } });
    await db.businessMembership.deleteMany({
      where: { businessId: business.id },
    });
    await db.business.delete({ where: { id: business.id } });
    await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await db.$disconnect();
  }
});
