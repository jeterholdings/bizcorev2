# Required ATD contracts for full BizCore CEO parity

These contracts are requirements for a future coordinated source release. They are not endpoints claimed to exist on current ATD main. BizCore currently calls only the supported operations-summary and finance bridge routes. Do not turn a registry flag on until the corresponding adapter, authorization and end-to-end checks exist.

## Current, verified source contract

`GET /api/integrations/bizcore?conditional=1` supplies the scoped bounded operational overview. `GET /api/integrations/bizcore?resource=finance&after=<cursor>` supplies accepted returns with confirmed fees, commission payout allocations and company referral compensation. Source finance POST supports exactly `refund.deposit`, `refund.reconciliation`, `commission.paid`, and `referral.paid`. The existing non-finance service-progress POST is an audit handoff, not a return transition API.

## Required resource contracts

| Resource | Required fields/behavior | BizCore capability |
| --- | --- | --- |
| Capability discovery | Protocol version, tenant/business, supported resources and commands, required scopes; explicitly distinguish absent support from insufficient permission | Connection setup |
| Paginated clients and returns | Stable intake/return IDs, tax year, canonical state/substate, waiting reason, source revision, assigned preparer/team, migration tracking mode, updated timestamp; complete pagination and deletion/tombstone semantics | `tax.read` |
| Detailed return workspace | Allowed actions and server-computed readiness; fees/refunds/commissions as distinct domains; prerequisites and audit history; no stored secrets | `tax.read` |
| Assignment | Existing return/intake and target membership/team IDs, expected revision, resolved leader scope, acknowledged assignment result | `tax.assign` |
| Fees | Source validated itemized integer cents, signed schedule context, draft/confirmed distinction, expected revision | `tax.fees.write` |
| Documents | Metadata and authorized streaming or short-lived access; upload/review validation and malware policy; document version and current-placement identity | `tax.documents.read` plus a separately agreed write scope |
| Smart Compliance | Request identity, exact input/document revisions, pending/failed/completed states, findings and corrective actions; atomic source transition; never manual override of active Smart Compliance | `tax.compliance.request` |
| Signatures | Current compliant-document identity, package/signer states, expected revision, prerequisite recheck; do not expose signing tokens to unrelated users | Separately agreed signature request scope |
| Transmission | Actual execution versus recording distinguished explicitly, authoritative readiness checks, separate transmission permission, idempotency, expected revision, immutable receipt; IRS acknowledgment remains separate | `tax.transmit` |
| Team roster/onboarding | Membership/team/leader IDs, active state, source agreement/onboarding references, tenant-scoped pagination; no credential fields | `tax.team.manage` |
| Invitations/access | Source-enforced eligibility, signed agreement preservation, invite identity, delivery state, idempotency and scoped access acknowledgment | `tax.team.manage` |
| Transactional delivery metadata | Stable event/message identity, category, recipient, related return/intake, actual provider state/reference, safe failure reason and timestamp; no sensitive body by default | `communications.company.read` |
| Supported communication controls | Cancel only before dispatch, bounded resend with suppression rules and idempotency, real pause acknowledgment; reject already-sent cancellation | Separately agreed management scopes |

## Required command envelope

A future adapter should map a versioned BizCore envelope to a strict source operation:

```json
{
  "protocolVersion": 2,
  "commandId": "stable-command-uuid",
  "businessId": "remote-grant-business-uuid",
  "tenantId": "source-tenant-id",
  "actorMappingId": "verified-source-membership-mapping",
  "targetId": "source-return-id",
  "expectedRevision": 17,
  "operation": "return.assign",
  "input": {"preparerMembershipId": "source-member-id"}
}
```

This example is not sent to the current strict finance bridge. Its current operation-specific payloads remain unchanged. Source authorization must check grant scope, granting owner's active membership, mapped actor authority, and target tenant; the company token alone is not delegated CEO permission.

Responses must distinguish confirmed completion, asynchronous work, stale revision, missing prerequisites, forbidden scope, unknown outcome and permanent validation failures. A successful HTTP status without an acknowledged result is insufficient. Repeated command IDs with equal content return the original outcome; conflicting content returns 409. A readiness response is advisory until the source rechecks it in the write transaction.

## Migration and launch gate

Start with read-only parity against a paginated source feed. Preserve all existing roles, signed agreements, historical/document-only records, client submissions and source audit. Verify stale edits, changed documents, unpaid preparation invoices, source compliance gates and revoked actor access before enabling writes. Do not remove the source CEO workflow until BizCore can perform every required action against the real intended deployment.

These source dependencies remain outstanding. Completing the BizCore interfaces, local storage and unsupported-command guards does not constitute delivering them in ATD.

## Implementation reference

ATD PR #135 implements the v2 operational contract and reference-only intake outbox. BizCore's adapter, access binding, verification results, and remaining provider boundaries are documented in [connected verification](connected-atd-verification-2026-12-13.md). Historical requirements above must not be interpreted as a claim that every company email pipeline or IRS submission is exposed by v2.
