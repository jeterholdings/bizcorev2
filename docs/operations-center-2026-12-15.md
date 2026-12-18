# Operations center refinement

Implemented December 15, 2026, following navigation and Executive.

## Behavior

Work & delivery combines assignments, projects, and delivery records. Projects preserve legacy Executive initiatives and their IDs, while new projects belong to Operations. Milestones support deadlines and prerequisites; linked assignments remain the original shared tasks. Adding an assignment from a project creates and links it atomically with version checks. Project closure requires completed milestones and closed linked work. Planning and existing service workflows remain supporting tools; service cases open their original records. Customer deliveries validate existing business clients.

Processes provide reusable instructions, steps, responsible roles, supporting documentation, revisions, and optional mandatory evidence. Managers author definitions; authorized Operations staff can read published processes and start permitted assignments. Each run saves its starting revision, instructions, roles, document link, and ordered steps. Source edits or archival do not rewrite existing runs. Repeated submission of the same run key returns the same authorized assignment. Assignees can execute a run through My work without receiving Operations access.

Steps complete in order, require configured evidence, and can be undone in reverse order. Incomplete checklists block review and acceptance. Checklists lock during review or closure. Completed checklist evidence supports the existing task review workflow; it does not automatically accept delivery.

Issues & risks distinguishes existing problems from potential problems, with owners, response plans, review dates, closure notes, and affected assignments/projects. Escalations use the existing executive request and decision workflow. A decision does not close or resolve its source issue. Pending requests and decision history open the original approval.

## Data and access

Two additive migrations add process source/revision/run keys, saved process context, and task checklist steps. Apply all pending migrations using `npm run db:migrate`, then restart the app. Existing local data was not migrated during verification.

Server mutations validate business scope, active owners, role permissions, source visibility, source revisions, and optimistic versions. Published process read access does not grant edit access. Legacy project access is a narrow exception; it does not expose other Executive records. Existing review locks, audit history, task acceptance, service workflows, and industry extensions remain in use.

Purchasing, suppliers, inventory, fulfillment, training, and software development are outside this phase. Dependencies apply to project milestones; this phase does not introduce a generic task dependency engine.

## Verification

- 80 database-backed checks passed across workflow, revision, business isolation, interface, operational interface, Executive, and new Operations suites.
- 23 mocked interface/navigation checks passed, including the Operations and Executive interfaces.
- TypeScript checks and production build passed.
- The disposable migrated database matched the Prisma schema without drift. It was removed after verification; the existing local database was untouched.
- Desktop (1440px) and mobile (390px) Chrome checks passed for project milestones, process launch and evidence, issues, escalation, modal positioning, Escape, and horizontal overflow. Screenshots and metadata are under `test-results/operations-center/`. Presentation checks use fixtures; server tests validate persistence and authorization independently.

`npm run test:operations-center` runs server and interface checks. `npm run verify:operations-center` runs presentation checks with the app at port 3103. The server tests require a migrated test database and remove their own business fixtures.
