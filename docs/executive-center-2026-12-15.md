# Executive center refinement

Implemented December 15, 2026, following the agreed navigation-first rollout.

## Result

Goals & priorities now combines the former strategy, business-target, and accountability records. Executives can define measurable outcomes, accountable owners, deadlines, priority, status, and reported progress; link existing assignments and initiatives; inspect supporting delivery; and archive/restore eligible goals. Filtering covers search, status, priority, and owner. Existing IDs, modules, and fields are preserved. Reviewed records remain locked under the existing approval rules.

An assigned owner outside Executive receives access to their own goal through My work and its notifications, without gaining access to the Executive center or other goals. Their progress action changes only the reported percentage, checks the record version, and notifies the goal creator. Definitions remain executive-managed. Reporting 100% does not automatically mark an outcome complete.

Decisions combines approvals, escalations, open executive matters, and recorded outcomes. Filters cover type, status, center, and assigned reviewer/owner. A source brief linked to a request does not become a second queue item. Executives can record an outcome with rationale and a source record or assignment. Requests retain the existing reviewer authorization, rationale, single-decision checks, and content-specific verification rules.

Approvals lock and update a record's approval status. Escalations and other decision requests retain their source context without approving, completing, or resolving the underlying work. Source assignments remain editable through their normal delivery workflow. Home and Inbox link to the same request, goal, or assignment rather than creating copies.

## Data and authorization

- `goals`: executive-only definition changes; validates measure, target, deadline, active owner, linked work, allowed module, and optimistic version. Uses the existing record storage and audit path.
- `goal-progress`: executive or assigned owner only; accepts a percentage and version, rejects definition changes and closed/review-locked goals, preserves the rest of the record.
- `executive-decisions`: executive-only recorded outcomes and rationale, with validated supporting sources.
- `approvals` / `decisions`: existing request/review actions extended with type, priority, originating center, and optional source assignment. Only the assigned authorized reviewer can decide a pending request.
- Goal links and decision sources are validated against the selected business and the actor's record/task access. Merely supplying an ID cannot add access.
- Notification source fields are optional and retain history when a source is deleted. Existing title-only notifications are not backfilled by matching text.

Two additive migrations add decision metadata/source assignments and goal/approval notification links. No existing records are converted or deleted. Run `npm run db:migrate` against the intended database before starting or deploying this version, then restart the app to load the regenerated Prisma client. The verification database was disposable; the existing local database was not migrated.

## Verification

- Executive server suite: validation, cross-business IDs, stale writes, legacy record preservation, assigned-owner visibility/progress, source status semantics, reviewer permissions, duplicate decisions, and source-linked notifications.
- Executive interface suite: combined legacy goals, linked goal creation, queue deduplication/history, exact Inbox navigation, Home review, and employee progress access.
- Existing workflow, revision, business isolation, interface, and operational interface suites: 65 checks passed against the disposable migrated database.
- Navigation and interface regression checks: 23 checks passed.
- Production build and TypeScript checks passed.
- `npm run verify:executive`: fixture-based desktop/mobile Chrome verification, including form submission, recorded outcomes, source navigation, no horizontal page overflow, modal positioning, and Escape. Screenshots and metadata are in `test-results/executive/`. These presentation fixtures do not replace the server authorization suite.

`npm run test:executive` runs the server and interface suites. The server suite requires a migrated local test database; it creates and removes its own business fixtures.
