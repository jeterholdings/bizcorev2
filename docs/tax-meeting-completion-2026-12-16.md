# Tax meeting completion without a layout redesign

Implemented December 16, 2026, on top of the existing BizCore center layout. No sidebar destinations, page structure, or visual theme were redesigned. Existing screen tables and forms receive the required data and actions.

## Staging correction and preserved connection

Read-only inspection of the actual BizCore staging database confirmed a Connected ATD protocol-1 connection, tax preview enabled, finance synchronization enabled, and zero verified v2 member grants. The earlier disconnected local database did not describe staging. A direct read-only request using that existing staging grant returned HTTP 200 and passed tenant/business scope validation. No staging credentials, tokens, flags, mappings, or customer data were changed.

The source remote history confirms ATD PR #135 merged at `4379bb70`; current main/develop were `6af28514` when inspected. The old checked-out local source main was stale. Existing v2 return workflows and the lead/practitioner portal therefore did not need to be recreated.

## Completed behavior

- Executive Home again discloses that task/workload views are bounded to 100 assignments and tax figures are previews. V2 live tax counts identify the 100-return source-page limit; legacy snapshots use their existing limits. Recorded financial summaries remain distinct from bank balances.
- Company communication activity discovers source support and displays notification, invitation, marketing, professional-onboarding, and tenant-tagged provider-attempt histories in its existing source table. Provider IDs and recorded delivery events are metadata only; no bodies, invitation credentials, recipient hashes, or taxpayer documents are exposed.
- Invitation lifecycle state is explicitly separate from email delivery. Provider acceptance and provider delivery events are separate from in-app read state. Account-level mail without a tenant cannot safely be attributed to a company and is excluded.
- A tenant-wide company email pause/resume uses ATD's existing email safety service, reservation lock, audit, scope checks, and durable command receipt. Notification-only pause/retry/cancel remains separate. Neither control recalls in-flight mail, resets quotas, resends messages, or changes global sending policy.
- Submitted intake references can be routed from the existing Team Portals inbox using the existing source-assignment operation. The selected return must belong to that intake, the professional must be an active reviewed mapping, and source role/team/revision checks remain authoritative. No new taxpayer or contact is created.
- Intake routing uses an optimistic claim and stable command identity. Only a confirmed source receipt marks the event Assigned. Rejections remain retryable; ambiguous outcomes remain Needs review. The existing receipt reconciliation action updates the inbox from the original source receipt without sending another assignment. Connection origin, tenant, and revision are pinned across the reviewed handoff.
- Concurrent matching intake webhook deliveries reuse the same persisted inbox row; conflicting payloads under an event identity are rejected.
- Integration Controls identifies the existing connection mode and explains member grants. A working legacy connection is not reported as missing merely because v2 member mappings are absent. Legacy source consumers remain compatible: the additional history resource and company-pause command are capability-discovered.

## Tax team portal

**Superseded for the new BizCore staff workspace:** [Team portal implementation](team-portal-2026-12-16.md) adds restricted BizCore accounts and direct staff work at `/team`. The paragraphs below record the earlier implementation boundary, not the completed new portal.

The current ATD source already provides the separate practitioner portal, team-lead dashboard, combined team activity/financial review, and role-scoped marketing access. This change adds explicit regression checks that Tax Doctors and Tax Leads retain Email Marketing without company-wide administration links. Existing lead-dashboard database tests verify team-scoped and own-work figures rather than company totals. The practitioner portal layout was not changed.

BizCore's Team Portals screen remains the management surface; professionals do not require BizCore accounts just to use their ATD portal. Source grants do not expand a member's source role or bypass signed agreements, compliance, document, fee, or transmission prerequisites.

## Changes and rollout

BizCore adds the additive migration `20261216120000_intake_routing_receipts` for inbox versions and source command identities. It was applied to the local development database after a local backup. Staging migrations were not run manually. Existing records and connection tokens are retained.

Companion ATD changes are committed locally as `3cdcefcc` on `feat/tax-meeting-completion`, based on source `6af28514`. They add the capability-advertised `communication-history` resource and `communication.pause` command, with scoped metadata tests and portal regression coverage. No ATD schema migration is required. The original source checkout was left on its existing branch; the companion work was made in an isolated worktree.

Deploy the companion ATD release before expecting the extra communication pipelines or company-wide pause to appear. Deploy BizCore through its normal migration/build path. Verify each intended v2 member in the existing Integration Controls; the existing legacy owner token is not a substitute for delegated member authorization. Switching to v2 makes finance dispatch use mapped-member authorization, so verify the required owner/Finance members deliberately. Do not replace a working staging connection merely to repeat its setup.

No source/staging deployment, grant creation, real recipient email, bank transfer, signature request to a real person, or IRS submission was performed. The source transmission operation records an authorized transmission transition; it does not directly submit to the IRS.

## Verification

- Complete BizCore sequential suite: 160 checks passed in an isolated migrated database.
- Real two-app connected suite: 16 checks passed, including existing fees/finance, source scopes/revocation, all five communication pipelines, tenant pause/resume persistence, intake assignment, retry identity, and source-receipt recovery.
- Focused ATD suite: 112 checks passed across integration contracts, source authorization, company metadata, pause safety, lead-team figures, practitioner navigation, and scoped campaign behavior.
- Both production builds and TypeScript checks passed; changed source files passed ESLint and whitespace checks.
- Chrome exercised actual local HTTP handlers, with synthetic fixtures: intake routing persisted Assigned, pause/resume persisted at the source, provider events rendered, dashboard bounds appeared, and desktop/mobile widths remained contained. Artifacts are in `test-results/tax-meeting-completion/`.

`npm run verify:tax-meeting` requires isolated BizCore and ATD databases whose names contain `test`, both apps running, and the connected synthetic fixtures. It intentionally refuses ordinary databases. Connected checks use the supported local development transport; production intentionally rejects loopback ATD origins. Both production builds were checked separately without weakening that restriction. Recorded provider events in these fixtures are synthetic; they demonstrate evidence handling, not actual mailbox delivery.

Remaining external work is deployment, verified member grants, and real configured provider acceptance. Broader Life branding, marketplace/billing, AI bank categorization, and commercial-plan decisions are outside this layout-preserving tax completion.
