import { db } from "./db";
import { HttpError } from "./errors";
import { taskAssignees, taskItems, statusOptions } from "./task-collaboration";

export function recurrenceValue(value: unknown): string {
  if (!["None", "Daily", "Weekly", "Monthly"].includes(String(value)))
    throw new HttpError(400, "Choose daily, weekly, monthly, or no repeat");
  return String(value);
}
export function validateRecurringDates(
  rule: string,
  start: Date | null,
  due: Date | null,
) {
  if (rule !== "None" && (!start || !due))
    throw new HttpError(
      400,
      "Recurring tasks need a start date and a due date",
    );
}
export function nextOccurrence(
  date: Date,
  rule: string,
  anchorDay = date.getUTCDate(),
) {
  const next = new Date(date);
  if (rule === "Monthly") {
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const last = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next.setUTCDate(Math.min(anchorDay, last));
  } else next.setUTCDate(next.getUTCDate() + (rule === "Weekly" ? 7 : 1));
  return next;
}
/** One successor per completed occurrence, even when several clients refresh together.
 * Runs on workspace refresh; future work is visible immediately with its scheduled dates.
 */
export async function materializeRecurringTasks(businessId: string) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId + ":recurring-tasks"}))::text`;
    const completed = await tx.task.findMany({
      where: {
        businessId,
        archived: false,
        status: "Done",
        recurrence: { not: "None" },
      },
      include: { processSteps: true },
    });
    if (!completed.length) return;
    const business = await tx.business.findUniqueOrThrow({
      where: { id: businessId },
    });
    const statusLabel =
      statusOptions(business.taskStatusOptions).find(
        (option) => option.state === "To do",
      )?.name ?? "To do";
    for (const task of completed) {
      if (
        !task.startDate ||
        !task.dueDate ||
        (await tx.task.findUnique({ where: { recurrenceSourceId: task.id } }))
      )
        continue;
      // Preserve month-end anchors across short months.
      let anchor = task;
      while (anchor.recurrenceSourceId) {
        const previous = await tx.task.findUnique({
          where: { id: anchor.recurrenceSourceId },
          include: { processSteps: true },
        });
        if (!previous || previous.recurrence !== task.recurrence) break;
        anchor = previous;
      }
      const next = await tx.task.create({
        data: {
          businessId,
          recurrenceSourceId: task.id,
          recurrence: task.recurrence,
          title: task.title,
          description: task.description,
          center: task.center,
          creatorId: task.creatorId,
          assigneeId: task.assigneeId,
          assigneeIds: task.assigneeIds,
          priority: task.priority,
          estimatedHours: task.estimatedHours,
          startDate: nextOccurrence(
            task.startDate,
            task.recurrence,
            anchor.startDate?.getUTCDate(),
          ),
          dueDate: nextOccurrence(
            task.dueDate,
            task.recurrence,
            anchor.dueDate?.getUTCDate(),
          ),
          status: "To do",
          statusLabel,
          requiresReview: task.requiresReview,
          reviewerId: task.reviewerId,
          tags: task.tags,
          taskType: task.taskType,
          customFields: task.customFields ?? {},
          dependencyIds: task.dependencyIds,
          checklist: taskItems(task.checklist).map((item) => ({
            ...item,
            done: false,
          })),
          milestones: taskItems(task.milestones).map((item) => ({
            ...item,
            done: false,
            dueDate: item.dueDate
              ? nextOccurrence(new Date(item.dueDate), task.recurrence)
                  .toISOString()
                  .slice(0, 10)
              : "",
          })),
          processRecordId: task.processRecordId,
          processRevision: task.processRevision,
          ...(task.processContext
            ? { processContext: task.processContext }
            : {}),
          processSteps: {
            create: task.processSteps.map(
              ({ id, taskId, done, completedAt, evidence, ...step }) => ({
                ...step,
                done: false,
                evidence: "",
              }),
            ),
          },
        },
      });
      await tx.audit.create({
        data: {
          businessId,
          actorId: task.creatorId,
          entityId: next.id,
          center: task.center,
          action: "Recurring task created",
          details: `Next occurrence of ${task.id}`,
        },
      });
      await tx.notification.createMany({
        data: [...new Set(taskAssignees(next))]
          .filter((id) => id !== next.creatorId)
          .map((userId) => ({
            userId,
            businessId,
            taskId: next.id,
            title: `Recurring assignment ready · ${next.title}`,
          })),
      });
    }
  });
}
