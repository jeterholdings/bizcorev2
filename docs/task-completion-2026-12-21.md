# Task completion and CEO review — 12/21/2026

Task details and status menus offer two explicit choices:

- **Completed / Mark complete** finishes the task immediately. CEO review, delivery notes, and a delivery link are not prerequisites.
- **Submit for CEO review** places the task In review, notifies the selected business owner (CEO), and adds it to the CEO's Home queue. The CEO can complete the submitted task or request changes/reject it with feedback.

Choosing Completed never automatically submits work for review. This applies to every assigned task, including tasks that previously carried a `requiresReview` flag and tasks currently awaiting review. A team member may explicitly choose completion instead of waiting for review. Completed work is available through **Show completed** in the task toolbar.

The task drawer shows separate **Mark complete** and **Submit for CEO review** buttons on open tasks. A CEO opening a submitted task has **Complete task** and review-outcome controls. The old “Requires CEO review” checkbox and mandatory-review messaging have been removed. Existing stored flags remain compatible metadata and cannot turn completion into a review submission.

Forms, inline dropdowns, board moves, detail buttons, and bulk changes preserve the chosen action. Task display labels use Completed and Awaiting CEO review; the stable stored/API states remain `Done` and `In review`. Completion records outcome Completed; an explicit CEO acceptance records Accepted. Only the CEO can record a review decision.

Existing checklist, milestone, subtask, dependency, configured custom-field, process-step, permission, stale-version, and bulk atomicity checks still apply. These checks do not make CEO review or a general delivery link mandatory.

This correction needs no new database migration. The earlier `20261221180000_task_completion_review` migration remains part of the schema history; its legacy flags no longer gate completion.

Validation covers direct completion of legacy flagged tasks, explicit review submission, CEO completion, direct completion while a review is pending, mixed bulk paths, required-work checks, and visible separate UI choices. Run `npm run test:task-completion` along with the existing task/workspace and HTTP workflow suites. Browser verification exercises both buttons and both status choices using temporary member and CEO accounts.
