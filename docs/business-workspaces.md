# Business ownership and membership

A business is an access boundary. Its owner can operate several businesses, each with a different team. Staff can belong to several businesses through explicit memberships, with different roles and additional center grants in each one.

## Access model

`Business.ownerId` identifies the owner. Ownership grants access to that business and its management controls; an executive account has no automatic access to another executive's portfolio.

`BusinessMembership` associates a user with one business and stores `role`, `center`, `centerAccess`, and `active`. The authenticated account is resolved into that membership's role for each request. Working for the same executive does not itself grant membership in all of that executive's businesses. The owner always retains access to their own business.

The Team access panel can grant, edit, revoke, and restore an existing account's membership by exact email. Add team member provisions a new account and a membership in the selected business. A shared account's original managing executive retains control of its account credentials. A different business owner can manage that person's membership in their own business but cannot change the shared account's password or profile through that business. HR can provision ordinary team accounts and manage eligible staff profiles in its own business, but cannot grant additional business access or take over existing login credentials.

Revocation is checked on every request and does not rely on signing the person out. Their other memberships remain valid. Running attendance and task timers in the revoked business are stopped. History is preserved; the remaining team can still identify former members on historical work.

## Request scoping

The client sends `X-BizCore-Business` with JSON API requests and file uploads. Authenticated file downloads also accept `?businessId=...`. An absent selection chooses the first authorized workspace; it never means all businesses. Business lists contain only owned businesses and active memberships.

`withBusiness` validates ownership/membership and establishes request-local context with Node AsyncLocalStorage. The domain service then checks direct record targets, parents, assignment owners, recipients, and reviewers against that context before changing data. Record IDs and forged body `businessId` values cannot bypass it. Center permissions are evaluated after business authorization.

All operational queries filter by the selected business, directly or through their parent task/contact/case. Messages, notifications, audit entries, standalone approvals, attendance, reports, and outbound handoffs carry business identity explicitly. Report snapshots and exports come from the same scoped queries. Invoice references are unique per business. Businesses can share a display name if owned by different executives.

The asynchronous UI reload uses a request version to discard stale responses while switching businesses or accounts. Changing businesses closes open editors and resets center/navigation state. A revoked selection falls back to another authorized business, or an empty-access screen when none remain.

## Migration and local testing

The migration claims the original portfolio only if exactly one active executive existed before migration. If ownership was already ambiguous, unowned businesses are retained but inaccessible until ownership is explicitly assigned by an administrator. Existing tasks/records with no business identity and legacy messages/audit entries without a provable parent remain unscoped and are excluded from normal business views. They are not guessed into a business or deleted. Parent-linked approvals, task notifications, and invoice/case handoffs receive their parent's business identity.

Local test accounts are explicitly granted access to America's Tax Doctor. Operations, Technology, and the individual contributor also have JETER Technologies memberships. Roles and revoked memberships are preserved by repeated seeding. These sample memberships demonstrate separate teams without fabricating operational records.

## Verification

`npm run test:businesses` provisions disposable businesses for two executives and checks portfolio isolation, separate teams, overlapping membership, independent roles, direct-ID attacks, payload tampering, cross-business assignments/communication, invoice namespaces, private evidence, attendance/report boundaries, and revocation through existing sessions. It removes its fixtures after testing.

The rendered interface suite also creates a business, grants an existing teammate access, signs in as that teammate, and verifies that switching business changes the visible task list. Production deployment still requires HTTPS, backups, private persistent file storage, and organization-specific account recovery policies.
