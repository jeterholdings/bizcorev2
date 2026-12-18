# BizCore operational platform

Implemented December 13, 2026, following the [implementation pathway](bizcore-implementation-pathway-2026-12-13.md). Scope remains BizCore. ATD source reference: local `../AmericasTaxDoctor` main, `3471f331ef621ee265a5102fcd202fcf8ecdb3c9`; this is not verification of the deployed source.

## Activation

1. Apply versioned migrations with `npm run db:migrate`, regenerate Prisma Client, and restart the app. Migrations add tables and columns; they do not import live clients or reset existing financial records.
2. Select the intended business. As its owner, connect the existing ATD scoped grant in Settings. A finance-enabled grant is required for the finance feed and confirmations. Keep the local business CUID, ATD tenant ID, and remote grant business UUID distinct.
3. Open **Integration Controls** in the Executive center. Enable the tax preview and/or finance synchronization deliberately. Both switches default off. Pausing finance stops new dispatch and preserves all history.
4. Assign capabilities only to active members with appropriate existing center access. Changes are versioned. A grant never creates a membership or gives an Operations member access to Finance automatically.
5. Refresh ATD in Settings or ATD Operations, then open **Tax Clients → Load verified snapshot**. Review identity links manually. Each tax year remains a separate source return.
6. In **Tax Finance**, use **Sync next pages** until a complete-pass timestamp is recorded. A call processes at most three 100-record source pages. Each new completed pass restarts from the beginning to find changes to existing records; the source cursor is not an update watermark.
7. Verify imported itemized amounts. Allocation is explicitly `Other`, and payment method is `Source review required`: the source does not provide enough information to label revenue allocations or refund/up-front payment methods accurately. Do not treat these placeholders as confirmed accounting policy.

## What each screen does

| Screen                 | Delivered behavior                                                                                                                                                                           | Source boundary                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Leads / Clients        | Qualification, loss reason, follow-up queue, versioned edits, conversion with a frozen service workflow                                                                                      | No automatic retention decision from an intake submission                                                   |
| Tax Clients            | Search/filter/paginate the source projection, separate tax years, freshness, explicit contact links                                                                                          | Current source is a bounded summary; detailed return actions remain unavailable                             |
| Tax Finance            | Full paginated source ingestion, per-return invoice upsert, source-change review flags, separate deposit/reconciliation/payout/referral confirmations, paginated imports and command history | Requires current bridge finance scope and explicit processing; no payment execution                         |
| Team Portals           | Reviewed source identity mappings, cycle prevention, onboarding summaries, local assignment/invitation/access requests                                                                       | No remote roster API or source invitation/assignment execution exists on inspected main                     |
| Company Communications | Company marketing delivery metadata, internal notification read state, completed external communication metadata; cancel unattempted queued campaign email as owner                          | No remote transactional notification feed, provider delivery webhook, or remote resend/pause implementation |
| Management Overview    | Authorized task delivery/exceptions, workload estimates, scoped tax/finance/email aggregates, persisted widget selection/order/width and task filters                                        | Counts identify bounded previews; financial totals are recorded invoices, not bank balances                 |
| Integration Controls   | Business flags, versioned capability grants, source support registry                                                                                                                         | Owner-only; tokens stay in the existing encrypted ATD connection                                            |

The entire TaxCore domain has not been migrated into BizCore. The tax workspace is an operations interface over source projections. Smart Compliance, signatures, signed fee schedules, source revisions and transmission remain governed by the tax engine. Generic service steps cannot override them.

## Finance confirmation state machine

A submitted form persists a durable command with its original local requester, source tenant, normalized payload hash, target and idempotency key. Equal business/tenant/type/target/payload combinations are deduplicated across browser request IDs. A reused request key with different content is rejected.

- **Pending:** saved locally, no source acknowledgment.
- **Sending:** claimed by one processor with a lease; the original actor's membership and Finance capability are checked again before send.
- **Confirmed:** ATD returned `ok: true` or `code: OK`, and the acknowledgment and local audit were committed together.
- **Blocked:** permission or configuration failed before transmission. No blind requeue is provided.
- **Needs review:** a request may have reached ATD, or a worker stopped after sending. It is never replayed automatically.
- **Verified externally:** an owner recorded an external source verification reference for a previously ambiguous request. This is a manual reconciliation record, not a new source acknowledgment.

Connection revision and source tenant are checked before and after remote operations. A reconnect cannot redirect a queued command to another tenant. A 401 blocks subsequent source access. A finance-only 403 may mean the optional finance scope is absent, so it does not erase an otherwise valid operations overview.

The ATD bridge attributes source mutations to its grant owner. BizCore separately retains and audits the requesting user and the dispatcher. The source does not yet accept delegated actor attribution; do not interpret its grant-owner audit as evidence that the owner personally submitted each local form.

A client refund deposit is distinct from company bank reconciliation, invoice receipt, commission payment, and referral payment. The source reconciliation workflow can compare against source refund amounts; do not substitute an invoice fee total. Commission acknowledgment applies to the entire existing source payout ID, which may span several returns. The form explicitly identifies this. No command initiates a bank transfer.

Imported source changes update outstanding invoices. Once an invoice has moved beyond Outstanding, a changed source amount flags review rather than rewriting reconciled history. Missing rows from a source pass are not deleted. Generic legacy outbox payloads are preserved and are not replayed through the new bridge: their shapes and financial meanings differ.

## Intake and team routing

`POST /api/integrations/life-intake` requires `BIZCORE_LIFE_INTAKE_SECRET` (at least 32 characters) and `BIZCORE_LIFE_INTAKE_BUSINESS_ID`. The server determines the business and source tenant. Example reference-only body:

```json
{
  "eventId": "stable-source-event-id",
  "intakeId": "source-intake-id",
  "preferredMemberId": "optional-source-membership-id"
}
```

Omit `preferredMemberId` when absent. Unknown fields are rejected. Never send SSNs, bank details, tax documents, contact profiles, or credentials to this endpoint. Repeated matching events return the same inbox item; conflicting content under an event identity returns 409. The receiver records **Pending review**. It does not convert a lead, create a duplicate taxpayer, grant access, or change an assignment.

Map portal professionals using their verified source membership IDs; do not use email matching. A mapping does not create a BizCore account. Leaders must be mapped and active first. Cycles and self-leadership are rejected; a leader cannot be deactivated while active members still depend on it. Assignment requests preserve the mapped leader routing but stay **Awaiting source integration**. Existing source agreements and onboarding are not recreated.

Existing handoffs from before tenant hardening are retained under `legacy-unverified`; they cannot appear as if they originated in a newly connected tenant. No sender in Life/ATD was modified or enabled by this implementation.

## Scheduled processing

Interactive **Sync next pages** and **Process queued confirmations** use the same services as the worker. Configure a single explicit business per CLI execution:

```sh
OPERATIONS_BUSINESS_ID=<local-business-id> npm run integrations:operations
```

Alternatively, configure `OPERATIONS_JOB_SECRET` (at least 32 characters) and POST `/api/operations-jobs` with a Bearer credential and `{"businessId":"<local-business-id>"}`. This runs a bounded finance sync and processes up to three already queued confirmations. Run it on a scheduler appropriate to source volume. Each business/source tenant has a separate sync cursor and lease; each command has its own claim. No new production scheduler or live provider configuration was installed.

A completed finance pass resets its cursor. If a pass is interrupted, the cursor resumes on the next call. Source pagination loops fail instead of reporting false completion. Errors are redacted and shown on Tax Finance. Record age is visible; source corrections require another reconciliation pass.

## Engineering boundaries

- `lib/operations-access.ts`: effective capabilities, validated source mapping, flags, audit helpers.
- `lib/operations-read.ts`: bounded, business-scoped read models; never part of the global workspace poll.
- `lib/operations-mutation.ts`: authorized/versioned configuration, identity links, commands and local team requests.
- `lib/operations-finance.ts`: leases, pagination, invoice reconciliation and acknowledgment handling.
- `lib/operations-intake.ts`: independently authenticated reference receiver and scheduled job.
- `lib/finance-contract.ts`: strict normalized finance inputs and whitelisted source responses.
- `lib/operations-policy.ts`: supported source contract registry and allowlisted capabilities/widgets.
- `app/*operations*.tsx`, `app/tax-workspace.tsx`, `app/integration-controls.tsx`, `app/management-dashboard.tsx`: focused UI compositions with loading, errors, empty states and pending outcomes.

All API reads and mutations use the selected authorized business. Grant management, identity linking and rollout controls require the business owner. Dashboard widgets are filtered again on read even when a saved layout still references revoked capabilities. The management task query follows the existing task policy; Operations does not gain HR, Finance or executive work through the dashboard.

The new screens do not claim a full SaaS launch, large-scale load qualification, end-to-end accounting, mobile app release or marketplace. Pricing, tier names, billing and marketplace eligibility were not settled in the meeting and remain outside the production tax path.

## Remaining source API work

See [source contract requirements](atd-source-contract-requirements.md). Return detail/mutations, document transport, signatures, roster/invitations and transactional communications cannot execute through the inspected bridge. BizCore returns 501 for those commands and explains the dependency in its UI. They require work in the separate ATD application, which was not authorized as part of the BizCore-only scope.

## Verification recorded

Final verification used an isolated temporary PostgreSQL database and the production-mode local application. `npm run typecheck`, `npm run build`, schema drift comparison, and the complete `npm test` command passed: **102 tests, zero failures**. Tests include the real rendered forms, 201-record source pagination against a local contract simulator, fee corrections, duplicate confirmations, revoked delegation, source revision changes, scoped intake, team hierarchy, and persisted dashboard widths/filters. Email dispatch and unsubscribe were exercised only against the local loopback sink. Source finance confirmations were exercised only against the local simulator.

No source deployment, actual customer import, production migration, real financial confirmation or real recipient email was performed. Browser screenshot review could not run because the computer-use host was unavailable; rendered tests do not establish pixel-level visual acceptance. No load or penetration testing is claimed.

## Connected v2 release

The original source limitations above describe the legacy implementation. The [connected verification report](connected-atd-verification-2026-12-13.md) supersedes them for members with verified v2 actor grants against ATD PR #135. Those members use live scoped return details/actions, staff reads, notification controls, and v2 finance transport. Legacy summary connections continue to use the original bounded preview. Activation remains explicit; provider and production verification limits are recorded in the report.

## Layout-preserving meeting completion

The [December 16 completion notes](tax-meeting-completion-2026-12-16.md) record source-confirmed intake routing and receipt recovery, capability-discovered communication pipelines, and tenant email pause/resume within existing screens. Legacy pending handoff records and the working staging connection are retained. This follow-up distinguishes the existing connection from the additional v2 member-grant requirements.
