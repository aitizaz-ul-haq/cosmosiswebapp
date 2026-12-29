# Onboarding report history

Investment Managers and Compliance Officers open **Records → Reports** to read the client's complete saved staff report history. **View information** and **View docs** retain their existing scoped submission links and pass-key gates. **Reports** is a main sidebar page immediately above Records for both roles; its **Onboarding history** action also opens the reader while onboarding is in progress, as do phase notifications.

The reader has the same width and height as the Document Viewer: a 1440px maximum width and viewport height minus 24px. A searchable left sidebar lists reports oldest first, with each title above its recorded date/time. Selecting a report updates the right pane directly: title, complete original remarks, then the author's name, designation and recorded date/time, with phase information where applicable. Both panes scroll independently; smaller screens adapt the layout within the same modal. Saved reports are read-only. Pending phase report actions and the existing **Final Onboarding Report** remain available inside the reader.

After final Compliance verification, completed clients leave the IM and Compliance **Clients** and **Onboarding Status** lists and remain in **Records** with their completed status. Visible refresh removes newly completed rows and closes their active details. Shared API data remains available for report history, notifications, submitted information and documents.

## What is recorded

1. **Initial IM report:** the Investment Manager's existing creation remarks, original creator identity/name and submission date. The report is saved with the pending client, rather than borrowing a later assigned manager's identity.
2. **Compliance under-review report:** required remarks when Compliance moves a pending client to Under review. Closing or cancelling the remarks form leaves the status unchanged.
3. **Compliance approval report:** separate required approval remarks when Compliance approves a pending/under-review client for registration.
4. **Phase completion reports:** each newly completed validated phase creates an IM report obligation. The assigned active Investment Manager submits required remarks about that exact completion. Completing later phases does not invalidate an earlier pending report. Re-completing a changed phase creates a new obligation while retaining its earlier report.
5. **IM verification report:** the original IM verification remarks, author and time, including archived reviews after client amendments.
6. **Compliance verification report:** the original final Compliance verification remarks, author and time, including earlier completed onboarding versions.

Existing manually generated IM onboarding reports are included alongside these lifecycle reports. Original IM decisions copied into final reports are deduplicated by their saved request identity. The history does not create substitute remarks or author/date values for decisions that were never recorded.

## Phase notifications and final verification

The client can continue to the next phase while an IM report is outstanding. The IM receives a **Phase completed** notification with the client, phase and report action. The required remarks form is available from Notifications, onboarding history and the final IM verification window. Empty/whitespace remarks cannot be submitted.

Compliance receives a recorded notice when the phase completes and another when the IM submits its phase report. The report notice opens the related report directly. Read/Unread state is saved per staff account and source event, including distinct phases completed at the same time. Notifications refresh while visible; the header checks phase counts when its popover is opened.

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

The verification/Records screenshot generator uses the same intercepted report-history fixture and captures the Reports action, history and retained final report.
