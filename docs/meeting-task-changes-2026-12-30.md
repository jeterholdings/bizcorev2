# December 28 meeting: task and restriction changes

Implements items 7–10 from the Circleback meeting “BizCore project hub and business framework.”

## Recurring tasks

Create or edit a task with Repeat set to Daily, Weekly or Monthly and both start and due dates. Completing an occurrence preserves it and creates a separate To do occurrence on the next workspace refresh (including the refresh after saving). Dates advance from the previous scheduled dates, rather than the completion date. Monthly schedules preserve the original day across shorter months. Overdue work stays visible instead of being silently skipped.

Each predecessor can have only one successor, enforced by a database unique index and a transaction lock. Concurrent refreshes and reopening/recompleting an occurrence do not duplicate successors. Setting Repeat to None on the active occurrence stops future generation. Deleting an active occurrence also stops that branch. No separate scheduler is required for this completion-triggered behavior.

Assignments, descriptions, priorities, review settings, custom fields, tags, explicit dependencies, checklist/milestone definitions and process steps carry forward. Checklist/milestone/process completion resets; evidence, comments, attachments, time entries and review responses remain on the completed occurrence. Subtasks are separate tasks and are not duplicated. Recurrence does not require CEO review.

Migration: `20261230160000_recurring_tasks`. Apply migrations before deploying the application.

## Visibility and dashboard

The Open work hero card opens shared work with an open-status filter, clears prior search and task filters, and includes tasks assigned to other teammates. My work continues to show personally assigned tasks.

Shared task read access is independent of assignment, department and join date. Existing edit permissions remain separate. New joiners can read older content calendar records in their granted Marketing workspace. Explicit owner-configured view/scope restrictions and business boundaries still apply. Review cancellation removes review participation, but does not remove ordinary shared task visibility.

## Restriction review

The owner's Workspace capabilities & permissions screen now lists configured capability restrictions, member view/action/scope restrictions, the last recorded restriction reason, and every active task dependency. Owners can remove dependency sets there. Existing permission controls can remove member restrictions or re-enable capabilities. Configuration saves record before/after values and the owner's reason in the audit log.

New businesses start with all optional capabilities enabled; profile recommendations no longer silently disable them. Adding access restrictions requires the business owner and a reason. Adding task dependencies through either supported mutation endpoint requires the business owner and a reason, recorded in task history. Existing restrictions are retained for explicit review; historical approval is not inferred from the code.

| Existing rule | Reason / review result |
| --- | --- |
| Assignment-based task read filtering | Removed. It hid team history and was not required for shared work. |
| Personal task filtering | Retained only in My work; shared work remains available. |
| Content calendar record ownership filtering | Removed for Content Studio records in a granted center. |
| Automatically disabled optional capabilities at business creation | Removed. Recommendations remain advisory. Existing choices remain reviewable. |
| Explicit member action/view/scope rules and disabled capabilities | Owner-managed in settings, audited; new restrictions require a reason. |
| Explicit task dependencies | Listed in settings for owner review/removal. New dependencies require direct owner approval and a reason. Self-reference, cycles and foreign-business references remain invalid. |
| Checklist, milestone, process-step and subtask completion checks | Retained as defined work-completion checks. They are not a requirement for CEO review. |
| Required custom fields and task status validation | Retained as configured data requirements; managed through existing task configuration. |
| Assignee/manager task-edit, scheduling, deletion and completion rules | Retained; sharing read access does not grant authority to alter someone else's work. |
| CEO acceptance / peer review authorization | Retained for explicit review requests. Ordinary completion remains available to eligible assignees. |
| Business membership, portal-only access and connected-source authorization | Retained to prevent access to other businesses or private client systems. |
| Version checks, idempotency, duplicate prevention, input/file validation and audit history | Retained for data integrity and safe retries. |
| Active timer / parent-child delete checks and outstanding work before capability disablement | Retained to prevent orphaned work and lost tracking. |

No existing restriction is declared approved by Breona merely because it is retained. The review screen and this inventory provide the concrete list for her decision.

## Verification

`npm run test:meeting-changes` covers recurring date validation, month-end dates, concurrent successor creation, completion history, stopping recurrence, older content/task visibility for new joiners, preserved edit permissions, cross-business isolation, owner-only dependency approval, required reasons and reversible access restrictions. Existing task creation, popup, completion, peer review, navigation and workspace configuration suites exercise the affected paths.
