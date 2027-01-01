# Production notification email

BizCore uses the Resend HTTP API for task and workspace notifications. The official default sender is **BizCore <admin@americastaxdr.com>**, the CEO address verified against the production business owner. The sender domain americastaxdr.com was observed as Verified in Resend during this setup. Default task links use https://bizcorev2.vercel.app.

Set `RESEND_API_KEY` on the **bizcorev2 production project**. Use a sending-only key scoped to americastaxdr.com. The legacy `BIZCORE_EMAIL_API_KEY` remains supported; `RESEND_API_KEY` takes precedence. Set `CRON_SECRET` to a unique value of at least 24 characters. Keep both credentials out of Git and chat.

Optional overrides are `BIZCORE_EMAIL_FROM`, `BIZCORE_EMAIL_FOOTER`, and `BIZCORE_EMAIL_ORIGIN`. Origin fallback order is `BIZCORE_EMAIL_ORIGIN`, `BIZCORE_PUBLIC_ORIGIN`, `APP_URL`, then the canonical production origin. An override must be an HTTPS origin without credentials, path, query or fragment. Configure the staging origin explicitly for staging emails. A local test receiver is disabled whenever NODE_ENV, APP_ENV or VERCEL_ENV is production.

## Activation and verification

1. Configure the production Resend key and cron secret before merging/deploying. Environment changes apply to the next deployment. The Vercel build checks this configuration before applying migrations, so a missing key or cron credential cannot silently disable production email.
2. Deployment runs `prisma migrate deploy`. Existing inbox history is marked Skipped; only new notifications enter the email queue. No history is emailed retroactively.
3. With the target deployment's environment loaded, run `npm run email:check`. This checks settings without contacting Resend or printing credentials. Run `npm run email:verify` to submit a synthetic test to Resend's delivered@resend.dev address using the real sender/key; no workspace member is emailed. Provider acceptance verifies the sender/key path, not inbox placement.
4. After deployment, verify `/api/notification-jobs` returns 401 without credentials and succeeds with `Authorization: Bearer <CRON_SECRET>`. Vercel Cron invokes it every five minutes; Jeter Holdings was observed to use the Pro plan, which supports this frequency. The existing daily workspace job also drains notifications after creating handoff reminders.
5. Assign a task to another active member and add a comment. Check the Notification emailStatus, emailSentAt and emailProviderId against Resend's email history. A Sent row records provider acceptance, not confirmed inbox delivery. In-app read/unread state is independent.

## Delivery behavior

Assignments, updates, comments/replies, mentions, followers, reviews, approvals and other existing in-app notification events share their existing recipient rules. Attachment changes, process checklist activity, recurring assignments, comment edits and reactions now also create notifications. The actor is excluded from activity they initiate. Emails include a summary and the business-specific task link where available. Active membership and current task/review access are checked again before sending.

Committed inbox rows are the durable outbox. API requests trigger delivery using Next.js after(), while cron retries work interrupted by serverless shutdown. Each row has a conditional lease, attempt count, first-attempt timestamp, immutable rendered payload and stable provider idempotency key. A worker cannot acknowledge a lease reclaimed by another worker. Retry requests preserve the same sender, recipient and content even if email settings change. If the recipient changes their email address during delivery, the old payload is skipped. Transient failures retry with exponential backoff up to eight attempts, stopping within 23 hours of the first attempt to stay within Resend's 24-hour idempotency window. Notifications that waited for credentials before their first attempt still get a full retry window.

Monitor Pending, Sending and Failed rows. Read/unread state and marketing unsubscribe preferences do not suppress transactional workspace emails. This implementation records provider acceptance; delivery/bounce webhooks and mailbox-delivery guarantees are outside its scope.

## Automated checks

- `npm run test:notifications`: settings, assignment/update/comment/mention/reaction/attachment emails, deduplication, immutable retries, missing credentials, cron authentication and revoked membership. Uses a clean local database and intercepted HTTP; sends no real email.
- `npm run build && npm run test:notifications:production`: starts the compiled Next.js app in production mode and verifies post-response assignment/comment emails, the official sender, authenticated cron, persisted provider references, and concurrent-worker deduplication. A test-only Node preload intercepts Resend in the child process; no production code can enable that mock.
- The existing task collaboration, popup, peer review, completion and recurrence suites provide regression coverage. All new notification tests are included in `npm test`/CI.

References: [Resend sending API](https://resend.com/docs/api-reference/emails/send-email), [verified sender domains](https://resend.com/docs/dashboard/domains/introduction), [idempotency window](https://resend.com/docs/dashboard/emails/idempotency-keys), [Vercel cron frequency](https://vercel.com/docs/cron-jobs/usage-and-pricing).
