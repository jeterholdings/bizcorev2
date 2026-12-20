import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { db } from "../lib/db";
import { receiveAtdIntake } from "../lib/atd-intake";

test("receives one ATD intake and notifies only the pinned workspace owner", async () => {
  const database = new URL(process.env.DATABASE_URL ?? "");
  assert.match(database.pathname, /test/i);
  const id = randomUUID();
  const owner = await db.user.create({
    data: {
      email: `receiver-${id}@example.test`,
      name: "Intake receiver test owner",
      role: "CEO",
      center: "Executive",
      passwordHash: "fixture",
    },
  });
  const business = await db.business.create({
    data: { ownerId: owner.id, name: `Receiver ${id}`, industry: "Test" },
  });
  const secret = "fixture-atd-intake-secret-not-used-by-live-servers";
  const previous = {
    business: process.env.BIZCORE_INTAKE_BUSINESS_ID,
    secret: process.env.BIZCORE_INTAKE_SECRET,
  };
  process.env.BIZCORE_INTAKE_BUSINESS_ID = business.id;
  process.env.BIZCORE_INTAKE_SECRET = secret;

  const event = {
    eventId: randomUUID(),
    intakeId: "test-intake",
    preferredMemberId: "test-owner",
  };
  const request = (body: object, token = secret, key: string = event.eventId) =>
    new Request("http://localhost/api/integrations/life-intake", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "idempotency-key": key,
      },
      body: JSON.stringify(body),
    });

  try {
    await assert.rejects(receiveAtdIntake(request(event, "wrong")), {
      status: 401,
    });
    await assert.rejects(
      receiveAtdIntake(request({ ...event, clientName: "Not accepted" })),
      { status: 400 },
    );
    await assert.rejects(receiveAtdIntake(request(event, secret, "other")), {
      status: 400,
    });
    await assert.rejects(
      receiveAtdIntake(request({ ...event, intakeId: "x".repeat(1200) })),
      { status: 413 },
    );
    const [first, retry] = await Promise.all([
      receiveAtdIntake(request(event)),
      receiveAtdIntake(request(event)),
    ]);
    assert.deepEqual(retry, first);
    assert.equal(first.status, "Pending review");
    const receipts = await db.atdIntakeReceipt.findMany({
      where: { businessId: business.id },
    });
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].intakeId, event.intakeId);
    const notifications = await db.notification.findMany({
      where: { businessId: business.id },
    });
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].userId, owner.id);
    assert.equal(notifications[0].reminderKey, `atd-intake:${first.id}`);
    await assert.rejects(
      receiveAtdIntake(request({ ...event, intakeId: "different-intake" })),
      { status: 409 },
    );
  } finally {
    if (previous.business === undefined)
      delete process.env.BIZCORE_INTAKE_BUSINESS_ID;
    else process.env.BIZCORE_INTAKE_BUSINESS_ID = previous.business;
    if (previous.secret === undefined) delete process.env.BIZCORE_INTAKE_SECRET;
    else process.env.BIZCORE_INTAKE_SECRET = previous.secret;
    await db.business.delete({ where: { id: business.id } });
    await db.user.delete({ where: { id: owner.id } });
    await db.$disconnect();
  }
});
