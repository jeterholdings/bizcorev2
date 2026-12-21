import { taskStatuses, type Actor, isExecutive } from "./config";
import { HttpError } from "./errors";

export const taskStatusLimit = 100;
// Shared status management is available to every active workspace member.
// The server separately verifies membership in the selected business.
export const canManageTaskStatuses = (actor: Actor & { active?: boolean }) =>
  !!actor.id && actor.active !== false;
export type StatusOption = { name: string; state: string; color?: string };
/** Keep the stable Done API state while using a discoverable completion label. */
export const taskStatusLabel = (name: string) =>
  name === "Done"
    ? "Completed"
    : name === "In review"
      ? "Awaiting CEO review"
      : name;
export const taskStatusOptionLabel = (option: StatusOption) =>
  option.state === "In review"
    ? option.name === "In review"
      ? "Submit for CEO review"
      : `${option.name} — submit for CEO review`
    : taskStatusLabel(option.name);
export type TaskItem = {
  id: string;
  title: string;
  done: boolean;
  dueDate: string;
};
export const defaultStatusOptions: StatusOption[] = taskStatuses.map(
  (state) => ({ name: state, state }),
);
export function statusOptions(value: unknown): StatusOption[] {
  return Array.isArray(value) && value.length
    ? (value as StatusOption[])
    : defaultStatusOptions;
}
export function validateStatusOptions(value: unknown): StatusOption[] {
  if (!Array.isArray(value) || !value.length || value.length > taskStatusLimit)
    throw new HttpError(400, `Choose 1–${taskStatusLimit} task statuses`);
  const result = value.map((item) => {
    if (
      !item ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      item.name.length > 60 ||
      !taskStatuses.includes(item.state)
    )
      throw new HttpError(400, "Each status needs a name and a workflow stage");
    if (item.color !== undefined && !/^#[0-9a-f]{6}$/i.test(item.color))
      throw new HttpError(400, "Use a valid status color");
    return {
      name: item.name.trim(),
      state: item.state as string,
      ...(item.color ? { color: String(item.color) } : {}),
    };
  });
  if (
    new Set(result.map((item) => item.name.toLowerCase())).size !==
    result.length
  )
    throw new HttpError(400, "Status names must be unique");
  for (const state of ["To do", "In progress", "In review", "Done"])
    if (!result.some((item) => item.state === state))
      throw new HttpError(
        400,
        "Keep a status for new work, active work, optional CEO review, and completion",
      );
  // Canonical names retain their meaning in integrations and approval checks.
  if (
    result.some(
      (item) => taskStatuses.includes(item.name) && item.name !== item.state,
    )
  )
    throw new HttpError(
      400,
      "A standard status name must keep its workflow stage",
    );
  return result;
}
export function taskItems(value: unknown): TaskItem[] {
  if (!Array.isArray(value) || value.length > 50)
    throw new HttpError(400, "Use at most 50 checklist items or milestones");
  const result = value.map((item) => {
    if (
      !item ||
      typeof item.id !== "string" ||
      !item.id ||
      item.id.length > 100 ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 500 ||
      typeof item.done !== "boolean"
    )
      throw new HttpError(
        400,
        "Each item needs an ID, title, and completion state",
      );
    const dueDate = item.dueDate ?? "";
    if (
      typeof dueDate !== "string" ||
      (dueDate &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
          Number.isNaN(Date.parse(dueDate)) ||
          new Date(dueDate).toISOString().slice(0, 10) !== dueDate))
    )
      throw new HttpError(400, "Use a valid milestone date");
    return { id: item.id, title: item.title.trim(), done: item.done, dueDate };
  });
  if (new Set(result.map((item) => item.id)).size !== result.length)
    throw new HttpError(400, "Item IDs must be unique");
  return result;
}
export function taskAssignees(task: {
  assigneeId: string;
  assigneeIds?: string[];
}): string[] {
  return [...new Set([task.assigneeId, ...(task.assigneeIds ?? [])])];
}
export function canAcceptTask(
  actor: Actor,
  task?: {
    requiresReview?: boolean;
    reviewerId?: string | null;
    creatorId: string;
    assigneeId: string;
    assigneeIds?: string[];
  } | null,
) {
  return (
    !!task &&
    (task.requiresReview ? task.reviewerId === actor.id : isExecutive(actor))
  );
}
export function submissionStatus(
  value: string,
  options: StatusOption[],
  actor: Actor,
  task?: {
    status: string;
    requiresReview?: boolean;
    reviewerId?: string | null;
    creatorId: string;
    assigneeId: string;
    assigneeIds?: string[];
  },
) {
  // Completion and review are explicit alternatives, never automatic redirects.
  return value;
}

/** Legacy review metadata is manager-controlled, but never gates completion. */
export function taskReviewSettings(
  task:
    | {
        requiresReview?: boolean;
        reviewerId?: string | null;
        status: string;
        reviewOutcome?: string;
      }
    | null
    | undefined,
  requested: unknown,
  canConfigure: boolean,
  ownerId: string,
  actorId: string,
) {
  if (requested !== undefined && typeof requested !== "boolean")
    throw new HttpError(400, "Review required must be true or false");
  const previous =
    task?.requiresReview || task?.status === "In review" || false;
  const requiresReview =
    requested === undefined ? previous : (requested as boolean);
  if (requiresReview !== previous) {
    if (!canConfigure)
      throw new HttpError(
        403,
        "Only managers can change CEO review requirements",
      );
    if (task && ["Done", "Cancelled"].includes(task.status))
      throw new HttpError(
        409,
        "Reopen the task before changing its review requirement",
      );
    if (
      !requiresReview &&
      task &&
      (task.status === "In review" ||
        ["Awaiting review", "Changes requested", "Rejected"].includes(
          task.reviewOutcome ?? "",
        )) &&
      actorId !== ownerId
    )
      throw new HttpError(
        403,
        "Only the CEO can remove an outstanding review requirement",
      );
  }
  return { requiresReview, reviewerId: requiresReview ? ownerId : null };
}
