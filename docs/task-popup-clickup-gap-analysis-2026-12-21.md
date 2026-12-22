# Task popup only: ClickUp comparison and implementation direction

21 December 2026. This document replaces the broader task-page comparison for the current request. Scope is the popup opened when a task is selected: its chrome, content, editing, collaboration, actions, and responsive behavior.

## Main finding

Bizcore's popup currently behaves as a read-only assignment summary followed by several separate editing forms. To feel fundamentally like ClickUp, it should become one editable task workspace, with a compact header, editable core fields, collapsible content sections, and discussion alongside the task.

Evidence: task-detail rendering in `app/workspace.tsx`, `TaskProperties`, `TaskCollaboration`, `SidePanel`, relevant CSS, the task/comment schema, and the existing `.local/task-member-complete.png` screenshot. ClickUp comparison uses current official documentation, not an authenticated hands-on session. Implementation proposals below are our direction, not claims about ClickUp's internal code.

## Popup gaps and implementation direction

P0 = initial popup redesign. P1 = deeper popup functionality.

| Area | ClickUp pattern / reference | Current Bizcore popup | Implementation direction |
|---|---|---|---|
| **1. Popup size and modes** | Remembered modal, fullscreen, and sidebar layouts. [Layouts](https://help.clickup.com/hc/en-us/articles/29665520762647-Task-layouts) | Tasks always use the generic right-side modal, capped at 670px, with a dimmed backdrop. | **P0:** Create a task-specific shell. Start with a wide desktop modal supporting a content/discussion split; add remembered fullscreen and docked modes. Keep generic form dialogs independent. Suggested starting dimensions: `min(1200px, calc(100vw - 48px))` by `calc(100dvh - 48px)`; these are design proposals, not measured ClickUp dimensions. |
| **2. Header and task identity** | Task context, identity, favorite, sharing, settings, and layout actions. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Header says “Assignment details” and provides a close button; center/business appear separately in the body. | **P0:** Use a sticky compact header with existing Business/Center context, task ID, copy link, layout, overflow, and close. Add parent context for subtasks. **P1:** Add favorite/follow/share actions when backed by the appropriate data and access rules. |
| **3. Title editing** | Click the open task title to rename. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Title is an `h2`; editing requires “Update assignment,” which closes the detail popup and opens another dialog. | **P0:** Make the title editable in place. Enter commits, Escape cancels, and failure retains the draft. Keep the task open and preserve scroll. |
| **4. Core fields** | Editable status, assignees, dates, priority, and estimates close to task content. [Task fields](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Most core fields are read-only definition-list values. Type/tags/start date/custom fields are separate controls farther down. | **P0:** Place compact label/value fields beneath the title. Click status, avatar stack, priority, dates, or estimate to open an editor. Reuse the existing status picker and permission logic. Show empty values as meaningful actions such as “Set due date.” |
| **5. Description** | Description is part of the working task content. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Plain text with “No delivery notes added yet” when empty. | **P0:** Add inline description editing with explicit Save/Cancel and a useful empty-state prompt. **P1:** Add a reusable rich-text editor supporting lists, links, mentions, and pasted images after attachment storage exists. Use a validated document format and safe rendering. |
| **6. Content organization** | Collapsible task sections. [Task sections](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Summary, properties, guidance, completion controls, checklist, milestones, subtasks, review, archive, history, process work, linked projects, and discussion occupy one long sequence. | **P0:** Organize the main pane into Description, Custom fields, Subtasks, Checklist, Milestones, Process steps, and Attachments/Links. Give sections counts, collapse controls, and contextual Add actions. Display process/project sections only when relevant; retain their business behavior. |
| **7. Discussion placement** | Right-side discussion and activity access. [Comments and activity](https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments) | Discussion comes after task properties, collaboration sections, history, and supporting content. | **P0:** Add a right pane with its own scroll region and a bottom composer. Users should read comments while editing the description or checklist. On narrow popups, switch between Details and Discussion using tabs. |
| **8. Activity presentation** | Comments include key task updates; full history has dedicated access, search/filter controls, and unread indicators. [Comments and activity](https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments) | History is a separate section in the content column, with generic entries and expandable changes. Comments are separate. | **P0:** Feed existing history into the right pane with readable event summaries and an Activity filter. Keep comments prominent and expandable technical details secondary. **P1:** Add comment search, unread tracking, and per-event filtering. |
| **9. Comment composer** | A task-local collaboration panel. [Comments and activity](https://help.clickup.com/hc/en-us/articles/29723182607127-Task-activity-and-comments) | Plain textarea plus a separate native multiple-select for mentioned users. | **P0:** Keep composer visible and preserve drafts. Replace the mention selector with inline `@` suggestions for authorized people. **P1:** Add formatting, attachment upload, threaded replies, reactions, and edit/delete commands with suitable permissions. These require model/service changes rather than CSS alone. |
| **10. Assigned comments** | A comment can become an assigned, resolvable action item. [Assign comments](https://help.clickup.com/hc/en-us/articles/6311126397591-Assign-comments) | Mention IDs notify people but do not establish comment ownership or resolution. | **P1:** Add assigned user, resolved state, resolver, timestamps, and version metadata. Expose Assign/Resolve within discussion and an action-items summary. Decide explicitly whether unresolved comments block completion. |
| **11. Subtasks** | Task sections support subtasks and nested subtasks. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Subtasks render as text links with status and assignee text. Creation is a form offered only on root tasks. | **P0:** Use compact subtask rows with completion/status, title, assignees, due date, count/progress, and inline Add. Support opening a child and returning to the parent within the popup. **P1:** Add nesting only after server validation and ancestor rules are defined. |
| **12. Checklists and milestones** | Actionable work is organized in task sections. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Every checklist item is a persistent input with a Remove button; checklist and milestones share a separate save action. | **P0:** Show readable item text at rest, edit on request, and support Enter-to-add and explicit item menus. Save a checkbox change independently; keep deliberate commit for text. Show `completed / total` in the section heading. Preserve milestone dates and existing completion gates. |
| **13. Custom properties** | Custom fields belong to task sections and may depend on task type/location. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | All configured fields render as a form with a “Save properties” action; tags use comma-separated text. | **P0:** Render label/value rows and activate one editor at a time. Use tag chips with suggestions, searchable choice pickers, and clear read-only computed values. Keep field administration in a secondary menu. **P1:** Add pinned fields and type/location applicability. |
| **14. Dependencies and related work** | Relationships and dependencies are visible task context. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Dependencies use a collapsed native multiselect; project links appear separately later. | **P0:** Present “Waiting on” and “Blocking” task rows with status and quick-open actions. Retain cycle/access validation. Distinguish dependency direction from general links and projects. **P1:** Add relationship types only if needed. |
| **15. Attachments** | Attachments are a task section. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | One evidence URL is supported; there is no task file gallery/upload model in the inspected schema. | **P0:** Display existing evidence as a clearly labeled link section. **P1:** Add storage-backed uploads, progress/retry, previews, download access checks, and attachment metadata. A file-drop zone should only appear once uploads work. |
| **16. Completion and review actions** | Status-driven task work with actions near the active task. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Update, timer, completion, CEO submission, review, and archive actions appear in different sections; explanatory banners add height. | **P0:** Consolidate primary status/completion controls near the title. Keep “Submit for CEO review” distinct from completion. Show review feedback controls when applicable, timer state beside estimate/tracked time, and archive in overflow. Replace repeated instructional banners with concise contextual help. |
| **17. Task menu and sharing** | Task settings, followers, favorite, and sharing controls. [Tasks](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks) | Archive is an exposed body button; the popup has no unified action menu, favorite/follow control, or share control. | **P0:** Add a permission-aware menu for existing actions and copy link. **P1:** Add duplicate, move, favorite, follow, and sharing only as their services become available. Copying an internal link must not grant access. |
| **18. Draft and save behavior** | Recommended interaction quality for the redesigned popup. | The global busy flag and reload-based saves affect unrelated controls. `TaskProperties` and `TaskCollaboration` are keyed by task ID/version, so a version change can remount local drafts. | **P0:** Track pending state per operation. Submit small versioned patches, reconcile responses, retain drafts on error, and show conflicts at the relevant editor. Do not reset all sections after an unrelated save. Protect dirty drafts on close, task switching, refresh, and layout changes. |
| **19. Popup visual treatment** | Recommended application of compact task sections and progressive disclosure. | Thick vertical spacing, repeated bordered panels, permanent form controls, and green-tinted secondary text make the popup visually heavy. | **P0:** Use a neutral white surface, thin dividers, dark readable task text, compact property spacing, consistent icons, and accent color for selected/action states. Reserve borders for interaction boundaries rather than surrounding every section with a card. |

## Proposed popup structure

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Business / Center / Parent       Task ID   Copy link  Layout  …  Close │
├─────────────────────────────────────────┬────────────────────────────┤
│ Editable task title                     │ Comments / Activity        │
│ Status      Assignees                    │                            │
│ Priority    Start / due dates            │ Comments and key updates   │
│ Estimate    Tracked time / timer         │                            │
│                                         │                            │
│ Description                             │                            │
│ Custom fields                           │                            │
│ Subtasks       2/5                 + Add │                            │
│ Checklist      3/7                 + Add │                            │
│ Milestones / Process steps, if relevant │                            │
│ Dependencies / Links                    ├────────────────────────────┤
│ Attachments, when implemented           │ Write a comment…      Send │
└─────────────────────────────────────────┴────────────────────────────┘
```

Suggested desktop split: flexible main pane with a discussion pane around 320–380px wide; make it resizable with minimum widths. These are Bizcore starting values. Fullscreen uses the same structure. A narrow sidebar or mobile viewport uses Details/Discussion tabs and one active scroll region.

## Concrete implementation plan

1. **Extract the popup:** move the `activeTask` block from `workspace.tsx` into `TaskDetailPopup`. Compose `TaskDetailHeader`, `TaskCoreFields`, `TaskContentSections`, `TaskDiscussionPanel`, and `TaskActionsMenu`. Leave page layout outside this work.
2. **Build its layout:** add a dedicated modal shell and scoped task-popup CSS rather than globally widening `SidePanel`, which is also used by unrelated forms. Preserve Escape, focus restoration, focus trapping in modal mode, reduced motion, and correct labeling. Docked mode needs different focus/background behavior.
3. **Unify editing:** share editors and a typed mutation adapter. Use existing task/customization/review endpoints initially; inspect their payload allowlists and validation. Separate local draft, server task state, and pending changes. Avoid whole-task stale payloads.
4. **Move discussion:** render existing comments and history in the right pane before adding new collaboration features. Keep the composer stable through unrelated task updates.
5. **Refactor sections:** make properties, checklists, subtasks, dependencies, and review controls compact and contextual while preserving business rules.
6. **Add backed capabilities:** implement attachment, thread/reaction, assigned-comment, follower, favorite, and sharing storage/services in separate increments. Do not ship inactive decorative controls.
7. **Verify populated states:** test long descriptions, many fields, nested content, large discussions, archived tasks, role restrictions, concurrent edits, and mobile layouts.

Any application code changes must first follow the installed Next.js documentation requirement in `AGENTS.md`. This audit changes documentation only.

## Acceptance criteria for the popup redesign

- Opening a task immediately exposes title, status, assignees, dates, and discussion at desktop width.
- Rename, assign, prioritize, reschedule, and edit description without replacing the popup with a separate form.
- Content and discussion scroll independently without losing the header or composer.
- A save in one section does not disable the whole popup or erase another section's draft.
- Checklist, milestone, dependency, process, and subtask completion rules continue to work.
- Direct completion and explicit CEO review submission remain separate actions with existing authorization.
- Child task navigation returns to the parent without losing context or unsaved changes.
- Popup layouts work at 390px width without horizontal page overflow; controls remain usable by keyboard and touch.
- Copy link resolves the intended task after reload and still enforces access.
- Existing popup actions remain available to their authorized roles, including archived/read-only states.

The first implementation should prioritize items 1–9, 11–14, 16, 18, and 19 using existing data. Rich collaboration and uploads follow after the core popup interaction is sound.
