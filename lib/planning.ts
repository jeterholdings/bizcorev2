import { processFunnelQueue } from "./funnels";
import { createHash, timingSafeEqual } from "node:crypto";
import type { User } from "@prisma/client";
import { businessId, businessMember } from "./business-context";
import { canCenter, isExecutive, manages, centers } from "./config";
import { db } from "./db";
import { HttpError } from "./errors";
import { addDays, frequencies, isDay, parseCalendar } from "./schedule";
import { processMarketingQueue } from "./marketing-email";

export const canManageSchedule = (user: User) =>
  isExecutive(user) ||
  user.role === "OPERATIONS_MANAGER" ||
  (manages(user) && canCenter(user, "Marketing"));

const text = (value: unknown, label: string, max: number) => {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new HttpError(
      400,
      `${label} is required (maximum ${max} characters)`,
    );
  return value.trim();
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export async function planningMutation(
  user: User,
  action: string,
  body: Record<string, unknown>,
) {
  const selected = businessId();
  if (action === "backlog-import") {
    if (
      !isExecutive(user) &&
      user.role !== "OPERATIONS_MANAGER" &&
      !canCenter(user, "Technology")
    )
      throw new HttpError(
        403,
        "Assignment import requires a workspace manager",
      );
    if (
      !manages(user) ||
      !Array.isArray(body.rows) ||
      !body.rows.length ||
      body.rows.length > 100
    )
      throw new HttpError(
        400,
        "Select between one and 100 assignments as a manager",
      );
    const importSource = text(body.source, "Source", 150);
    const center = text(body.center, "Center", 50);
    if (
      !centers.includes(center as (typeof centers)[number]) ||
      (!canCenter(user, center) &&
        !(
          user.role === "OPERATIONS_MANAGER" &&
          ["Marketing", "Technology"].includes(center)
        ))
    )
      throw new HttpError(403, "You cannot import work for this center");
    const candidates = body.rows.map((row: unknown) => {
      if (!row || typeof row !== "object")
        throw new HttpError(400, "An assignment row is invalid");
      const input = row as Record<string, unknown>;
      const title = text(input.title, "Assignment title", 200);
      const reference = text(input.reference, "Source row key", 200);
      const sourceOwner = text(input.sourceOwner, "Source owner", 150);
      const sourceStatus = text(input.sourceStatus, "Source status", 100);
      const description =
        typeof input.description === "string"
          ? input.description.slice(0, 8000)
          : "";
      const assigneeId = text(input.assigneeId, "Assignee", 200);
      const dueDate = input.dueDate || null;
      if (dueDate && !isDay(dueDate))
        throw new HttpError(400, "Enter dates in YYYY-MM-DD format");
      return {
        title,
        description: [
          description,
          `Source: ${importSource}`,
          `Original owner: ${sourceOwner}`,
          `Original status: ${sourceStatus}`,
        ]
          .filter(Boolean)
          .join("\n"),
        center,
        assigneeId,
        importReference: hash(`${importSource}/${reference}`),
        dueDate: dueDate ? new Date(`${dueDate}T00:00:00Z`) : null,
        creatorId: user.id,
        businessId: selected,
      };
    });
    await Promise.all(
      [...new Set(candidates.map((row) => row.assigneeId))].map(async (id) => {
        const person = await businessMember(id);
        if (!canCenter(person, center) && !isExecutive(user))
          throw new HttpError(
            403,
            "Choose an assignee with access to the assignment's center",
          );
      }),
    );
    return db.$transaction(async (tx) => {
      const created = await tx.task.createManyAndReturn({
        data: candidates,
        skipDuplicates: true,
      });
      if (created.length) {
        await tx.notification.createMany({
          data: created
            .filter((item) => item.assigneeId !== user.id)
            .map((item) => ({
              businessId: selected,
              userId: item.assigneeId,
              taskId: item.id,
              title: `Imported assignment: ${item.title}`,
            })),
        });
        await tx.audit.create({
          data: {
            businessId: selected,
            actorId: user.id,
            center,
            action: "Assignments imported",
            entityId: selected,
            details: `${created.length} from ${importSource}`,
          },
        });
      }
      return {
        imported: created.length,
        skipped: candidates.length - created.length,
      };
    });
  }

  if (!canManageSchedule(user))
    throw new HttpError(403, "You cannot manage this calendar");
  if (action === "calendar-import") {
    if (typeof body.ical !== "string" || body.ical.length > 80000)
      throw new HttpError(400, "Choose an iCalendar file under 80 KB");
    let parsed: ReturnType<typeof parseCalendar>;
    try {
      parsed = parseCalendar(body.ical);
    } catch (error) {
      throw new HttpError(400, (error as Error).message);
    }
    const picked = Array.isArray(body.include) ? new Set(body.include) : null;
    const input = parsed.filter(({ uid }) => !picked || picked.has(uid));
    if (!input.length)
      throw new HttpError(400, "Select calendar events to import");
    const result = await db.scheduleSeries.createMany({
      data: input.map(({ uid, ...event }) => ({
        ...event,
        businessId: selected,
        sourceKey: hash(uid),
      })),
      skipDuplicates: true,
    });
    return { imported: result.count, skipped: input.length - result.count };
  }

  if (action === "calendar-series") {
    const startsOn = body.startsOn;
    const endsOn = body.endsOn || null;
    const frequency = String(body.frequency);
    const preparationDays = Number(body.preparationDays ?? 0);
    if (
      !isDay(startsOn) ||
      (endsOn !== null && (!isDay(endsOn) || endsOn < startsOn)) ||
      !frequencies.includes(frequency as (typeof frequencies)[number]) ||
      !Number.isInteger(preparationDays) ||
      preparationDays < 0 ||
      preparationDays > 60
    )
      throw new HttpError(
        400,
        "Enter valid dates, repeat pattern, and preparation days (0–60)",
      );
    const data = {
      title: text(body.title, "Event title", 200),
      notes: typeof body.notes === "string" ? body.notes.slice(0, 2500) : "",
      startsOn,
      endsOn,
      frequency,
      preparationDays,
      archived: body.archived === true,
    };
    if (!body.id)
      return db.scheduleSeries.create({
        data: { ...data, businessId: selected },
      });
    const result = await db.scheduleSeries.updateMany({
      where: {
        id: String(body.id),
        businessId: selected,
        version: Number(body.version),
      },
      data: { ...data, version: { increment: 1 } },
    });
    if (!result.count)
      throw new HttpError(409, "Calendar entry changed or is unavailable");
    return { id: body.id };
  }
  throw new HttpError(404, "Unknown planning operation");
}

export async function createHandoffReminders(now = new Date()) {
  const chicago = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    timeZone: "America/Chicago",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    chicago.find((entry) => entry.type === type)?.value;
  if (part("weekday") !== "Thu") return { count: 0 };
  const day = `${part("year")}-${part("month")}-${part("day")}`;
  const week = addDays(day, -3);
  const tasks = await db.task.findMany({
    where: {
      businessId: { not: null },
      archived: false,
      status: { notIn: ["Done", "Cancelled"] },
      dueDate: { gte: new Date(week), lt: new Date(addDays(week, 7)) },
      assignee: { active: true },
      business: { ownerId: { not: null } },
    },
    select: {
      businessId: true,
      assigneeId: true,
      business: {
        select: {
          ownerId: true,
          memberships: { where: { active: true }, select: { userId: true } },
        },
      },
    },
  });
  const counts = new Map<
    string,
    { businessId: string; userId: string; count: number }
  >();
  for (const task of tasks) {
    if (
      !task.businessId ||
      !task.business ||
      (task.business.ownerId !== task.assigneeId &&
        !task.business.memberships.some(
          (membership) => membership.userId === task.assigneeId,
        ))
    )
      continue;
    const key = `weekly-handoff/${task.businessId}/${task.assigneeId}/${week}`;
    const previous = counts.get(key);
    counts.set(key, {
      businessId: task.businessId,
      userId: task.assigneeId,
      count: (previous?.count ?? 0) + 1,
    });
  }
  return db.notification.createMany({
    data: [...counts].map(([reminderKey, { businessId, userId, count }]) => ({
      reminderKey,
      businessId,
      userId,
      title: `Thursday handoff by 5 pm Central · ${count} open assignment${count === 1 ? "" : "s"} this week`,
    })),
    skipDuplicates: true,
  });
}

export async function runWorkspaceJobs(
  request: Request,
  notificationsOnly = false,
  funnelsOnly = false,
) {
  const secret = process.env.CRON_SECRET ?? "";
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (
    secret.length < 24 ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    throw new HttpError(401, "Invalid jobs credential");
  if (funnelsOnly) return processFunnelQueue();
  const { processNotificationEmails } = await import("./notification-email");
  if (notificationsOnly) return processNotificationEmails(40);
  const reminders = await createHandoffReminders();
  const [email, notifications, funnels] = await Promise.all([
    processMarketingQueue(),
    processNotificationEmails(40),
    processFunnelQueue(),
  ]);
  return {
    reminders: reminders.count,
    email: email.processed,
    funnels: funnels.processed,
    notifications: notifications.processed,
  };
}
