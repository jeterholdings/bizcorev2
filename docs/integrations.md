# BizCore integration contracts

External providers require deployment configuration. Callback URLs and credentials are supplied at runtime. Pending status events are visible under **Finance → Integration Handoffs**. Never put taxpayer documents, SSNs, credentials, or bank account numbers in these payloads.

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

## Email marketing and workspace jobs

Set `BIZCORE_EMAIL_API_KEY`, `BIZCORE_EMAIL_FROM`, `BIZCORE_EMAIL_FOOTER`, and `BIZCORE_EMAIL_ORIGIN` for the deployment. The origin must be a public HTTPS application origin that can serve unsubscribe requests. Use a verified sender and a footer appropriate for that sender. BizCore submits delivery requests to Resend with a stable per-recipient idempotency key. An **Accepted** entry means the provider accepted the email, and does not indicate mailbox delivery. Delivery history stores the actual recipient, rendered subject and body, timestamps, and provider reference. Suppressions are applied both at queue time and before dispatch. [Resend Send Email](https://resend.com/docs/api-reference/emails/send-email) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

Set `CRON_SECRET` to a secret of at least 24 characters. The authenticated `GET /api/workspace-jobs` processes up to ten due emails per call and creates one Thursday notification per workspace member with open work due that week. The deployment includes a daily 20:00 UTC run. For campaign scheduling and retries at finer granularity, run the same endpoint on a five-minute scheduler with `Authorization: Bearer <CRON_SECRET>`. **Process due deliveries** is also available inside Email Marketing. Jobs will stop retrying an ambiguous provider response before the provider's idempotency window expires and flag it for review.

### TaxCore marketing audience

For a one-time transfer, import a CSV with `name`, `email`, and `marketing_opt_in` in **Email Marketing → Audience**. For a connected sender, set `BIZCORE_TAXCORE_AUDIENCE_BUSINESS_ID` to the destination BizCore workspace and `BIZCORE_TAXCORE_AUDIENCE_SECRET` to a separate integration credential of at least 32 characters. `POST /api/integrations/taxcore-audience` accepts a JSON body of the form `{"contacts":[{"name":"Example Contact","email":"contact@example.test","marketingOptIn":true}]}` using that credential as a bearer token. The server picks the workspace. A sender in TaxCore must post the authorized audience to this endpoint. This contract only carries the fields needed for the audience and leaves tax documents and account data in TaxCore.
