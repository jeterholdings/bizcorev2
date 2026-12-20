# Personal workspaces and integrations — December 20, 2026

Implements the remaining dashboard, center navigation, profile/time, and integration requests from points 3–6 of the December 18 meeting. The comments, mentions, notifications, history, and review workflows from point 3 are retained and covered by the task regression suite.

## Personal dashboards and navigation

Home and center dashboards now support self-service cards. Select **Start workspace setup** or **Customize my dashboard**, then add, rename, remove, reorder, or resize cards. Data cards support lists, tables, bars, pie charts, and totals. Configure a grouping/X axis, measure/Y axis, included statuses and assignees, center, and minimum value. Notes cards provide editable section text; bookmark cards provide named URL buttons.

Defaults surface open assignments and pending decisions, with content review/revision summaries for Marketing and Executive and recorded commission amounts for authorized Finance users. Values come from the existing authorized workspace snapshot; commission amounts are recorded invoice commissions, not a new per-person earnings ledger. Content approval, scheduling, and publishing continue through the original content workflow.

**Customize sidebar** controls labels, visibility, and order for the current user's authorized navigation. Executives can customize their center shortcuts. Center tools, record links, assignment actions, and decision/report links are available in a header dropdown. Hiding navigation does not revoke access, and customizing it never grants access. Settings and shared tools remain reachable.

Preferences are stored by business and user with optimistic versions. Each user's dashboard stays independent. Revoked center/Finance access is checked again when loading saved preferences; another user cannot edit these preferences through the API.

## Profiles and time notes

Settings includes **Edit my profile** for the signed-in user's display name and job title. Email, access roles, home center, and other identities remain managed through existing account/business controls. Profile updates reject stale values.

Attendance and task timers accept notes. The active task timer has a note field; the clock-in panel has a work-session note. Notes are saved when starting or stopping the relevant session and appear in My work's attendance/time history. Omitting a note when stopping an entry preserves its existing note.

## Zoho Mail

A read-only personal company inbox is available in Inbox, with connection controls in Settings. It supports OAuth consent, reconnecting through disconnect/connect, folder selection, paginated message lists, message viewing, access-token refresh, and local disconnection. Each connection belongs to one user in one business. Message bodies are fetched on demand and are not stored in BizCore. The server sanitizes message HTML with `sanitize-html`, removing scripts, forms, embedded media, images, and navigation attributes. The viewer adds a sandboxed frame and restrictive content policy, with network content and referrers blocked.

An administrator must register a **server-based OAuth client** in Zoho and configure these server variables before live connection:

- `ZOHO_CLIENT_ID` and `ZOHO_CLIENT_SECRET`.
- `ZOHO_REDIRECT_URI`, exactly `https://<your-host>/api/zoho/callback` (HTTP is accepted only on localhost for development).
- `ZOHO_REGION`: `us`, `eu`, `in`, `au`, or `jp`, matching the account's data center.
- The existing persistent `ATD_ENCRYPTION_KEY` in production. Stored OAuth tokens use the existing protected-token implementation with a mailbox/user/business binding.

Request only `ZohoMail.accounts.READ`, `ZohoMail.messages.READ`, and `ZohoMail.folders.READ`. Each user connects their own mailbox from Settings. The OAuth state is short-lived, single-use, and bound to that user's session flow and selected business. Disconnection deletes BizCore's stored credentials; users can separately revoke the app in Zoho Connected Apps.

Provider references: [Zoho server-based authorization](https://www.zoho.com/developer/oauth/web-server-apps/get-authorization-code.html), [accounts](https://www.zoho.com/mail/help/api/get-all-users-accounts.html), [message lists](https://www.zoho.com/mail/help/api/get-emails-list.html), and [message content](https://www.zoho.com/mail/help/api/get-email-content.html).

## Tasks from ChatGPT or other approved tools

Settings includes **Task creation integrations**. Create a named key, copy it once, and configure it as a Bearer API credential in the approved tool. Keys expire after 90 days, support revocation, and inherit their owner's current business membership and task permissions. The stored hash is never exposed as a credential.

Import the schema from `/api/integrations/ai-tasks/openapi` into a ChatGPT Action. Set `BIZCORE_PUBLIC_ORIGIN` to the public HTTPS deployment origin when configuring the action. Creating tasks is marked as a consequential action. The assistant still needs access to the user's source notes/emails through separately authorized sources; this endpoint does not read Gmail, Drive, or meetings automatically.

`POST /api/integrations/ai-tasks` accepts `Authorization: Bearer <key>` and JSON:

```json
{
  "requestId": "meeting-2026-12-18-item-1",
  "title": "Prepare the launch review",
  "description": "Confirm the deliverables discussed in the meeting.",
  "center": "Technology",
  "priority": "Normal",
  "dueDate": "2026-12-23"
}
```

Omit assignee/center to use the key owner's selected-business identity. Managers may provide authorized `assigneeId`/`assigneeIds`. New tasks start in To do and use the existing server-side assignment checks. Keep `requestId` stable across identical retries: concurrent retries return one task, while reusing an ID with different input returns 409. Keys cannot select a different business or accept/review tasks.

## Migration and verification

Apply `20261221090000_personal_workspaces` with `npm run db:migrate`. It adds `WorkspacePreference`, `ZohoMailConnection`, `TaskApiKey`, and task integration request metadata. The migration has been applied locally; live provider credentials are not bundled.

Run `npm run typecheck`, `npm run test:personal-workspace`, `npm run test:tasks`, and `npm run build`. Integration tests use temporary local business/member fixtures and mocked Zoho responses, including consent-state binding, token refresh, and mailbox privacy. UI tests exercise card configuration, charts, bookmarks, sidebar preferences, profile changes, refresh, and the isolated email viewer. No live Zoho mailbox has been accessed by these tests.
