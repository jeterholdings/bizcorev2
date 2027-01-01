import { hasTaskReviewAccess } from "./task-review-service";
import type { Prisma, User } from "@prisma/client";
import { db } from "./db";
import { businessId, businessMember } from "./business-context";
import {
  canViewTask,
  canAction,
  canTask,
  isExecutive,
  manages,
} from "./config";
import { HttpError } from "./errors";
import { taskAssignees } from "./task-collaboration";

export const attachmentSelect = {
  id: true,
  taskId: true,
  name: true,
  mime: true,
  size: true,
  uploadedBy: true,
  createdAt: true,
} as const;
export async function popupTask(u: User, id: unknown, write = false) {
  const task = await db.task.findFirst({
    where: { id: String(id), businessId: businessId() },
  });
  if (!task) throw new HttpError(404, "Task not found");
  if (
    write
      ? !canTask(u, task) || !canAction(u, task.center, "edit")
      : !canViewTask(u, task) && !(await hasTaskReviewAccess(u, task))
  )
    throw new HttpError(403, "Access denied");
  if (write && task.archived)
    throw new HttpError(409, "Restore this task before making changes");
  return task;
}
/** Followers are resolved against current membership and task access on every delivery. */
export async function taskFollowerIds(task: {
  id: string;
  center: string;
  assigneeId: string;
  assigneeIds: string[];
  creatorId: string;
}) {
  const preferences = await db.taskUserPreference.findMany({
    where: { taskId: task.id, following: true },
    select: { userId: true },
  });
  const ids: string[] = [];
  for (const preference of preferences) {
    try {
      const member = await businessMember(preference.userId);
      if (canTask(member, task)) ids.push(member.id);
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 403)) throw error;
    }
  }
  return ids;
}
/** Shared activity recipients, excluding the person performing the action. */
export async function notifyTaskParticipants(
  tx: Prisma.TransactionClient,
  u: User,
  task: Awaited<ReturnType<typeof popupTask>>,
  activity: string,
) {
  const recipients = [
    ...new Set([
      ...taskAssignees(task),
      task.creatorId,
      ...(await taskFollowerIds(task)),
    ]),
  ].filter((id) => id !== u.id);
  await tx.notification.createMany({
    data: recipients.map((userId) => ({
      userId,
      businessId: businessId(),
      taskId: task.id,
      title: `${u.name} ${activity} on “${task.title}”`,
    })),
  });
}
async function eligible(
  u: User,
  task: Awaited<ReturnType<typeof popupTask>>,
  id: unknown,
) {
  const member = await businessMember(String(id));
  if (!canTask(member, task))
    throw new HttpError(403, "Choose a person who can access this task");
  return member;
}
function commentBody(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 5000)
    throw new HttpError(400, "Write a comment of 1–5000 characters");
  return value.trim();
}
export async function addTaskComment(u: User, b: Record<string, unknown>) {
  const task = await popupTask(u, b.taskId, true);
  const mentionIds = b.mentionIds ?? [];
  if (
    !Array.isArray(mentionIds) ||
    mentionIds.length > 30 ||
    mentionIds.some((id) => typeof id !== "string")
  )
    throw new HttpError(400, "Choose at most 30 people to mention");
  for (const id of mentionIds) await eligible(u, task, id);
  const assigneeId = b.assigneeId ? String(b.assigneeId) : null;
  if (assigneeId) await eligible(u, task, assigneeId);
  const parent = b.parentId
    ? await db.comment.findFirst({
        where: { id: String(b.parentId), taskId: task.id },
      })
    : null;
  if (b.parentId && (!parent || parent.parentId))
    throw new HttpError(400, "Reply to a top-level comment in this task");
  const body = commentBody(b.body);
  const followers = await taskFollowerIds(task);
  const recipients = [
    ...new Set([
      ...taskAssignees(task),
      task.creatorId,
      ...mentionIds,
      ...(assigneeId ? [assigneeId] : []),
      ...(parent ? [parent.authorId] : []),
      ...followers,
    ]),
  ].filter((id) => id !== u.id);
  return db.$transaction(async (tx) => {
    const lock = await tx.task.updateMany({
      where: { id: task.id, version: task.version, archived: false },
      data: { updatedAt: new Date() },
    });
    if (!lock.count)
      throw new HttpError(
        409,
        "This task changed. Try posting again; your draft is retained.",
      );
    const comment = await tx.comment.create({
      data: {
        taskId: task.id,
        authorId: u.id,
        body,
        mentionIds: [...new Set(mentionIds)],
        assigneeId,
        parentId: parent?.id,
      },
    });
    await tx.notification.createMany({
      data: recipients.map((userId) => ({
        userId,
        businessId: businessId(),
        taskId: task.id,
        title: `${u.name} ${userId === assigneeId ? "assigned you a comment on" : mentionIds.includes(userId) ? "mentioned you in" : "commented on"} “${task.title}”`,
      })),
    });
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        entityId: task.id,
        center: task.center,
        action: parent ? "Reply added" : "Comment added",
        details: body,
      },
    });
    return comment;
  });
}
export async function taskPopupMutation(
  u: User,
  action: string,
  b: Record<string, unknown>,
) {
  const task = await popupTask(u, b.taskId, action !== "task-preference");
  if (action === "task-preference") {
    const patch: { following?: boolean; favorite?: boolean } = {};
    for (const key of ["following", "favorite"] as const) {
      if (b[key] !== undefined) {
        if (typeof b[key] !== "boolean")
          throw new HttpError(400, "Choose a valid preference");
        patch[key] = b[key];
      }
    }
    if (!Object.keys(patch).length)
      throw new HttpError(400, "Choose a preference to update");
    return db.taskUserPreference.upsert({
      where: { taskId_userId: { taskId: task.id, userId: u.id } },
      create: { taskId: task.id, userId: u.id, ...patch },
      update: patch,
    });
  }
  if (action === "task-attachment-remove") {
    const file = await db.taskAttachment.findFirst({
      where: { id: String(b.attachmentId), taskId: task.id },
      select: attachmentSelect,
    });
    if (!file) throw new HttpError(404, "Attachment not found");
    if (
      file.uploadedBy !== u.id &&
      !isExecutive(u) &&
      !manages(u) &&
      task.creatorId !== u.id
    )
      throw new HttpError(
        403,
        "Only the uploader or a manager can remove this attachment",
      );
    return db.$transaction(async (tx) => {
      await tx.taskAttachment.delete({ where: { id: file.id } });
      await notifyTaskParticipants(tx, u, task, "removed an attachment");
      await tx.audit.create({
        data: {
          actorId: u.id,
          businessId: businessId(),
          entityId: task.id,
          center: task.center,
          action: "Attachment removed",
          details: file.name,
        },
      });
      return { removed: file.id };
    });
  }
  const comment = await db.comment.findFirst({
    where: { id: String(b.commentId), taskId: task.id },
  });
  if (!comment) throw new HttpError(404, "Comment not found");
  if (!Number.isInteger(b.version) || b.version !== comment.version)
    throw new HttpError(409, "This comment changed. Refresh and try again.");
  const manager = isExecutive(u) || manages(u) || task.creatorId === u.id;
  let patch: Prisma.CommentUpdateManyMutationInput = {};
  if (b.operation === "edit") {
    if (comment.authorId !== u.id)
      throw new HttpError(403, "Only the author can edit a comment");
    patch = { body: commentBody(b.body) };
  } else if (b.operation === "assign") {
    if (!manager && comment.authorId !== u.id)
      throw new HttpError(
        403,
        "Only the author or a manager can assign this comment",
      );
    const assigneeId = b.assigneeId ? String(b.assigneeId) : null;
    if (assigneeId) await eligible(u, task, assigneeId);
    patch = { assigneeId, resolvedAt: null, resolvedById: null };
  } else if (b.operation === "resolve") {
    if (
      !comment.assigneeId ||
      (!manager && comment.assigneeId !== u.id && comment.authorId !== u.id)
    )
      throw new HttpError(
        403,
        "Only the assignee, author, or a manager can resolve this comment",
      );
    if (typeof b.resolved !== "boolean")
      throw new HttpError(400, "Choose resolved or unresolved");
    patch = {
      resolvedAt: b.resolved ? new Date() : null,
      resolvedById: b.resolved ? u.id : null,
    };
  } else if (b.operation === "react") {
    if (!["👍", "❤️", "🎉", "👀"].includes(String(b.emoji)))
      throw new HttpError(400, "Choose a supported reaction");
    const reactions = (comment.reactions ?? {}) as Record<string, string[]>;
    const emoji = String(b.emoji),
      ids = reactions[emoji] ?? [];
    patch = {
      reactions: {
        ...reactions,
        [emoji]: ids.includes(u.id)
          ? ids.filter((id) => id !== u.id)
          : [...ids, u.id],
      },
    };
  } else throw new HttpError(400, "Unknown comment action");
  return db.$transaction(async (tx) => {
    const lock = await tx.task.updateMany({
      where: { id: task.id, version: task.version, archived: false },
      data: { updatedAt: new Date() },
    });
    if (!lock.count) throw new HttpError(409, "This task changed. Try again.");
    const changed = await tx.comment.updateMany({
      where: { id: comment.id, version: comment.version },
      data: { ...patch, version: { increment: 1 } },
    });
    if (!changed.count)
      throw new HttpError(409, "This comment changed. Refresh and try again.");
    const recipients = [
      ...new Set([
        ...taskAssignees(task),
        task.creatorId,
        ...(await taskFollowerIds(task)),
        comment.authorId,
        ...(comment.assigneeId ? [comment.assigneeId] : []),
        ...(b.operation === "assign" && b.assigneeId
          ? [String(b.assigneeId)]
          : []),
      ]),
    ].filter((id) => id !== u.id);
    if (["assign", "resolve", "edit", "react"].includes(String(b.operation)))
      await tx.notification.createMany({
        data: recipients.map((userId) => ({
          userId,
          businessId: businessId(),
          taskId: task.id,
          title: `${u.name} ${b.operation === "assign" ? "assigned a comment" : b.operation === "edit" ? "edited a comment" : b.operation === "react" ? "reacted to a comment" : b.resolved ? "resolved a comment" : "reopened a comment"} on “${task.title}”`,
        })),
      });
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        entityId: task.id,
        center: task.center,
        action: `Comment ${b.operation === "react" ? "reaction updated" : b.operation === "edit" ? "edited" : b.operation === "assign" ? "assigned" : b.resolved ? "resolved" : "reopened"}`,
        details: comment.body,
      },
    });
    return tx.comment.findUniqueOrThrow({ where: { id: comment.id } });
  });
}
