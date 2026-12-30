import { recurrenceValue, validateRecurringDates } from "./task-recurrence";
import type { Prisma, User } from "@prisma/client";
import { db } from "./db";
import {
  businessId,
  businessMember,
  currentBusiness,
} from "./business-context";
import {
  canAction,
  canCenter,
  canTask,
  isExecutive,
  manages,
  scopeAllows,
} from "./config";
import { HttpError } from "./errors";
import {
  readTaskCustomization,
  stringList,
  validateFieldValues,
} from "./task-customization";
import { taskAssignees, taskItems } from "./task-collaboration";
import { validateTaskDependencies } from "./task-customization-service";
import { taskFollowerIds } from "./task-popup-service";

const allowed = [
  "title",
  "description",
  "priority",
  "dueDate",
  "startDate",
  "recurrence",
  "estimatedHours",
  "assigneeIds",
  "taskType",
  "tags",
  "customFields",
  "evidence",
  "dependencyIds",
  "dependencyReason",
  "checklist",
  "milestones",
];
const planningFields = [
  "title",
  "description",
  "priority",
  "dueDate",
  "startDate",
  "recurrence",
  "estimatedHours",
  "assigneeIds",
];
function text(value: unknown, label: string, max: number, required = false) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new HttpError(
      400,
      `Enter a valid ${label.toLowerCase()} (maximum ${max} characters)`,
    );
  return value.trim();
}
function date(value: unknown) {
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new HttpError(400, "Enter a valid date");
  const result = new Date(value);
  if (Number.isNaN(+result)) throw new HttpError(400, "Enter a valid date");
  return result;
}
/** Atomically save task field/section drafts without changing completion or review state. */
export async function taskSummaryMutation(
  u: User,
  body: Record<string, unknown>,
) {
  if (!Number.isInteger(body.version) || Number(body.version) < 1)
    throw new HttpError(400, "A task version is required");
  if (
    !body.patch ||
    typeof body.patch !== "object" ||
    Array.isArray(body.patch)
  )
    throw new HttpError(400, "Provide task field changes");
  const patch = body.patch as Record<string, unknown>,
    keys = Object.keys(patch);
  if (!keys.length || keys.some((key) => !allowed.includes(key)))
    throw new HttpError(400, "Choose editable task fields");
  return db.$transaction(async (tx) => {
    if ("dependencyIds" in patch)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":task-properties"}))`;
    const task = await tx.task.findFirst({
      where: { id: String(body.id), businessId: businessId() },
    });
    if (!task) throw new HttpError(404, "Task not found");
    if (!canTask(u, task) || !canAction(u, task.center, "edit"))
      throw new HttpError(403, "You cannot edit this task");
    if (task.archived)
      throw new HttpError(409, "Restore this task before editing");
    if (task.version !== body.version)
      throw new HttpError(409, "This task changed. Refresh and try again.");
    const manager =
      isExecutive(u) ||
      (manages(u) &&
        (canCenter(u, task.center) ||
          (u.role === "OPERATIONS_MANAGER" &&
            !["Executive", "HR", "Finance"].includes(task.center))));
    if (!manager && keys.some((key) => planningFields.includes(key)))
      throw new HttpError(
        403,
        "Only managers can change task assignments or planning",
      );
    const config = readTaskCustomization(currentBusiness().taskCustomization);
    const data: Prisma.TaskUncheckedUpdateManyInput = {};
    if ("title" in patch) data.title = text(patch.title, "Title", 200, true);
    if ("description" in patch)
      data.description = text(patch.description, "Description", 10000);
    if ("priority" in patch) {
      if (
        !["Low", "Normal", "High", "Critical"].includes(String(patch.priority))
      )
        throw new HttpError(400, "Choose a valid priority");
      data.priority = String(patch.priority);
    }
    if ("estimatedHours" in patch) {
      const hours = Number(patch.estimatedHours);
      if (!Number.isFinite(hours) || hours < 0 || hours > 1e12)
        throw new HttpError(400, "Enter a valid task estimate");
      data.estimatedHours = hours;
    }
    const due = "dueDate" in patch ? date(patch.dueDate) : task.dueDate;
    const start = "startDate" in patch ? date(patch.startDate) : task.startDate;
    if (start && due && start > due)
      throw new HttpError(400, "Start date must be on or before the due date");
    const recurrence = recurrenceValue(patch.recurrence ?? task.recurrence);
    validateRecurringDates(recurrence, start, due);
    if ("recurrence" in patch) data.recurrence = recurrence;
    if ("dueDate" in patch) data.dueDate = due;
    if ("startDate" in patch) data.startDate = start;
    if ("assigneeIds" in patch) {
      const ids = stringList(patch.assigneeIds, 30);
      if (!ids.length) throw new HttpError(400, "Choose at least one assignee");
      for (const id of ids) {
        const member = await businessMember(id);
        if (
          !canAction(member, task.center, "view") ||
          !scopeAllows(member, task.center, {
            creatorId: task.creatorId,
            assigneeId: ids[0],
            assigneeIds: ids,
          })
        )
          throw new HttpError(403, "Assignees must have access to this work");
      }
      data.assigneeId = ids[0];
      data.assigneeIds = ids;
    }
    if ("taskType" in patch) {
      if (!config.types.includes(String(patch.taskType)))
        throw new HttpError(400, "Choose a configured task type");
      data.taskType = String(patch.taskType);
    }
    if ("tags" in patch) data.tags = stringList(patch.tags, 20);
    if ("customFields" in patch) {
      const values = validateFieldValues(
        patch.customFields,
        config.fields,
        ["Done", "In review"].includes(task.status),
      );
      for (const field of config.fields.filter(
        (field) => field.type === "people",
      ))
        for (const id of (values[field.id] as string[] | null) ?? [])
          await businessMember(id);
      data.customFields = values as Prisma.InputJsonValue;
    }
    if ("evidence" in patch) {
      const value = text(patch.evidence, "Delivery link", 2000);
      if (value && !/^https?:\/\//.test(value))
        throw new HttpError(400, "Delivery links must use HTTP or HTTPS");
      data.evidence = value;
    }
    if ("dependencyIds" in patch) {
      const ids = stringList(patch.dependencyIds, 50);
      await validateTaskDependencies(tx, u, task, ids, patch.dependencyReason);
      data.dependencyIds = ids;
    }
    for (const field of ["checklist", "milestones"] as const)
      if (field in patch) {
        if (["Done", "In review", "Cancelled"].includes(task.status))
          throw new HttpError(
            409,
            "Reopen this task before changing its breakdown",
          );
        data[field] = taskItems(patch[field]);
      }
    const lock = await tx.task.updateMany({
      where: { id: task.id, businessId: businessId(), version: task.version },
      data: { ...data, version: { increment: 1 } },
    });
    if (!lock.count)
      throw new HttpError(409, "This task changed. Refresh and try again.");
    const saved = await tx.task.findUniqueOrThrow({ where: { id: task.id } });
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        entityId: task.id,
        center: task.center,
        action: "Task updated",
        details: JSON.stringify({
          before: Object.fromEntries(
            keys.map((key) => [key, task[key as keyof typeof task]]),
          ),
          dependencyReason: patch.dependencyReason,
          after: Object.fromEntries(
            keys.map((key) => [key, saved[key as keyof typeof saved]]),
          ),
        }),
      },
    });
    const recipients = [
      ...new Set([
        ...taskAssignees(saved),
        saved.creatorId,
        ...(await taskFollowerIds(saved)),
      ]),
    ];
    const authorized: string[] = [];
    for (const id of recipients.filter((id) => id !== u.id)) {
      const member = await businessMember(id).catch(() => null);
      if (member && canTask(member, saved)) authorized.push(id);
    }
    await tx.notification.createMany({
      data: authorized.map((userId) => ({
        userId,
        businessId: businessId(),
        taskId: task.id,
        title: `${u.name} updated “${saved.title}”`,
      })),
    });
    return saved;
  });
}
