# Task management: ClickUp comparison and implementation direction

Date: 21 December 2026. Scope: Bizcore task management, navigation into tasks, task details, collaboration, and planning views.

Bizcore already has much of the underlying task functionality. The strongest opportunity is to reorganize it around a compact, continuously editable work surface. Adding more settings to the existing presentation will not, by itself, produce a ClickUp-like experience.

## Evidence and limits

This is a repository and saved-screenshot audit, compared with current official ClickUp documentation and its linked interface references. It is not a hands-on audit of an authenticated ClickUp workspace or a new live-browser verification of Bizcore. ClickUp features and layouts can vary by plan, role, and rollout.

Bizcore visual evidence: `.local/ux-tasks-desktop.png`, `.local/ux-tasks-mobile.png`, and `.local/task-member-complete.png`. These are existing verification artifacts; current source takes precedence where later changes differ. For example, older screenshots show a native date placeholder while the current application has explicit US date controls.

Implementation evidence:

- `app/task-workspace.tsx`: view tabs, table, board, calendar, timeline, workload, quick creation, bulk operations, and customization.
- `app/workspace.tsx`: application state, task drawer, task editing dialog, discussion, notifications, mutations, and polling.
- `app/task-collaboration.tsx`: completion/review, checklist, milestones, subtasks, archive, and task history.
- `app/task-properties.tsx`, `app/task-status.tsx`, and `app/filter-builder.tsx`: property editing, status controls, and filtering.
- `app/side-panel.tsx`, `app/page-hero.tsx`, and `app/globals.css`: dialog behavior, page framing, typography, spacing, and responsive rules.
- `lib/task-customization.ts`, `lib/task-customization-service.ts`, `lib/task-mutations.ts`, `lib/personal-workspace-service.ts`, and `prisma/schema.prisma`: preferences, mutation boundaries, and storage.

“Missing” below means absent from the inspected task experience or model, not a claim about every unrelated Bizcore module. Implementation directions are proposals, not descriptions of ClickUp's private technical architecture.

## What already exists

Retain and improve these features rather than rebuilding them:

- List, Board, Calendar, Timeline, Workload, and Activity layouts.
- Private named views, pinning, duplication, density, columns, widths, row ordering, autosave preference, and saved filters.
- Grouping, sorting, Me mode, completed-task visibility, bulk edits, archive, board status moves, and calendar rescheduling.
- Configurable statuses/colors, task types, tags, custom fields, arithmetic formulas, and personal templates.
- Multiple assignees, one-level subtask creation in the task UI, checklist items, milestones, estimates, timers, dependencies, comments, explicit mentions, and history.
- Server-side business/access checks, task versions, review/completion rules, and atomic bulk changes.

The gaps are a mix of presentation, interaction depth, and missing domain capabilities. A Timeline tab is not equivalent to an interactive dependency Gantt, and a workload summary is not equivalent to date-based capacity planning.

## Gap matrix

Priority: P0 establishes the daily experience; P1 adds team workflow depth; P2 extends planning and automation. Effort: S is localized UI work; M spans components/services; L involves data migration or substantial interaction infrastructure. These are relative sizes, not delivery estimates.

| # | Area and ClickUp pattern | Bizcore gap and user impact | Implementation direction | Priority / effort |
|---|---|---|---|---|
| 1 | Compact location header above views [1][2] | A large illustrated hero, greeting, summary counters, outer spacing, and card framing precede the actual work. In the saved desktop image, the task surface begins around y=430 and its table header around y=595. | Give task routes a dedicated compact header: location breadcrumb, editable location name, favorite, overflow, and Add task. Move greeting/artwork to Home; put counts in the toolbar or group headers. Do this for task pages rather than removing heroes throughout the product. | P0 / S |
| 2 | Stable global navigation plus a location tree [1][3] | Bizcore's center/module navigation does not expose a persistent Space/Folder/List-style task hierarchy. A project record linked to tasks is not a navigable task container. | Preserve Business as the tenant boundary. Initially expose Center → Project → Task list; use a generic location model if arbitrary nesting is needed. Keep My Tasks and All Tasks above the tree. Add expansion state, favorites, recents, and location menus. | P0 foundation, P1 full tree / L |
| 3 | One clear views bar and contextual controls [2] | Views, commands, context counts, archive/templates, and hero actions occupy several rows. View settings mostly open a general drawer. | Use header → views bar → one compact toolbar → content. Keep search/filter/group/sort and Add task close to the rows. Put archive, templates, and infrequent actions in overflow; expose tab-specific rename/duplicate/pin actions in a tab menu. | P0 / M |
| 4 | Shared, private, protected, and default views [2] | Current saved views are personal preferences keyed by center and personal/work scope. Teams cannot establish a common operating view. | Store shared `TaskView` records by location with owner, visibility, version, and protection/default settings. Keep per-user overrides separate. Resolve defaults predictably and authorize every read and mutation. Existing personal views should remain private during migration. | P1 / L |
| 5 | Scannable task rows with contextual actions [4] | The table exists, but priority/status/date controls remain visually form-like; title opens details and assignees are display-only. Missing compact row affordances make common edits require extra navigation. | Render readable values at rest; reveal edit controls on hover and keyboard focus. Add title rename, assignee picker, priority flags, explicit task status control, comment/checklist/dependency counts, and a row menu. Keep selection separate from completion. | P0 / M |
| 6 | Editing at the point of work [5] | Updating main task information opens a separate assignment dialog. Detail title/description are read-only, while custom properties and checklist changes use separate save sections. | Share field editors across rows, cards, and task details. Use draft/commit/cancel with Enter/Escape where appropriate. Persist short discrete changes on selection; use deliberate save for long text and multi-field edits. Preserve drafts on failure and show field-level errors. | P0 / M |
| 7 | Contextual quick creation [6] | A bottom quick-add exists, but group/board add buttons open the generic creation flow. `quickCreate(event, group?)` accepts a group, while the visible bottom form supplies none. | Add an inline composer beneath each group and board column. Pass typed context: location, group field/value, assignee, and selected date. Focus the next row after Enter. Validate inherited filters; do not silently choose one branch of an OR expression. | P0 / M |
| 8 | Persistent task layout choices [7] | `SidePanel` is a modal overlay with background interaction blocked. A fullscreen option exists for other uses, but tasks do not offer remembered sidebar/modal/fullscreen modes. | Extract a dedicated `TaskDetailShell` with all three modes. On desktop, docked mode should allow the underlying list to remain interactive; modal mode should retain dialog focus trapping. Remember the preference and support a resizable split. | P0 / M |
| 9 | Task content beside discussion/activity [1][5] | Metadata, property forms, checklist, milestones, subtasks, history, and discussion run down one long column. Comments come after supporting sections. | Use a main content pane with collapsible Description, Custom fields, Subtasks, Checklist, and Attachments; put Comments/Activity in a separate right pane with its own scroll region and a composer at the bottom. Keep completion/status and primary fields near the title. Stack with tabs on small screens. | P0 / M |
| 10 | Addressable tasks and locations [2][5] | Selected task is local `taskId` state. The inspected opening flow does not give a task its own browser URL. Reload/back/share cannot reliably reproduce task context. | Encode location, view, and task in a route or URL parameters. Preserve filters, scroll, and selection when opening/closing a task. Provide copy-link and previous/next task actions; validate access when resolving IDs. | P0 / M |
| 11 | Nested task hierarchy [5][8] | Subtasks appear as text links in details and a link icon in table titles. Child-task creation is offered only for root tasks. Showing subtasks does not create a tree. | Add expandable parent rows, indentation, child counts, parent breadcrumbs, and parent-context labels when filtered. If nested subtasks are required, extend server validation and serialization deliberately; define depth, move rules, cycles, and ancestor completion behavior. | P1 / L |
| 12 | Purpose-built board cards [9] | Board cards render every selected non-title table field as labeled fields. Table columns therefore determine card content, producing tall, form-like cards. | Give boards independent `cardFields`, size, cover, empty-field, and compact/stacked settings. Use title + meaningful tags + date/priority + avatars + activity indicators. Add card menus and contextual creation. Add covers only after attachment support exists. | P0 basic cards, P1 covers / M |
| 13 | Predictable drag interaction | Native HTML drag is used for rows, columns, board cards, and calendar tasks. This does not establish touch, keyboard, insertion-preview, or rollback behavior. Board assignee grouping uses display names and combined assignee labels, making group identity fragile. | Use stable IDs for group/drop targets. Define operations per group type; disable unsupported drops. Add pointer/touch/keyboard support, drop indicators, auto-scroll, pending state, failure rollback, and an equivalent Move action. Decide whether an assignee drop replaces or adds an assignee. | P0 / M |
| 14 | Fast filtering with visible context [4] | The filter builder has one flat all/any group and broadly offers the same operators. Grouping and sorting each have one field. Active conditions are less visible than a chip-based toolbar. | Add removable filter chips, field-type-aware operators/value editors, relative dates, multiple sort keys, and nested AND/OR groups. Treat the recursive query model and its validation as a shared client/server contract. | P1 / M–L |
| 15 | Row menus and direct task actions [5] | Archive, templates, properties, and review actions are scattered across sections. There is no unified task-action surface in the inspected row implementation. | Provide one reusable action menu for row, card, and detail header: copy link, duplicate, move, add subtask, timer, archive/restore. Gate each command by capability and show concise disabled reasons where helpful. | P0 / M |
| 16 | Rich task discussion and action items [10][11] | Comments are plain body text with explicitly selected mention IDs. The inspected `Comment` model has no thread, reaction, assigned-comment, or resolution fields. | Introduce threaded replies, inline mention suggestions, rich text, reactions, and assigned/resolved comments. Add parent/assignee/resolution/version metadata. Separate discussion from system events while allowing an activity filter. Decide explicitly whether unresolved assigned comments block completion. | P1 / L |
| 17 | Attachments as first-class task content [5] | A delivery evidence URL exists, but no task attachment model or upload/preview workflow appears in the inspected task schema/UI. | Add attachment metadata, storage-backed uploads, drag/drop, progress/retry, image/document previews, and task/comment links. Recheck task access on download. Reuse attachment data for board covers rather than storing unrelated image URLs. | P1 / L |
| 18 | Followers and an actionable inbox [5][12] | Notifications and read-all exist, but the task model lacks followers, and the task flow lacks follow/unfollow and an assigned-comment inbox. | Add subscriptions, per-task notification preferences, unread/reason indicators, and inbox filters for assigned, mentioned, and following. Add mark unread, archive, and snooze semantics. Preserve links to the exact task/comment. | P1 / L |
| 19 | Global command navigation and shortcuts [5][13] | Task-local search exists; the inspected task flow has no global command palette or task command registry. Existing keyboard tab navigation and resize support should be preserved. | Add a permission-filtered command palette for recent/searchable tasks and locations. Register create/open/assign/status/copy-link actions with discoverable shortcut help. Ignore shortcuts while typing, allow opt-out, and avoid browser-reserved combinations. | P1 / M |
| 20 | Smooth updates and collaboration feedback | `save()` sets one application-wide busy flag, waits for a mutation and workspace reload, then clears it. Workspace refresh polls every 12 seconds. This can interrupt rapid sequential editing and gives limited collaboration feedback. | Move pending/error state to affected entities or fields. Apply versioned optimistic updates where reversible; rollback on failure and reconcile server responses. Serialize conflicting changes per task. Add incremental refresh or authorized event delivery later; protect local drafts from refresh/remount. | P0 local feedback, P1 event delivery / L |
| 21 | Time-aware planning [14] | Calendar is month-oriented and the Timeline renders month-positioned bars; these are useful initial views but not dependency scheduling. | Add day/week calendar modes, start/end times, duration editing, unscheduled task scheduling, and date-range navigation. Develop a separate Gantt with dependency connectors, resize handles, milestones, and an explicit preview before cascading date changes. | P2 / L |
| 22 | Capacity planning across dates | Current Workload sums visible task estimates per person and compares that total with `weeklyHours`; it does not allocate effort by day/week. Multiple assignees each receive the full estimate in the displayed sum. | Define allocation policy, planning horizon, working days, availability, and time off. Render a date-bucket capacity grid with reassignment and overload feedback. Label unscheduled/unestimated work and avoid comparing an unbounded total with one week's capacity. | P1 correctness, P2 planning / L |
| 23 | Recurring tasks and workflow automation [15][16] | No recurrence schedule or general task trigger/condition/action configuration appears in the inspected task model/UI. Integration intake and process execution do not replace those capabilities. | Add recurrence rules with timezone, next occurrence, generation mode, and stable occurrence IDs. Add a versioned rule model and background job runner with idempotency, retry, execution history, and permission checks. Start with recurring tasks and a small set of status/assignment actions. | P2 / L |
| 24 | Contextual fields and richer relationships [5] | Custom fields are business configuration, types are strings, formulas are arithmetic, and dependencies are ID arrays. No location/type-specific field schema or generic relationship/rollup configuration appears. | Add field applicability by location/task type and type icons; introduce typed relations and authorized rollup computation when needed. Define aggregation and missing-access behavior before exposing rollups. Keep basic dependency editing simple. | P1 applicability, P2 rollups / L |
| 25 | Mobile task-first interaction | The saved 390px image spends most of its viewport on hero and controls; the table exposes primarily the title column and requires horizontal scrolling for fields. | Default to a compact mobile task list showing title, status, avatar, and due date. Use a bottom-sheet editor, sticky Add task, horizontally scrollable view tabs, and a filter sheet. Retain the full table as an explicit option. Use generous touch targets. | P0 / M |
| 26 | Consistent visual language and progressive disclosure | The mint/green application styling, rounded nested panels, tiny secondary text, repeated labels, and persistent input chrome make the task surface feel like a dashboard/form hybrid. Several late CSS overrides adjust the same controls. | Introduce scoped task tokens for neutral surfaces, text, borders, accent, spacing, row height, and focus rings. Use one icon family, clear type hierarchy, restrained radii, and status color only where meaningful. Consolidate task CSS instead of accumulating overrides. Preserve Bizcore branding while adopting the interaction structure. | P0 / M |

## Design patterns to adopt deliberately

1. **Work surface first:** prioritize visible tasks and available actions over greeting artwork on operational pages.
2. **Location, view, and task are separate concepts:** the location owns work, the view presents it, and the task opens without losing the view.
3. **Progressive disclosure:** show readable values and essential actions; reveal detailed editors and uncommon commands when requested. Hover must always have a keyboard/touch equivalent.
4. **One task, several projections:** list, board, calendar, and detail edit the same task through the same mutation contract. Their presentation settings are independent.
5. **Contextual creation:** a task created in a column, group, date, or parent inherits that context visibly.
6. **Split-pane detail:** let users read or edit a task while referring to comments and the surrounding work list.
7. **Persistent personal workspace state:** remember layout and sizing while keeping durable task data distinct from preferences and temporary drafts.
8. **Immediate, accountable feedback:** indicate exactly which action is saving, succeeded, conflicted, or failed.
9. **Compact density with clear hierarchy:** neutral chrome, visible task titles, consistent icons, and restrained semantic color. Density should not mean 9px labels.
10. **Accessible alternatives:** menus, keyboard commands, focus indicators, and explicit move controls complement pointer-driven interactions.

These are implementation recommendations derived from the documented ClickUp experience and Bizcore's observed gaps; they are not pixel measurements of ClickUp or claims about its internal implementation.

## Proposed task-screen structure

```text
Global toolbar: business switcher | search / commands | create | inbox | profile
Navigation: My Tasks, All Tasks, Favorites, Centers / Projects / Lists

Main workspace
  Location breadcrumb + title                         Favorite | … | Add task
  List | Board | Calendar | Timeline | … | + View
  Search | Filter chips | Group | Sort             Assignees | Customize
  Task groups / rows / cards

When a task is open on desktop
  Task breadcrumb + ID                           Layout | Copy link | … | Close
  Main: title, status, assignees, dates       Right: Comments / Activity
        description, custom fields                 thread
        subtasks, checklist, attachments           composer
```

Use a collapsed navigation rail when space is constrained. On mobile, show one focused pane at a time. A docked task pane should not make the entire application inert.

## Implementation structure and dependencies

### First: refactor the task experience without a schema rewrite

Extract `TaskLocationHeader`, `TaskViewsBar`, `TaskToolbar`, `TaskRow`, `TaskBoardCard`, `TaskActionMenu`, and `TaskDetailShell` from the large workspace components. Put reusable editors in a task-fields module. Keep `TaskWorkspace` as the composition layer rather than expanding its conditional renderer further.

Use existing task services and versions. Introduce a typed task mutation adapter so field editors submit small validated patches rather than spreading an entire task snapshot. Review `workspace.tsx`'s task-payload allowlist whenever adding fields; schema/UI changes alone do not guarantee the field reaches the service.

Store board-specific display settings separately from table columns. Add migration defaults to preference validation so old saved views continue to load. Do not remount an active text editor merely because a background refresh changes the task version; reconcile external changes and preserve or explicitly resolve drafts.

Before implementing route changes, read the installed Next.js guide under `node_modules/next/dist/docs/` as required by `AGENTS.md`. The route shape must fit this installed version and existing access/session loading.

### Next: establish durable location and shared-view models

Suggested conceptual models, to refine against existing records and permission rules:

| Model | Purpose and essential fields |
|---|---|
| `TaskLocation` | Business, center, optional parent, kind, name, order, archive state, version; map existing project records where appropriate. |
| `TaskLocationMembership` | Optional explicit location grants if existing center access is insufficient. Child access must never exceed the business boundary. |
| `Task.homeLocationId` | Canonical task location. Backfill existing tasks into default center lists. |
| `TaskView` | Location, owner, visibility, definition, protected/default state, version. |
| `TaskViewUserPreference` | Personal overrides and active/layout state, separate from the shared definition. |
| `TaskSubscription` | Task, user, notification preference, subscription state. |
| `TaskAttachment` | Task/comment linkage, storage reference, filename, size, media type, uploader, timestamps. |
| `Comment` extensions | Thread parent, assigned user, resolution metadata, rich content, version; reactions may be separate records. |
| `TaskRecurrence` | Rule, timezone, generation mode, next occurrence, template, unique occurrence identity. |
| `TaskAutomation` and execution records | Trigger, conditions, actions, actor context, enabled/version state, idempotency key, outcome. |

Start with one home list per task. Multi-list membership should be a later explicit decision because it affects status ownership, fields, permissions, and counts. Do not treat every center as a separate business or loosen business isolation to imitate ClickUp's hierarchy.

Migration order: create default locations → backfill task locations → retain current center-based URLs/preferences through an adapter → introduce shared views → gradually add scoped field/status overrides. A visually navigable project tree can precede arbitrary nested folders.

### Then: deepen collaboration and planning

Build comments/attachments/subscriptions on the new detail shell. Add recurrence and automation only with durable background execution. Develop scheduling and date-based workload against explicit working-calendar and effort-allocation rules. Reuse dependency validation rather than creating a second graph in the Gantt UI.

## Delivery order and acceptance criteria

### Phase 1: make daily task work feel familiar

Deliver compact framing, coherent toolbar, readable rows, contextual creation, independent board cards, task action menus, addressable task details, split-pane discussion, and mobile task lists. Keep existing permissions and completion/review behavior.

Proposed acceptance targets, not measured current performance:

- At 1440×900 with a populated fixture, task rows begin within the first 250px and at least ten compact rows fit without page scrolling.
- At 390×844, at least three representative tasks and the main creation action are visible without horizontal scrolling in the default task layout.
- Rename, assign, prioritize, change status, and change date without opening a separate full edit form.
- Create within a status group, assignee group, board column, parent task, and calendar date with correct inherited values.
- Open a task, copy its URL, reload it, and use browser Back to return to the same view/filter/scroll context.
- Desktop detail content and discussion are visible together; modal and docked modes have different, correct focus behavior.
- Background refresh and a failed mutation do not discard an in-progress comment or field draft.

### Phase 2: make team organization consistent

Deliver task location navigation, favorites/recents, shared/default/protected views, nested task presentation, richer filters, threaded/assigned comments, attachments, followers, command search, and date-correct workload summaries.

Acceptance: two authorized users can use the same shared view with separate personal overrides; protected settings cannot be changed by unauthorized users; moving tasks preserves access and history; scoped searches and attachment downloads cannot expose inaccessible tasks.

### Phase 3: extend planning and reduce administration

Deliver recurring tasks, selected automation recipes, richer calendar/Gantt, capacity allocation, and scoped fields/relationships as required.

Acceptance: recurrence does not create duplicates after job retries; scheduling previews show affected tasks; concurrent graph edits remain valid; multi-assignee estimates follow the defined allocation policy; automation executions are auditable.

## Verification direction

Use representative populated fixtures, not only a single task: long titles, many groups, multiple assignees, overdue dates, subtasks, empty statuses, archived work, custom fields, concurrent edits, and restricted roles.

- UI checks: task viewport density, responsive layouts, keyboard navigation, popover positioning, scroll preservation, drag alternatives, and draft recovery.
- Service checks: patch/version conflicts, contextual creation validation, atomic bulk edits, task moves, shared-view permissions, business isolation, attachment access, and migration compatibility.
- Behavioral checks: direct completion remains available to eligible users; CEO review remains a separate explicit action; checklist/dependency/process completion gates still apply.
- Performance checks: establish list-size and latency baselines, then use pagination/windowing if measurements justify them. Do not assume rendering every task from a full workspace snapshot will scale indefinitely.

No application code or schema was changed for this audit, and no new functional verification is claimed.

## Official comparison references

1. [ClickUp 4.0 overview](https://help.clickup.com/hc/en-us/articles/31142608907543-Intro-to-ClickUp-4-0): navigation and task-view direction.
2. [Views Bar](https://help.clickup.com/hc/en-us/articles/19063083658135-Intro-to-the-Views-Bar): location views and view management.
3. [Lists](https://help.clickup.com/hc/en-us/articles/6311877646999-Intro-to-Lists): task containers and hierarchy.
4. [Customize List view](https://help.clickup.com/hc/en-us/articles/7255389296919-Customize-List-view): presentation and context controls.
5. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks): fields, sections, task navigation, followers, and sharing.
6. [Create a task from views](https://help.clickup.com/hc/en-us/articles/31463619842711-Create-a-task-from-views): task creation entry points.
7. [Task layouts](https://help.clickup.com/hc/en-us/articles/29665520762647-Task-layouts): fullscreen, modal, and sidebar modes.
8. [Nested subtasks](https://help.clickup.com/hc/en-us/articles/6304431740055-Create-nested-subtasks): nested work breakdown.
9. [Customize Board view](https://help.clickup.com/hc/en-us/articles/35342044832279-Customize-Board-view): card fields, covers, sizing, and properties.
10. [Task activity and comments](https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments): task discussion.
11. [Assign comments](https://help.clickup.com/hc/en-us/articles/6311126397591-Assign-comments): actionable comments and resolution.
12. [Home Sidebar](https://help.clickup.com/hc/en-us/articles/32057009861271-What-is-the-Home-Sidebar): Inbox, My Tasks, and navigation destinations.
13. [Keyboard shortcuts](https://help.clickup.com/hc/en-us/articles/6309030550167-Use-keyboard-shortcuts): discoverable keyboard workflows.
14. [Create and share a Gantt view](https://help.clickup.com/hc/en-us/articles/6310249474967-Create-and-share-a-Gantt-view): date controls and dependencies.
15. [Recurring tasks](https://help.clickup.com/hc/en-us/articles/6309885016471-Use-recurring-tasks): recurrence behavior.
16. [Tasks: Automations](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks): automation entry point.
