# Agreed BizCore navigation and center structure

Decision record from the guided product review, December 15, 2026. This supersedes recommendations in center-scope-audit-2026-12-15.md where they differ. This records agreed product direction; it does not claim implementation is complete.

## Navigation and Home

- Navigation is role- and permission-based, not a universal directory of centers.
- Employees see permitted departmental functions directly in the sidebar. Do not repeat those destinations as page tabs.
- Employees with multiple centers see functions grouped under collapsible center headings.
- Executives see Home and one destination per relevant center. Center destinations provide brief summaries and management actions, with access to supporting records when needed. Routine departmental tools stay out of executive primary navigation.
- Use one Home per role/center context; merge overlapping Overview and Dashboard experiences.
- Employee Home includes clock-in/out, attendance status, personal priorities, deadlines, and a brief permitted department summary.
- Executive Home starts with urgent decisions and exceptions, followed by business-health summaries.
- Home content follows assigned responsibilities, allowed actions, and record scope, including permitted team oversight for managers.
- Shared sidebar tools: My work, Calendar, Inbox. Shared Customers appears for relevant roles.
- Account settings belong under the profile menu; business administration is available only to authorized users.
- Tabs within functions may represent related views, not repeated primary function navigation.

## Executive

- Home: urgent matters, business health, brief center summaries.
- Goals & priorities: measurable outcomes, deadlines, accountable owners, linked cross-center work.
- Decisions: unified approvals, escalations, and other matters requiring executive decisions. Urgent items also appear on Home; Inbox links to the same records.
- One summary destination per relevant center, with drill-down to permitted records.
- Operations owns project planning and delivery. Executives set outcomes and review milestones, budgets, progress, and exceptions through linked records.
- Finance owns financial records. Executives receive oversight and decision actions, not a duplicate Money & Investments workspace. Investment tracking is optional.
- Accountability is embedded in goals and work; no separate Leadership & Accountability module.

## Operations

- Work & delivery: shared tasks, projects, delivery workflows; list/board/timeline views of the same records as appropriate.
- Processes: reusable steps, responsible roles, instructions, documents, and links to execution; lightweight checklists through formal procedures as needed.
- Issues & risks: distinguish actual issues from potential risks; track owners, severity, responses, status, affected work, and linked executive escalations.
- Defer suppliers, purchasing, inventory, and fulfillment capabilities from the initial refinement.

## Marketing

- Audience & offer: customers, needs, offer, positioning; brand guidance/assets where relevant.
- Growth activities: one function for campaigns, content, email, advertising, events, partnerships, and other relevant channels. Templates, deliverables, materials, schedules, and channel tools nest within it rather than occupying separate sidebar destinations.
- Results: outcomes, comparisons, trends; flexible measures appropriate to the activity and supported attribution. Individual activities retain results; Home shows summaries.

## Finance

- Income & expenses: linked records, clear distinction between amounts earned/incurred and money received/paid.
- Receivables & payables: Money owed to us / Money we owe; due dates, status, counterparties, supporting records; optional invoices/bills; cash transactions do not require outstanding balances.
- Cash & budgets: actual cash, expected movements, spending plans, budget comparisons; forecasts clearly identified. Reconciliation is a view inside this function.
- Reports: deeper financial analysis, periods, and links to supporting records. Names and outputs must reflect capabilities actually supported.
- Avoid duplicate entries when recording payments or presenting the same information across centers.

## HR / People

- People: one directory for employees, contractors, and other working relationships; a record does not require a BizCore login. Profiles support relevant documents and onboarding/offboarding with permission-controlled access administration.
- Hiring: optional function for roles, candidates, interviews, offers, and handoff into People/onboarding.
- Availability: schedules, leave, absences, attendance as separate views; enable tracking methods relevant to the business. Employees clock in from Home and view personal attendance in My work.
- Compensation: HR maintains pay arrangements, effective dates, and authorized changes; Finance owns amounts due, payments, and reconciliation. Support relevant salary/hourly/contractor arrangements without implying unsupported payroll calculation or payment execution.
- Documents live in their relevant functions; shared people policies sit within People. Sensitive files are restricted.
- Development, formal performance reviews, and training programs are deferred. Operational process guidance remains in Processes.

## Technology

- Purpose: manage technology used by the business, not assume software production.
- Tools & systems: directory of tools/services/relevant equipment, purpose, owner, provider, renewals, supporting information; financial costs linked to Finance.
- Access & security: external-system access requests, reviews, removals, and security concerns; linked to People and Tools & systems. Distinguish requested from confirmed external changes. BizCore permissions remain in authorized administration. Credentials use an appropriate credential manager.
- Support & maintenance: problems, interruptions, upkeep, affected systems, ownership, priority, resolution history. Assignments use shared work records; significant incidents link to Issues & risks.
- Software-development functionality is deferred from the initial scope. Preserve existing records.

## Shared Customers

- One Customers destination with Prospects and Customers views.
- Conversion preserves the same contact and history.
- Communications, follow-ups, delivery, and financial activity link to the same records.
- Different roles have appropriate access/actions; do not duplicate departmental directories.
- Named-contact tracking and formal pipelines are conditional; anonymous buyers remain possible.

## Shared tools

- My work collects assigned responsibilities across all authorized functions, including operational tasks, hiring actions, customer follow-ups, and technical work. Filter by center, deadline, priority, status; link to original records and update those same records when completing work. Include personal timers and attendance history as applicable.
- Calendar combines permitted deadlines, meetings, leave, and scheduled activities through layers and filters. Contextual center calendars may show the same records. Changes update original records with permission checks.
- Inbox has Messages and Notifications views. Requests and updates link to original records; customer communications retain customer history; no duplicate approval records.

## Optional capabilities and permissions

- Initial capability configuration is derived from the business profile, including industry, team size, and operating model. Owner can adjust it afterward.
- Later profile changes generate explained recommendations for the owner to review and apply; do not automatically reconfigure the active workspace.
- Role defaults combine with action permissions (view/create/edit/approve/administer) and record scope (own/assigned/team/business). Sidebar visibility and summaries respect actual access.
- When disabled, capabilities leave daily navigation and stop new activity; retain authorized historical access through an archive and allow re-enabling.
- Flag outstanding work before disabling, allowing the owner to resolve it or cancel the change. Detailed handling of unresolved records must be settled during implementation without silently losing obligations.

## Industry extensions

- Tax features are retained as an optional industry extension, not deferred. This reflects the user's correction of the earlier deferral answer.
- Tax delivery belongs under Operations, tax-related finance under Finance, and connection administration under authorized settings. Only relevant businesses/roles see it; executives receive appropriate summaries and exceptions.
- Preserve existing data, workflows, integrations, and authorization while restructuring their presentation.

## Delivery approach

The user chose implementation in phases: navigation first, followed by center refinement individually. The subsequent choice of detailed screen specifications was explicitly corrected back to this approach. No further screen-design questionnaire is required before implementation.

## Implementation status

The first navigation pass implements role-based employee sidebars, collapsible multi-center function groups, executive center summaries with drill-down, one Home entry instead of Overview/Dashboard links, employee Home attendance controls, and shared Customers/My work/Calendar/Inbox entry points. Secondary existing screens are reachable through local function tools or executive drill-down rather than repeated global tabs and selectors.

The navigation phase reused existing authorization and supporting screens. Subsequent phases below implement the center functions, financial cash and balance registers, People profiles, technology access/support, and owner-managed workspace configuration. Existing records and industry extensions remain preserved. Deferred development, training, purchasing, suppliers, inventory, fulfillment, and software-production functions remain outside the agreed initial scope.

## Navigation phase verification

- 17 navigation/model and mocked interface checks passed.
- Existing database-backed interface and operational interface suites passed against a disposable local database with the repository's existing migrations.
- Desktop (1440px) and mobile (390px) browser checks passed, covering role visibility, center drill-down, cross-center personal work, calendar filters, multi-center groups, menu closing/Escape, and horizontal overflow. Screenshots are under `test-results/role-navigation/`.
- The existing local database was missing prior schema migrations; no migrations were applied to it. The disposable database was removed after testing.

## Executive phase — implemented

The Executive center now has dedicated Goals & priorities and Decisions workspaces. Strategy, portfolio targets, and accountability records share one goal list while preserving their IDs, original modules, and approval history. Goals define a target, measure, owner, deadline, priority, reported progress, and links to existing assignments/initiatives. Assigned owners outside Executive can see their own goals and report progress through My work; they cannot alter definitions or view other executive goals.

Decisions combines approval requests, escalations, and recorded executive outcomes. Source briefs are not shown as duplicate queue entries. Requests can link to an authorized record or assignment. Only record approvals lock and update the source's approval status; decisions and escalations leave the source's delivery status intact. New notifications link to the same approval or goal record. Home surfaces pending decisions, delivery exceptions, and overdue goals.

This phase adds two additive migrations for decision metadata, source assignments, and notification links. Apply pending migrations to the intended database before running the updated app; no migration was applied to the existing local database during verification. Older notifications retain their existing history without guessing source links. Reviewed legacy goals retain their original review locks.

Operations and the remaining centers are implemented below. See [executive-center-2026-12-15.md](executive-center-2026-12-15.md) for implementation and verification details.

## Operations phase — implemented

Operations now contains Work & delivery, Processes, and Issues & risks. Work & delivery groups assignments, projects with milestone prerequisites, and delivery records. Processes launch shared assignments with saved revision instructions and ordered evidence checklists. Issues and risks link to affected work and existing executive decisions. Existing projects, delivery workflows, and tax extensions retain their records and authorization.

Two additive Operations migrations store process runs, steps, and saved supporting context. Apply pending migrations before starting the updated app. See [Operations implementation and verification](operations-center-2026-12-15.md). Marketing and the remaining center phases are described below.

## Remaining centers and shared controls — implemented December 16

- Marketing: Audience & offer; Growth activities with supporting channel tools and source-linked materials; Results with flexible measures and comparisons across matching periods, units, and activities.
- Finance: earned/incurred records; receivables/payables with linked payments; recorded cash and spending plans; reconciliation references and period reports. Existing invoices and commission balances remain in their original payment workflow.
- People / HR: working profiles without login requirements, existing accounts in the same People view, onboarding/offboarding records linked to shared work, optional roles/candidates/interviews/offers, idempotent hiring handoff, availability views, and effective-dated pay arrangements.
- Technology: tools/systems, external access/security records with confirmation evidence, support/maintenance with affected systems and shared work, and links to authorized operational issues.
- Owner settings: profile-derived initial optional capabilities, reviewable profile recommendations, optional hiring/email/creator/investment/attendance tracking, outstanding-work checks, capability history, per-center action restrictions, and own/assigned/team/business scope within existing role access. Reporting teams are business-specific.
- Shared Customers, My work, Calendar, Inbox, Home clock-in, source navigation, and tax extensions retain their existing records and workflows.

See [remaining centers implementation](remaining-centers-2026-12-16.md) for behavior, verification, data changes, and operational boundaries.
