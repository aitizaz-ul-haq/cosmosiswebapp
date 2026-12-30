# Onboarding report history

Investment Managers and Compliance Officers open **Records → Reports** to read the client's complete saved staff report history. **View information** and **View docs** open the corresponding Information or Documents section directly in the same Portfolio reader, with its existing pass-key gate. They keep the completed client in Records rather than opening an operational client table. **Reports** is a main sidebar page immediately above Records and now contains only the existing Generate/View/Latest manual report actions; Onboarding history was removed from that page. Phase notifications still open their related report history.

Records also has **Portfolio**, a single Reports-sized reader with ordered **Information**, **Documents** and **Reports** sidebar groups and a larger inline viewing pane. It opens with readable report history; the information/document groups require their separate existing pass keys before loading protected data. Original report documents retain their archival binding and require both protected categories. Existing IM data/download permissions and live revocation still apply. Source-list filters and focus are retained when the reader closes.

The reader has the same width and height as the Document Viewer: a 1440px maximum width and viewport height minus 24px. A searchable left sidebar lists reports oldest first, with each title above its recorded date/time. Selecting a report updates the right pane directly: title, complete original remarks, then the author's name, designation and recorded date/time, with phase information where applicable. Both panes scroll independently; smaller screens adapt the layout within the same modal. Saved reports are read-only. Pending phase report actions and the existing **Final Onboarding Report** remain available inside the reader.

The standalone **Reports → View reports** action reads only the client's manually generated reports from the existing `/api/client-reports?profileId=…` API. This reader uses the same 1440px layout and keeps manual reports newest first, selecting the newest report initially. Its searchable sidebar shows each report's title, saved date/time, original Investment Manager and recorded progress. Selecting a title updates the original information, remarks and phase checklist in the right pane within the same modal. Arrow Up, Arrow Down, Home and End select reports; the list and details scroll independently, with a stacked layout on small screens. The report-client table retains its ten-row pagination; the history reader uses one scrolling list without table page controls or a separate Open column. Close returns to the source client list with its filters and focus retained.

In that manual reader, **Contact Investment Manager** addresses the selected report's original author; an empty history falls back to the client's assigned manager. **Contact Compliance Officer** continues to address the company's active Compliance Officers. Contacts use the existing email compose flow and disable when no address is available. **Generate report** and **Latest report** retain their direct form/detail layouts. After saving a generated report, **Back to reports** opens the manual reader.

After final Compliance verification, completed clients appear only in the IM and Compliance **Records** client table. They leave the **Clients**, **Onboarding Status**, **Reports**, **Submitted Information** and **Submitted Documents** client lists, as well as named-client rows on the home dashboard. Visible refresh removes newly completed rows, closes their open operational details and keeps pagination within the available rows. Dashboard aggregate counts/charts and notification history retain their existing completed-onboarding data. Records continues to provide completed-client information, documents, Portfolio and Reports.

The manual Reports list endpoint omits completed clients when called without a profile ID. Authorized per-profile report history remains readable for Records and notification links; removing an operational row does not delete reports, saved answers or files. Document list DTOs include lifecycle status so staff tables can exclude completed rows, while the same authorized data remains available to the protected Records Portfolio reader. Client-role completed-only submitted pages keep their own workflow.

## What is recorded

1. **Initial IM report:** the Investment Manager's existing creation remarks, original creator identity/name and submission date. The report is saved with the pending client, rather than borrowing a later assigned manager's identity.
2. **Compliance under-review report:** required remarks when Compliance moves a pending client to Under review. Closing or cancelling the remarks form leaves the status unchanged.
3. **Compliance approval report:** separate required approval remarks when Compliance approves a pending/under-review client for registration.
4. **Phase completion reports:** each newly completed validated phase creates an IM report obligation. The assigned active Investment Manager submits required remarks about that exact completion. Completing later phases does not invalidate an earlier pending report. Re-completing a changed phase creates a new obligation while retaining its earlier report.
5. **IM verification report:** the original IM verification remarks, author and time, including archived reviews after client amendments.
6. **Compliance verification report:** the original final Compliance verification remarks, author and time, including earlier completed onboarding versions.

Existing manually generated IM onboarding reports are included alongside these lifecycle reports. Original IM decisions copied into final reports are deduplicated by their saved request identity. The history does not create substitute remarks or author/date values for decisions that were never recorded.

## Phase notifications and final verification

The client can continue to the next phase while an IM report is outstanding. The IM receives separate **Phase completed** and **Phase completion report required** notifications with independent read receipts. The required notice opens the current remarks form, which is also available from onboarding history and the final IM verification window. Empty/whitespace remarks cannot be submitted. The expanded inbox also includes assigned-client activity and Compliance account/team/decision updates described in [Internal notifications](internal-notifications.md).

Compliance receives a recorded notice when the phase completes and another when the IM submits its phase report. The report notice opens the related report directly. Read/Unread state is saved per staff account and source event, including distinct phases completed at the same time. Notifications refresh while visible; the opened header bell checks all unread events and pending phase reports.

Final IM verification requires all current recorded phase obligations to be resolved. The verification window lists outstanding reports and opens their forms. After saving, it reloads the current verification state. Normal client phase progression, form validation, document uploads and the existing IM → Compliance verification order remain intact.

An amended submitted phase retains older report history, creates the relevant new completion obligation and restarts verification. Reports for obsolete completions remain historical; only the current validated completion can receive its current phase report.

## Persistence and permissions

`ClientProfile.onboardingReportEvents` is a hidden embedded ledger. Initial submission, compliance decisions and phase completions are appended atomically with their corresponding profile/form changes. Compliance decisions compare the current lifecycle status; form writes retain their existing revision/document/publication checks. Phase reports bind to an immutable completion UUID and use assignment, status, revision and completion checks to prevent stale or duplicate saves. Verification checks the current ledger as well as the existing form/document bindings.

The report history merges that ledger with the existing immutable `ClientReport` snapshots and current/archived IM and final verification records. It preserves the original names and dates rather than replacing them with current account details.

Hidden author/request UUID keys are claimed in the same append through a partial unique company/key index. This rejects concurrent reuse across different clients while allowing identical retries to recover the original saved report. Empty/legacy profiles do not acquire an index claim.

The nested API is staff-only:

| Request | Behaviour |
| --- | --- |
| `GET /api/client-reports/onboarding?profileId=…` | Returns the accessible client, chronological reports, pending phase reports and server time. |
| `GET /api/client-reports/onboarding?tasks=1` | Returns accessible phase tasks and recorded phase notifications. |
| `POST /api/client-reports/onboarding` | Assigned active IM submits `{profileId, completionId, remarks, requestId}`. |
| `PATCH /api/clients?id=…` | Compliance review/approval requires `{action, remarks, requestId}`. |

Authorization checks the persisted active staff role and company. IM history reads use assigned/shared-client scope; phase writes require the current assigned IM. Compliance reads its company records. Client and Super Admin roles cannot call the staff history API. Author identity, role, event timestamps and phase identity come from verified server state. Remarks are trimmed, bounded to 10,000 characters and validated as text; caller-supplied author/date fields are rejected.

Phase notification receipts validate the original persisted event, date, client scope and recipient before saving. Their stable UUID-based source keys distinguish simultaneous phases and remain compatible with the older created/submitted/approved notification receipts.

## Existing data and limits

Legacy initial IM remarks use the existing original creator ID/name snapshot and client creation date. This is the known historical RM-only creation path; no current-assignee identity is substituted. Existing manual reports, final reports and archived verification remarks remain visible.

Mandatory phase obligations start with completion events recorded by this update. Already completed historical clients are not retroactively blocked for phase reports that did not exist. Missing historical compliance decision remarks are not reconstructed.

The embedded ledger refuses additional entries before exceeding 2,000 events or 4 MiB of serialized event data, retaining all prior history. Automatic history archival is not implemented; a full ledger returns an explicit error instead of silently deleting reports or committing a transition without its report.

## Verification

Offline regression scripts use invented accounts/profiles and in-memory database/provider doubles:

```bash
node scripts/check-onboarding-report-history.cjs
node scripts/check-phase-notifications.cjs
node scripts/check-onboarding-persistence.cjs
node scripts/check-onboarding-verification.cjs
node scripts/check-onboarding-amendments.cjs
node scripts/check-onboarding-completion.cjs
node scripts/check-client-reports.cjs
node scripts/check-localization.cjs
node scripts/check-rm-user-guide.cjs
node scripts/check-client-user-guide.cjs
```

Browser suites require an isolated localhost preview with dummy configuration, external Playwright and the fixture JWT secret. Never use the normal port 3000 server or live APIs:

```bash
NODE_PATH=/tmp/cosmosis-status-tools/node_modules BASE=http://localhost:3101 node scripts/check-onboarding-report-history-browser.cjs
NODE_PATH=/tmp/cosmosis-status-tools/node_modules BASE=http://localhost:3101 node scripts/check-onboarding-records-browser.cjs
NODE_PATH=/tmp/cosmosis-status-tools/node_modules BASE=http://localhost:3101 node scripts/check-phase-notifications-browser.cjs
```

The verification/Records screenshot generator uses the same intercepted report-history fixture and captures the Reports action, history and retained final report. The separate manual-report generator, `scripts/user-guide/generate-client-report-screenshots.cjs`, captures the Reports page, sidebar reader, selected details and existing Generate/Latest actions for both staff roles. All screenshot APIs use invented intercepted fixtures.
