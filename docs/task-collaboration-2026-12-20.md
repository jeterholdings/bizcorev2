# Task collaboration — December 20, 2026

Implements points 1–3 from the December 18 BizCore rollout meeting.

## Using the changes

- Create or update an assignment with a primary assignee and additional collaborators from any center. Each collaborator sees the same task in My work and their center dashboard. Managers also see tasks assigned to their configured team; team membership and record scopes remain configurable in Settings.
- **Completed** immediately completes any assigned task without CEO review. **Submit for CEO review** is a separate choice; the CEO can then complete the submitted task or request changes/reject it. Delivery links are optional. See [the completion update](task-completion-2026-12-21.md).
- Open an assignment to create subtasks, edit a checklist, and add milestones with optional dates. Save the checklist and milestones before submitting work. Required process steps, checklist items, milestones, and active subtasks must be complete before review.
- The work list has New, In progress, In revision, Awaiting review, and Completed tabs. Owners and authorized Operations administrators can open Statuses to add custom names and colors, reorder them, rename existing labels, or remove unused statuses. Labels map to stable workflow stages, preserving reporting and approval rules. Renaming updates active tasks; removing an occupied status requires moving its tasks first.
- Task comments accept emojis and multiple mentions. Mentioned people must already have task access. Notifications open the associated assignment; comments and task changes appear in Task history.
- Delete / archive task removes a task from active work while preserving its comments, breakdown, and history. Use the Archived work-list tab to open it and Restore task. Archive subtasks first and stop any active task timers before archiving a parent.

## Persistence and validation

Migration: `20261220220000_task_collaboration`. Existing assignments are backfilled into the collaborator list. Existing statuses retain their canonical workflow stage. Task writes, notifications, and their audit entries are committed together. Task edits and status configuration use optimistic versions to reject stale updates.

Run `npm run db:migrate`, `npm run typecheck`, and `npm run test:tasks`. The task integration tests create and remove their own business/member fixtures in the configured local database. `tests/interface.test.tsx` additionally verifies that the complete assignment form persists collaborators and that explicitly selecting Submit for CEO review submits the task to the CEO.
