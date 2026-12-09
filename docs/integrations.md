# BizCore integration contracts

The application runs without external providers. No callback URLs or credentials are preconfigured. Pending status events are visible under **Finance → Integration Handoffs**. Never put taxpayer documents, SSNs, credentials, or bank account numbers in these payloads.

## Incoming TaxCore invoice

`POST /api/integrations/taxcore` accepts a JSON event authenticated with `Authorization: Bearer <TAXCORE_WEBHOOK_SECRET>`. The secret must have at least 32 characters. Set `TAXCORE_INTEGRATION_USER_ID` to an active user explicitly authorized for Finance in the invoice’s business. The invoice must name that business; membership and its Finance role are checked on each request. The endpoint returns **503** while those settings are absent, and **401** for an invalid secret. It does not use browser sessions.

Request shape:

```json
{
  "type": "invoice.created",
  "invoice": {
    "businessId": "BIZCORE_BUSINESS_ID",
    "externalReference": "UNIQUE_TAXCORE_INVOICE_REFERENCE",
    "clientName": "MINIMAL_ACCOUNT_REFERENCE",
    "paymentMethod": "Refund",
    "items": [
      {
        "label": "AGREED_FEE_LABEL",
        "amountCents": 10000,
        "allocation": "Company"
      }
    ]
  }
}
```

The amounts above illustrate the contract, not actual fee rates. The sender supplies the agreed fees. Amounts are integer USD cents. Allocations are `Company`, `Backend`, `Commission`, `Referral`, or `Other`; total expected and commission due are calculated from the actual lines. Payment methods are `Refund`, `Up front`, or `Payment plan`.

An identical repeat of the same external reference in the same business returns the existing invoice. Different content under that reference returns **409**. Invoice creation does not prove that funds have arrived. The external TaxCore application decides when to emit this event; BizCore does not implement tax-return processing or IRS acceptance.

## Funding and commission events

Recording a verified deposit creates `invoice.funded` with the invoice reference, received amount, offset amount/reason, deposit date, and tracking reference. Received plus documented offset must equal the expected amount.

Recording a commission payment made elsewhere creates `commission.paid` with the external invoice reference, actual payment reference/date, and commission amount. It cannot happen before reconciliation or exceed received funds. These actions never initiate a bank transfer and do not notify a taxpayer about staff commissions.

Generic service completion creates `service.completed` with the case ID, contact ID, completed status, and private proof IDs. There is no Business Doctor-specific workflow or service integration. Private evidence IDs are not public file URLs; no public document access is granted by a handoff.

## Outbound delivery

Set `INTEGRATION_BUSINESS_ID` to the specific business whose events this worker may deliver. Other businesses’ events are excluded. Configure `TAXCORE_CALLBACK_URL` and `TAXCORE_CALLBACK_SECRET` for financial events. Generic service callbacks use `SERVICE_CALLBACK_URL` and `SERVICE_CALLBACK_SECRET`. HTTPS is required except for local testing at `127.0.0.1`.

Run:

```sh
npm run integrations:sync
```

The sender posts `{ "id": "EVENT_ID", "type": "TOPIC", "data": {} }` with an `Idempotency-Key` equal to the durable event ID and an Authorization bearer secret. The receiver must deduplicate that key. Only a successful HTTP response marks an event delivered; failures remain retryable with the same key. Missing connection settings leave events pending. This is an explicit worker command, not a background delivery claim. In production, run only one worker at a time or add an application-level claim/lease before parallelizing.

No external callback was invoked during implementation. An actual TaxCore receiver and its status mapping still need to be installed/configured on that separate application.

## Evidence storage

Generic service evidence is saved as private PostgreSQL bytes, up to 3 MB per file. Allowed formats: PDF, PNG, JPEG, TXT, CSV, DOCX. Downloads enforce the same case permissions and use attachment disposition with no caching. The 3 MB limit fits Vercel function payload limits. Legacy local uploads remain readable on the original local machine. Malware scanning is required before accepting untrusted public uploads. Current upload endpoints require an authenticated internal operations user; there is no public intake endpoint.
