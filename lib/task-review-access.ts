import { canAction, scopeAllows, type Actor } from "./config";
/** Review invitations can grant read access, but never task editing or business access. */
export function canReceiveTaskReview(
  actor: Actor & { active?: boolean },
  task: {
    center: string;
    creatorId: string;
    assigneeId: string;
    assigneeIds?: string[];
  },
) {
  return (
    actor.active !== false &&
    actor.role !== "EXECUTIVE" &&
    canAction(actor, task.center, "view") &&
    scopeAllows(actor, task.center, {
      ...task,
      assigneeIds: [...(task.assigneeIds ?? []), task.assigneeId, actor.id],
    })
  );
}
