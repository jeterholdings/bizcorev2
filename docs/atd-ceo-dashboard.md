# ATD CEO dashboard

The Executive → ATD Operations page includes a native read-only CEO dashboard. The expandable operational summary retains the existing overview and connection controls. The CEO dashboard uses the signed-in business owner's own mapped v2 grant even when the business retains protocol 1 for its legacy summary and finance workflows. It does not infer source authorization from an email match.

## Fields and interactions

The dashboard displays the six source financial cards, source-resolved business year and available years, seven-category backend fee breakdown, estimated-date and allocation/payment warnings, all-time collections, current workspace totals, return status distribution, team workload, priority previews, future meetings, recent audit activity, and up to twenty financial records. Unknown return statuses remain visible. Filed includes transmitted, IRS accepted and IRS rejected returns. Attention totals come from the source, independently of the preview length.

The year selector refreshes the dashboard's source response; financial values use that returned year. The current workspace and all-time collection fields retain their source-defined scope. Older requests cannot replace a newer selection. Data is cleared during refresh and on access failures. The fee dialog uses the loaded response and makes no extra source request.

Company Numbers, Financial Reports and Tax Doctor Statistics open native read-only report views in BizCore. Full financial report collections are locally paginated in groups of 30 without truncating the source response; fees, account allocations, mappings, missing values and estimated collection dates remain visible. Other shortcuts, team, client, meeting and audit links still open ATD with its normal sign-in. Client links use membership IDs and the return's tax year. No CEO command or write is submitted by these views. See [the centralization gap register](atd-ceo-centralization.md) for remaining work.

## Activate in the intended environment

1. Verify the ATD deployment exposes protocol 2 CEO extension schema 1. The supplied December 21 handoff identifies source commit 33c74253; verify the actual deployed release and its earlier v2 migrations rather than treating the handoff as live evidence.
2. Preserve the existing environment's persistent ATD_ENCRYPTION_KEY. TAXCORE_ORIGIN must be the approved ATD origin. The current origin validator permits https://www.americastaxdr.com and local development; dedicated ATD staging needs a separately reviewed origin configuration before live staging verification.
3. Preserve the identifier distinction: ATD_BUSINESS_ID is the LOCAL BizCore workspace ID; ATD_REMOTE_BUSINESS_ID is the REMOTE grant business UUID; ATD_TENANT_ID is the source tenant. The handoff's standalone check uses ATD_BUSINESS_ID for the remote UUID and must not be copied directly into the application's configuration.
4. In ATD, create the intended CEO's mapped grant with tax.ceo.read. Existing grants do not acquire this scope automatically. Use a private one-time token, not an email password or shared staff grant.
5. As the BizCore Executive/business owner, open Integration Controls → CEO dashboard connection. Enter the tenant, remote business UUID and your CEO-scoped token. The server verifies CEO role and scope, binds it to your local account, encrypts it and preserves the existing legacy connection protocol. This replaces that user's prior mapped grant; if it also serves operational work, include the scopes that user still needs. Other member mappings are preserved.
6. Open ATD Operations and compare 2025 and 2026 values with ATD at the same cutoff. Validate all six cards, fee categories, warnings, source year, all-time collections and current workspace counts in cents before production sign-off.

The server checks local ownership, current local membership, connection revisions, grant mapping, tenant, remote business, source membership, CEO role, protocol and advertised scope/resource. Dashboard responses must also match schema/resource and pass bounded field validation. Only approved display fields are returned. Tokens and raw event metadata do not reach the dashboard. Responses use the existing private no-store API route and no-store source transport.

To disable the native view, set ATD_CEO_DASHBOARD_ENABLED=false and redeploy. The page offers ATD navigation; the legacy connection is preserved. Revoke the CEO's dedicated source grant if necessary. Disabling the dashboard does not revoke other operational access.

## Verification and limits

Run npm run test:ceo, npm run typecheck and npm run build. The CEO tests use synthetic source data, intercepted HTTP and database doubles; they do not contact ATD or write real records. They cover identity/scope denial, legacy coexistence, shape validation, unknown/zero statuses, field filtering, UI amounts/links, breakdown, late year responses and clearing restricted data. Existing operational and navigation interface suites provide regression coverage.

No new database migration is required. Successful local tests/build are not evidence that the source CEO extension or grant is active in production. Live reporting reconciliation and actual source access remain environment activation checks.

## Connection access and native reports

`GET /api/operations/ceo-access` verifies the current owner's own source CEO identity and reports live source scopes/resource support separately from the Tax Client Workspace rollout setting. A connected dashboard is not an operational authorization check. `GET /api/operations/ceo-report?kind=company-numbers|financial-report|doctor-stats&year=YYYY` requires the advertised resource and `tax.ceo.read`, validates source schema/identity and approved report fields, and retains source-resolved years. Reads reuse the same revision-bound encrypted actor grant and private no-store transport. Unknown or malformed reports fail closed.

The workspace clears report data during refresh, year changes, business changes and authorization failures. Late replies cannot populate another workspace or report. The legacy summary remains separately expandable; it does not borrow the CEO grant to bypass source authorization.
