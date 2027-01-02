# Native marketing funnels

Open **Marketing → Growth activities → Materials, channels & scheduling → Email Marketing → Funnels**. Marketing team members see the funnel builder directly on the Email Marketing page. Marketing users with the appropriate create/edit permissions can manage funnels without GoHighLevel. The configured business scope and per-user record scope apply to the funnel API.

## Create and publish

1. Choose **New funnel**, enter its name, then open **Landing & capture**.
2. Set the headline, copy, button, a publicly accessible HTTPS lead magnet URL, CRM tag, acquisition source, and consent text. Name and email are always required; phone is optional. The page preview updates as you edit.
3. Open **Email sequence**. Add/edit/remove/reorder nurture emails, using `{{first_name}}` or `{{firstName}}` for personalization. Each delay is measured from the previous configured step; delays accumulate from opt-in. Every nurture email includes its lead-specific native booking link and an unsubscribe link.
4. Open **Booking** and add the consultation start times you can attend. Each time accepts one lead for this funnel. Enter times in your local timezone. Put your meeting location or joining instructions in your email copy.
5. **Save draft**. Use **Test run** to inspect synthetic no-booking and early-booking scenarios. This simulation never submits contacts or dispatches email.
6. **Publish** and share **Open published page**. Publishing requires a configured email sender, a valid HTTPS resource URL, and at least one future booking time. **Pause funnel** closes capture and cancels all queued messages. Publishing again does not restart canceled messages.

Draft edits do not alter the published page until published. New enrollments snapshot the published sequence and resource. Existing leads keep their sequence; all leads use the current published booking times. Optimistic version checking prevents one editor from silently overwriting another.

## Lead journey

The public form records explicit consent, upserts a business-scoped CRM contact, applies the tag, and ensures a lead pipeline exists. Existing customer stages and names are preserved. Explicit consent enables marketing for an existing contact, except a recorded unsubscribe is always respected. Repeated opt-in for the same funnel/email does not restart the sequence or reveal an existing booking token. Archived/closed contacts are excluded. Tags appear in **Customers → Leads → contact details**.

The resource message queues immediately. Nurture messages queue at their configured dates. The confirmation page and nurture messages link to native booking. Visiting the booking page does not stop messages: confirming an available slot records the appointment, clears the contact's follow-up date, notifies the funnel owner, and cancels queued nurture messages for that enrollment. Resource delivery remains eligible after booking. A booking cannot recall an email already accepted by the email provider. Booking and email dispatch share an enrollment lock, preventing nurture dispatch from starting after booking commits. A unique slot constraint prevents two leads booking the same funnel/time.

**Leads & delivery** shows up to 100 recent enrolled leads, confirmed appointments, and per-message states. Refresh to see delivery updates. “Accepted” means accepted by the email provider, not proof of inbox delivery or opening. The synthetic test is separate from this real delivery history.

## Delivery and deployment

Apply `npx prisma migrate deploy` when deploying. This introduces `Funnel`, `FunnelEnrollment`, `FunnelMessage`, `FunnelBooking`, and CRM contact tags. Existing business email campaigns continue to use their existing queue and approvals.

The funnel worker reuses the established BizCore email sender:

- Set `RESEND_API_KEY` (or legacy `BIZCORE_EMAIL_API_KEY`). The shared email configuration defaults to the official BizCore sender, footer, and production origin; override `BIZCORE_EMAIL_FROM`, `BIZCORE_EMAIL_FOOTER`, and `BIZCORE_EMAIL_ORIGIN` where needed. Use the actual public HTTPS origin for your deployment.
- `/api/funnel-jobs` runs every five minutes via `vercel.json`. It requires `Authorization: Bearer <CRON_SECRET>`; the secret must be at least 24 characters. A scheduler supporting five-minute jobs is required. On other hosts, schedule this endpoint yourself.
- Each invocation handles up to ten due messages. “Immediate” resource delivery means queued at opt-in and dispatched by the next successful worker run; under normal light load this is within five minutes. Increase worker capacity if volume requires it.
- Nurture waits until every preceding message is accepted by the provider. A resource delivery failure therefore cannot trigger nurture out of order. If a preceding message is failed or needs review, subsequent due messages are held for review.
- Transient delivery failures retry after five minutes with a stable provider idempotency key. The first attempt timestamp persists before sending; attempts older than 23 hours are held for manual review to avoid duplicate mail beyond the provider's idempotency window.
- Unsubscribe creates the shared business/email suppression and disables contact marketing consent. Both funnel delivery and ordinary campaigns honor it.

The native booking calendar stores offered start times and reservations. It does not synchronize external calendars, provide video meeting links, infer duration, or enforce availability across separate funnels. Allocate distinct times across funnels when the same person hosts them. A lead's confirmed booking stops that funnel enrollment's nurture; unrelated campaigns and other funnel enrollments remain independent.

Public capture has a honeypot, bounded input validation, and a maximum of 100 new enrollments per funnel/hour. Put an edge rate limiter in front of public endpoints if additional traffic protection is needed. Resource URLs are links, not a new asset storage system. The browser must be able to access the resource directly.

## Verification and walkthrough

- `npm run test:funnels`: validation, access control, business isolation, duplicate capture, tagging, consent, resource dispatch, parallel workers, booking conflicts, unsubscribe suppression, publication versioning, and pause behavior against the local test database and a local email sink.
- `npm run verify:funnels`: browser workflow and silent training recording. Start the app at port 3199 with `BIZCORE_EMAIL_TEST_URL=http://127.0.0.1:3198/emails`, `BIZCORE_EMAIL_ORIGIN=http://127.0.0.1:3199`, and `APP_ENV=test`. The script starts the sink, creates isolated test users/business, uses only invented leads, records captions, and removes the test data afterward.
- Recording: `test-results/funnels/bizcore-funnel-training.webm`. Screenshots and verification results are in the same folder. The walkthrough uses an illustrative resource URL and the local sender; replace that URL with your real asset before launching a campaign.
