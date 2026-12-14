# ATD operational overview

The business owner connects ATD through Settings and views its operational summary under Executive → ATD Operations. Staff memberships cannot read or administer this connection. Each local business maps explicitly to one ATD tenant and one ATD grant business UUID; no access is inferred from matching business names.

## Setup

1. Sign in as the ATD CEO at https://www.americastaxdr.com/settings/bizcore.
2. Create a scoped connection using the business UUID configured for that ATD deployment. ATD must have matching `BIZCORE_ATD_BUSINESS_ID` and `BIZCORE_ATD_TENANT_ID` settings.
3. Select the correct local business in BizCore. In Settings, enter the ATD tenant ID, grant business UUID, and one-time token. BizCore validates the source and scopes before saving anything.
4. Open ATD Operations and verify the successful sync timestamp and source counts.

The ATD grant UUID can differ from the local BizCore CUID. Keep the mapping explicit. A source tenant cannot be attached to multiple local businesses.

Production requires a persistent `ATD_ENCRYPTION_KEY` containing 32 random bytes encoded as base64. Keep it in the deployment secret manager and back it up securely; losing it requires reconnecting. Local development creates a private key in `.local/atd-connection.key`. Never commit the key or paste tokens into chat. Optional `ATD_BUSINESS_ID`, `ATD_TENANT_ID`, and `ATD_REMOTE_BUSINESS_ID` restrict the mapping further.

## Data and refresh

Only operational totals, client names and statuses, onboarding/application completion steps, and return-year statuses are cached. Tax documents, bank details, credential fields, email templates, and unrelated response properties are discarded. Detail lists are capped at 1,000 records; aggregates may cover more records.

The dashboard refreshes once per minute while visible. Manual refreshes have a 15-second minimum interval. ETags avoid unchanged downloads. Temporary failures display the last successful snapshot with a stale warning. A 401 or 403 deletes cached operational data. Disconnect deletes the local encrypted token and cache; revoke the corresponding grant in ATD to remove source-side access as well.

For background refresh, configure `ATD_SYNC_JOB_SECRET` (at least 32 characters) and POST `/api/jobs` with `Authorization: Bearer <secret>` and JSON `{"businessId":"<local business ID>"}`. The response contains sync state only. A scheduler must supply the explicit local business ID.

## Verification

`npm run test:atd` exercises the bridge against a local contract simulator: owner authorization, encrypted storage, scope mismatches, field filtering, unique source mapping, ETags, throttling, transient failures, redirects, access revocation, scheduler authentication, and disconnect. These checks do not establish that a live grant is configured. Verify live connectivity separately through the CEO browser session and the resulting BizCore timestamp.

## Receiving new ATD intake references

Apply the intake-receipt migration before enabling delivery. Set `BIZCORE_INTAKE_BUSINESS_ID` to the intended BizCore workspace ID and set `BIZCORE_INTAKE_SECRET` to the same server-only secret as ATD, at least 32 characters long. Use a separate workspace and secret in staging.

ATD sends an authenticated JSON POST to `/api/integrations/life-intake`, with the event ID as its `Idempotency-Key`. BizCore stores the event and intake references, plus the optional preferred staff reference, and notifies the pinned workspace's active owner in BizCore. A retry returns the same receipt and creates no second notification. Review the intake in ATD, where the client answers and documents remain.
