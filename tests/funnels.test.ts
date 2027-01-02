import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { db } from "../lib/db";
import { withBusiness } from "../lib/business-context";
import {
  funnelAdmin,
  captureFunnel,
  confirmFunnelBooking,
  processFunnelQueue,
  unsubscribeFunnel,
} from "../lib/funnels";
import {
  defaultFunnel,
  validateFunnel,
  simulateFunnel,
} from "../lib/funnel-policy";

test("funnel validation rejects unsafe links and invalid timing; drafts allow unfinished assets", () => {
  assert.equal(validateFunnel(defaultFunnel, false).magnetUrl, "");
  for (const magnetUrl of [
    "javascript:alert(1)",
    "http://example.test/guide",
    "file:///etc/passwd",
  ])
    assert.throws(() => validateFunnel({ ...defaultFunnel, magnetUrl }));
  assert.throws(() =>
    validateFunnel({
      ...defaultFunnel,
      magnetUrl: "https://example.test/guide",
      emails: [{ subject: "x", body: "y", delayDays: -1 }],
    }),
  );
  assert.match(simulateFunnel(defaultFunnel, 0)[2], /Suppressed/);
});

test("live funnel lifecycle: permissions, duplicate capture, email dispatch, booking races, unsubscribe and version isolation", async () => {
  const received: { subject: string; html: string }[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    received.push(JSON.parse(body));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ id: `test-${received.length}` }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const before = {
    sink: process.env.BIZCORE_EMAIL_TEST_URL,
    origin: process.env.BIZCORE_EMAIL_ORIGIN,
    env: process.env.APP_ENV,
  };
  process.env.BIZCORE_EMAIL_TEST_URL = `http://127.0.0.1:${port}/emails`;
  process.env.BIZCORE_EMAIL_ORIGIN = "http://127.0.0.1:3199";
  process.env.APP_ENV = "test";
  const marker = `funnel-${Date.now()}`;
  const user = await db.user.create({
    data: {
      name: "Funnel Test",
      email: `${marker}@example.test`,
      passwordHash: "disabled",
      role: "EXECUTIVE",
      center: "Executive",
    },
  });
  const business = await db.business.create({
    data: { name: marker, ownerId: user.id, industry: "General" },
  });
  const other = await db.business.create({
    data: { name: marker + "-other", ownerId: user.id, industry: "General" },
  });
  const slot = new Date(Date.now() + 7 * 86400000).toISOString();
  const config = {
    ...defaultFunnel,
    magnetUrl: "https://example.test/guide.pdf",
    slots: [slot, new Date(Date.now() + 8 * 86400000).toISOString()],
  };
  const admin = (body?: Record<string, unknown>, scope = business.id) =>
    withBusiness(user, scope, (actor) =>
      funnelAdmin(actor, body ? "POST" : "GET", body ?? {}),
    );
  try {
    await assert.rejects(
      () =>
        withBusiness(user, business.id, (actor) =>
          funnelAdmin(
            { ...actor, role: "TEAM_MEMBER", center: "Technology" },
            "GET",
            {},
          ),
        ),
      /Marketing access/,
    );
    const created = (await admin({
      name: "Guide funnel",
      config,
      action: "publish",
    })) as { id: string };
    const id = created.id;
    await assert.rejects(
      () => admin({ id, name: "Wrong scope", config, version: 1 }, other.id),
      /not found/,
    );
    const captures = await Promise.all([
      captureFunnel(id, {
        name: "Jordan Example",
        email: "jordan@example.test",
        consent: true,
      }),
      captureFunnel(id, {
        name: "Jordan Example",
        email: "jordan@example.test",
        consent: true,
      }),
    ]);
    assert.equal(captures.filter((x) => "booking" in x).length, 1);
    assert.equal(
      await db.funnelEnrollment.count({ where: { funnelId: id } }),
      1,
    );
    const contact = await db.contact.findUniqueOrThrow({
      where: {
        businessId_email: {
          businessId: business.id,
          email: "jordan@example.test",
        },
      },
      include: { lead: true },
    });
    assert.deepEqual(contact.tags, [config.tag]);
    assert.ok(contact.lead);
    assert.equal(contact.marketingOptIn, true);
    await assert.rejects(
      () =>
        captureFunnel(id, {
          name: "No Consent",
          email: "no@example.test",
          consent: false,
        }),
      /consent/,
    );
    await processFunnelQueue(business.id);
    assert.equal(received.length, 1);
    assert.match(received[0].html, /guide.pdf/);
    const e = await db.funnelEnrollment.findUniqueOrThrow({
      where: { funnelId_email: { funnelId: id, email: contact.email } },
    });
    const results = await Promise.all([
      confirmFunnelBooking(e.token, slot),
      confirmFunnelBooking(e.token, slot),
    ]);
    assert.ok(results.every((r) => r.booked && r.slot === slot));
    assert.equal(await db.funnelBooking.count({ where: { funnelId: id } }), 1);
    const nurture = await db.funnelMessage.findMany({
      where: { enrollmentId: e.id, kind: "Nurture" },
    });
    assert.ok(nurture.every((m) => m.status === "Canceled"));
    await db.funnelMessage.updateMany({
      where: { enrollmentId: e.id },
      data: { dueAt: new Date(0) },
    });
    await processFunnelQueue(business.id);
    assert.equal(received.length, 1);
    await captureFunnel(id, {
      name: "Another Lead",
      email: "second@example.test",
      consent: true,
    });
    const second = await db.funnelEnrollment.findUniqueOrThrow({
      where: { funnelId_email: { funnelId: id, email: "second@example.test" } },
    });
    await assert.rejects(() => confirmFunnelBooking(second.token, slot));
    await db.funnelMessage.updateMany({
      where: { enrollmentId: second.id },
      data: { dueAt: new Date(0) },
    });
    await Promise.all([
      processFunnelQueue(business.id),
      processFunnelQueue(business.id),
    ]);
    assert.equal(
      received.length,
      4,
      "parallel workers dispatch each email once",
    );
    assert.match(
      received.find((m) => m.subject === config.emails[0].subject)!.html,
      /booking\//,
    );
    await unsubscribeFunnel(second.token);
    await db.funnelMessage.updateMany({
      where: { enrollmentId: second.id, kind: "Nurture" },
      data: { status: "Queued", dueAt: new Date(0) },
    });
    await processFunnelQueue(business.id);
    assert.equal(received.length, 4);
    assert.equal(
      (await db.contact.findUniqueOrThrow({ where: { id: second.contactId } }))
        .marketingOptIn,
      false,
    );
    const list = (await admin()) as {
      funnels: { id: string; version: number }[];
    };
    const f = list.funnels[0];
    await admin({
      id: f.id,
      version: f.version,
      name: "Edited draft",
      config: { ...config, headline: "Changed draft" },
      action: "save",
    });
    assert.equal(
      (await db.funnel.findUniqueOrThrow({ where: { id } })).published &&
        (
          (await db.funnel.findUniqueOrThrow({ where: { id } })).published as {
            headline: string;
          }
        ).headline,
      config.headline,
    );
    await assert.rejects(
      () =>
        admin({
          id: f.id,
          version: f.version,
          name: "Stale",
          config,
          action: "publish",
        }),
      /changed/,
    );
    const latest = await db.funnel.findUniqueOrThrow({ where: { id } });
    await admin({ id, version: latest.version, action: "pause" });
    await assert.rejects(
      () =>
        captureFunnel(id, {
          name: "Paused",
          email: "paused@example.test",
          consent: true,
        }),
      /unavailable/,
    );
  } finally {
    await db.funnel.deleteMany({ where: { businessId: business.id } });
    await db.marketingSuppression.deleteMany({
      where: { businessId: business.id },
    });
    await db.contact.deleteMany({ where: { businessId: business.id } });
    await db.notification.deleteMany({ where: { businessId: business.id } });
    await db.audit.deleteMany({ where: { businessId: business.id } });
    await db.business.deleteMany({
      where: { id: { in: [business.id, other.id] } },
    });
    await db.user.delete({ where: { id: user.id } });
    for (const [key, value] of Object.entries({
      BIZCORE_EMAIL_TEST_URL: before.sink,
      BIZCORE_EMAIL_ORIGIN: before.origin,
      APP_ENV: before.env,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.$disconnect();
  }
});

test("delivery retries preserve order and attempt time; disabling and pausing close booking and dispatch", async () => {
  const attempts: string[] = [];
  let failNext = true;
  let holdNext: (() => Promise<void>) | undefined;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    attempts.push(JSON.parse(body).subject);
    if (holdNext) {
      const hold = holdNext;
      holdNext = undefined;
      await hold();
    }
    res.setHeader("Content-Type", "application/json");
    if (failNext) {
      failNext = false;
      res.statusCode = 503;
      res.end("{}");
      return;
    }
    res.end(JSON.stringify({ id: `retry-test-${attempts.length}` }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const previousEnv = { ...process.env };
  process.env.BIZCORE_EMAIL_TEST_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}/emails`;
  process.env.BIZCORE_EMAIL_ORIGIN = "http://127.0.0.1:3202";
  process.env.APP_ENV = "test";
  const user = await db.user.create({
    data: {
      name: "Retry Test",
      email: `retry-${Date.now()}@example.test`,
      passwordHash: "disabled",
      role: "EXECUTIVE",
      center: "Executive",
    },
  });
  const business = await db.business.create({
    data: {
      name: "Funnel delivery regression",
      ownerId: user.id,
      industry: "General",
    },
  });
  const config = {
    ...defaultFunnel,
    magnetUrl: "https://example.test/retry-guide.pdf",
    slots: [new Date(Date.now() + 86400000).toISOString()],
  };
  const admin = (b: Record<string, unknown>) =>
    withBusiness(user, business.id, (actor) => funnelAdmin(actor, "POST", b));
  try {
    await assert.rejects(
      () =>
        withBusiness(user, business.id, (actor) => {
          const restricted = {
            ...actor,
            centerPermissions: { Marketing: { create: false } },
          };
          return funnelAdmin(restricted, "POST", {
            name: "Forbidden",
            config,
            action: "publish",
          });
        }),
      /Marketing access/,
    );
    const { id } = (await admin({
      name: "Retry guide",
      config,
      action: "publish",
    })) as { id: string };
    await captureFunnel(id, {
      name: "Retry Lead",
      email: "retry@example.test",
      consent: true,
    });
    const e = await db.funnelEnrollment.findUniqueOrThrow({
      where: { funnelId_email: { funnelId: id, email: "retry@example.test" } },
    });
    await db.funnelMessage.updateMany({
      where: { enrollmentId: e.id },
      data: { dueAt: new Date(0) },
    });
    await processFunnelQueue(business.id);
    assert.equal(attempts.length, 1, "a failed resource must block nurture");
    const resource = await db.funnelMessage.findFirstOrThrow({
      where: { enrollmentId: e.id, step: 0 },
    });
    assert.equal(resource.status, "Queued");
    assert.ok(resource.attemptedAt);
    const held = await db.funnelMessage.findMany({
      where: { enrollmentId: e.id, kind: "Nurture" },
    });
    assert.ok(
      held.every((m) => m.status === "Queued" && m.attemptedAt === null),
    );
    await db.funnelMessage.updateMany({
      where: { enrollmentId: e.id },
      data: { dueAt: new Date(0) },
    });
    await processFunnelQueue(business.id);
    assert.deepEqual(attempts, [
      "Your resource: Retry guide",
      "Your resource: Retry guide",
      config.emails[0].subject,
      config.emails[1].subject,
    ]);
    assert.equal(
      (
        await db.funnelMessage.findUniqueOrThrow({ where: { id: resource.id } })
      ).attemptedAt?.toISOString(),
      resource.attemptedAt.toISOString(),
    );
    await db.business.update({
      where: { id: business.id },
      data: { workspaceConfig: { disabled: ["email"] } },
    });
    await assert.rejects(
      () => confirmFunnelBooking(e.token, config.slots[0]),
      /unavailable/,
    );
    await assert.rejects(
      () =>
        captureFunnel(id, {
          name: "Disabled",
          email: "disabled@example.test",
          consent: true,
        }),
      /unavailable/,
    );
    await db.business.update({
      where: { id: business.id },
      data: { workspaceConfig: { disabled: [] } },
    });
    await captureFunnel(id, {
      name: "Pause Lead",
      email: "pause@example.test",
      consent: true,
    });
    const next = await db.funnelEnrollment.findUniqueOrThrow({
      where: { funnelId_email: { funnelId: id, email: "pause@example.test" } },
    });
    await db.funnelMessage.updateMany({
      where: { enrollmentId: next.id },
      data: { dueAt: new Date(0) },
    });
    let release!: () => void, started!: () => void;
    const sending = new Promise<void>((resolve) => (started = resolve));
    const releaseRequest = new Promise<void>((resolve) => (release = resolve));
    holdNext = async () => {
      started();
      await releaseRequest;
    };
    const worker = processFunnelQueue(business.id);
    await sending;
    const f = await db.funnel.findUniqueOrThrow({ where: { id } });
    const pause = admin({ id, version: f.version, action: "pause" });
    try {
      let waiting = false;
      for (let i = 0; i < 50; i++) {
        const rows = await db.$queryRaw<
          { count: number }[]
        >`SELECT count(*)::int AS count FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE NOT l.granted AND l.locktype='advisory' AND a.datname=current_database()`;
        if (rows[0].count > 0) {
          waiting = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.ok(
        waiting,
        "pause waits for the in-flight send before canceling queued messages",
      );
    } finally {
      release();
    }
    await Promise.all([worker, pause]);
    assert.equal(
      attempts.length,
      5,
      "only the already in-flight resource can complete before pause",
    );
    assert.equal(
      await db.funnelMessage.count({
        where: { enrollmentId: next.id, kind: "Nurture", status: "Canceled" },
      }),
      2,
    );
    await assert.rejects(
      () => confirmFunnelBooking(next.token, config.slots[0]),
      /future time/,
    );
  } finally {
    await db.funnel.deleteMany({ where: { businessId: business.id } });
    await db.contact.deleteMany({ where: { businessId: business.id } });
    await db.audit.deleteMany({ where: { businessId: business.id } });
    await db.business.delete({ where: { id: business.id } });
    await db.user.delete({ where: { id: user.id } });
    for (const key of [
      "BIZCORE_EMAIL_TEST_URL",
      "BIZCORE_EMAIL_ORIGIN",
      "APP_ENV",
    ]) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.$disconnect();
  }
});
