# Connected BizCore and ATD verification

## Scope and evidence

This release implements the BizCore work identified in the [December 11 Life OS product brainstorm](https://circleback.ai/meetings/GV0vIpAF0whp70Ehm6a3t): separate leads and clients, a reusable industry foundation, an owner-facing tax client/return workspace, team portal management, company communication visibility, and management reporting. Client-facing Life branding, subscription packaging, marketplace, and replacement of TaxSlayer/IRS transmission are outside this change.

The operational source is the implementation in [ATD PR #135](https://github.com/jeterholdings/AmericasTaxDoctor/pull/135), commit `c6cc2c8a`. Testing ran two separate local Next.js apps against separate PostgreSQL test databases. BizCore consumed the real ATD HTTP handlers; no source API simulator was used for the connected tests. Fixtures were synthetic. Test-only database writes initialize fixtures and inspect source persistence; application code never connects to ATD's database.

## Contract and access

`lib/atd-operational.ts` implements v2 over the existing pinned ATD origin. The owner verifies each BizCore member's own token against source capabilities in Integration Controls. Tokens are AES-GCM encrypted with authenticated business, tenant, origin, local member, and mapping context. `AtdActorGrant` stores only encrypted credentials and verified metadata; public views exclude tokens. Enabling v2 switches finance dispatch to the requesting member's grant. A missing or revoked member mapping cannot fall back to the CEO's legacy token. Disconnect deletes actor mappings; reconnect revisions invalidate earlier grants.

Every request rechecks local business membership and source membership/permissions. Local capabilities constrain source scopes; return detail removes document/compliance metadata when those local capabilities are absent. Direct document/download/upload routes enforce their own local capabilities. Source tenant/business pins, response size limits, no-store transport, refused redirects, timeouts, and connection/mapping revisions guard the bridge.

Operational commands persist a local UUID, actual local requester, source mapping, expected return revision, normalized intent hash, and outcome. The same UUID never causes a second execution. A deliberate later pause/resume or new fee intent has a new UUID; equal-looking operational actions are not permanently suppressed. Source `COMPLETED`, `REJECTED`, and ambiguous/interrupted outcomes stay distinct. No automatic replay is offered for ambiguous work. Finance keeps its separate import, normalized payload, known-target, lease, capability, and review workflow, using a deterministic source command UUID.

Live return lists are paginated in the mapped actor's current scope, rather than serving another actor's cached projection. Status filtering is explicitly on the current page; name search is sent to ATD. Legacy grants retain their bounded summary workflow. Source document metadata in the detail panel is bounded by ATD; full document feeds and provider activation remain source concerns. Temporary links are never persisted in command history. The management tax widget uses at most 100 current source records and is labeled as a bounded preview, not an authoritative company total.

## Acceptance matrix

| Meeting requirement / risk                       | Evidence                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Separate leads and retained clients              | Full lead conversion, service workflow, follow-up and business isolation suites; separate browser views                                                                                                                                                                                  |
| Work returns in BizCore                          | Browser edits preparation fees and receives a confirmed receipt; a separate direct ATD read verifies 31,500 cents persisted                                                                                                                                                              |
| Preserve tax years and historical records        | Connected tests preserve three separate years for one intake and reject historical workflow changes                                                                                                                                                                                      |
| Source compliance / signature / filing authority | Source-service regression suite plus connected transmission prerequisite rejection; no IRS submission is attempted                                                                                                                                                                       |
| Accurate command outcomes                        | Exact retry persists one source command; stale revisions reject; rejected/unknown states remain visible                                                                                                                                                                                  |
| Real member authorization                        | Connected tests reject read-only source writes despite local capability, revoke local mappings, revoke source membership, reject an existing other-tenant return, and prevent mapped-token access to the legacy CEO bridge                                                               |
| Finance imports                                  | Connected v2 full reconciliation imports one accepted return once across repeated syncs; a synthetic deposit confirmation persists in ATD without creating bank reconciliation; broader finance suite checks pagination, source changes, acknowledgment ambiguity, and local permissions |
| Team portal visibility                           | Live source membership/onboarding roster in the browser; source changes remain subject to ATD role and eligibility rules                                                                                                                                                                 |
| Company email / notifications                    | Live ATD notification metadata in browser; pause/resume changes the actual source tenant; provider acceptance remains separate from delivered and in-app read                                                                                                                            |
| Management customization                         | Existing task policy and layout persistence tests plus browser view of customization                                                                                                                                                                                                     |

## Verification commands and results

- `npm test`: 102 passed (all nine existing suites).
- `npm run test:connected`: 13 passed; connected two-app checks, including source persistence, empty first-page cursors, tenant isolation, scoped read-only actor, and revocation.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- Prisma schema generation, migration deployment to fresh test databases, and whitespace checks passed.
- ATD PR's own source unit suite: 3,554 passed, 7 skipped; source production build passed. Both new source migrations applied successfully to the fresh ATD test database in this connected run.

The browser script `npm run test:video` produces `test-results/connected-atd-demo/bizcore-atd-connected-demo.webm`, screenshots, and `verification.json`. Video artifacts are ignored by Git. The recording uses actual local HTTP requests, not mocked browser responses. It contains captions identifying the environment and boundaries.

## Reproduction

Use dedicated databases with `test` in their names. Never point the fixture script at a production database. Create/migrate each app's test database, seed BizCore using `SEED_PASSWORD`, and run `scripts/seed-connected-test.ts` with `ATD_TEST_DATABASE_URL` targeting the isolated ATD database. The source fixture script refuses database names without `test`.

Start ATD with its source tenant/business pins matching the fixture constants, `EMAIL_DELIVERY_ENABLED=false`, and the test database. Start BizCore on a separate local port with its own test database, `TAXCORE_ORIGIN` pointing to the local ATD app, and explicit test values or empty values for the three existing ATD pins so local environment files cannot supply production pins. Set BizCore’s isolated `DATABASE_URL`, plus `TEST_BASE_URL`, `TEST_ATD_URL`, and `SEED_PASSWORD` for connected tests and the video. The video uses installed Chrome by default; `CHROME_EXECUTABLE` overrides it. Run `npx playwright install ffmpeg` once for recording.

## Activation and limits

Merge/deploy ATD PR #135 and apply its two additive migrations before enabling BizCore's v2 tokens. Apply BizCore's additive migrations, configure production source identifiers and encryption, verify each intended actor, and enable rollout flags deliberately. No production configuration, migration, provider delivery, or deployment was performed here.

Cloud document upload/scanning, real signature email, onboarding invitation delivery, commission/referral payout evidence, and provider mailbox delivery require configured external services and appropriate source records. They are covered by contract/domain tests where present, but are not claimed as live provider end-to-end verification. No external email, bank transfer, signature request to a real person, or IRS submission was sent. Notification controls affect the source notification worker only; invitation and marketing delivery histories are separate pipelines and are not a complete unified remote email feed.

## Sidebar CRM and dashboard correction

CRM and Dashboard now have direct sidebar entries. CRM navigation and the tax dashboard widget follow the selected business's tax/general industry profile; changing businesses resets the page to the authorized workspace. The tax CRM has a focused set of relationship and return tabs. Dashboard customization waits for saved preferences to load, and an unavailable ATD source no longer prevents unrelated widgets or customization from loading. The isolated browser check in `scripts/verify-crm-navigation.mjs` verified six behaviors, including width/filter persistence after reload and business switching. Recording: `test-results/sidebar-crm-dashboard/sidebar-crm-dashboard.webm`.

## December 16 follow-up

Read-only inspection confirms staging retains its Connected legacy ATD connection with tax preview and finance sync enabled. The local database's disconnected state was not evidence of a staging disconnection. Source PR #135 is present in current remote main/develop history. The layout-preserving [meeting completion](tax-meeting-completion-2026-12-16.md) adds inbox routing receipts, source pipeline metadata, company email pause/resume, and explicit preview limits. Its companion source changes are on `feat/tax-meeting-completion` at `3cdcefcc`. The verified staging business currently has no v2 actor grants; these require deliberate member verification, rather than replacing the existing connection.
