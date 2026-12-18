# BizCore center and navigation scope audit

Date: December 15, 2026. Proposal for review; no application behavior changed.

## Basis and grading

BizCore should organize the essential functions of running a business, with specialist workflows enabled only where relevant. A function can be universal without needing its own department, screen, or formal process.

- **A — Core:** a need inherent in operating a business, even if handled informally by one owner.
- **B — Conditional:** common across industries, but depends on employees, scale, channels, or operating model. Not present in every business.
- **C — Specialist:** tied to an industry, specialist discipline, or particular business model. Not a default module.

These are product judgments, not measured prevalence statistics. “All businesses” includes sole operators, product sellers, service firms, offline businesses, and businesses without employees. A does not mean every business needs every field or action in the existing implementation.

Inventory comes from lib/config.ts, lib/workspace-navigation.ts, app/workspace.tsx, app/operations-workspace.tsx, app/revision-workspace.tsx, and their rendered workspaces. Availability varies by role, center grants, ownership, and industry; this is the combined inventory, not one user's menu. Ordered actions below describe a proposed operating sequence, not a claim that complete workflows already exist.

## Navigation findings

1. The sidebar, grouped view selector, and contextual tabs repeat destinations from the same authorized page list. The December 14 sidebar audit deliberately ensured all selector destinations also had sidebar homes. That solves discoverability but creates the density now being reported.
2. Sidebar “Dashboard” opens “Management Overview.” Overview includes attendance, personal assignments, task/center summaries, and navigation cards; Management Overview includes delivery exceptions, workload, finance, tax operations, and communication widgets. Their scope differs, but summary content and naming overlap.
3. CRM, Finance, Marketing, and planning groups appear inside center navigation. Centers and functional groups compete as ways of describing where the user is.
4. Several screens separate a method or channel from its parent function: email campaigns/templates, content plans/deliverables/calendar, and multiple planning views.
5. Technology assumes software production. Marketing assumes substantial content production. Operations mixes general work with service/tax delivery. HR assumes employees and formal personnel processes.
6. Social Marketing exists in the grouping registry but is not supplied by the current page constructors inspected. Registry entries should not be mistaken for active screens.

Recommendation: one Home per center, with the Executive Home showing the whole business. Move personal attendance and assignments into My work. Sidebar lists centers and a small shared utility area; tabs list the selected center's core functions once. Put channel variants, templates, filters, and optional workflows inside their parent function. Keep a searchable page finder only if useful. Respect existing permissions when reorganizing destinations.

## 1. Executive

Proposed sequence: **review business health → set goals → assign owners/priorities → decide/escalate → review results**.

| Current destination | Central action | Grade | Proposed treatment |
| --- | --- | --- | --- |
| Overview | Review current work and center health | A | Merge business summary into Home; move personal work out |
| Management Overview / Dashboard | Review performance, workload, and exceptions | A | Merge into Home; specialist widgets optional |
| Business Portfolio | Set business targets and success measures | A for targets; B for multiple businesses | Goals belongs here; business switching belongs above centers |
| Money & Investments | Record budgets, revenue, expenses, obligations, investments | A for money; B for investments | Finance owns money records; Executive shows summary |
| Business Strategy | Set objectives, targets, plans, opportunities | A | Keep as Goals & priorities |
| Leadership & Accountability | Assign expected outcomes and review accountability | A for ownership; B for formal leadership reviews | Merge ownership into goals; employee reviews belong in HR |
| Executive Affairs | Record decisions, governance, risks, escalations | A for decisions/risks; B for formal governance | Rename Decisions; link Operations risks rather than duplicate |
| Projects & Initiatives | Plan milestones, budgets, progress | B | Optional project view over shared work |

Suggested core destinations: **Home, Goals & priorities, Decisions**. Performance review can live in Home and shared reporting.

## 2. Operations

Proposed sequence: **define what must be delivered → plan work → assign/schedule → deliver → handle exceptions → improve the process**.

| Current destination | Central action | Grade | Proposed treatment |
| --- | --- | --- | --- |
| Business Operations | Define operating targets and responsibility | A | Refine into Work & delivery |
| Service Delivery | Track client services and cases | B | Broaden core to Delivery; services are one optional model |
| Processes & SOPs | Define repeatable working procedures | A for repeatable processes; B for formal SOPs | Keep Processes with lightweight defaults |
| Meetings | Schedule discussions and record outcomes | B | Calendar event type, not a top-level function |
| Training & Development | Assign learning and evidence | B | HR owns people development; SOPs can link guidance |
| Risks & Issues | Identify, assign, mitigate, resolve exceptions | A | Keep Issues & risks; escalate decisions to Executive |
| Service Workflows | Configure templates and run service cases | B | Optional workflow type within Delivery |
| Cross-center Work | Coordinate dependencies across departments | B | Scope/filter within shared Work |
| Weekly Delivery | Review commitments and delivery progress | A for review; B for weekly cadence | Work review view; configurable cadence |
| Planning Horizon | Plan upcoming priorities over time | A for planning; B for a separate horizon view | Shared planning view, not another module |
| Team Portals | Manage connected tax team portals | C | Tax extension |
| Tax Clients / sidebar Tax returns | Manage tax return work | C | Tax extension; keep separate from general customer records |
| ATD Operations | Operate the ATD source console | C | Connected tax extension |

Suggested core destinations: **Work & delivery, Processes, Issues & risks**. Inventory, purchasing, suppliers, orders, and physical fulfillment are important optional capabilities for relevant businesses; the current service-oriented modules do not fully represent them.

## 3. Technology

Proposed sequence: **list business tools → assign ownership/access → monitor cost and reliability → resolve incidents → manage changes**.

| Current destination | Central action | Grade | Proposed treatment |
| --- | --- | --- | --- |
| Product Portfolio | Track software products, repositories, roadmaps | C | Optional software/product development extension |
| Sprint Planning | Plan timeboxed software delivery | C | Optional planning method inside shared Work |
| Releases & Deployments | Release versions with environment and rollback checks | C | Software extension |
| Bugs & Incidents | Reproduce defects and resolve technical incidents | B for technology incidents; C for software bugs | General support/issues; software-specific fields optional |
| Technical Documentation | Maintain technical references | B | Documents within systems; specialist docs optional |
| Infrastructure | Track providers, environments, costs, renewals | B | Broaden to Tools & systems; software infrastructure optional |

Suggested conditional destinations: **Tools & systems, Access & security, Support & maintenance**. These are proposals, not all implemented capabilities. Technology as currently implemented is not universal. Keep the center available where relevant, with development tools enabled separately. Access control and record protection remain application-wide requirements regardless of whether this center is enabled.

## 4. Marketing

Proposed sequence: **define audience and offer → choose growth activity → prepare materials → execute through relevant channels → measure results**.

| Current destination | Central action | Grade | Proposed treatment |
| --- | --- | --- | --- |
| Brand Portfolio | Define audience, positioning, voice, website | A for audience/positioning; B for multi-brand portfolio/website | Rename Audience & positioning |
| Campaign Studio | Set campaign objectives, channels, budget, targets | B | Growth activities; formal campaigns optional |
| Content Studio | Create channel copy and assets | B | Materials/content workspace |
| Advertising & Growth | Record paid spend and channel results | B | Optional paid channel within growth activities |
| Influencer Marketing | Manage creators, fees, deliverables | C | Optional channel |
| Creative Library | Store assets and rights | B | Materials library, not another main destination |
| Analytics & Insights | Review leads and attributed results | A for assessing acquisition; B for detailed attribution | Results view |
| Content Plans | Plan content production | B | Content planning view |
| Creator Deliverables | Assign and review creator output | C | Optional collaborator workflow within content |
| Email Campaigns | Prepare and send email campaigns | B | Email channel within growth activities |
| Email Templates | Maintain reusable email content | B | Nested resource within email |
| Content Calendar | Schedule content and linked work | B | Calendar view of content |
| Email Marketing | Manage email marketing workflow | B | Consolidate campaign/template entry points |
| Marketing Tools | Access tools and channels | B | Settings/resources within Marketing |
| Social Marketing (registry only) | Organize social channel work | B | No separate default destination |

Suggested core destinations: **Audience & offer, Growth activities, Results**. Materials is conditional. Customer acquisition is broadly fundamental; email, advertising, social publishing, and influencers are not universal. Audience & offer would require refinement beyond the current brand fields.

## 5. HR / People

Proposed sequence when a business has a team: **define roles → recruit → onboard/grant access → manage availability → manage compensation → review/develop → offboard**.

| Current destination | Central action | Grade | Proposed treatment |
| --- | --- | --- | --- |
| Talent Management | Track candidates, roles, hiring stages | B | Hiring; enabled when recruiting |
| Workforce | Manage leave, schedules, attendance | B | People & availability; attendance optional |
| Payroll & Compensation | Record hourly rates, hours, calculations, payment references | B | Compensation with Finance links; current hourly model is not universal |
| Performance & Growth | Rate employees and set development goals | B | Development/reviews, optional formal review cycle |
| Policies & Documents | Maintain personnel policies and revisions | B | People documents; general business documents shared |
| Team (shared destination) | Maintain people, roles, profiles, memberships | B | Single shared people directory; links into HR |

Suggested conditional destinations: **People, Hiring, Availability, Compensation, Development**. HR is not present in all businesses: a sole operator may need none of these. Do not force an employee workflow on contractors or owners. Onboarding/offboarding should connect people records with business access; they are proposed action sequences, not verified end-to-end features.

## 6. Finance

Proposed sequence: **record income/costs → track money due/owed → receive/pay → reconcile → plan cash → review obligations/results**.

| Current destination | Central action | Grade | Proposed treatment |
| --- | --- | --- | --- |
| Finance Register | Record general financial activity | A | Core income/expense records; inspect coverage during refinement |
| Invoices & Reconciliation | Issue invoices, record payments, reconcile | A for payment tracking; B for invoicing | Separate universal money tracking from optional invoice workflow |
| Integration Handoffs | Transfer financial work between systems | B | Nested integrations/status view |
| Tax Finance | Handle tax-related fees, refunds, financial commands | C | Tax extension; not general business tax accounting |
| Money & Investments (currently Executive) | Manage budget, revenue, expense, obligations, investments | A for budget/money; B for investment tracking | One Finance owner; Executive summary only |

Suggested core destinations: **Income & expenses, Receivables & payables, Cash & budgets, Reports**. Recording obligations is core; jurisdiction-specific tax filing and payroll calculations require optional configuration. These destination names describe intended capabilities, not a verified accounting system. Cash sales should not require invoices.

## Shared functions and cross-center destinations

| Current destination | Central action | Grade | Proposed home |
| --- | --- | --- | --- |
| Tasks & Workload | Assign, prioritize, track, complete work | A for work; B for team workload | One shared Work system; My work is a personal view |
| Import Assignments | Bulk-import assignments | B | Action within Work |
| Calendar | View deadlines and scheduled events | A for deadlines; B for calendar use | One shared Calendar with center filters |
| Calendar Planning | Plan scheduled activity | B | Planning mode of Calendar |
| Approvals | Request/review formal authorization | B | Shared queue; decisions linked to source records |
| Inbox | Read/respond to internal messages | B | Shared communications utility |
| Reports | Review results and export snapshots | A for results; B for formal exports | Shared reporting with center-specific views |
| Settings | Configure business, access, preferences | A for configuration | Shared administration; permission-controlled |
| Leads | Track prospective customers and follow-ups | B for a tracked pipeline | One Customers area, prospect stage |
| Clients / Active clients | Maintain customer relationships | A for customers; B for named CRM records | Customers; support product and service buyers |
| Communication Log | Track customer communication history | B | Within customer records |
| Company Communications | Review email, notifications, communication history | B | Shared communications; avoid duplicating log/inbox |
| Integration Controls | Configure connections, permissions, sync | B | Settings → Integrations |

CRM is not a seventh center in the current configuration. Recommendation: make **Customers** a shared domain used by Marketing for acquisition and Operations for delivery. Finance links the same customer records. Decide whether it merits its own center only after agreeing this ownership; avoid separate copies in each center.

## Proposed navigation for review

Business switcher → center selection → one Home and a short set of function tabs. Shared utilities: My work, Calendar, Inbox, Settings; expose approvals as a queue where appropriate. A global Customers destination is justified if customer management is enabled. Reports can be reached from each center's Results view and a shared report library without creating separate report records.

- Executive: Home → Goals & priorities → Decisions.
- Operations: Home → Work & delivery → Processes → Issues & risks.
- Marketing: Home → Audience & offer → Growth activities → Results.
- Finance: Home → Income & expenses → Receivables & payables → Cash & budgets → Reports.
- People/HR, when enabled: Home → People → Hiring → Availability → Compensation → Development.
- Technology, when enabled: Home → Tools & systems → Access & security → Support & maintenance.

These are functional sequences, not a requirement to show every tab at every stage. Only enabled capabilities and authorized actions appear. A universal function can remain lightweight; conditional modules should remain available without crowding the initial workspace. Industry extensions add tax, software development, or creator workflows beneath the relevant function.

## Recommended refinement order

1. Agree on A/B/C boundaries and whether conditional HR/Technology centers start hidden for sole operators.
2. Merge Overview/Dashboard into one Home per center; move attendance/personal tasks into My work.
3. Choose one navigation responsibility per layer; remove repeated sidebar destinations after confirming all authorized functions remain reachable.
4. Consolidate Work, Calendar, Customers, Communications, and Finance records across centers.
5. Collapse Marketing variants into parent workflows; separate general technology management from software production.
6. Move tax and other specialist workflows into optional extensions, preserving data and authorization.
7. Assess missing core workflows against each proposed action sequence before implementing new screens.

No screens, permissions, records, or integrations were changed during this audit. No runtime tests were needed for this documentation-only proposal.
