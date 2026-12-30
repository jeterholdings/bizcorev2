import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { db } from "../lib/db";
import { withBusiness } from "../lib/business-context";
import { mutate, snapshot } from "../lib/service";
import {
  defaultTaskViews,
  emptyTaskCustomization,
  formulaValue,
  validateTaskCustomization,
  validateFieldValues,
  validateTaskViews,
  matchesRules,
  type CustomField,
} from "../lib/task-customization";
import {
  emptyPersonalWorkspace,
  defaultDashboard,
  validatePersonalWorkspace,
  newCard,
  cardRows,
  chartGroups,
} from "../lib/personal-workspace";
import type { Workspace } from "../lib/types";
const field: CustomField = {
  id: "effort",
  name: "Effort",
  type: "number",
  options: [],
  required: true,
  formula: "",
  color: "teal",
  description: "",
};
test("Typed fields, formulas and saved view validation reject invalid settings", () => {
  assert.equal(formulaValue("({{effort}} + 2) * 3", { effort: 4 }), 18);
  assert.equal(formulaValue("1 / 0", {}), null);
  assert.equal(formulaValue("globalThis.process.exit()", {}), null);
  assert.deepEqual(validateFieldValues({ effort: 2 }, [field], true), {
    effort: 2,
  });
  assert.throws(
    () => validateFieldValues({}, [field], true),
    /Effort is required/,
  );
  assert.throws(
    () => validateFieldValues({ effort: "2" }, [field]),
    /valid value/,
  );
  assert.deepEqual(validateFieldValues({ old: null, effort: 2 }, [field]), {
    effort: 2,
  });
  assert.throws(
    () => validateFieldValues({ other: 2 }, [field]),
    /no longer available/,
  );
  assert.throws(
    () =>
      validateFieldValues({ effort: 101 }, [{ ...field, type: "progress" }]),
    /valid value/,
  );
  const views = defaultTaskViews();
  views.views[0].columnWidths.title = 390;
  views.views[0].filters.rules.push({
    id: "rule",
    field: "custom:effort",
    operator: "gt",
    value: "3",
  });
  assert.deepEqual(validateTaskViews(views), views);
  views.views[0].columnWidths.title = -1;
  assert.throws(() => validateTaskViews(views), /Column widths/);
  assert.equal(
    matchesRules(
      { "custom:effort": 5 },
      {
        match: "all",
        rules: [
          { id: "r", field: "custom:effort", operator: "gt", value: "3" },
        ],
      },
    ),
    true,
  );
  assert.throws(
    () =>
      validateTaskCustomization({
        ...emptyTaskCustomization(),
        fields: [field, field],
      }),
    /unique/,
  );
});
test("Shared task configuration, dependencies, required fields, and bulk edits stay scoped and atomic", async () => {
  const prefix = `ux-${Date.now()}`;
  const owner = await db.user.create({
    data: {
      name: prefix,
      email: `${prefix}@example.test`,
      passwordHash: "fixture",
      title: "Owner",
      role: "EXECUTIVE",
      center: "Executive",
    },
  });
  const member = await db.user.create({
    data: {
      name: prefix,
      email: `${prefix}-member@example.test`,
      passwordHash: "fixture",
      title: "Member",
      role: "TEAM_MEMBER",
      center: "Technology",
    },
  });
  const business = await db.business.create({
    data: { name: prefix, ownerId: owner.id, industry: "General" },
  });
  const other = await db.business.create({
    data: { name: `${prefix}-other`, ownerId: owner.id, industry: "General" },
  });
  await db.businessMembership.create({
    data: {
      businessId: business.id,
      userId: member.id,
      role: member.role,
      center: member.center,
    },
  });
  const call = (
    action: string,
    body: Record<string, unknown>,
    user = owner,
    id = business.id,
  ) => withBusiness(user, id, (actor) => mutate(actor, action, body));
  const rejection = (promise: Promise<unknown>, status: number) =>
    assert.rejects(
      promise,
      (error: { status?: number }) => error.status === status,
    );
  try {
    await call("task-configuration", {
      version: 1,
      config: { ...emptyTaskCustomization(), fields: [field] },
    });
    await rejection(
      call(
        "task-configuration",
        { version: 2, config: emptyTaskCustomization() },
        member,
      ),
      403,
    );
    const create = async (title: string, id = business.id) =>
      call(
        "tasks",
        {
          title,
          center: "Technology",
          assigneeId: member.id,
          status: "To do",
          description: "Delivery notes",
          estimatedHours: 2,
        },
        owner,
        id,
      ) as Promise<{ id: string; version: number }>;
    const a = await create("First"),
      b = await create("Second"),
      foreign = (await call(
        "tasks",
        {
          title: "Foreign",
          center: "Executive",
          assigneeId: owner.id,
          status: "To do",
        },
        owner,
        other.id,
      )) as { id: string };
    await rejection(
      call("task-properties", {
        id: a.id,
        version: 1,
        customFields: { effort: "bad" },
      }),
      400,
    );
    await rejection(
      call("task-properties", {
        id: a.id,
        version: 1,
        dependencyIds: [foreign.id],
        dependencyReason: "Validate business boundary",
      }),
      403,
    );
    await call("task-properties", {
      id: a.id,
      version: 1,
      customFields: { effort: 4 },
      dependencyIds: [b.id],
      dependencyReason: "First task needs second delivery",
    });
    await rejection(
      call("task-properties", {
        id: b.id,
        version: 1,
        dependencyIds: [a.id],
        dependencyReason: "Validate cycle detection",
      }),
      400,
    );
    await rejection(
      call("task-properties", { id: a.id, version: 1, tags: ["launch"] }),
      409,
    );
    await rejection(
      call("tasks-bulk", {
        tasks: [
          { id: a.id, version: 2 },
          { id: b.id, version: 99 },
        ],
        patch: { priority: "High" },
      }),
      409,
    );
    assert.equal(
      (await db.task.findUniqueOrThrow({ where: { id: a.id } })).priority,
      "Normal",
    );
    await rejection(
      call("tasks-bulk", {
        tasks: [
          { id: a.id, version: 2 },
          { id: foreign.id, version: 1 },
        ],
        patch: { tags: ["launch"] },
      }),
      403,
    );
    await call("tasks-bulk", {
      tasks: [
        { id: a.id, version: 2 },
        { id: b.id, version: 1 },
      ],
      patch: { priority: "High", tags: ["launch"] },
    });
    assert.equal(
      await db.task.count({
        where: { businessId: business.id, priority: "High" },
      }),
      2,
    );
    await rejection(
      call("tasks-bulk", {
        tasks: [{ id: b.id, version: 2 }],
        patch: { status: "In review" },
      }),
      400,
    );
    await rejection(
      call("task-configuration", {
        version: 2,
        config: emptyTaskCustomization(),
      }),
      409,
    );
    const config = emptyPersonalWorkspace();
    config.dashboards.Technology = defaultDashboard("Technology");
    config.taskViews = { "Technology:work": defaultTaskViews() };
    config.dashboards.Technology.collections = [
      {
        id: "custom",
        title: "Launch",
        cards: [
          {
            ...newCard("tasks", "chart"),
            view: "donut",
            customMeasure: "effort",
            statuses: [],
            aggregate: "sum",
          },
        ],
      },
    ];
    config.dashboards.Technology.activeCollection = "custom";
    await call("personal-workspace", { version: 0, config }, member);
    const saved = await withBusiness(member, business.id, snapshot);
    assert.equal(
      saved.personalWorkspace.config.dashboards.Technology.activeCollection,
      "custom",
    );
    const card =
      saved.personalWorkspace.config.dashboards.Technology.collections![0]
        .cards[0];
    assert.equal(
      chartGroups(
        cardRows(saved as unknown as Workspace, card, "Technology"),
        card,
        (id) => id,
      )[0].value,
      4,
    );
    assert.deepEqual(
      validatePersonalWorkspace(config, member).taskViews,
      config.taskViews,
    );
  } finally {
    await db.notification.deleteMany({
      where: { businessId: { in: [business.id, other.id] } },
    });
    await db.audit.deleteMany({
      where: { businessId: { in: [business.id, other.id] } },
    });
    await db.task.deleteMany({
      where: { businessId: { in: [business.id, other.id] } },
    });
    await db.business.deleteMany({
      where: { id: { in: [business.id, other.id] } },
    });
    await db.user.deleteMany({ where: { id: { in: [owner.id, member.id] } } });
    await db.$disconnect();
  }
});
