# Workspace UX and customization — 21 December 2026

BizCore now has a common page hero and an expanded task/dashboard customization system. This change retains the existing green palette, business boundaries, task review workflow, and role permissions.

## Page hierarchy

Workspace pages and the team portal use a designed hero with a short welcome, page title, one primary action, one secondary action, and quick links where available. Module actions register with the hero so that opening projects, processes, goals, decisions, CRM, Finance, Marketing, HR, email campaigns, and calendar planning exposes the relevant action at the top. When nested task views close, the parent page's actions return.

The hero artwork is an original SVG illustration. Its decorative chart does not represent business data; the completion chip and work counters use actual task data. Secondary headings and duplicate introductory blocks are reduced. The task list appears before expandable attendance/time and other responsibilities. On mobile the artwork is hidden, actions wrap, and large task tables scroll inside their panel.

## Task customization delivered

- Private saved views per user, business, center, and personal/team scope.
- List, Board, Calendar, Timeline, Workload, and Activity layouts.
- View names, icons, pinned views, duplication, reset, deletion, manual save, and remembered autosave preference.
- Visible columns, renamed column labels, header reordering, widths, keyboard resizing, and row ordering saved within the view.
- Compact, comfortable, and spacious density; descriptions, colored board columns, empty groups, completed work, subtasks, and Me mode.
- Grouping, sorting, collapsed groups, search, and AND/OR conditions on ordinary and custom fields.
- Board drag moves; calendar drag rescheduling; month-aware timeline bars; workload/capacity and task activity views.
- Quick creation and personal task templates carrying description, priority, type, tags, estimates, checklist, and custom values.
- Atomic bulk status, assignment, priority, due date, tags, and archive operations, with individual versions checked.
- Configurable shared task types and 16 custom field types: text, long text, number, currency, date, checkbox, dropdown, labels, people, email, phone, URL, progress, rating, and arithmetic formula.
- Field labels, descriptions, dropdown choices, required-on-review flags, ordering, and removal after existing values are cleared.
- Formula fields use arithmetic parsing and numeric field references, e.g. `{{effort}} * 2`. They do not execute JavaScript. Unsupported or undefined calculations display no value.
- Existing status rename/workflow-stage configuration now also supports colors.
- Dependencies with same-business/access checks, self-reference and cycle rejection, and unfinished-work review gates. Dependency changes serialize per business to prevent concurrent cycle creation.
- Custom properties, schedule, dependencies, and tags are editable in the task details drawer. Inline fields wait for an explicit save, allowing multi-digit numbers and complete text entry.

Task planning changes still require the relevant manager permissions. Completing work still requires completed supporting work. Any assigned task can complete directly. Submitting to the CEO is a separate explicit choice, after which the CEO can complete the task. Delivery links are optional. Customization does not grant access to another center or business.

## Dashboard customization delivered

- Multiple named dashboards per center, starter templates, duplication, switching, and deletion of additional dashboards.
- Card library with task, content, approval, time, goal, activity, text, bookmark, and authorized commission sources.
- List, table, bar, pie, donut, line, calculation, and completion/battery cards.
- Drag ordering; full, two-thirds, half, third, and quarter widths; small, medium, and large heights; pointer and keyboard resizing.
- Card titles, palettes, legend/value switches, table columns, group/measure selection, numeric custom measures, and sum/average/min/max calculations.
- Per-card and dashboard filters/date ranges, including AND/OR rules. Dashboard and card conditions intersect.
- Subtask/closed-work inclusion, compact spacing, mint/slate/cream appearance, and separate data/display/filter controls.
- Manual server refresh and optional live updates. Paused reports retain values while current access continues to be checked.
- Chart drilldown to underlying records, expanded full-screen cards, card JSON data export, and browser print/save PDF.
- Existing personal sidebar labels/order/visibility and quick-link buttons remain available.

Layouts are private preferences. Finance cards and saved dashboard collections recheck access on read. Report data never bypasses the authorized workspace snapshot.

## ClickUp comparison and boundaries

This is a substantial expansion, not a claim that every ClickUp feature has been reproduced. The following remain outside this implementation:

- Shared/public dashboard or view links, protected layouts, organization-wide default views, and view-level sharing permissions.
- Automation recipes, conditional field visibility, field-level permissions, custom relationship/rollup fields, and attachment/location/signature fields.
- Custom card plugins, custom chart code, scheduled dashboard delivery, cross-business aggregation, and unlimited historical analytics.
- Critical-path/dependency Gantt scheduling, nested filter groups, multi-level grouping/sorting, custom formulas beyond arithmetic, and calendar integrations.
- ClickUp's entire template marketplace, hierarchy, custom task-type icons, and exact visual reproduction.

The current configurable limits are 30 saved task views per scope, 60 shared fields, 30 task types, 30 personal templates, 30 filter rules, 24 cards per dashboard, and 10 additional dashboards per center. These are explicit validation limits rather than implied unlimited parity.

## Design references

The visual direction uses restrained color, clear action hierarchy, compact view controls, and focused detail panels, adapted to BizCore rather than copying branded artwork:

- [Behance: TaskFlow SaaS dashboard](https://www.behance.net/gallery/245181955/Task-Management-Dashboard-SaaS-Web-App)
- [Behance: TaskFlux dashboard](https://www.behance.net/gallery/242966353/TaskFlux-Task-Management-Dashboard-Design-UIUX)
- [Dribbble: Shakuro task management dashboard](https://dribbble.com/shots/25826704-Task-UI-Management-Dashboard-for-Sprints-and-Team-Workflow)
- [ClickUp customizable features](https://help.clickup.com/hc/en-us/articles/9559764679831-Customizable-ClickUp-features)
- [ClickUp Board customization](https://help.clickup.com/hc/en-us/articles/35342044832279-Customize-Board-view)
- [ClickUp Dashboards](https://help.clickup.com/hc/en-us/articles/6312197753239-Intro-to-Dashboards)
- [ClickUp custom fields](https://help.clickup.com/hc/en-us/articles/6303576489239-Set-Custom-Fields-on-tasks)

## Migration and verification

Apply `20261221120000_task_customization` before deploying this application version (`npx prisma migrate deploy`). It adds business task configuration/version and task custom values, tags, type, start date, and dependency IDs. Existing tasks retain defaults. The migration has been applied only to the local development database during verification.

Focused checks cover field validation, bounded formula calculations, required fields, dependency cycles, stale versions, atomic bulk changes, cross-business rejection, saved dashboard collections, view settings, deliberate inline editing, keyboard column resizing, and existing role/navigation and task collaboration flows.

Commands:

```sh
npm run typecheck
npm run test:customization
node --import tsx --test tests/task-collaboration.test.ts tests/task-collaboration-interface.test.tsx tests/personal-workspace.test.ts tests/personal-workspace-interface.test.tsx tests/role-navigation-ui.test.tsx tests/executive-interface.test.tsx tests/operations-center-interface.test.tsx
npm run build
```

Desktop/mobile Chrome verification uses temporary users/businesses, checks dashboard and task-view persistence through reload, and checks horizontal overflow at 390px. Local screenshots are `.local/ux-home-desktop.png`, `.local/ux-tasks-desktop.png`, `.local/ux-customize-desktop.png`, and `.local/ux-tasks-mobile.png`.

Verification result: 36 focused regression checks passed, production build passed, TypeScript passed, and the desktop/mobile Chrome persistence and overflow checks passed.
