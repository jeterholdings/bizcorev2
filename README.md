# BizCore

A Next.js / TypeScript business workspace backed by PostgreSQL and Prisma ORM. The five supplied HTML prototypes informed the navigation and domain forms; their isolated browser storage and mock metrics have been replaced with shared server data.

## Run locally

Requirements: Node.js 22.12+ and PostgreSQL 18 (or Docker).

```sh
npm ci
cp .env.example .env
bash scripts/database.sh start
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://127.0.0.1:3000. The local PostgreSQL cluster lives in `.local/postgres`, listens only on `127.0.0.1:54329`, and is independent of any other PostgreSQL installation. The shell script uses local trust authentication, suitable only for this isolated development setup. Adjust the username in `DATABASE_URL` when using a different OS account. Stop the database with `bash scripts/database.sh stop`.

Docker alternative: stop the local cluster first, set `POSTGRES_PASSWORD`, run `docker compose up -d`, and use `postgresql://bizcore:YOUR_PASSWORD@127.0.0.1:54329/bizcore?schema=public` in `.env`. Then migrate and seed.

For a production build: `npm run build` followed by `npm start`. A persistent PostgreSQL connection is required at runtime.

## Local test accounts

In local development, choose a role under **Test accounts** on the sign-in page to open its workspace. Team Member is a separate role, and its test account belongs to Technology.

All seven accounts initially use **`BizCore-Test-2026!`** (configured through `SEED_PASSWORD`). Change passwords in Settings when needed. The seed is idempotent: it does not reset an existing account or overwrite its password.

| Email                    | Role               | Home center |
| ------------------------ | ------------------ | ----------- |
| executive@bizcore.local  | Executive          | Executive   |
| operations@bizcore.local | Operations manager | Operations  |
| technology@bizcore.local | Technology lead    | Technology  |
| marketing@bizcore.local  | Marketing lead     | Marketing   |
| hr@bizcore.local         | HR manager         | HR          |
| finance@bizcore.local    | Finance manager    | Finance     |
| member@bizcore.local     | Team member        | Technology  |

The names are local testing identities. Seeded businesses come from the prototypes. No operational tasks, payroll payments, analytics, or performance outcomes are fabricated. All dashboard counts are calculated from saved data.

## Connected workflows

- **Identity and access:** scrypt password hashes, opaque server sessions with hashed tokens, HttpOnly / SameSite cookies, 24-hour expiry, login throttling, disabled-account enforcement, session revocation after account changes, and server-side authorization on every request.
- **Executive:** visibility into all centers, team creation and role management, task assignment and acceptance, business directory management, approvals, strategy, finance records, project records, and reports. The executive overview aggregates tasks across all centers.
- **Operations:** coordinates work across Operations, Technology, and Marketing; cannot access HR or executive records. Includes Work & delivery, Processes, and Issues & risks. Calendar owns meetings; training remains deferred. Authorized legacy project records remain accessible through Operations.
- **Technology:** product portfolio, sprints, releases, bugs/incidents, documentation, and infrastructure registers, plus team assignments and workload.
- **Marketing:** brands, campaigns, content, advertising, partners, creative asset links, and measured analytics records.
- **HR:** team directory and individual-contributor provisioning, recruitment records, workforce schedules/leave/attendance, compensation and payroll calculations, performance reviews, and policies. HR records identify the employee separately from the accountable HR owner. Gross pay is calculated from rate × hours. Leadership role changes require the executive.
- **Individual contributors:** see their assigned or self-created tasks and their own center records. They can post task updates, provide evidence, track time, submit for review, and communicate across teams. They cannot reassign a manager's task, change its scope, or accept their own delivery.
- **Approvals:** a record submission locks the source record, reaches the selected executive, and writes the decision back to the source. Decisions require rationale and notify the requester. Approved records remain locked; rejected records may be revised and resubmitted.
- **Communication:** task discussions, notifications, and private team messages with read receipts share database identities. The client refreshes shared state every 12 seconds and immediately after its own writes.
- **Tracking:** task lists, status boards, estimates vs weekly capacity, due-date calendars, actual start/stop timers, task completion reports, CSV export, and a server-recorded activity register.
- **Consistency:** task and record versions reject stale edits. Approval decisions are transactional and cannot be applied twice. Records can be archived and restored instead of deleted.

## Test a cross-role workflow

1. Sign in as executive and create a Technology assignment for Alex Davis. Add an outcome, target date, priority, and estimate.
2. Use another browser profile to sign in as `member@bizcore.local`. The assignment and notification appear there. Open the task, post an update, and use the timer.
3. Update the assignment to **In review** with an evidence URL. The executive receives a notification and can **Accept delivery**.
4. Sign in as marketing, create a campaign with a budget and target, and use **Request approval**. The record becomes locked.
5. As executive, review Approvals and approve or reject with a rationale. The marketing source record updates and the requester receives a notification.
6. Send a team message to another role. The recipient can reply and mark it read. The sender sees the read receipt.
7. As HR, record a payroll calculation for an employee. Technology and Marketing cannot read it, including by calling the API directly.

## Verification

Start the application and PostgreSQL, then run:

```sh
npm run typecheck
npm test
npm run build
```

The API suite covers all seven logins, cross-role task assignment, notification delivery, unauthorized reads/writes, reassignment restrictions, stale updates, discussions, time tracking, delivery review/acceptance, confidential HR records, approval locks and decisions, private messaging/read receipts, team account lifecycle, field validation in every center module, cross-origin requests, and audit metadata.

The DOM component integration test exercises actual rendered forms against the running API: executive login → assignment to employee → employee review submission → executive delivery acceptance → HR form access. Tests create clearly identified temporary records and remove their own records afterward. They do not reset the database. Use a dedicated development database. `TEST_BASE_URL` configures the API test server; interface tests target port 3000.

Browser-based visual acceptance has not been completed because the computer-use browser host was unavailable in this environment. Component tests do not validate pixel layout.

## Integration boundaries

Internal role communication is implemented. BizCore records social publishing and ad activity carried out in the external tools. Bank and payroll transfers, live calendar synchronization, and third-party accounting remain outside this app. See Marketing and planning below for email provider configuration and calendar imports. Generic service evidence supports authenticated private uploads persisted in PostgreSQL (up to 3 MB per file). Corresponding external-service forms record plans, calculations, references, and externally hosted creative assets; they do not pretend to publish content, transfer money, send email, or import live metrics. Payroll calculations exclude tax, deductions, overtime rules, and disbursement. Recruitment records do not automatically create employees; provision users through Team.

This is a locally runnable operational implementation, not a claim that every specialized production requirement in the reference packages is implemented. Production rollout needs real organization policies, provider credentials and integration choices, hardened database credentials, HTTPS, backups, a deployment target, and removal or rotation of local testing accounts. Executives own separate business portfolios; explicit per-business memberships isolate staff and operational data. The reference businesses belong to the local executive account. There is no public SaaS signup or billing system.

## Structure

- `app/workspace.tsx` — role-aware application UI and center forms
- `app/api/[...path]/route.ts` — authenticated HTTP API
- `lib/service.ts` — authorization, validation, and workflows
- `lib/config.ts` — role policy and center field schemas
- `lib/db.ts` — Prisma PostgreSQL adapter
- `prisma/schema.prisma` and `prisma/migrations/` — database schema and versioned migrations
- `prisma/seed.ts` — local identities and reference business directory
- `tests/` — API and rendered component acceptance tests

Framework conventions follow the [Next.js App Router documentation](https://nextjs.org/docs/app/getting-started/installation).

## Revisions from recent meetings

The [December 9 revision review](docs/revision-review-2026-12-09.md) maps the Circleback decisions from November 25–December 9 to the specific gaps implemented. Business Doctor is excluded per the user's instruction.

New shared capabilities include a business-scoped CRM, private service evidence, generic reusable workflows, marketing creative review/scheduling/publication records, an influencer register, Finance invoice reconciliation and commission records, executive-controlled multi-center grants, standalone attendance, weekly delivery snapshots, and a 1/6/12-month planning horizon. Nicole's local testing account can switch between Marketing and Finance; the Finance tester uses `finance@bizcore.local` with the same initial testing password.

After pulling the changes, run `npm run db:migrate`, `npm run db:seed`, and restart the Next.js server so it loads the regenerated Prisma client. The seed adds no client cases, workflow definitions, or financial transactions. Existing creator records migrate to Influencer Marketing. Existing accounts retain their passwords.

Provider configuration and status-event schemas are documented in [integrations.md](docs/integrations.md). No live external service is configured. `npm run test:revisions` checks the added workflows, and `npm test` runs the regression, revision, and rendered-interface suites.

## Business workspaces and team access

Use the **Business workspace** selector above the center selector to switch between authorized businesses. Every business has its own team and operational records. A role or center grant in one business does not carry into another.

As the business owner:

1. Create a business under **Settings → Add business**. New executives without a business see a first-workspace setup screen.
2. Select the business and open **Team**. **Add team member** creates an account with access to that business only.
3. To give an existing person access to another business, select that business, open **Team → Business access & team roles**, and enter the person's exact account email. Choose their role, home center, and any additional centers for this business.
4. Use **Edit access**, **Revoke**, or **Restore** in that panel to manage that membership. Revocation takes effect on subsequent API requests even with an existing session, stops active clocks/timers for that business, and leaves other memberships and historical records intact.

The local test accounts all have explicit America's Tax Doctor memberships. Operations, Technology, and the individual contributor also belong to JETER Technologies, so the two workspaces have different teams. The local executive owns the seven reference businesses. Seeding never reactivates revoked memberships or overwrites their roles. No membership is inferred merely from working for the same executive.

Assignments, records, CRM, workflows, files, approvals, messages, notifications, finance, attendance, audit history, and weekly reports are scoped on the server to the selected business. Users cannot move an existing record between workspaces or assign work to someone outside that business. Staff with no active business membership see an access-request explanation rather than operational data. Existing-account credentials remain controlled by the account's managing executive; membership access is controlled by each business owner.

The [business workspace notes](docs/business-workspaces.md) describe API scoping, migration behavior, and isolation testing. Run `npm run test:businesses` for the cross-business acceptance suite.

## America’s Tax Doctor overview

The business owner can connect ATD in **Settings** and open **Executive → ATD Operations** to monitor clients, onboarding, applications, and return status. Connections use encrypted scoped tokens and separate business mappings. No sample ATD records are shown when disconnected. See [ATD setup and security](docs/atd-integration.md) for production configuration, refresh jobs, and live verification. Run `npm run test:atd` for the local bridge contract suite.

ATD Operations also includes the [read-only CEO dashboard](docs/atd-ceo-dashboard.md): annual financial cards and fee breakdown, current workspace totals, team performance, priorities, meetings, activity and financial records. Connect the Executive's own mapped CEO grant in Integration Controls with `tax.ceo.read`; the ATD deployment must advertise `ceo-dashboard`. Existing legacy connections are preserved. Run `npm run test:ceo` for synthetic contract, access and interface verification.

## Deployment pipeline

The [deployment guide](docs/deployment.md) describes the separate `staging` and `main` Vercel deployments, isolated PostgreSQL databases, staging test users, production bootstrap, CI checks, and promotion process. Local secrets and deployment credentials remain excluded from Git.

## Lead pipeline and client management

The first implementation increment from the [December 11 pathway](docs/bizcore-implementation-pathway-2026-12-13.md) separates **Leads** and **Clients** in Executive, Operations, and Marketing. Leads include stage, owner, source, follow-up timing, search, and an assigned-to-me filter. Open a relationship to update its pipeline, record communication, or edit the profile. Lost leads require an outcome reason and can be reopened.

Operations and executives can **Convert to client**, select a service workflow and owner, and create the client handoff in one transaction. Repeated conversion does not create another case; stale edits are rejected. Existing clients can be added directly by service operations staff. Marketing can qualify leads and view permitted client information but cannot convert leads or open service cases. Converted pipeline history is retained; archive the profile to close that relationship.

Run `npm run db:migrate` and restart the application after upgrading. The additive migration retains current contacts and backfills New/Lost pipeline entries only for existing Lead/Closed contacts. Business setup stores stable tax/general industry keys while retaining the original industry label. `npm run test:leads` covers isolation, concurrent conversion, rollback, and migration backfill. Detailed tax return actions remain dependent on source APIs; the connected finance implementation is described below.

## Connected operational platform

The remaining BizCore phases are available through **Tax Clients**, **Tax Finance**, **Team Portals**, **Company Communications**, **Management Overview**, and owner-only **Integration Controls**. See [activation, behavior, and integration boundaries](docs/operational-platform.md). Tax preview and finance processing default off; enable them for the selected business after configuring the source grant and access.

The finance adapter uses ATD main’s existing paginated accepted-return feed and exact confirmation payloads. It preserves invoice history, separates deposit/reconciliation/payout/referral records, and does not automatically retry ambiguous financial outcomes. No transfers are initiated. Portal mappings and handoffs remain local pending source support. Detailed tax edits, compliance/signature/transmission actions, source invitations, and remote transactional email require [new ATD contracts](docs/atd-source-contract-requirements.md); those actions are explicitly unavailable.

Run `npm run test:operations` and `npm run test:operations-ui` for focused verification. Both also run under `npm test`. No live provider or production scheduler is configured by these changes.

## Marketing and planning workflows

- **Marketing → Content Calendar** opens a Sunday-to-Saturday week, with a month view for longer planning. Draft more than one post per day, select multiple platforms, assign a content pillar, and save captions, hashtags, creative and design links, CTA, and expiry. Connect posts to a campaign or date-range plan. Submit the plan or an individual script or creative to an executive or Operations reviewer. For finished creative, the reviewer confirms the CTA and lead-magnet link before approving. Record social scheduling and publication after they happen in the external tool.
- **Marketing → Campaign Studio / Influencer Marketing** opens related posts, brand assets, creator terms, deliverables, and recorded payments in the same side panel. Use the approval flow for creator rates.
- **Marketing → Email Marketing** has campaigns, reusable templates, desktop and mobile previews, subscribed audiences, and per-recipient delivery history. Only an executive can approve and queue a campaign. A Marketing manager can send a preview to their own account address. Use the audience CSV import for TaxCore contacts. The optional scoped audience endpoint accepts contact name, email, and explicit marketing consent. See [integration setup](docs/integrations.md) for email delivery, TaxCore audience intake, and the scheduler.
- **Operations → Cross-center Work** shows the assignments the operations manager is authorized to see. **Import Assignments** includes the Technology prototype’s 18 assignments with their source owner and status. Confirm the assignee before import, or load a CSV using the columns shown in the workspace. Reimporting the same source row skips duplicates.
- **Calendar Planning** creates recurring dates with preparation deadlines and imports selected dates from an iCalendar export. Events appear in Work Calendar, Planning Horizon, and the Marketing calendar. The workspace job creates an in-app Thursday reminder for people with open assignments due that week.

Run `npm run test:planning` with the app and the isolated test database running for the planning and Marketing acceptance flow. Set `BIZCORE_EMAIL_TEST_URL=http://127.0.0.1:3907/emails` on the local staging-mode application and the test process to exercise scheduled sending and unsubscribe against the test's loopback receiver.

## Connected ATD v2 workspace

The [connected verification report](docs/connected-atd-verification-2026-12-13.md) describes the operational extension to the legacy boundaries above. Verified per-member grants enable live return details and source actions, staff visibility, notification controls, and v2 finance transport. Source permissions and workflow rules remain authoritative. Run `npm run test:connected` against two isolated local apps; `npm run test:video` records the browser demonstration. ATD PR #135 and reviewed migrations are required before production activation.

### Executive center refinement — December 15, 2026

Executive Goals & priorities combines business strategy, targets, and accountability records with measurable outcomes and links to delivery work. Decisions combines approvals, escalations, and recorded outcomes; Home and Inbox open their original records. Assigned goal owners can report progress through My work without receiving Executive access.

Apply pending migrations with `npm run db:migrate` and restart the app before using this version. See [Executive implementation and verification](docs/executive-center-2026-12-15.md). Run `npm run test:executive` against a migrated test database, and `npm run verify:executive` with the local app running for desktop/mobile presentation checks.

### Operations center refinement

Operations has three daily functions: **Work & delivery**, **Processes**, and **Issues & risks**. Projects use milestones with prerequisites and existing assignments. Published processes launch shared assignments with saved instructions, revision, and ordered evidence checklists. Issues link to affected work and executive decisions without duplicating or closing their sources.

Apply pending migrations with `npm run db:migrate` and restart the app. Run `npm run test:operations-center` against a migrated test database and `npm run verify:operations-center` with the app running at `http://127.0.0.1:3103`. See [Operations implementation](docs/operations-center-2026-12-15.md).

### Remaining centers and workspace controls

Marketing, Finance, People / HR, and Technology now have their agreed function workspaces. Owner settings configure optional capabilities and narrower member action/scope permissions. People profiles can exist without logins; hiring preserves its candidate source. Finance separates earned/incurred amounts, outstanding balances, and cash movements.

Apply pending migrations and restart before use. Run `npm run test:centers` for the new server/model checks and `npm run verify:centers` for five-role desktop/mobile presentation checks. See [implementation details and operational boundaries](docs/remaining-centers-2026-12-16.md).

### Tax meeting completion

The existing tax workspace, finance synchronization, and staging ATD connection are preserved. Submitted intake references can route through the existing Team Portals inbox with source-confirmed receipts. Company activity can discover additional ATD delivery pipelines and tenant email pause controls without adding navigation destinations. Companion source deployment and explicitly verified v2 member grants are required for those operations; the existing legacy connection is retained. See [completion and rollout notes](docs/tax-meeting-completion-2026-12-16.md).

The role-based tax staff workspace is available at `/team`. See [team portal setup, synthetic example and rollout boundaries](docs/team-portal-2026-12-16.md).

### Native marketing funnels

Marketing specialists can build and publish landing pages, capture consented leads, deliver a lead magnet, tag CRM contacts, configure nurture emails, and accept native consultation bookings that stop pending follow-ups. See [setup, operation, and training](docs/marketing-funnels.md). Run `npm run test:funnels` for integration checks and `npm run verify:funnels` for the recorded browser walkthrough.
