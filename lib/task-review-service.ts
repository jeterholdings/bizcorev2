import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId, businessMember } from "./business-context";
import { canAction, canTask } from "./config";
import { canReceiveTaskReview } from "./task-review-access";
import { HttpError } from "./errors";

const text = (value: unknown, label: string, limit = 5000) => {
  if (typeof value !== "string" || !value.trim() || value.length > limit)
    throw new HttpError(
      400,
      `${label} is required (maximum ${limit} characters)`,
    );
  return value.trim();
};
export async function hasTaskReviewAccess(
  u: User,
  task: {
    id: string;
    center: string;
    creatorId: string;
    assigneeId: string;
    assigneeIds: string[];
  },
) {
  return (
    canReceiveTaskReview(u, task) &&
    !!(await db.taskReviewRequest.findFirst({
      where: {
        taskId: task.id,
        reviewerId: u.id,
        status: { not: "Cancelled" },
      },
      select: { id: true },
    }))
  );
}
export async function taskReviewRequestMutation(
  u: User,
  action: string,
  body: Record<string, unknown>,
) {
  return db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: { id: String(body.taskId), businessId: businessId() },
    });
    if (!task) throw new HttpError(404, "Task not found");
    if (task.archived)
      throw new HttpError(
        409,
        "Restore this task before requesting or responding to a review",
      );
    // Serialize requests and responses with archive/assignment edits without changing workflow status/version.
    await tx.task.update({
      where: { id: task.id },
      data: { updatedAt: new Date() },
    });
    const fresh = await tx.task.findUniqueOrThrow({ where: { id: task.id } });
    if (fresh.archived)
      throw new HttpError(409, "Restore this task before changing reviews");
    if (action === "task-review-request") {
      if (!canTask(u, fresh) || !canAction(u, fresh.center, "edit"))
        throw new HttpError(403, "You cannot request reviews for this task");
      const reviewer = await businessMember(String(body.reviewerId));
      if (reviewer.id === u.id || !canReceiveTaskReview(reviewer, fresh))
        throw new HttpError(
          403,
          "Choose another eligible team member; CEO review is separate",
        );
      const instructions = text(body.instructions, "Review instructions");
      if (
        !Array.isArray(body.links) ||
        !body.links.length ||
        body.links.length > 10
      )
        throw new HttpError(400, "Include 1–10 review links");
      const links = [
        ...new Set(
          body.links.map((value) => {
            const link = text(value, "Review link", 2000);
            try {
              const url = new URL(link);
              if (
                !["https:", "http:"].includes(url.protocol) ||
                url.username ||
                url.password
              )
                throw new Error();
              return url.href;
            } catch {
              throw new HttpError(
                400,
                "Review links must be HTTP or HTTPS URLs without embedded credentials",
              );
            }
          }),
        ),
      ];
      const dueDate = body.dueDate ? new Date(String(body.dueDate)) : null;
      if (dueDate && Number.isNaN(+dueDate))
        throw new HttpError(400, "Enter a valid review due date");
      if (
        await tx.taskReviewRequest.count({
          where: {
            taskId: fresh.id,
            reviewerId: reviewer.id,
            status: "Pending",
          },
        })
      )
        throw new HttpError(
          409,
          "This team member already has a pending review for this task",
        );
      const request = await tx.taskReviewRequest.create({
        data: {
          taskId: fresh.id,
          requesterId: u.id,
          reviewerId: reviewer.id,
          instructions,
          links,
          dueDate,
        },
      });
      await tx.notification.create({
        data: {
          userId: reviewer.id,
          businessId: businessId(),
          taskId: fresh.id,
          title: `${u.name} requested your review of “${fresh.title}”`,
        },
      });
      await tx.audit.create({
        data: {
          actorId: u.id,
          businessId: businessId(),
          entityId: fresh.id,
          center: fresh.center,
          action: "Teammate review requested",
          details: `Review requested from ${reviewer.name}`,
        },
      });
      return request;
    }
    const request = await tx.taskReviewRequest.findFirst({
      where: { id: String(body.id), taskId: fresh.id },
    });
    if (!request) throw new HttpError(404, "Review request not found");
    if (!Number.isInteger(body.version) || request.version !== body.version)
      throw new HttpError(
        409,
        "This review request changed. Refresh and try again.",
      );
    if (request.status !== "Pending")
      throw new HttpError(409, "This review request is already closed");
    if (action === "task-review-cancel") {
      if (request.requesterId !== u.id || !canTask(u, fresh))
        throw new HttpError(403, "Only the requester can cancel this review");
      const changed = await tx.taskReviewRequest.updateMany({
        where: { id: request.id, version: request.version, status: "Pending" },
        data: { status: "Cancelled", version: { increment: 1 } },
      });
      if (!changed.count)
        throw new HttpError(
          409,
          "This review request changed. Refresh and try again.",
        );
      await tx.notification.create({
        data: {
          userId: request.reviewerId,
          businessId: businessId(),
          taskId: fresh.id,
          title: `${u.name} cancelled the review request for “${fresh.title}”`,
        },
      });
      await tx.audit.create({
        data: {
          actorId: u.id,
          businessId: businessId(),
          entityId: fresh.id,
          center: fresh.center,
          action: "Teammate review cancelled",
          details: "The requester cancelled this review.",
        },
      });
      return { id: request.id, status: "Cancelled" };
    }
    if (
      action !== "task-review-respond" ||
      request.reviewerId !== u.id ||
      !canReceiveTaskReview(u, fresh)
    )
      throw new HttpError(403, "Only the requested team member can respond");
    if (!["Reviewed", "Declined"].includes(String(body.status)))
      throw new HttpError(400, "Choose reviewed or unable to review");
    const response = text(body.response, "Review notes");
    const changed = await tx.taskReviewRequest.updateMany({
      where: { id: request.id, version: request.version, status: "Pending" },
      data: {
        status: String(body.status),
        response,
        respondedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (!changed.count)
      throw new HttpError(
        409,
        "This review request changed. Refresh and try again.",
      );
    await tx.comment.create({
      data: {
        taskId: fresh.id,
        authorId: u.id,
        body: `${body.status === "Reviewed" ? "Teammate review" : "Unable to review"}: ${response}`,
      },
    });
    // Only the person requesting this review is notified. There is no CEO routing or task status transition.
    const requester = await businessMember(request.requesterId).catch(
      () => null,
    );
    if (requester && canTask(requester, fresh))
      await tx.notification.create({
        data: {
          userId: requester.id,
          businessId: businessId(),
          taskId: fresh.id,
          title: `${u.name} ${body.status === "Reviewed" ? "reviewed" : "cannot review"} “${fresh.title}”`,
        },
      });
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        entityId: fresh.id,
        center: fresh.center,
        action:
          body.status === "Reviewed"
            ? "Teammate review completed"
            : "Teammate review declined",
        details: response,
      },
    });
    return tx.taskReviewRequest.findUniqueOrThrow({
      where: { id: request.id },
    });
  });
}
