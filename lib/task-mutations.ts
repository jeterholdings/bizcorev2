import {
  validateFieldValues,
  readTaskCustomization,
} from "./task-customization";
import type { User, Prisma } from "@prisma/client";
import { db } from "./db";
import { taskFollowerIds } from "./task-popup-service";
import {
  businessId,
  currentBusiness,
  businessMember,
} from "./business-context";
import { canTask, canAction, isExecutive, manages } from "./config";
import { HttpError } from "./errors";
import {
  taskAssignees,
  canManageTaskStatuses,
  taskItems,
  statusOptions,
  validateStatusOptions,
} from "./task-collaboration";

export async function taskMutation(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  const selected = businessId();
  if (action === "task-statuses") {
    if (!canManageTaskStatuses(u))
      throw new HttpError(
        403,
        "Only active members of this business can manage task statuses",
      );
    await businessMember(u.id, selected);
    if (!Number.isInteger(Number(b.version)) || Number(b.version) < 1)
      throw new HttpError(400, "A valid task status version is required");
    const options = validateStatusOptions(b.options);
    const previous = statusOptions(currentBusiness().taskStatusOptions);
    const renames = b.renames ?? {};
    if (!renames || typeof renames !== "object" || Array.isArray(renames))
      throw new HttpError(400, "Invalid status renames");
    const renameMap = renames as Record<string, string>;
    for (const [from, to] of Object.entries(renameMap)) {
      if (
        typeof to !== "string" ||
        !previous.some(
          (old) =>
            old.name === from &&
            options.some(
              (option) => option.name === to && option.state === old.state,
            ),
        )
      )
        throw new HttpError(
          400,
          "Renamed statuses must retain their workflow stage",
        );
    }
    return db.$transaction(async (tx) => {
      if (b.editingTaskId !== undefined) {
        const editing = await tx.task.findFirst({
          where: { id: String(b.editingTaskId), businessId: selected },
        });
        if (!editing || !canTask(u, editing))
          throw new HttpError(
            403,
            "This task is not available in this business",
          );
      }
      let editedTask:
        | {
            id: string;
            previousVersion: number;
            version: number;
            statusLabel: string;
          }
        | undefined;
      const used = await tx.task.findMany({
        where: { businessId: selected },
        select: { status: true, statusLabel: true },
      });
      if (
        used.some(
          (task) =>
            !options.some(
              (option) =>
                option.name ===
                  (renameMap[task.statusLabel || task.status] ??
                    (task.statusLabel || task.status)) &&
                option.state === task.status,
            ),
        )
      )
        throw new HttpError(
          409,
          "Move tasks to another status before removing, renaming, or changing a status in use",
        );
      const lock = await tx.business.updateMany({
        where: { id: selected, taskStatusVersion: Number(b.version) },
        data: {
          taskStatusOptions: options,
          taskStatusVersion: { increment: 1 },
        },
      });
      if (!lock.count)
        throw new HttpError(
          409,
          "Task statuses changed. Refresh and try again.",
        );
      // Rename from each task's original label so swapping names cannot cascade updates.
      const renameTasks = await tx.task.findMany({
        where: { businessId: selected },
        select: { id: true, status: true, statusLabel: true, version: true },
      });
      for (const task of renameTasks) {
        const from = task.statusLabel || task.status;
        const to = renameMap[from];
        if (to && to !== from) {
          const updated = await tx.task.updateMany({
            where: { id: task.id, version: task.version },
            data: { statusLabel: to, version: { increment: 1 } },
          });
          if (!updated.count)
            throw new HttpError(409, "A task changed. Refresh and try again.");
          if (task.id === b.editingTaskId)
            editedTask = {
              id: task.id,
              previousVersion: task.version,
              version: task.version + 1,
              statusLabel: to,
            };
          await tx.audit.create({
            data: {
              actorId: u.id,
              businessId: selected,
              entityId: task.id,
              center: "Executive",
              action: "Status renamed",
              details: `${from} → ${to}`,
            },
          });
        }
      }
      await tx.audit.create({
        data: {
          actorId: u.id,
          businessId: selected,
          entityId: selected,
          center: "Executive",
          action: "Task statuses configured",
          details: JSON.stringify(options),
        },
      });
      return { options, ...(editedTask ? { editedTask } : {}) };
    });
  }
  const task = await db.task.findFirst({
    where: { id: String(b.id), businessId: selected },
  });
  if (!task) throw new HttpError(404, "Task not found");
  if (!canTask(u, task)) throw new HttpError(403, "Access denied");
  if (task.version !== Number(b.version))
    throw new HttpError(409, "This task changed. Refresh and try again.");
  if (task.archived && !(action === "task-archive" && b.archived === false))
    throw new HttpError(409, "Restore this task before making changes");
  let data: Prisma.TaskUpdateManyMutationInput = {};
  let title = "";
  let details = "";
  let comment = "";
  if (action === "task-archive") {
    if (!(
      isExecutive(u) ||
      task.creatorId === u.id ||
      (manages(u) && canTask(u, task))
    ))
      throw new HttpError(
        403,
        "Only the creator or a manager can delete this task",
      );
    if (typeof b.archived !== "boolean")
      throw new HttpError(400, "Choose delete or restore");
    if (await db.timeEntry.count({ where: { taskId: task.id, endedAt: null } }))
      throw new HttpError(409, "Stop active task timers before deleting");
    if (
      b.archived &&
      (await db.task.count({
        where: { parentTaskId: task.id, archived: false },
      }))
    )
      throw new HttpError(409, "Delete this task's subtasks first");
    if (
      !b.archived &&
      task.parentTaskId &&
      (await db.task.count({
        where: { id: task.parentTaskId, archived: true },
      }))
    )
      throw new HttpError(409, "Restore the parent task first");
    data = { archived: b.archived };
    title = b.archived ? "Task deleted" : "Task restored";
    details = task.title;
  } else if (action === "task-breakdown") {
    if (["Done", "In review", "Cancelled"].includes(task.status))
      throw new HttpError(409, "Reopen work before changing its breakdown");
    data = {
      checklist: taskItems(b.checklist),
      milestones: taskItems(b.milestones),
    };
    title = "Task breakdown updated";
    details = JSON.stringify({
      before: { checklist: task.checklist, milestones: task.milestones },
      after: data,
    });
  } else if (action === "task-review") {
    if (
      u.id !== currentBusiness().ownerId ||
      !canAction(u, task.center, "approve")
    )
      throw new HttpError(403, "Only the CEO can review this task");
    if (task.status !== "In review")
      throw new HttpError(409, "This task is not awaiting review");
    const outcome = String(b.outcome);
    if (!["Accepted", "Changes requested", "Rejected"].includes(outcome))
      throw new HttpError(400, "Choose a review outcome");
    comment = typeof b.note === "string" ? b.note.trim() : "";
    if (comment.length > 5000 || (outcome !== "Accepted" && !comment))
      throw new HttpError(
        400,
        "Explain the changes or reason for rejection (maximum 5000 characters)",
      );
    const state = outcome === "Accepted" ? "Done" : "In progress";
    const options = statusOptions(currentBusiness().taskStatusOptions);
    data = {
      status: state,
      statusLabel:
        options.find((option) => option.state === state)?.name ?? state,
      reviewOutcome: outcome,
    };
    title = `Delivery ${outcome.toLowerCase()}`;
    details = comment || task.title;
  } else throw new HttpError(400, "Unknown task action");
  // Resolve recipients before writing, including membership and scope checks for shared work.
  const recipients: string[] = [];
  for (const id of new Set([
    ...taskAssignees(task),
    task.creatorId,
    ...(await taskFollowerIds(task)),
  ])) {
    if (id === u.id) continue;
    try {
      const member = await businessMember(id);
      if (canTask(member, task)) recipients.push(id);
    } catch {
      /* Former members receive no notification. */
    }
  }
  return db.$transaction(async (tx) => {
    if (action === "task-review" && b.outcome === "Accepted") {
      validateFieldValues(
        task.customFields,
        readTaskCustomization(currentBusiness().taskCustomization).fields,
        true,
      );
      if (
        taskItems(task.checklist).some((item) => !item.done) ||
        taskItems(task.milestones).some((item) => !item.done) ||
        (await tx.taskProcessStep.count({
          where: { taskId: task.id, done: false },
        })) ||
        (await tx.task.count({
          where: {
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
          "Complete the checklist, milestones, process steps, and subtasks before acceptance",
        );
    }
    const lock = await tx.task.updateMany({
      where: { id: task.id, businessId: selected, version: Number(b.version) },
      data: { ...data, version: { increment: 1 } },
    });
    if (!lock.count)
      throw new HttpError(409, "This task changed. Refresh and try again.");
    if (comment)
      await tx.comment.create({
        data: { taskId: task.id, authorId: u.id, body: `${title}: ${comment}` },
      });
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: selected,
        entityId: task.id,
        center: task.center,
        action: title,
        details,
      },
    });
    await tx.notification.createMany({
      data: recipients.map((userId) => ({
        userId,
        businessId: selected,
        taskId: task.id,
        title: `${u.name}: ${title} · ${task.title}`,
      })),
    });
    return tx.task.findUniqueOrThrow({ where: { id: task.id } });
  });
}
