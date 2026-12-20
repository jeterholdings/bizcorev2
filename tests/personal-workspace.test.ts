import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import type { User } from "@prisma/client";
import { db } from "../lib/db";
import { mutate, snapshot } from "../lib/service";
import { withBusiness } from "../lib/business-context";
import {
  defaultDashboard,
  emptyPersonalWorkspace,
  newCard,
  validatePersonalWorkspace,
  cardRows,
  chartGroups,
} from "../lib/personal-workspace";
import { receiveAiTask } from "../lib/task-api";
import {
  startZoho,
  finishZoho,
  zohoStatus,
  zohoRead,
  disconnectZoho,
  sanitizeZohoContent,
} from "../lib/zoho-mail";
import type { Workspace } from "../lib/types";

test("Personal workspaces, profiles, clocks, task integrations and Zoho remain scoped to the signed-in member", async (t) => {
  const prefix = `personal-${Date.now()}`,
    users: User[] = [],
    businesses: string[] = [];
  const reject = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === status,
    );
  let token = "",
    taskId = "";
  const originalFetch = globalThis.fetch;
  const previousEnv = Object.fromEntries(
    [
      "ZOHO_CLIENT_ID",
      "ZOHO_CLIENT_SECRET",
      "ZOHO_REDIRECT_URI",
      "ZOHO_REGION",
    ].map((key) => [key, process.env[key]]),
  );
  try {
    for (const [index, role, center] of [
      [0, "EXECUTIVE", "Executive"],
      [1, "TEAM_MEMBER", "Technology"],
      [2, "TEAM_MEMBER", "Marketing"],
    ] as const)
      users.push(
        await db.user.create({
          data: {
            name: `${prefix} ${index}`,
            email: `${prefix}-${index}@example.test`,
            passwordHash: "fixture",
            title: "Team member",
            role,
            center,
          },
        }),
      );
    const [owner, member, other] = users;
    for (const name of [prefix, `${prefix}-second`])
      businesses.push(
        (
          await db.business.create({
            data: { ownerId: owner.id, name, industry: "General" },
          })
        ).id,
      );
    for (const user of [member, other])
      await db.businessMembership.create({
        data: {
          businessId: businesses[0],
          userId: user.id,
          role: user.role,
          center: user.center,
        },
      });
    await db.businessMembership.create({
      data: {
        businessId: businesses[1],
        userId: member.id,
        role: "TEAM_MEMBER",
        center: "Marketing",
      },
    });
    const run = <T>(
      user: User,
      fn: (actor: User) => Promise<T>,
      business = businesses[0],
    ) => withBusiness(user, business, fn);
    const call = (
      user: User,
      action: string,
      body: Record<string, unknown>,
      business = businesses[0],
    ) => run(user, (actor) => mutate(actor, action, body), business);
    const view = (user: User, business = businesses[0]) =>
      run(user, snapshot, business);
    await t.test(
      "dashboard, card, sidebar and first-login preferences persist for one user in one business",
      async () => {
        const initial = await view(member);
        assert.equal(initial.personalWorkspace.version, 0);
        const config = emptyPersonalWorkspace();
        config.onboardingComplete = true;
        config.dashboards.Technology = defaultDashboard("Technology");
        config.dashboards.Technology.cards[0].title = "My releases";
        config.dashboards.Technology.cards[0].view = "bar";
        config.dashboards.Technology.cards[0].groupBy = "assignee";
        config.dashboards.Technology.cards[2].links = [
          { title: "Canva", url: "https://canva.com" },
        ];
        config.sidebar = {
          order: ["Technology|Releases & Deployments"],
          hidden: ["Technology|Infrastructure"],
          labels: { "Technology|Releases & Deployments": "Ship releases" },
        };
        await call(member, "personal-workspace", { config, version: 0 });
        const saved = await view(member);
        assert.equal(saved.personalWorkspace.version, 1);
        assert.equal(
          saved.personalWorkspace.config.dashboards.Technology.cards[0].title,
          "My releases",
        );
        assert.equal((await view(other)).personalWorkspace.version, 0);
        assert.equal(
          (await view(member, businesses[1])).personalWorkspace.version,
          0,
        );
        await reject(
          call(member, "personal-workspace", { config, version: 0 }),
          409,
        );
        await reject(
          call(member, "personal-workspace", {
            config,
            version: 1,
            userId: other.id,
          }),
          400,
        );
        const forged = structuredClone(config);
        forged.dashboards.Finance = defaultDashboard("Finance");
        await reject(
          call(member, "personal-workspace", { config: forged, version: 1 }),
          403,
        );
        const badLink = structuredClone(config);
        badLink.dashboards.Technology.cards[2].links[0].url =
          "javascript:alert(1)";
        await reject(
          call(member, "personal-workspace", { config: badLink, version: 1 }),
          400,
        );
        const financeCard = structuredClone(config);
        financeCard.dashboards.Technology.cards.push(
          newCard("commissions", "forbidden"),
        );
        await reject(
          call(member, "personal-workspace", {
            config: financeCard,
            version: 1,
          }),
          403,
        );
        assert.throws(
          () => validatePersonalWorkspace(undefined, member),
          /too large/,
        );
      },
    );
    await t.test(
      "profile editing cannot change identity, role, email or another user",
      async () => {
        await call(member, "profile", {
          name: "Updated display name",
          title: "Delivery lead",
          originalName: member.name,
          originalTitle: member.title,
        });
        assert.equal((await view(member)).user.name, "Updated display name");
        await reject(
          call(member, "profile", {
            name: "Forged",
            title: "CEO",
            originalName: "Updated display name",
            originalTitle: "Delivery lead",
            role: "EXECUTIVE",
          }),
          400,
        );
        await reject(
          call(member, "profile", {
            name: "Stale",
            title: "Old",
            originalName: member.name,
            originalTitle: member.title,
          }),
          409,
        );
        assert.equal(
          (await db.user.findUniqueOrThrow({ where: { id: member.id } })).role,
          "TEAM_MEMBER",
        );
      },
    );
    await t.test(
      "task and attendance notes are recorded at start and preserved or replaced on stop",
      async () => {
        const task = (await call(owner, "tasks", {
          title: "Release checks",
          center: "Technology",
          assigneeId: member.id,
          description: "Verify release",
        })) as { id: string };
        taskId = task.id;
        const timer = (await call(member, "time", {
          taskId,
          note: "Testing the release",
        })) as { id: string };
        await call(member, "time", { stop: true, id: timer.id });
        assert.equal(
          (await db.timeEntry.findUniqueOrThrow({ where: { id: timer.id } }))
            .note,
          "Testing the release",
        );
        const attendance = (await call(member, "attendance", {
          note: "Release support",
        })) as { id: string };
        await call(member, "attendance", {
          stop: true,
          id: attendance.id,
          note: "Release verified",
        });
        assert.equal(
          (
            await db.attendance.findUniqueOrThrow({
              where: { id: attendance.id },
            })
          ).note,
          "Release verified",
        );
        await reject(
          call(other, "attendance", {
            stop: true,
            id: attendance.id,
            note: "Changed",
          }),
          409,
        );
      },
    );
    await t.test(
      "task API keys create authorized tasks once and reject replay, escalation, revocation and expiry",
      async () => {
        const created = (await call(member, "task-api-keys", {
          label: "ChatGPT",
        })) as { token: string; id: string };
        token = created.token;
        assert.ok(token.startsWith("bizcore_tasks_"));
        const state = await view(member);
        assert.equal(JSON.stringify(state.taskApiKeys).includes(token), false);
        const request = (body: unknown, credential = token) =>
          new Request("http://localhost/api/integrations/ai-tasks", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${credential}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          });
        const input = {
          requestId: "meeting-item-1",
          title: "Document the release",
          description: "From approved meeting notes",
          center: "Technology",
        };
        const results = await Promise.all([
          receiveAiTask(request(input)),
          receiveAiTask(request(input)),
        ]);
        assert.equal(results[0].id, results[1].id);
        assert.equal(
          await db.task.count({
            where: { title: input.title, businessId: businesses[0] },
          }),
          1,
        );
        await reject(
          receiveAiTask(request({ ...input, title: "Different title" })),
          409,
        );
        await reject(
          receiveAiTask(
            request({
              ...input,
              requestId: "other-business",
              businessId: businesses[1],
            }),
          ),
          403,
        );
        await reject(
          receiveAiTask(
            request({ ...input, requestId: "escalate", assigneeId: other.id }),
          ),
          403,
        );
        await call(member, "task-api-keys", { id: created.id, revoke: true });
        await reject(
          receiveAiTask(request({ ...input, requestId: "after-revoke" })),
          401,
        );
        const second = (await call(member, "task-api-keys", {
          label: "Expired",
        })) as { token: string; id: string };
        await db.taskApiKey.update({
          where: { id: second.id },
          data: { expiresAt: new Date(0) },
        });
        await reject(receiveAiTask(request(input, second.token)), 401);
        const third = (await call(member, "task-api-keys", {
          label: "Membership change",
        })) as { token: string; id: string };
        await db.businessMembership.update({
          where: {
            businessId_userId: { businessId: businesses[0], userId: member.id },
          },
          data: { active: false },
        });
        await reject(receiveAiTask(request(input, third.token)), 403);
        await db.businessMembership.update({
          where: {
            businessId_userId: { businessId: businesses[0], userId: member.id },
          },
          data: { active: true },
        });
      },
    );
    await t.test(
      "dashboard groups use saved conditions over authorized source data",
      async () => {
        const data = (await view(member)) as unknown as Workspace;
        const card = newCard("tasks", "chart");
        card.measure = "hours";
        card.statuses = ["To do"];
        card.assigneeIds = [member.id];
        const rows = cardRows(data, card, "Technology");
        assert.ok(rows.some((row) => row.id === taskId));
        const totals = chartGroups(rows, card, (id) => id);
        assert.equal(
          totals.reduce((sum, group) => sum + group.value, 0),
          rows.reduce((sum, row) => sum + row.hours, 0),
        );
        card.minimum = 1;
        assert.equal(cardRows(data, card, "Technology").length, 0);
      },
    );
    await t.test(
      "Zoho OAuth state, mailbox data, and refresh tokens are restricted to the owning member and business",
      async () => {
        Object.assign(process.env, {
          ZOHO_CLIENT_ID: "fixture-client",
          ZOHO_CLIENT_SECRET: "fixture-secret",
          ZOHO_REDIRECT_URI: "http://localhost/api/zoho/callback",
          ZOHO_REGION: "us",
        });
        const safeHtml = sanitizeZohoContent(
          '<p>Read this</p><script>steal()</script><meta http-equiv="refresh" content="0;url=https://tracker.invalid"><img src="https://tracker.invalid/pixel"><a href="https://tracker.invalid">link</a><iframe src="https://tracker.invalid"></iframe>',
        );
        assert.equal(safeHtml, "<p>Read this</p><a>link</a>");
        let calls = 0;
        globalThis.fetch = async (input, init) => {
          const url = new URL(String(input));
          calls++;
          assert.ok(
            ["accounts.zoho.com", "mail.zoho.com"].includes(url.hostname),
          );
          if (url.pathname === "/oauth/v2/token")
            return Response.json({
              access_token: "fixture-access-token",
              refresh_token: "fixture-refresh-token",
              expires_in: 3600,
            });
          assert.equal(
            new Headers(init?.headers).get("Authorization"),
            "Zoho-oauthtoken fixture-access-token",
          );
          if (url.pathname === "/api/accounts")
            return Response.json({
              data: [{ accountId: "123", primaryEmailAddress: member.email }],
            });
          if (url.pathname.endsWith("/folders"))
            return Response.json({
              data: [
                { folderId: "456", folderName: "Inbox", folderType: "Inbox" },
              ],
            });
          if (url.pathname.endsWith("/messages/view"))
            return Response.json({
              data: [
                {
                  messageId: "789",
                  folderId: "456",
                  subject: "Launch",
                  fromAddress: "team@example.test",
                  summary: "Ready",
                  status: "0",
                },
              ],
            });
          if (url.pathname.endsWith("/content"))
            return Response.json({ data: { content: "<p>Release ready</p>" } });
          throw new Error("Unexpected fixture URL");
        };
        const start = await run(member, startZoho);
        const url = new URL(start.url);
        assert.equal(
          url.searchParams.get("scope"),
          "ZohoMail.accounts.READ,ZohoMail.messages.READ,ZohoMail.folders.READ",
        );
        await reject(
          finishZoho(
            other,
            new URLSearchParams({
              state: url.searchParams.get("state")!,
              code: "fixture-code",
            }),
            start.cookie,
          ),
          400,
        );
        assert.equal(calls, 0);
        await finishZoho(
          member,
          new URLSearchParams({
            state: url.searchParams.get("state")!,
            code: "fixture-code",
            "accounts-server": "http://attacker.invalid",
          }),
          start.cookie,
        );
        const connection = await db.zohoMailConnection.findUniqueOrThrow({
          where: {
            businessId_userId: { businessId: businesses[0], userId: member.id },
          },
        });
        assert.equal(
          connection.sealedTokens.includes("fixture-refresh-token"),
          false,
        );
        assert.equal((await run(other, zohoStatus)).connection, null);
        assert.equal(
          (await run(member, zohoStatus, businesses[1])).connection,
          null,
        );
        const list = await run(member, (actor) =>
          zohoRead(actor, "messages", new URLSearchParams({ folderId: "456" })),
        );
        assert.equal(
          (list as { messages: { subject: string }[] }).messages[0].subject,
          "Launch",
        );
        await db.zohoMailConnection.update({
          where: { id: connection.id },
          data: { expiresAt: new Date(0) },
        });
        const message = await run(member, (actor) =>
          zohoRead(
            actor,
            "message",
            new URLSearchParams({ folderId: "456", id: "789" }),
          ),
        );
        assert.equal(
          (message as { content: string }).content,
          "<p>Release ready</p>",
        );
        await reject(
          run(other, (actor) =>
            zohoRead(
              actor,
              "messages",
              new URLSearchParams({ folderId: "456" }),
            ),
          ),
          409,
        );
        await run(member, disconnectZoho);
        assert.equal((await run(member, zohoStatus)).connection, null);
        await reject(
          finishZoho(
            member,
            new URLSearchParams({
              state: url.searchParams.get("state")!,
              code: "fixture-code",
            }),
            start.cookie,
          ),
          400,
        );
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    const ids = users.map((user) => user.id);
    await db.session.deleteMany({ where: { userId: { in: ids } } });
    await db.timeEntry.deleteMany({ where: { userId: { in: ids } } });
    await db.attendance.deleteMany({ where: { userId: { in: ids } } });
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.audit.deleteMany({ where: { actorId: { in: ids } } });
    await db.task.deleteMany({ where: { businessId: { in: businesses } } });
    await db.business.deleteMany({ where: { id: { in: businesses } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
