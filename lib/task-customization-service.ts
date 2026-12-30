import { validateRecurringDates } from "./task-recurrence";
import type { User, Prisma } from "@prisma/client";
import { db } from "./db";
import { taskFollowerIds } from "./task-popup-service";
import {
  businessId,
  businessMember,
  currentBusiness,
} from "./business-context";
import {
  canTask,
  canAction,
  isExecutive,
  manages,
  canCenter,
  scopeAllows,
} from "./config";
import { HttpError } from "./errors";
import {
  readTaskCustomization,
  validateTaskCustomization,
  validateFieldValues,
  stringList,
} from "./task-customization";
import {
  taskAssignees,
  submissionStatus,
  taskReviewSettings,
  statusOptions,
  taskItems,
} from "./task-collaboration";
export async function validateTaskDependencies(
  tx: Prisma.TransactionClient,
  u: User,
  task: { id: string; status: string },
  dependencyIds: string[],
  reason?: unknown,
) {
  const previous = await tx.task.findUniqueOrThrow({ where: { id: task.id } });
  if (dependencyIds.some((id) => !previous.dependencyIds.includes(id))) {
    if (currentBusiness().ownerId !== u.id)
      throw new HttpError(
        403,
        "The business owner must approve new task dependencies",
      );
    if (typeof reason !== "string" || !reason.trim() || reason.length > 2000)
      throw new HttpError(
        400,
        "Explain why these dependencies are necessary (maximum 2000 characters)",
      );
  }
  if (dependencyIds.includes(task.id))
    throw new HttpError(400, "A task cannot depend on itself");
  const dependencies = await tx.task.findMany({
    where: {
      id: { in: dependencyIds },
      businessId: businessId(),
      archived: false,
    },
  });
  if (
    dependencies.length !== dependencyIds.length ||
    dependencies.some((dependency) => !canTask(u, dependency))
  )
    throw new HttpError(403, "Choose accessible dependencies in this business");
  const all = await tx.task.findMany({
    where: { businessId: businessId() },
    select: { id: true, dependencyIds: true },
  });
  const graph = new Map(
    all.map((row) => [
      row.id,
      row.id === task.id ? dependencyIds : row.dependencyIds,
    ]),
  );
  const visiting = new Set<string>(),
    visited = new Set<string>();
  const cycle = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const next of graph.get(id) ?? []) if (cycle(next)) return true;
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  if (cycle(task.id))
    throw new HttpError(400, "Dependencies cannot form a cycle");
  if (
    ["Done", "In review"].includes(task.status) &&
    dependencies.some(
      (dependency) => !["Done", "Cancelled"].includes(dependency.status),
    )
  )
    throw new HttpError(
      409,
      "Reopen this task before adding unfinished dependencies",
    );
}
export async function taskProperties(u: User, b: Record<string, unknown>) {
  if (!Number.isInteger(b.version) || Number(b.version) < 1)
    throw new HttpError(400, "A task version is required");
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId() + ":task-properties"}))`;
    const task = await tx.task.findFirst({
      where: { id: String(b.id), businessId: businessId() },
    });
    if (!task) throw new HttpError(404, "Task not found");
    if (!canTask(u, task) || !canAction(u, task.center, "edit"))
      throw new HttpError(403, "You cannot edit this task");
    if (task.archived)
      throw new HttpError(409, "Restore this task before editing");
    const review = taskReviewSettings(
      task,
      b.requiresReview,
      isExecutive(u) || (manages(u) && canTask(u, task)),
      currentBusiness().ownerId!,
      u.id,
    );
    const customization = readTaskCustomization(
      currentBusiness().taskCustomization,
    );
    const customFields = validateFieldValues(
      b.customFields ?? task.customFields,
      customization.fields,
      ["In review", "Done"].includes(task.status),
    );
    for (const field of customization.fields.filter(
      (field) => field.type === "people",
    ))
      for (const id of (customFields[field.id] as string[] | null) ?? [])
        await businessMember(id);
    const tags = b.tags === undefined ? task.tags : stringList(b.tags, 20);
    const taskType = String(b.taskType ?? task.taskType);
    if (!customization.types.includes(taskType))
      throw new HttpError(400, "Choose a configured task type");
    const dependencyIds =
      b.dependencyIds === undefined
        ? task.dependencyIds
        : stringList(b.dependencyIds, 50);
    await validateTaskDependencies(
      tx,
      u,
      task,
      dependencyIds,
      b.dependencyReason,
    );
    let startDate = task.startDate;
    if (b.startDate !== undefined) {
      if (!(
        task.creatorId === u.id ||
        isExecutive(u) ||
        (manages(u) && canTask(u, task))
      ))
        throw new HttpError(
          403,
          "Only the creator or managers can change the task schedule",
        );
      startDate = b.startDate ? new Date(String(b.startDate)) : null;
      if (startDate && Number.isNaN(+startDate))
        throw new HttpError(400, "Enter a valid start date");
      if (startDate && task.dueDate && startDate > task.dueDate)
        throw new HttpError(400, "Start date must be before the due date");
    }
    validateRecurringDates(task.recurrence, startDate, task.dueDate);
    const lock = await tx.task.updateMany({
      where: {
        id: task.id,
        businessId: businessId(),
        version: Number(b.version),
      },
      data: {
        ...review,
        customFields: customFields as Prisma.InputJsonValue,
        tags,
        taskType,
        dependencyIds,
        startDate,
        version: { increment: 1 },
      },
    });
    if (!lock.count)
      throw new HttpError(409, "This task changed. Refresh and try again.");
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        entityId: task.id,
        center: task.center,
        action: "Task properties updated",
        details: JSON.stringify({
          before: {
            requiresReview: task.requiresReview,
            reviewerId: task.reviewerId,
            customFields: task.customFields,
            tags: task.tags,
            taskType: task.taskType,
            dependencyIds: task.dependencyIds,
            startDate: task.startDate,
          },
          after: {
            ...review,
            customFields,
            tags,
            taskType,
            dependencyIds,
            dependencyReason: b.dependencyReason,
            startDate,
          },
        }),
      },
    });
    await tx.notification.createMany({
      data: [
        ...new Set([...taskAssignees(task), ...(await taskFollowerIds(task))]),
      ]
        .filter((id) => id !== u.id)
        .map((userId) => ({
          userId,
          businessId: businessId(),
          taskId: task.id,
          title: `${u.name} updated properties on “${task.title}”`,
        })),
    });
    return tx.task.findUniqueOrThrow({ where: { id: task.id } });
  });
}
export async function taskConfiguration(u: User, b: Record<string, unknown>) {
  if (!Number.isInteger(b.version) || Number(b.version) < 1)
    throw new HttpError(400, "A configuration version is required");
  if (
    !(isExecutive(u) || u.role === "OPERATIONS_MANAGER") ||
    !canAction(u, u.center, "administer")
  )
    throw new HttpError(
      403,
      "Only workspace managers can configure shared task fields and types",
    );
  const config = validateTaskCustomization(b.config);
  const tasks = await db.task.findMany({
    where: { businessId: businessId(), archived: false },
    select: { taskType: true, customFields: true },
  });
  if (tasks.some((task) => !config.types.includes(task.taskType)))
    throw new HttpError(409, "Move existing tasks before removing a task type");
  for (const task of tasks) {
    try {
      validateFieldValues(task.customFields, config.fields);
    } catch {
      throw new HttpError(
        409,
        "Clear or migrate existing values before removing or changing a custom field",
      );
    }
  }
  return db.$transaction(async (tx) => {
    const lock = await tx.business.updateMany({
      where: { id: businessId(), taskCustomizationVersion: Number(b.version) },
      data: {
        taskCustomization: config as unknown as Prisma.InputJsonValue,
        taskCustomizationVersion: { increment: 1 },
      },
    });
    if (!lock.count)
      throw new HttpError(
        409,
        "Task configuration changed. Refresh before saving.",
      );
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: u.id,
        entityId: businessId(),
        center: u.center,
        action: "Task customization configured",
        details: config.fields.map((field) => field.name).join(", "),
      },
    });
    return { saved: true };
  });
}
export async function bulkTasks(u: User, b: Record<string, unknown>) {
  if (!Array.isArray(b.tasks) || !b.tasks.length || b.tasks.length > 100)
    throw new HttpError(400, "Select 1–100 tasks");
  const requested = b.tasks as { id: string; version: number }[];
  if (
    requested.some(
      (task) => typeof task.id !== "string" || !Number.isInteger(task.version),
    ) ||
    new Set(requested.map((task) => task.id)).size !== requested.length
  )
    throw new HttpError(400, "Invalid task selection");
  const patch = b.patch as Record<string, unknown>;
  if (
    !patch ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    !Object.keys(patch).length ||
    Object.keys(patch).some(
      (key) =>
        ![
          "status",
          "priority",
          "assigneeIds",
          "dueDate",
          "tags",
          "archived",
        ].includes(key),
    )
  )
    throw new HttpError(400, "Choose a supported bulk action");
  const tasks = await db.task.findMany({
    where: {
      id: { in: requested.map((task) => task.id) },
      businessId: businessId(),
      archived: false,
    },
    include: { processSteps: true },
  });
  if (
    tasks.length !== requested.length ||
    tasks.some(
      (task) => !canTask(u, task) || !canAction(u, task.center, "edit"),
    )
  )
    throw new HttpError(403, "Some selected tasks are outside your access");
  const options = statusOptions(currentBusiness().taskStatusOptions);
  const assigneeIds =
    patch.assigneeIds === undefined ? null : stringList(patch.assigneeIds, 30);
  if (assigneeIds && !assigneeIds.length)
    throw new HttpError(400, "Choose at least one assignee");
  const assignees = assigneeIds
    ? await Promise.all(assigneeIds.map((id) => businessMember(id)))
    : [];
  const updates: {
    task: (typeof tasks)[number];
    data: Prisma.TaskUncheckedUpdateManyInput;
  }[] = [];
  for (const task of tasks) {
    if (task.version !== requested.find((item) => item.id === task.id)?.version)
      throw new HttpError(
        409,
        "A selected task changed. Refresh before updating.",
      );
    const manager =
      isExecutive(u) ||
      (manages(u) &&
        (canCenter(u, task.center) || u.role === "OPERATIONS_MANAGER"));
    const data: Prisma.TaskUncheckedUpdateManyInput = {};
    const planner = manager || task.creatorId === u.id;
    if (patch.priority !== undefined) {
      if (!planner)
        throw new HttpError(
          403,
          "Only the creator or managers can change priorities",
        );
      if (
        !["Low", "Normal", "High", "Critical"].includes(String(patch.priority))
      )
        throw new HttpError(400, "Invalid priority");
      data.priority = String(patch.priority);
    }
    if (assigneeIds) {
      if (!manager)
        throw new HttpError(403, "Only managers can reassign tasks");
      for (const assignee of assignees)
        if (
          !canAction(assignee, task.center, "view") ||
          !scopeAllows(assignee, task.center, {
            assigneeId: assigneeIds[0],
            assigneeIds,
            creatorId: task.creatorId,
          })
        )
          throw new HttpError(403, "An assignee cannot access this work");
      data.assigneeId = assigneeIds[0];
      data.assigneeIds = assigneeIds;
    }
    if (patch.tags !== undefined) data.tags = stringList(patch.tags, 20);
    if (patch.dueDate !== undefined) {
      if (!planner)
        throw new HttpError(
          403,
          "Only the creator or managers can change due dates",
        );
      const date = patch.dueDate ? new Date(String(patch.dueDate)) : null;
      if (date && Number.isNaN(+date))
        throw new HttpError(400, "Invalid due date");
      if (date && task.startDate && date < task.startDate)
        throw new HttpError(400, "Due date must be after the start date");
      validateRecurringDates(task.recurrence, task.startDate, date);
      data.dueDate = date;
    }
    if (patch.status !== undefined) {
      const normalized = submissionStatus(String(patch.status), options, u, {
        ...task,
        requiresReview: task.requiresReview || task.status === "In review",
        reviewerId:
          task.requiresReview || task.status === "In review"
            ? currentBusiness().ownerId
            : null,
      });
      const option = options.find(
        (option) => option.name === normalized || option.state === normalized,
      );
      if (!option) throw new HttpError(400, "Choose a configured task status");
      if (["In review", "Done"].includes(option.state)) {
        if (!manager && !taskAssignees(task).includes(u.id))
          throw new HttpError(
            403,
            "Only an assignee or manager can complete this task",
          );
        validateFieldValues(
          task.customFields,
          readTaskCustomization(currentBusiness().taskCustomization).fields,
          true,
        );
        if (
          task.processSteps.some((step) => !step.done) ||
          taskItems(task.checklist).some((item) => !item.done) ||
          taskItems(task.milestones).some((item) => !item.done) ||
          (await db.task.count({
            where: {
              businessId: businessId(),
              OR: [
                { parentTaskId: task.id, archived: false },
                { id: { in: task.dependencyIds } },
              ],
              status: { notIn: ["Done", "Cancelled"] },
            },
          }))
        )
          throw new HttpError(
            409,
            "Complete supporting work before submitting delivery",
          );
      }
      data.requiresReview =
        task.requiresReview ||
        task.status === "In review" ||
        option.state === "In review";
      data.reviewerId = data.requiresReview ? currentBusiness().ownerId : null;
      data.status = option.state;
      data.statusLabel = option.name;
      data.reviewOutcome =
        option.state === "Done"
          ? task.status === "Done" && task.reviewOutcome === "Accepted"
            ? "Accepted"
            : "Completed"
          : option.state === "In review"
            ? "Awaiting review"
            : task.reviewOutcome;
    }
    if (patch.archived !== undefined) {
      if (patch.archived !== true)
        throw new HttpError(400, "Use restore on individual deleted tasks");
      if (!manager && task.creatorId !== u.id)
        throw new HttpError(
          403,
          "Only the creator or manager can delete this task",
        );
      if (
        (await db.timeEntry.count({
          where: { taskId: task.id, endedAt: null },
        })) ||
        (await db.task.count({
          where: { parentTaskId: task.id, archived: false },
        }))
      )
        throw new HttpError(409, "Stop task timers and delete subtasks first");
      data.archived = true;
    }
    updates.push({ task, data });
  }
  return db.$transaction(async (tx) => {
    for (const { task, data } of updates) {
      const lock = await tx.task.updateMany({
        where: {
          id: task.id,
          businessId: businessId(),
          version: task.version,
          archived: false,
        },
        data: { ...data, version: { increment: 1 } },
      });
      if (!lock.count)
        throw new HttpError(
          409,
          "A selected task changed. No bulk changes were saved.",
        );
      await tx.audit.create({
        data: {
          businessId: businessId(),
          actorId: u.id,
          entityId: task.id,
          center: task.center,
          action: "Task bulk updated",
          details: JSON.stringify({
            before: {
              status: task.status,
              priority: task.priority,
              tags: task.tags,
              assigneeIds: taskAssignees(task),
              dueDate: task.dueDate,
              archived: task.archived,
            },
            after: data,
          }),
        },
      });
      await tx.notification.createMany({
        data: [
          ...new Set([
            ...(assigneeIds ?? taskAssignees(task)),
            task.creatorId,
            ...(data.status === "In review" &&
            typeof data.reviewerId === "string"
              ? [data.reviewerId]
              : []),
          ]),
        ]
          .filter((id) => id !== u.id)
          .map((userId) => ({
            userId,
            businessId: businessId(),
            taskId: task.id,
            title: `${u.name} updated “${task.title}”`,
          })),
      });
    }
    return { updated: updates.length };
  });
}
