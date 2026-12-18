# BizCore team portal

The `/team` workspace lets Tax Doctors, Tax Leads and Tax Aides work from BizCore through their own verified ATD actor grants. It is separate from the internal management workspace. CEO/internal users can open the same workspace with their own authorized source identity.

## Delivered behavior

- Portal-only membership and sign-in redirect; the server denies internal workspace data, business mutations, finance administration, integration credentials and company communications to portal-only accounts.
- Live source-role home summary; a lead receives the existing lead dashboard's team and personal financial figures. Preparation fee values are explicitly distinguished from collected money.
- Existing scoped client/return lists, documents, signatures, fees, assignment and compliance controls. A revision-checked progress operation delegates to the native return transition service. Unsupported/unauthorized actions remain unavailable and historical records remain protected.
- Native team roster, invitations, onboarding visibility and access/team controls for authorized leads.
- Native scoped campaign drafts, review, preview and scheduling; original audience consent, approval, sender and provider controls remain enforced. Saving a draft does not send mail.
- Published training, marketing materials and guides, with freshly authorized material destinations; native resource publishing for roles that already have that permission. Leads do not gain company resource-administration privileges.
- Native referral partner invitation links and partner/referral visibility. Leads can see their own and led-team referrals. Invitation links are returned only on the original command response and excluded from command journals.
- Native support conversations, staff replies, claim and resolution controls for authorized care responders. Aides retain ATD's existing role scope; this implementation does not silently replace it with a narrower invented assignment policy.
- Owner provisioning, enable/disable controls and actor verification in Integration Controls. Existing internal accounts must use their existing management access rather than being silently converted to portal-only accounts. Existing passwords are never replaced by provisioning.

Portal onboarding preserves an existing protocol-1 company connection. Each portal request uses the individual v2 actor grant; company-wide finance synchronization does not need to be switched just to add a portal user.

## Run the synthetic two-app example

Use a supported Node version (ATD requires Node 24+), local PostgreSQL, and an ATD checkout containing the companion portal changes. Install each repository's locked dependencies and generate its Prisma client first.

```sh
ATD_CHECKOUT=/path/to/ATD npm run example:portal
```

The script creates only local databases named `bizcore_team_portal_test` and `atd_team_portal_test`, deploys migrations, seeds synthetic records, starts both real Next applications, and runs the connected checks. It refuses remote PostgreSQL hosts. Provider email delivery is disabled. Neither live credentials nor source database access are exposed to the browser.

Open `http://127.0.0.1:3120`. Synthetic staff accounts:

| Account | Role |
| --- | --- |
| `lead@portal.example.test` | Tax Lead |
| `doctor@portal.example.test` | Practitioner on the example lead's team |
| `aide@portal.example.test` | Tax Aide |
| `outsider@portal.example.test` | Unrelated practitioner |

Example-only password: `Portal-Example-2026!`. The standard seeded CEO account is `executive@bizcore.local`, using that same example password in these disposable databases only.

Select Clients & returns and open Morgan Demo's 2026 return. The lead can update fees; the practitioner can record allowed return progress and work with authorized documents. An unrelated practitioner cannot open that return. Create a draft in Email marketing or submit a support question as the practitioner, then reply as the aide. Training and guides contain synthetic published material. Referral invitations produce a shareable source invitation link without sending email.

`npm run verify:portal` runs the same setup and connected tests, then stops both apps. With the example running, `node scripts/verify-team-portal.mjs` verifies desktop/mobile role sign-in and rendered navigation using Chrome. Logs are under `.local/team-portal`; screenshots are under `test-results/team-portal` and excluded from Git. Stop the example with Ctrl+C. Databases are kept for inspection; they can be removed with `dropdb` after stopping the apps.

## Staging rollout boundary

BizCore needs its additive `20261216170000_team_portal_access` migration. ATD needs the companion source code advertising the `staff-portal` resource, `portal.action` and `return.progress` operations; no new ATD migration is required for this portal extension. An older source release yields an explicit setup error, rather than fabricating data or claiming the portal is connected.

The existing BizCore staging grant was connected to the approved live ATD domain in the earlier verification. Shipping source code to ATD's **develop/staging** branch alone does not add endpoints to that live domain. Keep that existing connection intact. Live staging acceptance additionally requires the companion release on the source origin being used, a verified staff grant for each intended account and owner provisioning. A local two-app pass is not evidence that real staff grants or providers are configured in staging.

Native transmission records a workflow event; it does not replace TaxSlayer or file directly with the IRS. External training content/storage, marketing delivery and signature providers still depend on their configured services. The portal is a working first release of those native activities, not a replacement for every source application's editor, upload or reporting feature.
