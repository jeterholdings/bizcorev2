import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";

test("Operations can onboard team members while privileged accounts stay protected", async () => {
  const prefix = `onboarding-${Date.now()}`;
  const owner = await db.user.create({
    data: {
      name: prefix,
      email: `${prefix}-owner@example.test`,
      role: "EXECUTIVE",
      center: "Executive",
      passwordHash: "test-only",
    },
  });
  const business = await db.business.create({
    data: { name: prefix, industry: "General", ownerId: owner.id },
  });
  const operations = await db.user.create({
    data: {
      name: "Jay",
      email: `${prefix}-ops@example.test`,
      role: "OPERATIONS_MANAGER",
      center: "Operations",
      managerId: owner.id,
      passwordHash: "test-only",
    },
  });
  await db.businessMembership.create({
    data: {
      businessId: business.id,
      userId: operations.id,
      role: operations.role,
      center: operations.center,
    },
  });
  const call = (body: Record<string, unknown>, actor = operations) =>
    withBusiness(actor, business.id, (u) => mutate(u, "users", body));
  const payload = {
    name: "New colleague",
    email: `${prefix}-member@example.test`,
    role: "TEAM_MEMBER",
    center: "Technology",
    password: "InitialPassword123!",
  };
  try {
    for (const change of [
      { role: "EXECUTIVE", center: "Executive" },
      { role: "TECHNOLOGY_LEAD", center: "Technology" },
      { center: "Finance" },
      { centerAccess: ["Finance"] },
    ]) {
      await assert.rejects(
        call({ ...payload, ...change }),
        (e: { status?: number }) => e.status === 403,
      );
    }
    const created = (await call(payload)) as { id: string };
    const member = await db.user.findUniqueOrThrow({
      where: { id: created.id },
    });
    assert.equal(member.managerId, owner.id);
    const view = await withBusiness(operations, business.id, (u) =>
      snapshot(u),
    );
    assert.ok(view.users.some((u) => u.id === member.id));
    await call({ ...payload, id: member.id, password: "", title: "Engineer" });
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id: member.id } })).title,
      "Engineer",
    );
    await assert.rejects(
      call({ ...payload, id: member.id }),
      (e: { status?: number }) => e.status === 403,
    );
    await assert.rejects(
      call({ ...payload, email: `${prefix}-other@example.test` }, member),
      (e: { status?: number }) => e.status === 403,
    );
  } finally {
    await db.business.delete({ where: { id: business.id } });
    await db.audit.deleteMany({
      where: { actor: { email: { startsWith: prefix } } },
    });
    await db.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await db.$disconnect();
  }
});
