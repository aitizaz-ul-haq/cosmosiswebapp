# Internal notifications

Investment Managers receive notifications for their currently assigned clients and for Compliance actions affecting their own account or teams. Open **Notifications** to search the history and filter by field and Read/Unread. Select a title/date/client-or-IM entry on the left to read its complete message, original remarks and sender/recipient information on the right. The footer shows the recorded sender, the affected client for client-related messages, and the recipient once with their role. It contains no dashboard or company block. Missing sender identities are labelled with a known role or Unavailable; timestamp-only historical completion notices do not establish who verified the client. Read status is saved only after confirmation; errors offer Retry. Phase-report and history actions remain inside the reader.

Each sidebar title has a read/unread icon in its top-right corner. The date, client or manager name and sender-role badge share one line beneath it. The badge identifies Client, Compliance Officer or IM from the recorded sender or a known event source; unavailable historic senders remain labelled Unavailable. Long metadata uses ellipsis, with the full values available in the message pane and tooltips.

One account-scoped dashboard provider refreshes the read-only `GET /api/notifications` feed every five visible seconds and on focus/activity refresh events. The feed combines scoped legacy activity, source events, current phase obligations and read receipts without dispatching scheduled credential mail. The header bell shows six compact title/short-description previews and **View all notifications**. Clicking a preview opens that specific reader message.

The first successful load establishes the existing history. Later unseen unread events display title-only translucent alerts below the header username across dashboard pages. At most six display together, alternating application green and purple; queued events fill freed positions. Alerts expire after eight seconds, pause while hovered/focused, and can be dismissed or clicked to open the matching message. Account changes clear the stream. These are application notifications; no email or push delivery was added.

| Source | Recorded activity |
| --- | --- |
| Client prerequisites | Charges and Regulatory Information and Terms and Conditions each record their first end-of-reader milestone. |
| Client phases | Opening an available draft phase records its first start. Completing a subsection records its phase, subsection number and title. An unchanged repeat is quiet; genuinely completing an invalidated subsection records a new event. |
| Client documents | A successfully committed upload records its original filename and document category. Failed uploads, individual chunks, cancellations and completed-session retries do not create notifications. |
| Client submission | Final submission and actual submitted-answer amendments are recorded. Draft autosaves do not send a notification for every field change. |
| Phase completion | The existing durable completion event remains. The IM receives a distinct **Phase completion report required** notice with **Submit report** while the obligation is pending. Submission creates the existing Compliance report notification. Both original notices retain independent read state. |
| Compliance decisions | Approval and under-review events include the original officer, remarks and date, with a link to that client's report history. Existing final onboarding-completed notices remain available. |
| IM access | Every actual change to activation, information/documents, downloads or Add clients records exactly which permissions were enabled or disabled. No-op saves and stale attempts do not notify. A deactivated account can read retained notices after reactivation. |
| Teams | Added/removed membership, assigned/removed leadership and changes to an existing team record affected recipients and the team name at that time. |

Client and upload events commit in the same `ClientProfile` update as their source changes. Permission changes append to the target `User`, and team changes append to `Team`. Each source has a hidden `internalNotificationEvents` array containing a UUID, original actor/recipient, server timestamp and limited event metadata. Revision, assignment and observed-ledger-length guards prevent notifications from a losing concurrent mutation. Prerequisite/phase reader milestones use the authenticated client's `/api/client-onboarding/activity` endpoint, with strict activity keys, current lifecycle/phase validation and atomic deduplication. They record a client-reported reader milestone rather than proof that legal content was understood.

Team deletion retains a soft-deleted record so its history remains readable. Active lists, mutations and new team assessments exclude `deletedAt` records; original assessment history and retry identity remain usable. Deletion releases the active unique team name by replacing only its internal name key. No existing indexes need to be dropped.

`GET /api/client-reports/onboarding?tasks=1` returns the expanded scoped notification feed alongside existing phase obligations. New internal rows use `internal:<type>:<UUID>` keys. `PATCH /api/notification-reads` supports these events, including account/team notices without a client profile. It resolves the original event for the current account before writing an account/company-scoped receipt; client-supplied actors, dates, recipients and arbitrary keys cannot create a receipt. Required-report prompts use their own `onboarding:phase_report_required:<UUID>` keys. Existing receipt identities remain valid.

The granular client feed requires current assignment and the event's recorded recipient; shared-only managers do not receive it. Existing company Compliance phase notices and legacy assigned/shared activity retain their scopes. The feed exposes titles, safe metadata and decision remarks, never saved answers, document URLs/bytes or account secrets. Events remain independent even when they share an exact timestamp. Historical Compliance decisions can be read from their existing ledger; earlier unrecorded reader, permission or team milestones are not invented.

Each source ledger is bounded at 2,000 events and 4 MiB. A new event exceeding either limit rejects the associated mutation with `INTERNAL_NOTIFICATION_HISTORY_FULL`; automatic archival is not implemented. Existing history is not silently discarded.

Offline checks use invented model/provider doubles:

```sh
node scripts/check-client-activity-notifications.cjs
node scripts/check-internal-notification-producers.cjs
node scripts/check-internal-notifications.cjs
node scripts/check-document-storage.cjs
node scripts/check-phase-notifications.cjs
node scripts/check-onboarding-report-history.cjs
```

Browser checks require an isolated localhost preview with the fixture JWT secret and externally installed Playwright:

```sh
NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 node scripts/check-client-activity-browser.cjs
NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 node scripts/check-internal-notifications-browser.cjs
NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 node scripts/check-phase-notifications-browser.cjs
```
