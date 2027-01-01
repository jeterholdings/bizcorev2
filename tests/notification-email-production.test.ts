import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { db } from "../lib/db";
import { hashPassword } from "../lib/password";
import type { User } from "@prisma/client";

const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
async function until(check: () => Promise<boolean>, label: string) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await pause();
  }
  assert.fail(`Timed out waiting for ${label}`);
}

test(
  "production routes send assignments/comments after response and retry through authenticated cron",
  { timeout: 60000 },
  async () => {
    const received: { from: string; to: string[]; text: string }[] = [];
    const provider = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      received.push(JSON.parse(Buffer.concat(chunks).toString()));
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ id: `production-test-${received.length}` }));
    });
    provider.listen(0, "127.0.0.1");
    await once(provider, "listening");
    const providerPort = (provider.address() as { port: number }).port;
    const reservation = createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const port = (reservation.address() as { port: number }).port;
    await new Promise<void>((resolve) => reservation.close(() => resolve()));
    const base = `http://127.0.0.1:${port}`;
    const secret = "production-notification-test-secret-only";
    const child = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: "production",
          APP_ENV: "production",
          RESEND_API_KEY: "test-only-not-a-real-key",
          BIZCORE_EMAIL_FROM: "",
          BIZCORE_EMAIL_ORIGIN: "",
          BIZCORE_EMAIL_TEST_URL: "",
          CRON_SECRET: secret,
          NODE_OPTIONS: `--import=${resolve("tests/fixtures/resend-fetch-mock.mjs")}`,
          NOTIFICATION_TEST_RESEND_URL: `http://127.0.0.1:${providerPort}/emails`,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let serverOutput = "";
    child.stdout.on("data", (chunk) => {
      serverOutput += chunk;
    });
    child.stderr.on("data", (chunk) => {
      serverOutput += chunk;
    });
    const users: User[] = [];
    let business = "";
    try {
      await until(async () => {
        try {
          return (
            await fetch(`${base}/api/health`, {
              signal: AbortSignal.timeout(1000),
            })
          ).ok;
        } catch {
          return false;
        }
      }, `production server: ${serverOutput}`);
      const password = "production-notification-test-password";
      for (let i = 0; i < 2; i++)
        users.push(
          await db.user.create({
            data: {
              name: `Notification production ${i}`,
              email: `production-mail-${Date.now()}-${i}@example.test`,
              passwordHash: hashPassword(password),
              role: i ? "TEAM_MEMBER" : "EXECUTIVE",
              center: i ? "Marketing" : "Executive",
            },
          }),
        );
      const [owner, member] = users;
      business = (
        await db.business.create({
          data: {
            name: "Production email test",
            industry: "General",
            ownerId: owner.id,
          },
        })
      ).id;
      await db.businessMembership.create({
        data: {
          businessId: business,
          userId: member.id,
          role: member.role,
          center: member.center,
        },
      });
      const login = async (email: string) => {
        const response = await fetch(`${base}/api/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json", origin: base },
          body: JSON.stringify({ email, password }),
        });
        assert.equal(
          response.status,
          200,
          JSON.stringify(await response.json()),
        );
        return response.headers.get("set-cookie")!.split(";")[0];
      };
      const ownerCookie = await login(owner.email),
        memberCookie = await login(member.email);
      const post = async (cookie: string, action: string, data: object) => {
        const response = await fetch(`${base}/api/${action}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            origin: base,
            cookie,
            "X-BizCore-Business": business,
          },
          body: JSON.stringify(data),
        });
        const result = await response.json();
        assert.equal(response.status, 200, JSON.stringify(result));
        return result;
      };
      const task = await post(ownerCookie, "tasks", {
        title: "Production assignment",
        center: "Marketing",
        assigneeId: member.id,
      });
      await until(
        async () => received.length === 1,
        "assignment email after response",
      );
      assert.equal(received[0].from, "BizCore <admin@americastaxdr.com>");
      assert.deepEqual(received[0].to, [member.email]);
      assert.match(received[0].text, new RegExp(`task=${task.id}`));
      await post(memberCookie, "comments", {
        taskId: task.id,
        body: "Production reply",
      });
      await until(
        async () => received.length === 2,
        "comment email after response",
      );
      assert.deepEqual(received[1].to, [owner.email]);
      assert.equal((await fetch(`${base}/api/notification-jobs`)).status, 401);
      await db.notification.create({
        data: {
          businessId: business,
          userId: member.id,
          taskId: task.id,
          title: "Queued retry",
        },
      });
      const results = await Promise.all(
        [0, 1].map(() =>
          fetch(`${base}/api/notification-jobs`, {
            headers: { authorization: `Bearer ${secret}` },
          }),
        ),
      );
      assert.ok(results.every((r) => r.status === 200));
      assert.equal(received.length, 3);
      await until(
        async () =>
          (await db.notification.count({
            where: { businessId: business, emailStatus: "Sent" },
          })) === 3,
        "persisted provider acceptance",
      );
    } finally {
      if (child.exitCode === null) {
        child.kill("SIGTERM");
        await once(child, "exit");
      }
      await new Promise<void>((resolve) => provider.close(() => resolve()));
      if (business) {
        await db.comment.deleteMany({
          where: { task: { businessId: business } },
        });
        await db.notification.deleteMany({ where: { businessId: business } });
        await db.audit.deleteMany({ where: { businessId: business } });
        await db.task.deleteMany({ where: { businessId: business } });
        await db.businessMembership.deleteMany({
          where: { businessId: business },
        });
        await db.business.delete({ where: { id: business } });
      }
      await db.user.deleteMany({
        where: { id: { in: users.map((u) => u.id) } },
      });
      await db.$disconnect();
    }
  },
);
