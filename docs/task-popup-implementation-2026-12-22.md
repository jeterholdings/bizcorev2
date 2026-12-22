# Task popup implementation

The task detail popup now opens as an editable task workspace with a wide desktop modal, a separate discussion pane, and compact collapsible content sections. Page heroes, navigation, boards, and the surrounding task-page layout are outside this change.

## Delivered

- Remembered modal, fullscreen, and docked sidebar layouts; resizable discussion pane; Details/Discussion tabs on mobile and in sidebar mode.
- Compact context header with task ID, copy link, favorite, follow, layout, actions, and close controls.
- Inline title, description, assignees, priority, dates, estimate, tags, type, custom fields, dependencies, and delivery-link editors, subject to existing permissions.
- Text-compatible Markdown formatting and preview for descriptions and comments. React renders supported formatting without interpreting arbitrary HTML.
- Collapsible sections for custom fields, subtasks, checklists, milestones, process work, dependencies/links, attachments, and review.
- Contextual subtask creation and parent navigation. The server now permits up to five nested subtask levels and rejects inaccessible, locked, or cyclic ancestor paths.
- Independent content/discussion scroll regions, threaded replies, inline mention suggestions, comment editing, assigned/resolved comments, reactions, comment search, and activity filters.
- Persistent per-user favorite/follow preferences. Core, property, breakdown/review, and comment notifications include followers only while their current membership and task access allow it.
- File uploads with progress and retry, drag/drop, raster image previews, download, and authorized removal. Files are stored in PostgreSQL alongside the existing database-backed evidence approach; workspace snapshots contain metadata only.
- Timer start/stop and tracked totals, duplication, archive/restore, and manager-authorized center changes. Parents with subtasks cannot move centers independently.
- Addressable internal task links carrying business/task context. Resolving a link still uses the authorized workspace snapshot; links grant no additional access.
- Per-task pending state and error feedback. Popup operations avoid the application-wide busy flag and do not close unrelated dialogs.
- Drafts survive unrelated saves, polling, task switches, and layout changes. Conflicting field edits require an explicit choice. Close/navigation guards protect unsaved drafts and in-flight writes; browser unload warns while drafts exist. Process evidence uses the same task-scoped draft storage.

## Business behavior

Planning changes remain manager-controlled. Assignees can still complete directly or explicitly submit for CEO review. Existing checklist, milestone, dependency, process, and subtask completion gates remain. Assigned comments are resolvable action items but do not introduce a new completion gate.

Archived tasks remain readable and allow personal favorite/follow preferences, but task/content/comment/file mutations require restoration. Preference storage does not change task access. New comment/file APIs check business, task access, and edit permissions; comment edits use versions and attachment downloads recheck access.

## Boundaries

This implementation provides internal sharing by task link. It does not add public guest links, new location/list permissions, arbitrary relationship types, location/type-specific field definitions, or a full document editor. Markdown supports headings, bold, italics, inline code, links, lists, and quotes. Attachments support PNG, JPG, PDF, TXT, CSV, and DOCX, up to 3 MB each and 50 files per task; only raster images are embedded as previews. Comment replies are one thread level, reactions use four supported emoji, and comment assignments remain within the task's authorized people.

Drafts are held in the open popup session, not persisted across a browser reload or sign-out. The unload/close guards let users keep editing or explicitly discard them.

## Migration and deployment

Apply `20261222090000_task_popup` before deploying this application version:

```sh
npx prisma migrate deploy
npx prisma generate
```

The migration adds comment thread/assignment/resolution/reaction/version metadata, `TaskUserPreference`, and `TaskAttachment`. Existing task records and comments retain compatible defaults. The migration has been applied to the local development database only. Restart an already-running development server after regenerating Prisma so its cached client loads the new models.

## Verification

- Production build and TypeScript checks passed.
- 18 database/task checks passed for patches, conflicts, permissions, nested tasks, comments, preferences, files, completion/review, custom fields/statuses, and business isolation.
- 20 focused interface/navigation checks passed across task popup, completion, collaboration, status picker, executive navigation, and operations process work.
- The broad `tests/interface.test.tsx` run completed task assignment, member review submission, and executive completion, then failed at line 304 waiting for the CRM conversion dialog to close. That broader run is not counted as passing. Its temporary fixtures were cleaned up.
- Chrome verification passed six grouped scenarios: task deep links; inline saves and independent drafts; comments/resolution/preferences; uploads/downloads; persistence/layout switching; mobile tabs/overflow/close guards. No browser runtime errors were recorded.

Commands:

```sh
npm run test:task-popup
npm run verify:task-popup
npm run typecheck
npm run build
```

The browser verifier uses temporary users/businesses, cleans up its fixtures, and writes screenshots plus `verification.json` under `test-results/task-popup/`. It defaults to `http://127.0.0.1:3100`; set `TEST_BASE_URL` to another local server if needed.

## Matching task creation

The Add task modal now uses the shared task popup shell, a compact context header, a large task title, the Markdown/emoji description editor, and a separate properties pane. Custom fields and delivery/blocker details are collapsible, and Cancel/Create task stay visible in the footer. On mobile the content and properties stack in one scroll region.

Creation preserves center/assignee permissions, additional assignees, optional review submission, configured statuses, and project/process source IDs and versions. Failed submissions and status administration retain the task draft; closing a changed draft requires an explicit discard. The modal also supports task type, tags, and configured custom fields through the existing creation endpoint. No additional migration is needed.

Verification covers creation payloads and permissions, nested status editing, process creation, draft recovery after an injected failed save, successful real API creation, mobile overflow, and the mobile emoji picker. Desktop/mobile creation screenshots are in `test-results/task-popup/create-desktop.png`, `create-mobile.png`, and `create-mobile-emoji.png`.

## Meeting popup requests and teammate QA — 22 December

The popup now groups title, core properties, actions, and description in one summary box. Additional properties and custom fields sit behind **See more**. Checklist, Milestones, Subtasks, and Reviews shortcuts immediately below it open and scroll to the corresponding sections. The fixed footer puts red **Delete task** at the left and **Save update** at the right. Deletion retains the existing soft-delete/restore behavior.

Save update writes pending task fields, custom fields, dependencies, checklist, and milestones atomically using the task version. Field conflicts must be resolved first; failures retain drafts. Individual field saves remain available. Comments, new subtasks, process evidence, center changes, and review requests retain their explicit actions. The right pane and mobile tab use **Comments**. Its default chronological feed combines task updates and threaded comments, with filters/search; Activity remains available for the full history.

QA is a lightweight teammate review request: select a team member, include review links and instructions, optionally add a due date, then send. The recipient sees the request in a small Teammate reviews panel on home/task views and can open the work and return notes or say they cannot review. The requester can cancel pending requests. A review invitation can grant scoped read access to the task and attachments without granting task-editing permissions. Cancelled invitations revoke that additional access; completed reviews remain readable for context.

This follows the user's clarified scope and supersedes the audit's proposed QA → CEO → release sequence. Teammate reviews do not change task status, create approvals, gate completion, or notify the CEO automatically. Only the selected reviewer and requester receive review notifications. CEO accounts cannot be selected as peer reviewers. The existing separately initiated CEO submission feature is unchanged.

Apply migration `20261222110000_peer_task_reviews` and regenerate Prisma before deploying. It adds `TaskReviewRequest`; it has been applied to the local development database. Restart existing development processes to load the generated client.

Validation for this update: TypeScript and production build passed; 17 database checks passed covering atomic summaries, access isolation, review notifications, task status preservation, dependencies, files, and existing completion behavior. Focused interface checks cover summary drafts, shortcuts, combined feed, teammate requests/responses, creation, statuses, and operations. Chrome passed eight grouped scenarios including a cross-center reviewer receiving read-only task access, responding from the inbox, mobile overflow, and unchanged task status/version. No browser runtime errors were recorded. Screenshots are under `test-results/task-popup/`, including `desktop.png`, `review-request.png`, `review-inbox.png`, `review-response.png`, and `review-mobile.png`.

## Section tabs — follow-up

The section shortcuts now behave as accessible tabs rather than scroll links. Only the selected Checklist, Milestones, Subtasks, Reviews, Delivery link, Attachments, or applicable Process steps panel is visible. Each tab shows its item count, including 0 for empty sections. Checklist and milestone counts include local drafts. Arrow keys, Home, and End navigate the tabs; switching panels retains drafts and local form state. Request review selects the Reviews panel automatically. Dependencies and blocking relationships have been removed from the task detail popup; the delivery link remains editable in its own panel. This UI change preserves existing stored dependency data and server completion rules.

TypeScript, focused popup/peer-review/operations interface checks, and desktop/mobile Chrome verification cover the tab change, zero/populated counts, single visible panel, keyboard navigation, draft retention, and attachment/review interactions through tabs.
