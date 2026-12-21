# Custom task statuses — 12/21/2026

Every active workspace member can add and manage custom task statuses beyond the six defaults. The editor supports up to 100 total statuses per business, with custom names, colors, categories, and order. Statuses are shared across the selected business. All members can add, rename, recolor, reorder, and remove unused statuses; no administrator role is required.

## Adding a status

1. Open a task workspace and choose **Statuses** in the toolbar. A task's status dropdown also offers **+ Add / manage statuses**.
2. Choose **Add status**, enter a name such as Testing, Waiting on client, or Ready for delivery, pick a color and category, and use the arrows to set its order.
3. Choose **Save statuses**. New stages are available in task dropdowns, bulk actions, filters, and status-grouped boards/lists.

Custom names can replace default names while retaining lifecycle categories for reporting. Testing can be an In progress status; Waiting on client can be Blocked; Released can be Completed. **Completed** always completes directly. The CEO-review category is a separate explicit submission, and the CEO can complete submitted work. Adding statuses does not make review a prerequisite for completion.

In-use statuses can be renamed without losing task assignments or lifecycle state. Rename changes include archived tasks, so restoring them retains a configured status. Removal and category changes are blocked while a status is in use. Required lifecycle categories, duplicate-name checks, valid hex colors, version checks, business boundaries, and active membership checks remain enforced. Inactive members and people outside the selected business cannot manage its statuses.

Custom ordering is respected in boards and grouped lists even when empty groups are hidden. Commas in custom names work in exact-match filters. No schema migration is needed; statuses continue to use the existing business JSON configuration and version.

Validation: 45 focused checks passed, including a configuration larger than the defaults, the 100-status limit, active membership and business-boundary checks, color and order persistence, custom task transitions, stale versions, archived renames, removal protection, and UI entry points. Production build, TypeScript, and desktop/mobile Chrome checks passed. Run `npm run test:custom-statuses` for the focused feature tests.

The interaction pattern follows configurable names, colors, and lifecycle groups described in [ClickUp's status management documentation](https://help.clickup.com/hc/en-us/articles/6309452618647-Manage-task-statuses), adapted to BizCore's shared business settings and completion/review behavior.
