# BizCore implementation pathway following the December 11 meeting

Prepared December 13, 2026. Scope: changes in BizCore only. This is an implementation specification, not a claim that the features or live integrations have been delivered.

## Evidence and scope

- Requirements: [Life OS product brainstorm, December 11](https://circleback.ai/meetings/GV0vIpAF0whp70Ehm6a3t), including the closing assignment to Tammy and Ella.
- BizCore inspected at local `main`, commit `42ba41f`, with a clean working tree before this document.
- TaxCore inspected directly from `../AmericasTaxDoctor` **local `main`**, commit `3471f331ef621ee265a5102fcd202fcf8ecdb3c9`, using `git show main:<path>`. No checkout, branch change, remote fetch, source modification, or production access was performed. This establishes the local branch contents, not whether the deployed app or remote main is identical.
- Inspection covered schemas, API handlers, authorization, CRM/service mutations, integration adapters, finance contracts, UI entry points, and existing test suites. This was a static review; the apps and test suites were not run.
- The meeting is partly brainstorming. Concrete near-term work is the tax CRM/client-management integration and email/notification visibility. Plan packaging, marketplace, automation breadth, and CEO/practitioner permissions remain product decisions.
- Existing exclusions in `docs/revision-review-2026-12-09.md` remain relevant: build a tax adapter and reusable foundations here; do not introduce a Business Doctor implementation, Life OS application, subscription billing, or another product as part of this work.

## Recommended architecture

Make BizCore the owner-facing operations interface, using its existing business isolation, centers, contacts, tasks, finance, and approvals. Initially retain TaxCore as the authoritative tax workflow engine behind a server-side adapter. This allows BizCore to present the complete management experience while preserving existing tax compliance and financial rules.

This is a UI and orchestration consolidation first. Moving all tax domain storage and logic into BizCore would be a separate migration project. It is unnecessary for the first management release and would require coordinated changes outside this scope.

Data ownership during this pathway:

| Data | Authority | BizCore responsibility |
| --- | --- | --- |
| Businesses, internal access, tasks, lead pipeline, dashboards | BizCore | Store and enforce locally |
| Client-submitted Life information and Smart Tax Profile | Existing client/tax application | Receive authorized submission references and permitted fields; do not recreate intake |
| Tax intake identity, return-year state, fee rules, compliance, signatures, filing acknowledgment | TaxCore initially | Display a scoped projection; issue authorized commands only through supported APIs |
| Finance reconciliation and externally completed payment records | BizCore operational register, coordinated with TaxCore | Store evidence, map external financial IDs, send precise confirmations, show acknowledgment state |
| Contractor/team hierarchy and signed onboarding agreements | Existing TaxCore records initially | Map external identities, display/manage through supported contracts; do not recreate agreements |
| Marketing delivery created by BizCore | BizCore | Retain existing delivery history and suppressions |
| Tax transactional email and notifications | Existing TaxCore sender initially | Import metadata and expose controls only when supported by an explicit contract |

Do not connect Prisma directly to the other application's database, share browser cookies, impersonate a CEO session, or copy server actions into browser code. Every remote operation uses the configured connection and explicit tenant/business mapping.

## Current capability versus required change

| Area | Verified current implementation | Required extension |
| --- | --- | --- |
| Business setup | `Business.industry`, selected business, `BusinessMembership`, server scoping | Normalize industry keys and select a versioned CRM/workflow adapter; preserve existing business names and industry text |
| CRM | `Contact` with Lead/Client/Closed, follow-up owner/date, consent, communication history; shared Leads & Clients screen | Separate lead pipeline and active client screens; conversion transaction, follow-up queue, per-client service detail |
| Service delivery | `WorkflowTemplate`, `ServiceCase`, frozen ordered steps, evidence, optimistic versions | Tax return projection and tax workspace; generic step completion cannot substitute for a tax transition |
| ATD connection | Encrypted scoped grant, owner-only cached overview, refresh/ETag/revocation handling | Separate paginated operational resources and command adapter; explicit delegated staff authorization |
| Finance | Itemized `Invoice`, reconciliation, commission confirmation, durable `IntegrationOutbox` | Consume ATD finance feed, map return/payout/referral IDs, distinguish deposits from reconciliation, transform callbacks |
| Team | Internal users and business-specific memberships | External portal identity mapping, hierarchy, onboarding status and requested invitations |
| Email | Campaign approval/queue, recipient delivery history, suppressions; in-app `Notification` | Unified company activity view including remote transactional delivery metadata and supported controls |
| Reporting | Task boards/calendar/time tracking, audit, weekly reports, planning horizon | Focused Monday overview, tax operating metrics, per-user dashboard layouts |

Primary modification points are `prisma/schema.prisma`, `lib/config.ts`, `lib/business-context.ts`, `lib/revisions.ts`, `lib/service.ts`, `lib/atd-connection.ts`, `lib/atd-types.ts`, `lib/integration.ts`, `lib/marketing-email.ts`, `lib/planning.ts`, `app/revision-workspace.tsx`, `app/atd-console.tsx`, `app/workspace.tsx`, and `app/api/[...path]/route.ts`.

Introduce focused tax/CRM/integration modules rather than expanding the large generic mutation and workspace files indefinitely. Keep those files as routing/composition entry points. Before writing application code, read the relevant installed Next.js guides under `node_modules/next/dist/docs/`, especially route handlers, authentication, and data mutation conventions.

## What TaxCore main actually makes available

`src/server/integrations/bizcore.ts` and `src/app/api/integrations/bizcore/route.ts` implement a scoped bridge:

- GET returns operational counts and bounded client/return summaries, email templates, and received service progress. Client summaries are capped at 1,000; this is not a complete migration feed.
- Non-finance POST accepts a service-progress shape (`orderId` UUID, positive `version`, `returnId`, title, limited status values, and UUID milestone IDs). It records progress in an audit event; it does not run the return workflow.
- `?resource=finance` requires a grant with `finance: true`. GET pages accepted returns with confirmed fees, returning up to 100 and `nextCursor`. POST accepts `refund.deposit`, `refund.reconciliation`, `commission.paid`, and `referral.paid` with their particular payloads.
- The bridge does **not** expose the full return workspace, tax doctor assignment, tax fee editing, document access/upload, Smart Compliance execution, signature creation, team invitation management, or transmission commands.
- BizCore's `validateAtdSnapshot` intentionally strips much of the source response and only retains its current overview shape. Extending the response on the source alone will not extend BizCore functionality.

Important existing tax rules are in `src/features/tax-doctor/return-workflow-service.ts`, `return-workflow-domain.ts`, and `src/features/qa-review/smart-compliance-service.ts`:

- Return edits use `expectedRevision`; stale work must not overwrite current inputs.
- Smart Compliance can block signatures and transmission; a replacement document requires evaluation against the current inputs. Manual compliance approval is retired for the active Smart Compliance workflow.
- Relevant up-front preparation fees must be paid before the protected workflow steps.
- Transmission requires a separate permission and must retain the signed fee-schedule checks.
- Return state, refund status, and commission status are distinct. Do not reduce these to one generic workflow status.
- A transition named `TRANSMITTED` is not proof of a direct IRS submission capability. Specify whether the BizCore action invokes an actual external transmission integration or records a confirmed transmission; label the result accurately.

Preserve canonical return statuses: `NEW_INTAKE`, `IN_PREP`, `REVIEW`, `TRANSMITTED`, `IRS_ACCEPTED`, `IRS_REJECTED`, `NOT_PROCEEDING`, `NOT_FILED_BY_ATD`. Preserve substatus, waiting reason, federal/state refund status, and commission status independently. Use display labels without changing their meaning.

## Delivery sequence

### 1. Lock the contract and access model

1. Walk through Ella's actual return workflow and inventory each field/action needed by Breona and Jay: client profile, year selection, assignment, financials, document review, compliance, signatures, transmission, funding, and history.
2. Create a capability matrix for existing bridge operations versus required new operations. Record protocol version, identifiers, pagination, grant scopes, revision rules, error codes, and source ownership for each.
3. Define capabilities such as `tax.read`, `tax.assign`, `tax.fees.write`, `tax.compliance.request`, `tax.transmit`, `tax.documents.read`, and `tax.finance.confirm`. Map them to business memberships rather than granting all Operations staff all CEO powers.
4. Keep grant setup/revocation owner-only. Delegate individual operations through server-enforced capabilities; record the local actor and require a remote actor mapping where audit attribution needs it. A company token must not silently turn every local action into a CEO action.
5. Add per-business flags for tax CRM preview, remote commands, and finance sync. Missing remote capabilities show a clear unavailable state. Unsupported operations must never appear successful.

Deliverable: versioned contract fixtures and authorization matrix. This phase is implementable in BizCore; new source endpoints are external dependencies, not work to perform in the ATD repository under this plan.

### 2. Add the industry and identity foundation

Proposed additive Prisma changes; exact names can be finalized during implementation:

| Model/change | Essential fields and constraints |
| --- | --- |
| `Business.industryKey`, `industryConfigVersion` | Stable `tax` / `general` keys; retain existing `industry` text; explicit reviewed backfill |
| `ExternalEntityLink` | business, connection, source tenant, entity kind, external ID, local entity ID; unique scoped external identity and indexed local lookup |
| `TaxReturnProjection` | business/contact, external intake/return IDs, tax year, canonical statuses, source revision when supplied, source timestamps, assigned external membership/team IDs, sync freshness; unique connection + external return |
| `IntegrationInbox` | connection + external event ID unique, payload hash, schema version, received/processed state, retry/error metadata |
| `IntegrationSyncState` | connection/resource cursor, run status, last completed run, lease and error; independent of summary-cache timestamps |
| `IntegrationCommand` | business, actor, capability, external target, expected source revision, idempotency key, state, result reference and redacted error |
| Outbox extension | destination/connection, attempts, next attempt, lease, schema version and correlation ID; preserve existing undelivered events |

Do not match taxpayers by email alone. Current `Contact` requires a unique email per business; related people can share an address. Initially put ambiguous matches in a reconciliation queue and keep separate external identities. If confirmed cases require shared-email contacts, migrate identity and marketing-recipient deduplication together before importing them. Never merge household members silently.

Preserve source tax-year values and historical/document-only tracking modes. A client may have several returns and historical records that are not actionable. Do not derive source revisions from local timestamps.

Deliverable: safe schema migrations, deterministic identity matching, and business-isolation tests. No production client import in this phase.

### 3. Separate leads from client service

1. Split the current Leads & Clients entry into Leads and Clients, sharing the underlying contact identity and communication timeline.
2. Add a `Lead` pipeline record linked to the contact and business, with stage, owner, source, next follow-up, outcome/loss reason, version, conversion timestamp, and optional resulting service case. This supports later repeat opportunities without resetting the contact's history.
3. Preserve the current Lead/Client/Closed lifecycle during migration. Backfill pipeline records without inventing contact activity or service commitments.
4. Add a daily follow-up queue with overdue/today/upcoming, assignee, last interaction, next action, and call outcome. Use existing Task/Communication/Notification infrastructure; deduplicate recurring reminders.
5. Make conversion an explicit transactional action: retain contact and lead history, mark converted, create/link the service case, assign an authorized owner, and audit once. A submitted intake alone does not prove retention or payment.
6. Keep submitted tax intakes visible in the service intake queue even while the business decides conversion criteria. Distinguish intake received, lead converted, and paid service started.

Acceptance: lead follow-up and active service views are distinct; repeated conversion cannot duplicate cases; Marketing cannot read tax documents or sensitive return fields.

### 4. Deliver a read-only tax client workspace

1. Create an industry adapter registry (`lib/industries/`) with profile panels, service types, status labels, permitted actions, and metric definitions. Start with general and tax; do not generate arbitrary executable workflows from configuration.
2. Add paginated client/return APIs and a dedicated `app/tax-workspace.tsx` composed from smaller panels. Do not put tax profiles or documents into the global snapshot polled by the whole workspace.
3. Build Clients → Client detail → Tax years → Return workspace. Panels: overview and assignments, workflow/blockers, fees/payment state, documents/compliance, signatures, funding/commission, activity.
4. Populate only fields supported by a validated API. The current bridge can support a bounded read-only summary preview; a complete operational list and detailed panels require the new source contract.
5. Show source timestamp, last sync, stale/disconnected/revoked state, and action availability. Never interpret a missing item from a capped response as a deleted taxpayer or return.
6. Fetch tax documents through an authenticated server proxy or short-lived source download contract, checking permissions each time. Keep sensitive source documents out of generic contact notes, audit detail strings, exports, and marketing payloads.

Acceptance: multiple tax years remain separate; source statuses are faithfully displayed; cross-business reads and direct document URL access fail; the UI accurately distinguishes preview coverage from a complete client list.

### 5. Implement the finance bridge already supported by main

This is the first live operational integration slice that can use the inspected ATD bridge without inventing a new return command API.

1. Extend the server adapter to request `?resource=finance`, using the encrypted existing connection and `x-bizcore-business` set to the configured **remote grant UUID**, not the local CUID. Handle missing finance scope explicitly.
2. Page until `nextCursor` is null. Upsert by connection + external return ID. Retain itemized fees, source acceptance, commission/payout IDs, and referral compensation IDs. Verify integer-cent totals and signed allocation semantics; do not guess commission splits from fee labels.
3. The source cursor is ID pagination, not an updated-since watermark. Run complete bounded reconciliation passes from the beginning periodically so changes to previously seen returns are discovered. Resume a failed pass without treating it as complete. A stronger incremental feed is a later external dependency.
4. Separate invoice expected fees, actual bank receipts, client refund deposits, commission payout items, and referral payments. Add normalized child records where necessary; a single `Invoice.commissionReference` cannot represent multiple payout items or partial payments.
5. Adapt outbound events to ATD's exact finance POST shapes. Existing `invoice.funded` is not the same as `refund.deposit`; existing `commission.paid` contains an invoice reference, whereas ATD requires a `payoutId`. Preserve pending legacy events for review rather than blindly replaying them.
6. Add a dedicated funding-confirmation form for the source-required jurisdiction, actual date, gross/client amounts, trace, description, and accuracy confirmation. Bank reconciliation remains a separate action. Do not populate missing deposit data from invoice totals.
7. Persist confirmation requests transactionally with local records. Display pending source acknowledgment separately from confirmed remote status; retry with stable identities and use the source's duplicate handling. Never retry an ambiguous financial mutation under a newly generated reference.
8. Extend the worker with claim/lease, bounded retries, redacted errors, and a manual retry/reconciliation view. Scheduled jobs select an explicit business and connection.

Acceptance: accepted return → one invoice; reruns do not duplicate; prior source changes are detected; partial payout items are represented; a bank receipt does not automatically mark the taxpayer funded; failed callbacks remain visible and retryable. No bank transfer is initiated.

### 6. Enable assignment and return commands as contracts become available

Implement BizCore handlers and panels for each operation behind capability flags, in this order: assignment → fee draft/confirmation → authorized document upload/review → compliance request/result → signature request/status → transmission readiness/action → acknowledgments.

For each command: resolve the selected business and connection; validate local capability and target scope; fetch current revision/readiness; submit expected revision plus stable command identity; preserve real actor attribution; record confirmed result; refresh the projection. Handle conflicts, rejection, timeout/unknown result, and revocation explicitly. A 409 prompts a refresh rather than a silent retry of a changed financial or filing decision.

Source rules remain authoritative. Generic `service-progress` completion must not set `IRS_ACCEPTED`, mark Smart Compliance passed, create signatures, or grant transmission approval. Do not import deprecated manual compliance logic. Keep IRS acknowledgment separate from a recorded transmission.

The inspected bridge cannot execute these actions today. BizCore-side schemas, adapters, validation, UI and simulator tests can be delivered independently, but a simulator response is not live completion. Keep each action disabled until the corresponding external endpoint is implemented and verified.

Acceptance: stale revisions fail; unauthorized users cannot transmit; unpaid preparation invoices and unresolved compliance block protected steps; a new document invalidates old readiness; remote errors never become local success.

### 7. Integrate team routing and onboarding

1. Store portal workers separately from internal BizCore memberships. Proposed `PortalMemberLink` records connect source membership/team/leader IDs to a business and optional internal user without granting BizCore login access.
2. Import a scoped roster and onboarding status when a source contract exists. Reflect the current source `Team.leadMembershipId` relationship; validate hierarchy changes and prevent cross-business links.
3. Add business-owner controls for requested portal access, assignment visibility and onboarding invitations. Preserve existing signed agreements and source onboarding state. Invitation tokens and email delivery require a supported remote invitation operation.
4. Intake routing resolves selected preparer and their leader. Treat this as an assignment on the existing intake/return, not a duplicate client or second return. Show requested versus acknowledged routing separately.
5. Add team performance to Operations and company financial summaries to Finance using scoped aggregates. Portal-facing renaming, branding and lead-doctor screens belong to the other app and are outside this implementation.

Acceptance: a leader receives only the appropriate team's scope, a contractor has no internal workspace access by default, and revocation stops new access/commands while preserving audit history.

### 8. Make company communication visible

1. Add a Communication Activity screen that unifies permitted metadata from `MarketingDelivery`, internal notifications, manually logged communication and source transactional deliveries. Keep source/type badges and channel-specific statuses.
2. Add a normalized remote delivery projection with external event/message ID, business, category/template, intended recipient, actual channel, provider status/reference, timestamps, related client/return, and safe failure reason. Do not copy full tax message bodies by default.
3. Keep Accepted distinct from Delivered, and provider delivery distinct from an in-app read receipt. The current BizCore sender records acceptance; further delivery states require verified provider callbacks. ATD notification delivery has separate models and is not exposed by the existing bridge.
4. Add filtering and permitted cancellation/pause/resend operations only where the owning sender supports them. All controls require authorization, audit and deduplication. A local toggle must not claim to stop a message already queued remotely.
5. Preserve existing marketing approval, consent, suppression and unsubscribe behavior. Do not redesign the Marketing Center or enable duplicate transactional senders.

Acceptance: Breona can identify what BizCore sent now and what remote communication is not yet connected; queued/accepted/failed states are accurate; marketing users cannot discover confidential recipients through this view.

### 9. Finish management reporting and customization

1. Build a Monday overview from existing assignments, weekly reports and planning: owner, due date, completion, review state, blockers, evidence and capacity. Reuse CSV/export and existing attendance; no new timekeeping engine.
2. Add tax work queues and Finance widgets with independent state definitions: awaiting review, blocked compliance, awaiting signature, ready for transmission, IRS rejection, outstanding invoice, unreconciled receipt, pending payout.
3. Add `DashboardPreference` keyed by business + user + dashboard, with schema version, allowlisted widget IDs, order, size and filters. Server-side permissions apply regardless of saved widgets.
4. Link existing local audit history to integration command/event correlation IDs. Keep tax payloads and secrets out of broad activity feeds. Audit is an existing capability to extend, not a new log to build from scratch.

Acceptance: saved layouts survive reload; removed permissions remove data even from old layouts; all totals reconcile against the same scoped records and report their freshness.

## Integration dependencies and decisions

| Item | BizCore can implement now | What must be agreed or available before live use |
| --- | --- | --- |
| Tax management screens | Navigation, schemas, permission checks, adapters and read-only preview | Detailed paginated client/return contract, including completeness and revisions |
| Return edits/compliance/signatures/transmission | Validated command handlers and disabled UI, contract tests | Source endpoints, precise authority/actor mapping, current readiness/errors, transmission meaning |
| Finance | Existing-feed consumer and exact callback adapter | Configured scoped grant, correct fee/allocation mapping and real financial evidence |
| Life intake | Inbox, routing model, consent-aware handling | Authorized submission event contract and sender; existing audience endpoint is marketing-only |
| Team onboarding | Identity mapping and internal management screen | Source roster, onboarding and invitation APIs; access policy |
| Transactional email visibility | Unified view and normalized projection | Source delivery feed and supported remote controls |
| Packaging/marketplace | Keep capability boundaries extensible | Approved plan names/prices/limits, eligibility and business rules; defer billing implementation |

Do not implement the brainstormed $500 price, a marketplace, or a visual conditional-workflow builder in the critical tax-season path. Existing ordered workflows are useful; conditional execution needs a separate versioned definition, job runner, retry semantics and approval design after concrete use cases are agreed.

## Verification and rollout

Implement in small reviewable changes: (1) contract/access and schema foundation, (2) lead/client separation, (3) read-only tax workspace, (4) finance synchronization, (5) individual supported tax commands, (6) team/communication integrations, (7) reporting/layouts. Finance can proceed after the foundation while detailed return APIs are being coordinated. Each change should include its migration, UI, API authorization, focused tests and documentation together.

Required checks:

- Schema/backfill: run against a copy or fixture database; preserve contacts, cases, memberships, invoices, consent, versions and pending events. Prove repeatability and reviewed ambiguous matches.
- Isolation: cross-business object IDs, revoked memberships, source tenant mismatch, missing capability, remote grant revocation and direct file access.
- Contracts: current bridge payloads, 1,000-record truncation, finance pagination, string tax years, duplicate events, stale revisions, changed historical returns, malformed responses and lost acknowledgments.
- Workflows: conversion once, multiple return years, prerequisite failures, signature/compliance freshness, assignment acknowledgment, distinct funding/reconciliation/payout states.
- Rendered behavior: Executive, Operations, Marketing and Finance roles; empty, stale, disconnected, conflict and pending states; full persistence and mobile navigation.
- Regression: `npm run typecheck`, relevant new suites, then existing `npm test` and `npm run build` with the documented isolated database/app setup. Recheck installed framework guidance before implementation; do not disturb a running build.

Release additive migrations to staging first. Import reviewed mappings in dry-run/report mode, then compare counts and samples with the source. Enable read-only preview first, finance for one explicit business next, then each command separately after end-to-end verification. Keep the existing ATD CEO workflow available until BizCore reaches functional parity. Compare both views for a defined operating period before any source-side retirement.

Rollback means disabling flags and stopping workers, while preserving mappings, accepted commands, financial records and source history. Do not reverse financial confirmations or delete imported evidence as a software rollback. Unsupported source APIs remain a reported dependency; they do not justify silently expanding this task into changes in the ATD repository.

The first useful milestone is **separate lead follow-up, a reliable tax client/year overview, supported finance synchronization, and accurate communication visibility**. Full CEO tax workflow parity follows as the required source command contracts become available.

## Implementation progress — first increment

Implemented in BizCore:

- Stable tax/general industry keys and configuration version on business setup and edits; reusable configuration in `lib/industries.ts`.
- Additive `Lead` model, conservative New/Lost backfill, and pipeline history separate from the contact lifecycle. This first increment supports one initial pipeline per contact; repeat opportunities remain future work.
- Dedicated Leads and Clients views with search, owner filtering, follow-up timing, pipeline stages, relationship details, communication history, service visibility and responsive styles.
- Transactional qualification/loss/reopening and client conversion. The conversion creates a service case with a frozen workflow, checks business and service-owner permissions, rejects stale edits, and prevents duplicate cases on retries. Profile and pipeline writes use the same row-lock order.
- Marketing can qualify leads but cannot start client service. The legacy contact API still permits explicit lifecycle conversion by service operations staff for compatibility; this records pipeline conversion without inventing a service case. The new UI uses the workflow handoff instead.
- API, concurrency, rollback, migration preservation and rendered-form conversion tests. New tests run under `npm test` and `npm run test:leads`.

Not included in this increment: source command contracts, external identity import, full tax workspace, finance-feed consumption, remote invitations/communication, dashboard customization, or marketplace/billing. The existing ATD connection and Finance capabilities remain available. No ATD repository changes or production migrations were performed.

Apply the versioned additive migration before starting the updated app. For verification, an isolated PostgreSQL cluster and database were created under `/private/tmp`; the regular development and production databases were not migrated. Browser screenshot review remains unavailable because the computer-use host could not connect.

Verification completed: `npm run typecheck`, `npm run build`, and the complete `npm test` suite against the production-mode local app passed (86 tests, zero failures). This includes rendered qualification/conversion, concurrent profile/pipeline updates and conversion, migration backfill, and the existing regression suites. The existing planning suite reports that real email dispatch/unsubscribe was not exercised because its local email sink was not configured. Temporary application and database servers were stopped after verification.

## Implementation progress — remaining BizCore phases

The implementation now spans the full BizCore pathway. Source-dependent operations remain explicitly incomplete rather than being simulated as live features.

| Phase | Delivered in BizCore | Outstanding dependency |
| --- | --- | --- |
| 1. Contracts/access | Capability registry, versioned owner-managed grants, rollout switches, scoped transport and documented source contract requirements | Source must expose future resources and delegated actor attribution |
| 2. Foundation | External identity links, per-year tax projections, finance imports, inbox, durable commands, per-business/source sync state and source-isolated portal references | Full source feeds and authorized Life sender configuration |
| 3. Leads/client service | Separate screens, follow-ups, explicit transactional conversion and historical pipeline | Repeat opportunities are a future extension |
| 4. Tax workspace | Paginated search/filter, separate years, source freshness, bounded-preview labels, manual reviewed contact links, unavailable-action explanations | Full source detail/pagination and document transport |
| 5. Finance | Existing source feed consumed, itemized invoices upserted, multiple payout/referral allocations retained, exact confirmation forms/queue, leases, acknowledgment review, scheduled worker | Real grant/provider setup and staging verification against the actual source |
| 6. Return commands | Central policy registry, server authorization and unsupported-operation rejection; visible source-required action controls | Actual assignment, fee editing, document/compliance/signature/transmission APIs are absent on ATD main; these operations are not implemented live |
| 7. Team routing | Local identity/hierarchy mapping, cycle/inactive-leader guards, onboarding summaries, reference-only intake inbox and pending handoffs | Roster, invitation/access, and assignment APIs and Life sender |
| 8. Communication | Unified company delivery/notification/log metadata and owner cancellation of unattempted queued campaign email | Remote transactional feed/control APIs and provider delivery callbacks |
| 9. Reporting/layout | Authorized delivery/exception review, workload estimates, scoped financial/tax/email aggregates, persisted widget selection/order/width and task filters | Real source completeness remains bounded by its feeds |

See [operational setup and behavior](operational-platform.md) and [required source APIs](atd-source-contract-requirements.md). Existing TaxCore main was inspected but not modified. This does not retire ATD's CEO workflow, deploy to production, transfer funds, send real email, or enable a public subscription/marketplace product. Tax preview and finance processing default off.

The framework route/authentication guides installed with Next.js were consulted. New runtime code is split into access, read, mutation, finance and intake modules, with focused UI compositions. Source string tax years are normalized correctly by the existing overview validator. Additive migrations were applied only to the isolated test database, whose resulting schema matches Prisma with no drift. Visual browser review remains blocked by the unavailable browser host.

Final verification for this increment: TypeScript and production build passed; the isolated schema has no drift; the complete production-mode acceptance run passed all 102 tests. This includes local email dispatch/unsubscribe and source-finance simulator checks. The temporary application/database servers were stopped after verification. Detailed boundaries and activation instructions are in `docs/operational-platform.md`.
