# Task completion and CEO review — 12/21/2026

Team members can now mark their assigned tasks complete. The status dropdown calls the final state **Completed** (the stable API/storage value is still `Done`). An ordinary task moves directly to Done, with review outcome Completed. Neither a delivery link nor delivery notes are required. If a link is provided, it must still be a valid HTTP/HTTPS URL.

Managers can select **Requires CEO review** when assigning work or in the task's Properties. Such tasks move to In review when the assignee selects Completed or uses **Submit for CEO review**. The CEO is the selected business's owner: they receive a notification and a **Review task** entry on Home. Only that CEO can accept the work, request changes, or reject it. Requested revisions return the task to In progress while retaining its review requirement. A team member can also voluntarily select In review for an ordinary task, which designates it for CEO review.

The same rules apply to task forms, inline status changes, board moves, explicit completion buttons, and bulk changes. Assignees cannot remove a required review flag. Managers cannot clear an outstanding CEO decision; the CEO may explicitly remove that requirement. Unrelated users and other businesses remain excluded.

Checklist items, milestones, subtasks, dependencies, required custom fields, and explicitly configured process-step evidence still retain their existing completion checks. These checks do not introduce a general task delivery-link requirement. Stale versions remain rejected, and bulk updates remain atomic.

Deploy migration `20261221180000_task_completion_review` before this application version. It adds `Task.requiresReview` (default false) and `Task.reviewerId`. Existing outstanding and previously accepted reviews retain their review requirement and are assigned to the business owner. Other existing open tasks default to direct completion. The migration was applied locally for testing; production deployment still needs `npx prisma migrate deploy`.

Validation includes the new `npm run test:task-completion` suite, existing task/workspace regression checks, HTTP role authorization workflows, TypeScript, production build, and a Chrome session that completes a blank-link task as a member and accepts a flagged task from the CEO queue.

## Finding completed work

**Completed** is available in individual task status selectors and team-member bulk actions. **Show completed** in the task toolbar includes finished tasks in the current view; **Hide completed** excludes them again. Task badges, board groups, and dashboard status displays use the same completion label. Custom status names remain unchanged. Tasks flagged for CEO review still go to In review when an assignee selects Completed.

The completion visibility follow-up passed 22 focused checks, the production build, TypeScript, and a Chrome session that exercised member status menus, bulk completion, completed-task visibility, and CEO review. No additional migration is required.
