# Workspace UX standards

## Current role-based navigation — December 15, 2026

The agreed product direction is recorded in [agreed-navigation-and-centers-2026-12-15.md](agreed-navigation-and-centers-2026-12-15.md). This supersedes the earlier navigation pattern below.

Employees enter permitted functions directly from the sidebar. Multiple assigned centers receive collapsible headings. Executives get Home, Goals & priorities, Decisions, and a summary destination for each center, with supporting records available through drill-down. Customers, My work, Calendar, and Inbox are shared entry points where authorized. Profile/settings and authorized business administration live below the main navigation.

Do not restore the center selector, the all-pages workspace selector, or primary destinations as a second tab row. Use `centerFunctionLinks` and `FunctionNavigation` to put secondary existing views/tools inside their parent function. These are presentation helpers, not authorization boundaries: preserve server-side business, record, industry, and action checks.

Employee Home retains clock-in/out and a short personal-priority list, alongside a permitted department summary. Executive Home places decisions and exceptions before business health and center summaries. The former management dashboard is embedded in Home rather than a competing sidebar destination. My work filters assignments to the signed-in user across centers; Calendar combines authorized records with optional center and layer filters. Inbox adds a Notifications view alongside messages.

The first pass reuses existing departmental screens. New capabilities and complete center workflow consolidation are separate phases; labels must not be taken as claims of unsupported payroll, banking, external access automation, or accounting functionality.

Run `npm run test:navigation` for legacy grouping and new role/navigation regression checks. Run `npm run verify:navigation` with the local app running (default http://127.0.0.1:3100; override TEST_BASE_URL) for deterministic desktop/mobile presentation checks using intercepted API fixtures. This verifies presentation, not server authorization. Screenshots and metadata are saved under `test-results/role-navigation/`. The existing database-backed interface suites now follow the role navigation and check assignment delivery, customer workflows, financial screens, tax workflows, and business switching.

## Executive workflow refinement

Use `ExecutiveGoals` for the combined strategy, portfolio-target, and accountability records. Do not restore those legacy modules as separate tabs. Goal definitions remain executive-managed; assigned owners outside Executive use `GoalProgress` through My work and source notifications. Do not expose other Executive records merely to make an assigned goal reachable.

Use `ExecutiveDecisions` for requests, escalations, and recorded executive outcomes. Preserve the distinction between approving a source record and deciding an escalation: an escalation outcome does not resolve or complete its underlying work. Home and Inbox link to those same records. The source brief of a request is not a second queue entry. See [Executive implementation](executive-center-2026-12-15.md).

## Historical navigation pattern (superseded)

The navigation uses three levels: the sidebar for primary destinations, a grouped workspace selector for crossing functional areas, and a short contextual strip for related views. Overview contains Overview and Management Overview rather than every module in the application. CRM, Finance, Company operations, Work and planning, Calendar, Marketing, and center-specific modules have separate contexts. Groups contain only the pages already authorized for the current business and role; grouping never grants access.

Use `WorkspaceNavigation` and `workspaceNavigation` for workspace page navigation. The native selector exposes all available pages in named option groups. Contextual tabs use visible selected states, one keyboard entry point, Left/Right and Home/End navigation, and a single horizontally scrollable row. Do not wrap dozens of modules into a multi-line tab wall or hide authorized modules to make the layout fit.

Shared CSS establishes minimum control heights, consistent tab padding, visible focus rings, stable active borders, wrapping action groups, readable panel descriptions, and contained table overflow. Forms use 16px input text on small screens to avoid browser auto-zoom. Tabs and data tables may scroll horizontally within their containers; the whole page must not. Respect reduced-motion preferences. Mobile navigation has an explicit close control, an outside-click backdrop, expanded/control semantics, Escape support, and a closed state hidden from keyboard navigation.

These shared patterns apply to CRM, Finance, Marketing, team, communications, tax return details, and standard workspace panels. Keep the existing business workflows, source permission checks, consent rules, and financial meanings when refining their presentation. Use established form labels, loading/disabled states, errors and empty states rather than decorative controls that imply unsupported behavior.

Verification: 112 regression checks (including navigation grouping and authorization), TypeScript, production build, and the browser checks in `scripts/verify-workspace-ux.mjs`. The browser check covers 1440px desktop and 390px mobile, keyboard selection, Overview density, CRM/Finance/Marketing contexts, mobile menu closing, and page overflow. Screenshots and recording are generated under `test-results/workspace-ux/` and excluded from Git.

## Sidebar destination audit — December 14, 2026

Every authorized workspace-dropdown destination now also has a sidebar home. Integration Controls is grouped under CRM for the business owner, alongside explicit Active clients, Leads, return, and service links. Finance, company operations, planning, marketing, and center-specific modules use expandable sidebar groups. Opening a destination through the optional view selector expands its sidebar group and selects the matching link; Overview no longer appears selected for unrelated modules. Groups retain manual disclosure state during workspace refreshes and reset with business/center changes.

The sidebar and selector derive destinations from the same authorized page list and shared grouping registry. New authorized modules receive a center-specific sidebar home automatically, preventing another dropdown-only destination. General businesses omit tax-only links, including the legacy ATD Operations entry. Existing API permissions remain unchanged.

Verification: `scripts/verify-sidebar-audit.mjs` checks complete destination coverage across all seven seeded roles and 13 authorized role/center combinations, owner-only CRM controls, general-business tax exclusions, and mobile navigation. Screenshots and verification metadata are written to `test-results/sidebar-audit/`. Unit coverage checks that Integration Controls belongs to CRM, no authorized destination is lost, and absent owner/industry destinations are not introduced.

## Operations workflow refinement

Use Work & delivery for assignments, projects, and delivery; Processes for reusable published instructions and their execution history; Issues & risks for responses and source-linked escalations. Keep planning and service tools subordinate to delivery. Preserve legacy project IDs and shared task identity. Process runs retain their starting revision, instructions, roles, documents, and checklist; later source edits must not rewrite active runs. Checklist evidence and review use the shared assignment workflow. See [Operations implementation](operations-center-2026-12-15.md).

## Remaining function workspaces

Marketing uses Audience & offer, Growth activities, and Results; channel tools stay subordinate. Finance distinguishes earned/incurred records, balances, cash, budgets, and separately identified invoice workflows. People combines working profiles and existing accounts, keeping hiring, availability, and compensation in their own functions. Technology manages tools, external access/security, and support/maintenance. Shared function panels use consistent padding and retain source identity.

Owner configuration narrows role access rather than granting new roles. Disabled optional capabilities retain authorized history while blocking new actions, and outstanding work must be surfaced before disabling. New forms derive their center from the requested module; do not assume every draft is Marketing. Optional person-account linkage must remain optional. General-business settings omit tax-only connection controls. See [remaining center implementation](remaining-centers-2026-12-16.md).
