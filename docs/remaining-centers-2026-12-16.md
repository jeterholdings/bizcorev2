# Remaining center implementation

Implemented December 16, 2026, following the navigation, Executive, and Operations phases.

## Marketing

Audience & offer records needs, offers, positioning, research, and existing brand guidance. Growth activities combine campaigns, events, partnerships, referrals, community work, and other activity types under accountable owners and deadlines. Existing content, email, advertising, creator, creative-library, scheduling, review, and publication tools stay subordinate to this function. Materials and result records link to their original activity.

Results records a measure, unit, target, observed value, month, source, and attribution method. Comparable earlier observations use the same activity, metric, and unit; the UI shows the difference and source context. These are reported results, not inferred causal attribution or live analytics feeds. Legacy lead/revenue observations remain visible.

## Finance

Income & expenses uses earned/incurred records. Cash movements record receipts, payments, or explicitly referenced opening balances independently; they do not create another revenue or expense. Balances due distinguish receivables and payables with counterparties, references, due dates, optional source records/documents, and linked payments. Direction must agree with the source and balance. Recorded payments reduce outstanding balances.

Cash references are unique within the business, including archived movements. Transaction locks prevent duplicate concurrent payments, overpayment of a linked balance, and configuration/create races. Cash totals count posted movements; drafts and archived entries are excluded. Spending plans compare against incurred expenses for the same month; duplicate posted all-expense plans for a month are rejected. Reconciliation stores statement references and dates together. Expected balances are labeled forecasts and remain distinct from recorded cash.

Existing invoices and commission payables appear alongside manual balance records and open their original workflow. Invoice totals remain separately identified; the app does not automatically merge independently entered manual obligations with invoices. Users must retain their original source references and avoid recording the same obligation twice. Reports provide register-based operational analysis and supporting records, rather than statutory financial statements or automatic bank feeds. Payments and payroll transfers are recorded, not executed.

## People / HR

People combines working profiles with existing accounts that do not yet have a linked profile. Employees, contractors, temporary workers, and other relationships need no login. Optional account linkage is unique per business; it does not create or grant access to an account. Existing account administration remains a supporting authorized tool.

Transition records link people, onboarding/offboarding requirements, shared assignments, documents, access-administration status, and confirmation evidence. Completion requires evidence and no outstanding requested access change. Sensitive records remain under HR record access; document links rely on the destination's own access controls. A link does not upload or secure an external document.

Hiring supports open roles, candidate stages, interviews, notes, offer terms, and an explicit hiring handoff. The handoff atomically completes the candidate record and creates one linked People profile; retries reuse that profile. Account access remains separate. Availability separates schedules, leave requests, absences, and actual clocked attendance. Existing review workflows decide leave requests.

Compensation maintains salary, hourly, contract, and other arrangements, effective/end dates, change reasons, and a Finance handoff reference. Finance continues to own obligations, payments, and reconciliation. Legacy payroll arithmetic records remain reachable as supporting history; no statutory payroll calculation or transfer system is implied.

## Technology

Tools & systems record purpose, owner, provider, equipment/service type, renewals, documentation, and authorized Finance links. Access & security distinguishes requests, reviews, removals, and concerns from confirmed external changes; confirmation requires evidence. Passwords belong in a credential manager. BizCore permissions remain in authorized administration.

Support & maintenance records problems, interruptions, upkeep, affected systems, priority, shared work, resolution, and authorized issue links. Closure requires a resolution. Existing incident records retain their identity. Technology receives only working-profile IDs and names for access requests, including workers without logins; it does not receive their HR documents or compensation records. A system link or confirmation record does not execute a provider-side access change.

## Workspace configuration and permissions

A new additive migration stores business workspace configuration and its optimistic version. New-business capability defaults use team size and operating model alongside existing industry presentation. Existing businesses retain their enabled capabilities until their owner saves choices. Settings explains recommendations; changing the profile does not silently apply those recommended optional-capability changes.

Owners can configure hiring, investment tracking, email marketing, creator partnerships, and clocked attendance. Disabling removes daily navigation and stops new actions. Outstanding work blocks disabling with named records; active clock entries and queued/sending email deliveries also block it. Authorized historical records remain available through the capability archive, and capabilities can be re-enabled. Industry tax connections retain their separate existing authorization and lifecycle.

Per-center view/create/edit/approve/administer restrictions narrow existing roles; they never grant a role or center. Own, assigned, reporting-team, and business scopes apply within existing record/task access. Reporting teams are configured per business. Invoice workflows without an individual ownership field require business scope. Published operational process definitions and explicitly assigned reviews retain their narrow source-access behavior. Source IDs, business membership, review locks, and optimistic versions remain validated independently.

Existing integration capabilities also respect the relevant action restrictions. Evidence uploads respect Operations edit permission and source-case scope. Customer scope and financial source access are checked independently of sidebar presentation. The owner cannot lock themselves out through these member restrictions.

## Shared tools

My work opens the exact customer follow-up or assigned decision. Calendar includes customer follow-ups and multi-day availability as layers; actions open the same contact or record. The customer queue keeps horizontal scrolling within its table on mobile. Shared sources retain the business and record permissions checked by their original workflows.

## Data, verification, and rollout

The workspace-configuration migration is additive. New center entities use the existing versioned record storage; original records are preserved. Apply all pending migrations with `npm run db:migrate`, regenerate the Prisma client through the build, and restart the app before using the update. No migration was applied to the existing local or production database during verification.

- Complete sequential repository test suite: 160 checks passed against a disposable migrated database.
- Additional focused server checks cover hiring idempotency, no-login People records, pay-date validation, external confirmation, support closure, activity results, cash/balance separation, duplicate payments, overpayments, capability blocking/history, stale configuration, role isolation, action restrictions, and assigned scope.
- Five-role desktop/mobile Chrome checks cover every remaining function, People creation, owner settings, and horizontal overflow. Screenshots and metadata: `test-results/refined-centers/`.
- TypeScript, production build, schema drift check, and whitespace validation passed.

Run `npm run test:centers` against a migrated test database. Run `npm run verify:centers` with the app on port 3103 for fixture-based presentation checks. The server tests independently validate persistence and authorization. Deferred capabilities from the agreed initial scope remain deferred.
