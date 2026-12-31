# agent.md — Cosmosis web app: architecture, conventions and change log

This file is the hand-off for any AI coding agent (Codex, Copilot, etc.) working on this repo.
Read sections 1–9 before changing anything. Section 10 lists what was changed recently, section 11
lists known problems. Everything here was verified against the code unless marked *(not reviewed)*.

Last updated: 2026-12-31. Repo: `aitizaz-ul-haq/cosmosiswebapp`, branch `main`.

**Standing user instruction:** Whenever you change this application, update `agent.md` in the
same task before handing it back. Record the resulting behaviour, relevant files, verification
performed and remaining limitations; correct any descriptions made stale by the change. Keep
the latest handoff and change log current so GitHub Copilot or another agent can continue.

## Latest handoff for GitHub Copilot — 31 Dec 2026

- **All-page IM loading follow-up:** fixed the four remaining user-object-dependent data
  effects in Clients, Awaiting Registry, Scheduled Onboarding and Onboarding Status. They now
  load/reset by stable role/account/company identity, preserving open drafts, details and
  timelines across background `/api/me` updates. Clients/Onboarding Status retain their
  three-second polling; Registry/Scheduled explicitly retain the prior fifteen-second list
  refresh and focus/visibility refresh without restarting the blocking loader.
- The full IM/client source audit found the other IM destinations already use stable
  identities or have no background loading effect. Client dashboard/status polling,
  onboarding forms, saved information/documents, Settings, Help and User Guide do not
  restart page loading on unchanged status refreshes; genuine lifecycle changes still close
  blocked forms/readers. No client source changes were needed.
- Files: `ClientsPage.js`, `RegistryPage.js`, `ScheduledPage.js`, `OnboardingStatusPage.js`.
  Focused ESLint and whitespace checks pass. All nine existing IM permission/revocation
  browser groups and all eleven client submitted-access browser groups pass using invented,
  intercepted state.
- **54 all-page browser groups** pass: all sixteen IM sidebar destinations and all seven
  client destinations in desktop light/mobile dark. Changed same-account user fields,
  repeated focus/visibility events and browser timers advanced beyond the fifteen-second
  poll produced zero new loader insertions. IM drafts/details/timelines, the open client
  onboarding phase and completed-client information/document readers remain open. Actual
  creation revocation and client On hold transitions still close restricted views. No
  unexpected APIs, runtime errors or unhandled rejections occurred. Evidence:
  `/tmp/cosmosis-all-pages-loading-review/results.json`; client gate suite:
  `/tmp/cosmosis-client-access-loader-review/results.json`.
- **Four additional natural-timer groups** pass on the affected IM pages after actual
  sixteen-second waits: the fifteen-second access poll ran, no loader reappeared, content
  stayed interactive and each open draft/details/timeline remained intact. Evidence:
  `/tmp/cosmosis-im-natural-poll-review/results.json`. Combined coverage is 58 focused
  loading groups plus the 20 existing IM/client access groups.
- The isolated preview is stopped; the user's development `/login` returns HTTP 200.
  No live records, account permissions or deployment changed. This scoped loading fix
  did not require a production build or guide screenshot refresh.

## Previous handoff — 31 Dec 2026 — IM home dashboard loading flash

- **IM dashboard loading flash:** the dashboard's data effect now depends on stable
  role/account/company identity rather than the complete `user` object. The 15-second
  `/api/me` access refresh and window focus/visibility checks can update the user without
  restarting the initial page loader. Client summaries continue refreshing every three
  visible seconds. Initial navigation/account changes retain normal loading behavior.
- File: `RMDashboard.js`. Focused ESLint, regression-script syntax and whitespace checks pass.
- **12 isolated invented-fixture browser groups** pass across desktop light/mobile dark:
  delayed initial data retains the normal loader; three-second client polling updates counts;
  repeated focus/visibility refreshes and the actual 15-second access poll produce zero new
  loader insertions. The selected progress filter and interactive content remain available.
  Deactivation still redirects to login; no unexpected API requests, runtime errors or
  unhandled rejections occurred. The baseline reproduced the original flash on each focus/
  visibility refresh. Evidence: `/tmp/cosmosis-im-dashboard-loading-fixed/results.json` and
  `/tmp/cosmosis-im-dashboard-loading-baseline/results.json`.
- The isolated preview is stopped and the user's development `/login` returns HTTP 200.
  This scoped effect-dependency fix did not need a production build or guide refresh;
  live records, permissions and deployment are unchanged.

## Previous handoff — 31 Dec 2026 — Shorter IM permission titles

- **Shorter IM permission titles:** removed “Submitted” from the three permission labels.
  The table headers, field filters and Permissions dialog now use Information access,
  Documents access and Download data. Matching notification labels, Compliance Help,
  nine-language translations, existing test expectations and access-control documentation
  use the same wording. Permission keys, descriptions and access behavior are unchanged.
- Verification: focused ESLint, localization (2,964 phrases × nine languages), all 18 offline
  internal-notification groups, modified browser-script syntax and whitespace checks pass.
  This copy-only follow-up did not rerun browser suites or a production build; existing
  guide screenshots retain their previous captures.

## Previous handoff — 31 Dec 2026 — IM Access Control columns

- **IM Access Control columns:** removed Username and Phone from the table and its field
  filters. The eight remaining columns are Name, Email, Profile activation, the four saved
  permission indicators and Actions. Updated scoped widths and permission-column alignment
  for the shorter table. Permissions and underlying account/contact data remain unchanged.
- Files: `IMAccessControlPage.js`, `styles/imaccesscontrol.css`, access-control documentation
  and the existing browser fixture's search term (now a displayed email). Focused ESLint,
  script syntax and whitespace checks pass.
- **Six focused invented-fixture browser groups** pass on desktop light/mobile dark:
  eight headers and matching filters, correctly aligned permission ticks/activation badges,
  Name/Email search, intact five-switch Permissions dialog and Cancel without writes. No page
  overflow; narrow screens retain the table's own horizontal scroll. Refreshed and visually
  inspected `im-access-list.webp`. Evidence: `/tmp/cosmosis-im-access-columns-review/results.json`.
  The isolated preview is stopped; the user's development `/login` returns HTTP 200. No
  backend, live data or deployment changes; no new production build was needed.

## Previous handoff — 31 Dec 2026 — Portfolio pass-key alignment

- **Portfolio pass-key alignment:** Information and Documents now use the same centered gate
  layout in the right-hand pane, including matching padding. Both embedded pass-key prompts
  have a 420px maximum width, rounded theme-aware border and internal padding. Keypad columns
  and masked slots shrink within the card on narrow screens; prompts taller than the pane
  remain scrollable from the top. Unlocked readers keep their existing layouts.
- Files: `OnboardingPortfolioModal.js` and scoped `styles/onboardingportfolio.css`. Focused
  ESLint and whitespace checks pass. Verification behavior, separate keys and other pass-key
  dialogs are unchanged.
- **12 focused invented-fixture browser groups** pass across both staff roles, desktop light
  and mobile dark. Ready Key 1/Key 2 cards have identical bounds and visible 1px borders/14px
  radii. Separate keyboard entry, wrong-key/retry and no protected pre-gate requests remain
  correct. Default warnings and long errors remain reachable on short screens, including
  320px width, with no horizontal overflow. Screenshots visually inspected; evidence:
  `/tmp/cosmosis-portfolio-passkey-review/results.json`. Existing guide screenshots show
  unlocked readers, so no guide refresh is needed. The isolated preview is stopped and the
  user's development `/login` returns HTTP 200. This scoped presentation change did not need
  a new production build; no live records/accounts/storage or deployment changed.

## Previous handoff — 31 Dec 2026 — notification message footer

- **Notification message footer correction:** removed the Dashboard/company block beneath
  staff notification messages. The footer now shows Sender, Client only for client-related
  notices, and Recipient once with their role. Team/access messages no longer repeat the
  signed-in IM in a second Investment Manager field. Known sender roles are used when names
  are absent; unknown names no longer display Dashboard. Source `clientName` takes priority
  over generic adapter user labels. Timestamp-only legacy completion notices no longer infer
  a Compliance Officer author when the original actor is unavailable.
- Files: `NotificationsPage.js`, `dashboardNotifications.js`, notification documentation,
  existing feed/browser regressions and refreshed staff notification guide captures. This
  changes presentation/attribution only; notification delivery and receipts are unchanged.
- Focused ESLint, whitespace and localization (**2,964 phrases × nine languages**) pass.
  All seven offline feed/attribution groups and **14 internal notification browser groups**
  pass, including exact sender/client/recipient identities, account-only notices and confirmed
  read/retry behavior. Browser evidence: `/tmp/cosmosis-notification-metadata-internal/`.
- Another **16 focused metadata browser groups** pass across both staff roles, desktop light
  and mobile dark: source client names override differing generic user labels; account-only
  notices contain exactly Sender/Recipient; missing sender names show a known role once or
  Unavailable; legacy completion timestamps do not invent authors; dashboard/company metadata
  is absent. Evidence: `/tmp/cosmosis-notification-metadata-review/results.json`.
- **17 notification guide captures** refreshed, **nine WebPs** changed and both role message
  views visually inspected. Evidence: `/tmp/cosmosis-notification-metadata-guides/results.json`.
  The isolated preview is stopped; the user's development `/login` returns HTTP 200. No live
  accounts, records, storage or deployment changed. The prior production build predates this
  small follow-up; this change was verified with focused lint, localization, offline and browser checks.

## Previous handoff — 31 Dec 2026 — compact notifications and completed-client visibility

- **Interrupted requests recovered:** the final two requests on 30 Dec were completed-client
  visibility and compact notification entries. The earlier Reports/Portfolio/access-control
  requests were already completed. Completed-client filtering was saved in HEAD before the
  interruption; this task finishes its verification and the remaining notification interface.
- **Notification entries:** each sidebar title now has a top-right accessible read/unread icon.
  Date/time, client-or-IM name and a sender badge share one line below it, with ellipsis and
  full tooltips for long values. Badges identify **Client**, **Compliance Officer** or **IM**
  using the original sender; IM retains its full designation in its tooltip/accessibility label.
  Explicit recorded actors take precedence. Legacy phase reports resolve to IM, phase completions/
  report-required notices to Client, and final approvals to Compliance. Missing historical
  creator roles remain Unavailable rather than assigning an invented author.
- Existing filters/search/keyboard navigation, full-message metadata, confirmed receipts and
  retry behavior remain available. Role badges also participate in All Fields search. Light
  and dark icons use the existing semantic colors. Files: `NotificationsPage.js`, scoped
  `notificationreader.css`, `dashboardNotifications.js`, `dashboardreaders.json`, notification
  documentation, shared Compliance Help, both staff guides and guide fixture/capture helpers.
- **Completed clients:** the client tables/lists in Clients, Onboarding Status, Submitted
  Information, Submitted Documents and Reports exclude lifecycle `completed`; staff dashboard
  activity/submission tables do likewise. Live refresh removes newly completed entries and
  their open readers. Records retains gated saved information/documents and original reports
  through Portfolio. Authorized detail/history reads, notification history and aggregate
  completion metrics are retained. No underlying records are deleted.
- Verification: full-source ESLint, whitespace, localization (**2,964 phrases × nine languages**),
  client/IM guide checks and Compliance Help/Guide integrity pass. Notification browser review
  passes **76 groups** (shared readers/alerts 46, existing internal notifications 14, compact
  metadata/icons/source roles 16), across both staff roles, desktop light and mobile dark.
  Seven offline feed/source-attribution groups and the existing internal/phase receipt checks
  pass. All browser APIs use invented intercepted fixtures; no live accounts or records changed.
  Compact UI evidence: `/tmp/cosmosis-notification-compact-review/`; shared suites retain their
  documented `/tmp/cosmosis-dashboard-readers-browser/` and internal notification evidence.
- **44 completed-client visibility browser groups** pass across both roles and viewports,
  including live refresh, closing three open readers, retained Records access and historical
  notifications. All **15 distinct onboarding-report-history browser groups** pass (five
  manager history groups plus ten remaining history/decision/phase-notification groups).
  Existing report-history fixtures now supply the shared notification feed and use current
  Portfolio/sidebar-reader selectors. Offline client-report (36), saved-submission (7),
  document-storage (78) and company document-access (14) checks also pass. Evidence:
  `/tmp/cosmosis-completed-client-visibility/results.json` and
  `/tmp/cosmosis-onboarding-report-history/remaining-results.json`.
- All **16 existing Records browser groups** pass after updating obsolete page-navigation
  expectations to the current inline Portfolio readers. Checks retain separate fresh section
  pass keys, actual saved fields/document previews, other-client isolation, report history,
  pagination and lifecycle refresh. Evidence:
  `/tmp/cosmosis-verification-stages/records/results.json`. Combined browser coverage is
  **151 distinct groups** across these five suites and the focused notification review.
- **17 notification guide captures** were regenerated; **13 WebPs** changed and representative
  desktop/mobile light/dark views were inspected. Guide evidence: `/tmp/cosmosis-resume-guides/`.
  The isolated dummy-config production build passes using two build workers; all **1,108**
  `src/` and `public/` files match the final workspace (static guide assets refreshed after
  compilation). Existing non-fatal `/api/logs` static-render and Browserslist diagnostics remain.
  Build/parity evidence: `/tmp/cosmosis-resume-build/{build.log,source-parity.json}`.
- The isolated preview is stopped. The user's development server was preserved and its
  `/login` returns HTTP 200. No live storage, account settings or deployment changed.

## Previous handoff — 30 Dec 2026

- **Reports → View reports sidebar reader:** manual report history now uses the same
  1440px viewport-filling reader layout as Records Reports/Documents. A searchable left
  sidebar lists all saved reports newest first with date/time, original IM name and saved
  progress; selecting a report updates its original information, remarks and phase checklist
  in the larger right pane. The first report opens immediately. Arrow Up/Down, Home/End,
  separate scrolling, empty/search/error/retry states and stacked mobile panes are supported.
  Generate/Latest retain their existing 1000px dialogs; Back after saving opens the new reader.
  Compliance contact follows the selected report's original author, with the assigned manager
  used for empty history. IM contact still addresses active company Compliance Officers.
- Files: `ClientReportsPage.js`, scoped `clientreports.css` plus the existing shared
  `onboardingreports.css`, role Help/Guide content, `clientreports.json`, report capture
  generator and report-history documentation. The modal retains its opener across Strict
  Mode. No report API, snapshot, save/retry identity or ordering changed. Focused ESLint,
  generator syntax, whitespace and localization (**2,960 phrases × nine languages**) pass;
  **35 existing offline client-report checks** pass. Invented fixture browser review covers
  both staff roles in light desktop/dark mobile, selection/search/keyboard, full long remarks,
  scroll reset, author contacts, load retry, empty history, focus return and unchanged direct
  dialog sizes, with no runtime errors or horizontal overflow. Evidence:
  `/tmp/cosmosis-manual-report-reader-review/{manager,officer}.json` and screenshots there.
  **31 report guide captures** were refreshed and inspected; both role guide integrity checks
  pass. Capture evidence: `/tmp/cosmosis-manual-report-reader-guides/results.json`.
  This presentation change did not require a new production build or live data access.
  The isolated preview is stopped; the original development `/login` still returns HTTP 200.

- **IM Access Control permission columns:** the table now shows Information access,
  Documents access, Download data and Add clients as separate columns.
  Enabled configured flags show a green tick; disabled flags show a muted dash. Each value
  has a translated Enabled/Disabled accessible label and tooltip. Profile activation retains
  its existing Active/Inactive badge; inactive accounts can still display their configured
  enabled flags, independently of the login restriction. Values update only from saved data
  and participate in the existing field search. Scoped fixed-width columns wrap contact/header
  text and retain the standard horizontal scroll region on narrow screens.
- Files: `IMAccessControlPage.js`, `styles/imaccesscontrol.css`, access-control documentation
  and refreshed IM access guide captures. Focused ESLint, localization (**2,956 phrases × nine
  languages**) and whitespace checks pass. All **16 existing Compliance browser groups** pass
  in light desktop/dark mobile, covering save/cancel/error/retry/conflict behavior with strict
  invented API interception and no browser errors. The refreshed table capture was visually
  inspected for ticks/dashes, all columns and the retained activation badge. Evidence:
  `/tmp/cosmosis-im-permission-columns-browser/results.json`. No backend behavior changed.

- **Reports, Portfolio and notification readers completed:** the standalone Reports page
  now retains only Generate/View/Latest report actions; Onboarding history was removed.
  Records keeps View information, View docs and Reports and adds **Portfolio**. Portfolio
  matches Reports' wide modal, with ordered Information, Documents and Reports groups on
  the left and the selected saved subsection, file or original report on the right. Existing
  grouped holder/adviser fields, original report metadata and archived document bindings are
  reused inline. Information and documents require their separate existing pass keys before
  protected reads; live IM revocation/download restrictions still apply. Visits/account
  changes clear access, and removed/completed-status-changed records close their Portfolio.
- Staff Notifications is now a **sidebar reader**, with existing field/read-status filters,
  search and Refresh above the title/date/client-or-IM list. Selecting a notification opens
  its full message, original remarks, sender role/dashboard and recipient metadata on the
  right, with confirmed read/retry and existing phase-report/history actions. Visiting the
  page alone does not mark anything read. Both readers stack their independently scrolling
  panes on mobile. The shared dialog now preserves the opener across Strict Mode and
  prioritizes replacement Portfolio triggers over the fallback search field.
- A per-account/role/company `DashboardNotificationsProvider` polls one read-only
  `/api/notifications` feed every five visible seconds across dashboard pages. This safe
  legacy-activity/source-event/receipt projection does not trigger scheduled credential mail.
  The first successful load seeds history; newly arriving unread keys then queue as title-only
  translucent alerts below the header username: **at most six**, alternating application green
  and purple, eight-second display with hover/focus pause and dismiss/click navigation.
  Queued arrivals fill freed places. The bell now opens six compact title/ellipsis-description
  previews and **View all notifications**; preview and alert clicks select the matching reader
  message. Acknowledged receipts cannot be reverted by stale polls or late write failures.
- Relevant files: `OnboardingPortfolioModal.js`/scoped CSS, Records/ClientReports, shared
  report/document/information primitives and embedded `PassKeyGate`, Notifications reader,
  `DashboardNotificationsContext.js`, `DashboardNotificationAlerts.js`, header/shell styles,
  `/api/notifications`, `dashboardNotifications.js`, staff guidance and `dashboardreaders.json`.
- Verification: **98 browser groups** pass (combined readers/alerts 46, existing internal
  notifications 14, phase/report notifications 5, full onboarding verification 33). Includes
  both staff roles, light desktop/dark mobile, separate/wrong/default pass keys, no protected
  pre-gate requests, archival links, live permissions, search/keyboard/focus, full remarks,
  same-window views, six-alert queue/colors/transparency, username anchoring, page navigation,
  bell selection and durable read state. Every API used invented intercepted fixtures; zero
  runtime errors, unexpected API requests or unhandled rejections. **46 offline checks** pass
  (new safe feed 6, internal feed/receipt 18, report history 11, phase receipts 11).
  Evidence: `/tmp/cosmosis-dashboard-readers-browser/results.json`,
  `/tmp/cosmosis-internal-notifications-browser/results.json`,
  `/tmp/cosmosis-phase-notifications-browser/results.json` and
  `/tmp/cosmosis-readers-verification/results.json`.
- Full-source ESLint has zero warnings/errors; localization passes (**2,956 phrases × nine
  languages**, 625 explicit source phrases). IM/client guide checks and Compliance Help/Guide
  integrity pass (17 sections, 88 topics, 361 steps, 207 images, 547 phrases × nine languages).
  **70 guide captures** were refreshed, including six new Portfolio/alert assets. The isolated
  dummy-config production build passes with **1,108 `src/`/`public/` files matching** the final
  workspace. Existing non-fatal `/api/logs`/Browserslist diagnostics remain. Build/parity evidence:
  `/tmp/cosmosis-dashboard-readers-build-6z18bqqm/{build.log,source-parity.json}`. Capture evidence:
  `/tmp/cosmosis-dashboard-reader-guides/`. Script syntax and whitespace checks pass. The isolated
  preview is stopped; the user's development `/login` returns HTTP 200. No live records,
  storage, accounts or deployment changed.

- **Internal notifications completed:** assigned IMs now receive recorded charges/terms
  prerequisite reviews, first phase starts, subsection completions/re-completions, successful
  uploaded filenames/categories, final submissions and actual submitted-answer amendments.
  Draft autosaves stay quiet. Phase completion and **Phase completion report required** are
  separate notices with independent receipts; pending prompts open the existing required
  report form and submission remains visible to Compliance through its existing report flow.
- Compliance approval/under-review notices retain original officer remarks and report-history
  links. Actual IM activation/data/download/create changes identify every enabled/disabled
  switch. Team membership, leadership, removal and other team updates retain original actor,
  recipient, name and time. The inbox preserves ten-row pagination, search, Read/Unread,
  details/retry and visible refresh. The opened header bell counts all unread notices plus
  pending phase reports. New granular client events require current assignment and their
  recorded recipient; shared-only managers do not receive them. No email or push was added.
- Hidden `internalNotificationEvents` arrays on ClientProfile/User/Team commit with their
  source changes under revision/assignment/observed-count guards. Reader-only milestones
  use the strict own-client `/api/client-onboarding/activity` endpoint and atomic deduplication;
  prerequisite end-of-reader is a client-reported milestone. Team deletion is now a retained
  tombstone, excluded from active lists/updates/new assessments while preserving original
  assessment history, event receipts and unique-name reuse. Source ledgers reject new
  writes at 2,000 events/4 MiB rather than deleting history; automatic archival is not added.
- Relevant files: `internalNotificationEvents.js`, `internalNotifications.js`,
  `internalNotificationRows.js`, client activity/forms/uploads, teams/assessments/IM access,
  notification receipts/models, shared inbox/header, role guidance and translations.
  Delivery/retention/authorization details: [docs/internal-notifications.md](docs/internal-notifications.md).
- **252 offline checks pass:** client activity 16, Compliance/team producers 19,
  feed/receipt/adapter 18, document storage 76, persistence 24, report history 11,
  phase receipts 11, team assessments 26, IM access 11, verification 22, amendments 14
  and completion 4. **53 browser groups pass:** internal inbox 10, client activity 6,
  phase/report notifications 4 and full onboarding verification 33. Covers both desktop
  light and mobile dark, all event categories, stable same-time identities, separate report
  prompts, no-op/failure/retry/concurrency isolation, original remarks, account/tenant scope,
  permission/team read receipts, live counts and prerequisite/phase milestone hooks.
  All data/providers/APIs were invented, mocked or intercepted, with no runtime errors,
  unexpected API requests or unhandled rejections. Evidence: `/tmp/cosmosis-internal-notifications-browser/`,
  `/tmp/cosmosis-client-activity-browser/`, `/tmp/cosmosis-phase-notifications-browser/`
  and `/tmp/cosmosis-internal-notifications-verification/results.json`.
- Full-source ESLint has zero warnings/errors; localization passes (**2,903 phrases × nine
  languages**, 611 explicit source phrases), as do IM/client guide checks. Six Compliance
  and ten IM notification guide captures were refreshed; **14 WebPs** changed. The isolated
  dummy-config production build passes with all **1,093 `src/`/`public/` files matching**
  the final workspace. Existing non-fatal `/api/logs` and Browserslist diagnostics remain.
  Build/parity evidence: `/tmp/cosmosis-internal-notifications-build-n3i4que_/{build.log,source-parity.json}`.
  Script syntax and whitespace pass. The isolated preview is stopped; the user's development
  `/login` returns HTTP 200. No live records, storage, accounts or deployment were modified.

- **Records background matches the other table pages:** added `records` to the shared
  `tableMenus` classification in `subcomps/dashboardmenusection.js`. Both staff roles now
  use `dashboard-management-content`, including its existing light/dark title background,
  instead of the legacy full-page background and watermark.
- Focused ESLint and whitespace checks pass. Computed background color/image/size/position/
  repeat, page image and watermark match the verification table exactly in **eight browser
  comparisons** across both staff roles, light/dark themes and desktop/mobile. All APIs were
  invented/intercepted, with no runtime errors, unexpected requests or unhandled rejections.
  Evidence: `/tmp/cosmosis-records-background/measurements.json` and two screenshots there.
  The isolated preview is stopped and the user's development `/login` returns HTTP 200.

- **Documents now use the Reports reader layout:** staff Review opens Document Viewer
  directly, with a searchable left sidebar of document titles and file type, size, category
  and upload time beneath each title. Selecting a title updates the PDF/image/text preview
  on the right in the same modal. It retains Reports' 1440px maximum width and viewport
  gutters; mobile stacks the scrolling document list above the preview. Back/Close returns
  directly to the source list, restoring focus and the client's page filters/selection.
- The shared reader covers staff Submitted Documents, Records → View docs, client document
  choices and verification/final reports. Archived verification readers receive only that
  original report's document set and client name. Preview state is keyed by document/URL/
  download access, so stale reads or failed previews cannot replace another selected file.
  Keyboard arrows/Home/End, independent sidebar scrolling, no-match/unavailable states and
  existing preview retries remain available. Permissions still remove revoked content;
  a filled PDF requires information access while permitted supporting files remain selectable.
- Relevant files: `SubmittedDocumentsPage.js`, scoped `submitted-documents.css`,
  `verification/FinalOnboardingReportModal.js`, role Help/Guides, `documentreader.json` and
  the document guide generators. **48 guide captures** were regenerated with invented
  intercepted data; **21 document WebPs** changed across Compliance, IM and client guides.
  Evidence: `/tmp/cosmosis-document-reader-guide/results.json` and role logs there.
- **96 browser groups pass:** document reader 28 (12 role/viewport geometry groups and
  16 desktop-light/mobile-dark interaction groups), IM permissions 9, report history 15,
  onboarding verification 33 and client submitted-access 11. Covers exact Reports/viewer
  dimensions, all previews, metadata, switching/search/keyboard, retry, late responses,
  long-list scrolling, direct-close focus, old report PDFs, download restrictions and live
  permission/lifecycle revocation. All APIs were invented/intercepted; no runtime errors,
  unexpected API requests or unhandled rejections. Evidence: `/tmp/cosmosis-document-viewer-checks/results.json`,
  `/tmp/cosmosis-im-access-browser/results.json`, `/tmp/cosmosis-onboarding-report-history/results.json`,
  `/tmp/cosmosis-document-reader-verification/results.json` and
  `/tmp/cosmosis-client-submission-access/results.json`.
- Full-source ESLint passes with zero warnings/errors; localization passes (**2,859 phrases
  × nine languages**, 608 explicit source phrases). Role guide checks/audits pass with
  **204 Compliance, 231 IM and 71 client** valid screenshots. The isolated dummy-config
  production build passes with all **1,087 `src/`/`public/` files matching** the final workspace.
  Existing non-fatal `/api/logs` and Browserslist diagnostics remain. Build/validation evidence:
  `/tmp/cosmosis-document-reader-build-cq5_d6pu/{build.log,source-parity.json,validation.json}`.
  Browser/generator syntax and whitespace checks pass. The isolated preview is stopped;
  the user's development server returns `/login` HTTP 200. No live records, storage or
  deployment changed.

- **Compliance IM Access Control:** Management now includes **IM Access Control**, a safe
  own-company table of all IMs including inactive accounts. Permissions opens a grouped modal
  with five switches: profile activation, submitted information, submitted documents, downloads
  and Add clients. Save Changes persists strict booleans through `/api/users/im-access`; a hidden
  `imAccessRevision` detects stale edits (409 requires Reload settings). Cancel discards drafts.
  Active persisted Compliance Officers alone can manage their company's IMs; server audit logs
  retain original before/after values. Existing IM permissions default to enabled.
- Activation uses `User.isActive`; `User.imPermissions` contains `submittedInformation`,
  `submittedDocuments`, `downloadData` and `addClients`. Async `verifyToken` revalidates every
  IM against persisted role/company/activation, so old tokens cannot retain access. All 42
  callers and document sessions now await it. IM login rejects inactive accounts. UserContext
  refreshes permissions on focus/visibility and every 15 visible seconds; revoked pages and
  viewers unmount, revoked Add Client forms close, and inactive accounts return to login.
- Sensitive handlers enforce fresh permissions for saved answers, document lists/files/HEAD,
  filled PDFs, final verification and both client creation APIs. Filled PDFs and verification
  require both data flags; Records/report remarks remain readable with protected document
  data removed. The Add Client button disables; application downloads/attachment fallbacks
  reject and new-tab/PDF toolbar controls disable when downloads are off. Private inline
  previews remain available. Previously viewed data cannot be recalled or protected from
  capture. Legacy user mutations restrict IMs to assigned client accounts, and resetting a
  client's password requires both data flags to prevent credential bypass.
- Relevant files: `imAccess.js`, `imAccessServer.js`, `User.js`, auth/login/me/UserContext,
  `IMAccessControlPage.js`, `ImPermissionGate.js`, scoped styles, sensitive onboarding/document
  handlers, client creation/user mutations, sidebar/page mapping, role Help/Guide/translations.
  Details: [docs/im-access-control.md](docs/im-access-control.md).
- **IM Access Control final verification:** **349 numbered offline checks** pass across
  access core/data (26), documents/company storage/logo/assignments (195), reports/teams (60)
  and onboarding/history/notifications (68), plus the user-preferences suite. All 42 async
  `verifyToken` callers and document-session wrappers were reviewed. Independent backend
  and frontend reviews found no blocking defects.
- **24 browser groups** pass: Compliance access table/settings (16, light desktop and dark
  mobile) and IM enforcement/live revocation (8). Covers all five switches, persistence,
  Cancel, failed reads/saves, concurrent-edit reload, disabled Add Client and removal of an
  open form, protected deep links, inline preview/download controls, removal of open data
  viewers and deactivation of an existing session. All APIs used invented intercepted
  fixtures; zero runtime errors, unexpected requests or unhandled rejections. Evidence:
  `/tmp/cosmosis-im-access-control-browser/results.json` and
  `/tmp/cosmosis-im-access-browser/results.json`.
- Added the two missing Compliance guide captures, `im-access-list.webp` and
  `im-access-permissions.webp`. Fixed the Compliance browser suite's Strict Mode duplicate
  read assumption and scoped its mobile close selector to the sidebar. The guide capture
  command is documented in the access-control guide.
- Full-source ESLint passes with zero warnings/errors; localization passes (**2,850 phrases
  × nine languages**, 608 explicit source phrases). Client and IM guide checks pass, as does
  the Compliance guide asset/translation audit (**17 sections, 88 topics, 358 steps,
  204 valid screenshots, 301 phrases × nine languages**).
- The isolated dummy-config production build passes with all **1,086 `src/`/`public/` files
  matching** the final workspace. Existing non-fatal `/api/logs` dynamic-render and outdated
  Browserslist notices remain. Evidence: `/tmp/cosmosis-im-access-build-vnaq2ian/build.log`,
  `source-parity.json` and `validation.json` in that directory. Browser-script syntax and
  whitespace checks pass. The isolated preview is stopped; the user's development server
  returns `/login` HTTP 200. No live account/client records, storage or deployment changed.

- **Report reader and completed-client lists:** the complete onboarding history uses a
  Document Viewer-sized reader (1440px maximum width, viewport height minus 24px). A left
  sidebar lists report titles with date/time; selecting a title updates the right pane with
  the complete report, then original author, designation and date/time. Search, independent
  pane scrolling, keyboard selection, notification deep links, pending phase reports and
  the existing final report action remain available. Reader sizing is scoped so phase,
  decision and onboarding form dialogs retain their own dimensions.
- **Reports** is a standalone main sidebar page immediately above **Records** for both
  Investment Manager and Compliance Officer; it is no longer under Management. Both page
  and sidebar use the plural label. Completed clients leave those roles' **Clients** and
  **Onboarding Status** lists after final Compliance verification. Live refresh removes
  completed rows, closes their active details and clamps pagination to a valid page.
  Records retains the completed status, information/documents and reports. Shared API data
  remains available for notifications, history and submissions; Super Admin views are unchanged.
- Relevant files: `OnboardingReportsModal.js`, scoped `onboardingreports.css`, `config.js`,
  `ClientsPage.js`, `OnboardingStatusPage.js`, client-report page label, role Help/User Guides,
  translations and report screenshot/browser fixtures.
- Reader/list verification: **35 browser groups** pass across light desktop and dark mobile,
  including exact Document Viewer dimensions, full long reports, original author metadata,
  keyboard selection, notification links, required reports and both roles' completed-row
  removal/details closure/pagination clamp. Completed clients remain available in Records.
  All browser APIs used invented intercepted data, with no runtime errors. Evidence:
  `/tmp/cosmosis-report-reader-browser/combined-results.json`. **14 guide captures** were
  refreshed, including the new reader and top-level Reports navigation for both roles.
  Full-source ESLint has zero warnings/errors; localization (**2,817 phrases × nine languages**,
  600 explicit UI phrases), Investment Manager/client guide checks and whitespace pass.
  The isolated dummy-config production build passes with all **1,076 `src/`/`public/` files
  matching** the final workspace; the existing non-fatal `/api/logs` dynamic-render diagnostic
  remains. Build evidence: `/tmp/cosmosis-report-reader-build-vtq_ib_s/build.log` and
  `source-parity.json` in the same directory. The isolated preview is stopped; the user's
  development server returns `/login` HTTP 200. No live records, storage or deployment changed.

- **Complete staff onboarding report history:** both Records tables now use **Reports**
  (View information/View docs retain their scoped pass-key flows). The report window merges
  original creation remarks, required CO under-review/approval reports, IM phase completion
  reports, existing manual IM reports and current/archived IM + Compliance verification remarks.
  It displays original author, staff role, remarks and date/time, oldest first in the searchable
  reader sidebar. The existing final onboarding report remains accessible inside. The main
  Reports page also has **Onboarding history** while onboarding is active.
- `ClientProfile.onboardingReportEvents` is hidden; creation, CO decision and phase completion
  events commit atomically with their source changes. CO Review/Approve now require remarks
  and retry UUIDs through `ComplianceDecisionModal`. New phase completions create durable
  assigned-IM report tasks; clients can continue phases, but final IM verification requires all
  current obligations to be submitted. Pending reports can be submitted from Notifications,
  history and the verification dialog. Repeated saves/changes retain the original reports.
- Staff Notifications merge recorded phase-completion and phase-report-submitted events with
  existing activity. IM gets the required report action; CO sees the client, phase and IM and
  opens the report history. UUID-based receipts preserve per-account Read/Unread state even
  for simultaneous phases. Visible loads refresh after report saves; the header checks counts
  only when its popover opens. No outbound email or push delivery was added.
- New code: `onboarding/{reportHistory,reportHistoryService,reportNotifications}.js`,
  `OnboardingReportEvent.js`, `/api/client-reports/onboarding`, the shared report/phase/decision
  dialogs, and scoped updates to client transitions, form persistence, final verification,
  notifications and read receipts. Existing legacy remarks/manual/verification records are
  included without inventing missing historical decisions. Mandatory phase tasks start with
  newly recorded completion events; historical completed clients remain usable. The ledger
  retains history and returns an explicit capacity error before 2,000 events/4 MiB; automatic
  archival is not implemented. Details: [docs/onboarding-report-history.md](docs/onboarding-report-history.md).
- Report-history verification: **121 offline groups** pass (history/workflow 11,
  phase notifications 11, persistence 24, verification 22, amendments 14, completion 4,
  existing manual reports 35), including original manager snapshots and atomic cross-client
  retry-key uniqueness. **27 browser groups** pass (history/decision/phase flows 10,
  final IM phase-task resolution 1, Records/pagination/gates 12, phase notifications 4),
  with light desktop/dark mobile coverage, original authors/dates, retry identity, read
  receipts, report links and final report access. All data/APIs were invented/intercepted;
  zero runtime errors or unhandled requests. Evidence: `/tmp/cosmosis-onboarding-report-history/`,
  `/tmp/cosmosis-report-history-records/` and `/tmp/cosmosis-phase-notifications-browser/`.
  Full-source ESLint has zero warnings/errors; localization (**2,812 phrases × nine languages**),
  role guide and whitespace checks pass. Twelve verification/Records guide captures were
  refreshed, including two new report-history images. The isolated dummy-config production
  build passes with all **1,076 `src/`/`public/` files matching**; only the existing non-fatal
  `/api/logs` dynamic-render diagnostic remains. Build log:
  `/tmp/cosmosis-report-history-build-w21g0709/build.log`. The isolated previews were stopped;
  the user's development server returns `/login` HTTP 200. No live records, storage or
  deployment were modified.

- **Completed-only client submitted pages:** `ClientOnboardingGate` requires `completed`
  on the client's Submitted Information and Submitted Documents pages. On hold and
  Cancelled reuse Onboarding's centered warning/cross panel and Contact Investment Manager
  action. IM/Compliance verification reuse their review panels; other incomplete states
  explain that submitted records become available after completion. The background is
  a safe progress outline with the current page title, never mounted private page content.
  Status loading/errors remain closed. Live status refresh unmounts private child pages
  and their open viewers; the sidebar stays usable. Staff pages retain their access.
- Normal Onboarding drafts, Phase 6 uploads and submitted-answer amendments keep their
  existing API permissions because these flows share the saved-form/document endpoints.
  A completed client's saved amendment returns to IM verification and closes both submitted
  pages until completion again. Existing hold/cancel API sealing remains in place.
  Relevant files: `ClientOnboardingGate.js`, `ClientOnboardingStatus.js`, `dashboard/page.js`,
  client Help/User Guide/translations and `docs/onboarding-verification.md`. The client guide
  screenshot generator uses a validated completed fixture for the two submitted pages.
- Completed-only change verification: full-source ESLint passes with zero errors/warnings,
  localization passes (**2,770 phrases × nine languages**), client documentation checks pass
  (**7 sections, 36 topics, 131 steps, 71 existing screenshots**), and screenshot generator
  syntax/completed-persona validation passes. The final isolated dummy-config production
  build passes with matching `src/`/`public/` files; only the existing non-fatal `/api/logs`
  dynamic-render diagnostic remains. Build log:
  `/tmp/cosmosis-completed-access-build-oz_nabf6/build.log`.
  **23 client browser groups pass**: 11 focused submitted-access groups plus 12 existing
  verification/amendment/PDF/mobile groups. Covers matching hold/cancel panels/contact in
  light desktop and dark mobile, all noncompleted pages closed without private reads,
  completed six-phase/supporting-document access, live removal of open viewers and refresh
  subscriptions, delayed/failed status checks and missing contacts. Every API request used
  invented intercepted data; zero runtime errors, unhandled requests or rejections.
  Evidence: `/tmp/cosmosis-client-submission-access/results.json` (eight screenshots) and
  `/tmp/cosmosis-client-submission-access-existing/results.json`.
  Whitespace checks pass; the isolated preview was stopped and the user's development
  server remains healthy. No live client records, uploads or storage were modified.

- **Finish interrupted dark-mode status colours:** In progress, Cancelled, On hold,
  Completed, Under review and Approval pending now use dark tinted fills and readable
  same-hue text across Clients, shared table badges, Submitted Information and Onboarding
  Status. They match the existing ModalKit dark tones: teal, red, yellow, emerald, rose
  and orange respectively. Light-mode colours and all other lifecycle colours are unchanged.
- The four new light palette values had no legacy dark paint match. Added their exact
  hex/browser-RGB matches in `styles/dashboard-dark-tables.css`, aligned Cancelled text
  with ModalKit, and added `client-status-badge` in `pages/clientStatusShared.js` so the
  six requested overrides also cover shared badges outside tables, including dialogs.
  No lifecycle, data, layout or modal-size changes.
- Full-source ESLint passes with zero warnings/errors; the isolated dummy-config
  production build passes. The existing non-fatal `/api/logs` dynamic-render diagnostic
  remains. Build log: `/tmp/cosmosis-dark-status-build-qaoxawf1/build.log`.
  Browser verification passes **144 colour/dimension comparisons** across both staff roles
  in light/dark desktop views and Investment Manager light/dark mobile views. Covers all
  six requested table/modal colours, standalone shared badges, Submitted Information and
  Onboarding Status (including status dots), unchanged pill dimensions and original light
  colours. Every API request used invented intercepted data; no runtime errors or
  unhandled requests/rejections. Evidence and six screenshots:
  `/tmp/cosmosis-status-colours/results.json`, `/tmp/cosmosis-status-colours/`.
  Whitespace checks pass. The user's development server still returns `/login` HTTP 200.

## Previous handoff — 23 Dec 2026

- **Two-stage onboarding verification and Records:** final submission and saved answer amendments
  now enter `im_verification` (display **IM verification**); legacy `awaiting_verification` and
  fully submitted legacy `ongoing` records normalize to this stage. Only the assigned active IM
  can save required **IM verification remarks**, moving the client to `compliance_verification`.
  The Compliance Officer queue contains only that stage and remains empty until IM verification.
  The officer reviews the same six phases/documents, reads the IM remarks and enters required
  **Compliance verification remarks**. Only this second decision marks onboarding approved/completed
  and saves the immutable final report with both reviewer identities, remarks and dates.
  Revision/snapshot/document/assignment checks, retry identity and archived-request protections
  remain server-enforced. Answer amendments archive and clear the current IM review and any final
  report, update the PDF atomically, and restart both reviews.
- Both staff sidebars have **Records** for accessible completed clients, with **View information**
  and **View docs** leading to the respective Submissions page filtered to that client. Existing
  pass-key gates remain; **Show all clients** clears the selection. Final Onboarding Report remains
  accessible from Records. Verification removes the old status dropdown and Complete row action;
  a single Verify opens the review/remarks form with Close and Verify at bottom right. Client names
  appear once, and action buttons stay on one line. Clients puts Edit after Email, Info and Delete.
- Every paginated dashboard table now uses **10 records**, including Super Admin tables. Existing
  selected-page preservation during polling and valid-page clamping remain. `clientStatuses.js`
  owns distinct colours/tones for all ten client lifecycle stages; table badges and ModalKit pills
  share these mappings (the legacy awaiting key is an alias of the IM stage).
- Client Onboarding shows a centered status/contact panel over a blurred, inert page background:
  hold = yellow exclamation; cancelled = red cross; IM review = green hourglass; compliance review =
  purple suited officer; completed = green tick. The sidebar stays clear and usable, and Contact
  Investment Manager opens the assigned manager's email composer. Missing contacts disable the
  button with an explanation. Hold/cancel backgrounds contain only a safe progress outline;
  submitted forms stay reviewable through Submissions and amendment deep links retain their form.
- Relevant files: `onboarding/{verification,server}.js`, `ClientProfile.js`,
  `OnboardingVerificationReport.js`, client access/status/report helpers and scoped routes;
  `VerificationPage`, `FinalOnboardingReportModal`, `RecordsPage`, `ClientOnboardingStatus`,
  `ClientOnboardingGate`, client/staff status tables, dashboard navigation/config and shared palette.
  Role guides and translations describe the two-stage flow. Details:
  [docs/onboarding-verification.md](docs/onboarding-verification.md).
- Verification: **215 offline/integration groups** pass (two-stage verification 22, completion 4,
  persistence 24, amendments 14, private PDF/rendering 22, publication journal 15, client reports 35,
  document storage/access sealing 72 and saved submissions 7). Staff browser review passes **21 groups**;
  Records/pagination/palette/client-targeting browser review passes **12 groups**, including mobile
  dark mode, gates, 10 unique client status colours, both remarks and the last Edit action.
  Client browser review passes **12 groups**, including all five status states, live IM → CO →
  Completed polling, sidebar access, mailto links, sealed hold/cancelled data, submitted answer
  amendments, unchanged form dimensions and original report/PDF history. Browser checks use
  strictly intercepted invented data and report zero runtime errors/unhandled requests.
  Full-source ESLint, whitespace, localization (**2,767 phrases × nine languages**) and client/IM
  guide checks pass. Ten staff verification/Records guide screenshots were refreshed using
  intercepted invented records; `scripts/user-guide/generate-verification-screenshots.cjs`
  regenerates them. The final isolated dummy-config production build passes and every `src/`
  and `public/` file matches the final workspace. The existing non-fatal logs-route dynamic-render
  diagnostic remains. Evidence: `/tmp/cosmosis-verification-stages/` (client panels, Records,
  palette/pagination and guide captures), `/tmp/cosmosis-verification-stages-staff/` and
  `/tmp/cosmosis-verification-stages-final-build.log`. The temporary preview was stopped;
  the user's development server remains healthy (`/login` HTTP 200 on port 3000).
  No deployment was performed.
  No existing client records, uploaded documents or live storage were modified by this task.

## Previous handoff — 22 Dec 2026

- **Taller document viewer and reliable Compliance Officer filled-PDF access:** the shared
  `DocumentViewerModal` now uses almost the full viewport height, with a 1440px maximum width.
  Client/file identity, MIME type, size, date and the existing fallback hint sit compactly
  beneath Document Viewer. The former metadata row and hint below the preview are removed.
  The gray preview fills the remaining modal body; header/footer actions stay visible and
  PDFs open with whole-page fit and collapsed thumbnails. Desktop and mobile Chrome show
  a complete A4 page at 100% browser zoom. At 1440×900 the gray area grows from 513.8px to
  702.7px (about 37%). Review selection and phase-form modal sizing remain unchanged.
  The reported filled form's stored binding, company access and private Drive version were
  valid. Reproduced the real cause offline: concurrent officer HEAD/range requests plus
  manager/client requests returned 409 because every warm read acquired a publication lease.
  Healthy committed PDFs now use a verified read path; first publication, changes and repair
  retain the existing serialized journal. Role/tenant/assignment and private storage checks
  remain in force. No live answers, PDF bindings, documents or accounts were changed.
  Relevant files: `SubmittedDocumentsPage.js`, `styles/submitted-documents.css`,
  `onboarding/pdfDocument.js`, `onboarding/drivePdfStorage.js`, and the focused PDF/journal,
  Drive adapter and viewer/browser regression scripts. The missing-file-type label is now
  translated in all nine UI languages. **Verification:** 15 isolated viewer browser groups
  pass across clients/Investment Managers/Compliance Officers, four desktop/mobile viewports,
  dark mode, native whole-page PDF fit, exact open links, HEAD failure/retry and image/text
  viewers; 29 existing onboarding verification browser groups also pass. No fixture runtime
  errors, unhandled rejections or unexpected requests. Backend: **97 groups** pass (PDF/private
  routes 22, publication journal 15, real Drive adapter 23, amendments 13, migration 10 and
  company document access 14), including concurrent reads, stale bindings, active leases,
  stable-current health checks/repair and foreign-owner rejection. Full-source ESLint,
  localization (2,717 phrases × nine languages), whitespace checks and an isolated production
  build pass; built production source matches the final working copy. Actual authorized CO
  HEAD/two ranges/full GET of the reported 112,260-byte PDF return 200/206/206/200 with all
  database writes guarded: zero write attempts and no live file/answer changes. Evidence:
  `/tmp/cosmosis-document-viewer-checks/` and
  `/tmp/cosmosis-onboarding-redesign/officer-readonly-current.json`. The user's development
  server/cache remain healthy (`/login` HTTP 200); no deployment was performed.

- **Completed onboarding PDF redesign:** the filled export now follows the supplied
  `Cosmosis_Onboarding_Redesign.pdf` and `Cosmosis_Codex_Design_Brief.md`: company-led cover,
  single-line title, Cosmosis generator credit, real clickable contents/bookmarks, grouped line
  fields and compact ruled tables across ten logical sections. Poppins 400/600 is embedded;
  body values are 10.5 pt and all labels/metadata are at least 9.5 pt. Dynamic pagination keeps
  complete wording and repeats table headers. The live form controls/workflow are unchanged.
  `pdfModel.js` preserves all applicable stable fields, empty/No/zero/conditional states,
  decimal/currency precision, all agreements/suitability text/eight product warnings, actual
  typed signature records and submitted filenames. Entry-only examples and unselected choices
  no longer appear. Very long display names retain their full text in personal details.
  `pdfBranding.js` resolves the profile company's uploaded private/pinned Drive logo; absent
  artwork uses the company name. PNG/JPEG remain unchanged and WebP uses the existing Next
  codec through an explicit server external. Logos are embedded once and reused across pages.
  Renderer **3** fingerprints company-logo identity, so authorized current-PDF reads/final
  verification refresh older layouts/branding. Original report PDFs retain their exact bytes.
  No live client answers, logos or stored PDFs were modified during implementation.
  Relevant files: `onboarding/{filledPdf,pdfModel,pdfBranding,pdfDocument,verification,server}.js`,
  `api/client-onboarding/pdf/route.js`, `next.config.mjs`; details in
  [docs/onboarding-verification.md](docs/onboarding-verification.md). Reviewable invented sample:
  [artifacts/onboarding-redesign/Filled-Onboarding-Form-Sample.pdf](artifacts/onboarding-redesign/Filled-Onboarding-Form-Sample.pdf).
  **Verification:** 21 PDF/fidelity/private-route groups, 10 private branding groups and 13
  amendment/freshness groups pass, including a 5,000-character display name/username case,
  exact TOC/bookmark destinations, selectable Unicode/embedded fonts, all eight warnings,
  repeated table headings, long repeaters and immutable earlier report PDFs. Existing
  persistence/completion/verification, publication/migration, Drive adapter, saved submissions,
  form-copy parity and company-logo regressions also pass. Full-source ESLint and whitespace
  checks are clean. The isolated dummy-config production build passes and matches all final
  production source files; actual compiled WebP conversion and all three route asset traces
  pass. The existing non-fatal logs-route build diagnostic remains. The invented joint sample
  is **14 A4 pages / 133,028 bytes**; normal-size colour/grayscale and all-page visual review
  pass. Evidence: `/tmp/cosmosis-onboarding-redesign/`. Poppins currently covers Latin/English
  and accented data; other scripts require the existing future font fallback.
  No deployment was performed; the user's development cache/server are preserved.

- **Company logo upload and replacement:** Super Admin Companies Add/Edit and Compliance
  Officer Settings → Company Information → Edit now select/preview PNG, JPEG or WebP logos
  (2 MiB, maximum 4096×4096 pixels). Save uploads a private **Company Logo** image to the
  company's existing named Drive folder; the app returns a private logo URL and safe descriptor.
  Officers can change only their primary company's logo; persisted active account checks also
  protect every read. Extra document grants do not extend logo access. Company registration
  remains Super Admin only. Registration/edit detail saves precede the logo upload; a failed
  upload stays open with a clear partial-save message and retries the same company ID.
  New uploads verify Drive ownership/content before a compare-and-swap replaces the binding;
  failures preserve the saved logo. MongoDB stores metadata only, with the original Drive
  connection pinned for retrieval/cleanup. Temporary previews clear on cancel/identity changes;
  ordinary company POST/PATCH cannot alter logo bindings. See [docs/company-logos.md](docs/company-logos.md)
  for the API, placement, failure behavior and best-effort old/orphan-file cleanup limitation.
  Relevant files: `storage/companyLogo.js`, `companyLogoMetadata.js`, `googleDriveStorage.js`,
  `Company.js`, `api/companies/[id]/logo/route.js`, `clientCompanyLogo.js`, `CompanyLogoField.js`,
  `SuperadminForms.js`, `GenericTable.js`, `CompaniesPage.js`, `ProfilePage.js`, `SettingsSections.js`
  and `CompanyDetailsModal.js`. **Verification:** 46 offline logo/API/schema/folder groups,
  34 company-storage, 72 document-storage and 20 generated-PDF Drive adapter groups pass,
  plus 16 isolated browser groups covering Super Admin create/edit/partial-save retries and
  Compliance Officer save/replace/failure/cancel, manager restrictions, dark/mobile layouts
  and saved previews. No fixture runtime errors, unhandled rejections or unexpected requests.
  Full-source ESLint now has zero errors/warnings (the Profile loader now follows account identity),
  localization passes at 2,716 phrases × nine languages, and the final isolated dummy-config
  production build passes. The existing non-fatal logs-route build diagnostic remains.
  Evidence: `/tmp/cosmosis-company-logo-ui/`; offline harness: `scripts/check-company-logo.cjs`.
  The user's development server/cache are preserved (`/login` HTTP 200 on port 3000).
  No existing company logos/live Drive files were changed; no deployment was performed.

- **Complete onboarding PDF and verification workflow:** final client Phase 6 submission validates
  all six phases/documents, creates a private **Filled Onboarding Form.pdf** and atomically enters
  `awaiting_verification`. The 22 December redesign above supersedes the earlier equal-box layout:
  selected values now use grouped line fields and tables, with complete contractual wording and
  risk warnings retained. Local Poppins fonts/OFL, logos and WebP codec are traced for production.
- Both staff Onboarding dropdowns now include **Verification**. Verify reuses the existing six-phase
  Submitted Information and document viewers. Investment Managers get Complete; only the assigned
  active manager can save required final remarks. Compliance Officers get review and Contact
  Investment Manager, opening an addressed email compose window. Shared managers remain reviewers.
  Completion atomically saves the immutable **Final Onboarding Report** and sets lifecycle
  `completed` / onboarding `approved`. The Completed filter retains report access.
- Clients can update submitted answers through Submitted Information → View → Edit or the
  Onboarding timeline. Submitted forms use explicit **Save Changes**, with no autosave/Auto Fill;
  subsection navigation saves a valid changed subsection, and Cancel/X/Escape discard unsaved
  changes. The server validates all six phases and generates the replacement PDF before one
  compare-and-swap commits answers, snapshot/revision and PDF binding. Failure preserves both old
  answers and PDF. Changes keep 100% completion and return the client to Awaiting verification.
  A previous final report is archived atomically; Verify displays its original metadata/remarks
  and report-bound original PDF separately. Supporting uploads remain sealed. Ordinary
  client status/type APIs cannot reopen a submitted form, including concurrent final-submit races.
  Legacy complete snapshots with old `ongoing` status appear as awaiting verification and obtain
  their PDF lazily on an authorized read/final verification. Both existing generated PDF versions
  for Test Client Four have now been migrated to verified Drive files; no MongoDB PDF binaries remain.
- Generated PDF bytes use the company’s pinned **Google Drive** connection. One stable
  **Filled Onboarding Form.pdf** sits beside the client’s other documents and is updated at the
  same Drive file ID after saved answer edits. Private immutable versions live in **Onboarding
  Form History**. `FilledOnboardingPdf` retains metadata/checksums/Drive references only;
  `FilledOnboardingPdfState` journals the current-file publication and profile commit. New
  generation never writes PDF bytes to MongoDB. Renderer version 3 refreshes old layouts or
  changed printed account/company headings/company-logo identity; `&reportId=` preserves earlier report PDFs.
  `ClientProfile.onboardingVerification` embeds hidden, immutable report metadata/remarks/phases/docs
  and `onboardingVerificationHistory` retains earlier reports after amendments. Scoped APIs are
  `/api/client-onboarding/pdf` and `/api/onboarding-verification`. Role/tenant/assignment checks,
  same-request retries and cross-profile replay protection are enforced server-side.
  Details, scripts and current limitations: [docs/onboarding-verification.md](docs/onboarding-verification.md).
- Final verification completed **21 Dec 2026**: **269 offline/integration groups** pass (completion 4, verification 18,
  PDF 15, amendments/freshness 12, persistence 24, storage 72, saved submissions 7, reports 35,
  company access 14, officer assignments 29, Drive PDF adapter 20, publication journal 9 and
  generated-PDF migration 10), plus **29 browser groups** for phase/document review, completion/retry,
  immutable report/name snapshots, role restrictions, dark/mobile layouts, focus/Escape cleanup
  submitted amendments, Cancel/no-autosave, failed-save preservation, new PDFs and original
  report/PDF history. The repeatable harness is
  `scripts/check-onboarding-verification-browser.cjs`; it requires an isolated localhost app
  copy and intercepts every API with invented records. Six fixture screenshots document the
  staff Help/User Guide sections. Evidence: `/tmp/cosmosis-onboarding-completion/`.
  Source parity checks all six forms (18 agreements/notes, 107 instructions, eight product
  warnings and 41 explanatory blocks). Full-source ESLint has one existing Profile hook warning;
  localization (2,697 phrases
  × nine languages), client/IM guide integrity, scoped CO guide integrity and an isolated
  dummy-config production build pass. All three production PDF callers trace both local fonts
  and their license; actual production route imports/invalid-identity rejections pass as well.
  Final PDF captions preserve experience year ranges and percentage wording. Saved final reports
  preserve their original client name, including nested viewers. Client Help/User Guide explain
  atomic amendments, the PDF and re-verification. PDF font coverage is Latin/English, and reference-aware
  generated-orphan cleanup remains future work; see the linked document.
  Nemesis Test Client Four's existing saved PDF was regenerated through the protected API:
  **26 pages, 242 equal-sized boxes**, revision 43 retained and every saved answer/status/upload/report
  unchanged. Its current Drive file is `1AqtazoFm0mqkQIWYHge3BDx2mkrNJNVX`, beside the existing
  client documents, with earlier versions in Onboarding Form History. The migration verified both
  original hashes, removed both Mongo `bytes` fields and preserved a whole-profile integrity hash
  excluding only the updated PDF descriptor/timestamp. Private evidence: `/tmp/cosmosis-pdf-drive/`
  (migration log, final native inventory, scoped Drive reads and real invented-edit cleanup report).
  Earlier layout evidence remains under `/tmp/cosmosis-pdf-redesign/`. No other live clients changed.
  The local development server remains on port 3000. No deployment was performed.

- **Phase 6 upload cleanup AbortError:** removed the remaining native upload-controller abort
  from `onboarding/ClientDocumentUploads.js`. Cleanup now invalidates the operation and account
  guards; `lib/clientDocumentUpload.js` receives `shouldContinue` and checks it around file reading,
  hashing and every multipart/session/chunk/status/recovery request. A stopped upload returns null,
  and the component rechecks ownership before consuming results. No later chunks/files, stale UI
  updates or late client audit events proceed after cleanup. Genuine current-upload failures still
  surface normally with retry, stable request IDs and existing server validation.
  The currently running bounded request may finish server-side; reopening reloads saved records.
  Optional transport AbortSignals remain available to other callers, while this component sends none.
  Verification: **19 offline transport groups**, **68 storage cases**, **23 onboarding cases**,
  full-source ESLint (existing Profile hook warning only), localization/client guide integrity and
  an isolated dummy-config production build pass. Evidence: `/tmp/cosmosis-upload-cleanup/`.
  **12 real-browser StrictMode lifecycle groups pass** against the actual upload component and
  UserProvider: normal small/three-chunk/multi-file uploads, close during small/session/chunk/recovery
  requests, account/company/role switches, stale errors after reopen and genuine failure/idempotent
  retry. Instrumentation records zero native document-request signals/aborts, runtime errors,
  unhandled rejections or unexpected fixture API requests. API traffic is intercepted with invented
  records; no live documents are used. Preview/build copies were stopped/removed after verification,
  and the user's port 3000 development server remains running.
  Updated `docs/google-drive-storage.md` and superseded the older native-upload-cancellation notes.

- **Staff sidebar order and stable Clients pagination:** `dashboard/config.js` now lists both
  staff sidebars as Dashboard → Onboarding → Submissions → Management, followed by the existing
  standalone links. The Compliance Officer retains the **Client Onboarding** label. All existing
  menu keys, permissions and ordering within each dropdown remain intact.
- Reproduced the Clients table returning from page 2 to page 1 after its three-second refresh:
  each response supplies a fresh record array, triggering TanStack's default page-index reset.
  `GenericTable.js` now disables that automatic reset, preserves the selected page during data
  refreshes/additions/value updates and clamps to the last valid page when records are removed.
  Changed search text, selected search field, page size and explicit `resetPaginationKey` still
  reset to page 1. The shared fix also protects other GenericTable consumers during data updates.
  Verification: **13 fixture browser groups pass**, covering both staff sidebar dropdowns,
  two real polling intervals on page 2 per role, focus/save-event refreshes, changed values,
  additions/removals, search/field resets, empty-result recovery, mobile paging and the Notifications
  custom filter reset when its result count stays unchanged. No runtime exceptions or unexpected
  fixture API requests. Full-source ESLint (existing Profile hook warning only), localization,
  client/manager guide integrity and an isolated dummy-config production build pass. Evidence:
  `/tmp/cosmosis-sidebar-pagination/` (baseline reproduction, browser checks and verification logs).
  Regenerated 34 staff navigation guide screenshots (29 changed, five identical); browser captures
  use intercepted fictitious API data. Fixed the two RM capture crops to follow the Management
  group instead of the first group, and switched `client-report-fixtures.cjs` to the existing
  module loader so its onboarding import resolves. Capture evidence and asset list are under
  `guide-nav/` in the same evidence directory. Temporary preview/build copies were removed;
  the development server on port 3000 remains available. No deployment was performed.

- **Search within submitted phase data:** every Submitted Information view now has a compact
  search field immediately before Use Magnifier. `SubmissionViewModal.js` searches labels, saved
  values and section/holder/adviser headings locally, ignoring case/accents. Matching rows are
  yellow, with stronger emphasis for the current result; the modal body scrolls to that row after
  a short typing delay. All sections remain available. Enter/Shift+Enter cycle through matches;
  the native clear control removes highlighting, and Escape in the search clears it first.
  Match count/no-match status and keyboard instructions are accessible and translated into all
  nine languages. The magnifier copies the current highlights. Narrow modals put Search above the
  magnifier/close controls based on the card's available width, including beside the tablet sidebar.
  `DetailRow` adds optional className/rowRef presentation hooks while
  preserving existing callers; styles are scoped to `submissions.css`.
  Completed the interrupted verification and fixed two reproduced defects: native capture-phase
  Escape handling now clears a focused search before ModalShell can close, and a named inline-size
  container prevents tablet header controls from overflowing or squeezing out the reading area.
  Verification: **44 fixture browser groups pass** (28 interactions across client/Investment Manager/
  Compliance Officer, 14 English/German header layouts at 1920/1440/1104/1024/820/768/390px, and
  two translated searches). Checked label/value/group matching, case/accents, yellow light/dark
  highlights, internal scrolling, Enter/Shift+Enter, polling, native clearing, no-match states,
  magnifier copying and Escape priority. No fixture runtime errors or unexpected API requests.
  All-source ESLint (existing Profile hook warning only), localization (2654 phrases × nine
  languages), client/manager guide integrity and the final isolated production build pass.
  Refreshed the two affected client submission guide images. Evidence:
  `/tmp/cosmosis-submission-search/` (results, header/German checks, screenshots and final build log).
  A build check disturbed the local development cache; restarted the development server with a
  fresh cache and verified `/login` and the existing dashboard respond normally on port 3000.
  Temporary preview/build copies were removed after verification; no deployment was performed.

- **Standard submission-view width and reading lens:** all six Submitted Information phase data
  views now use Personal Details' 1200px maximum width, constrained by the content stage/viewport.
  The former 720px single-subsection override is removed from `submissions.css`. All three roles
  use the same `SubmissionViewModal.js` header with **Use Magnifier** immediately before Close.
  Mobile places that control beside the cross above the title, with Edit on its own row.
  The existing HelpMagnifier reads saved values/grouped rows with the correct styles and theme;
  it sits above the modal, refreshes for changed data/language and clips to the scrolling body.
  Escape dismisses the lens first; a second Escape closes the modal. A mouse click dismisses the
  lens, while touch reading/scrolling remains available. Other dashboard dialogs/form sizes retain
  their existing settings; this change applies to the Submitted Information data views.
  Verification: **38 fixture browser groups pass** (24 phase/viewport width comparisons, staff
  representatives, desktop/mobile lens interactions and touch/style/polling checks). All phases
  measure 1200/1138/802/366px at 1920/1440/1104/390px respectively; the button remains beside and
  before the cross. The lens preserves row/group styles, renders values at 2× scale, and cleans
  up on close. No runtime errors or unexpected API requests. Targeted lint, localization, guide
  integrity and isolated production build pass (existing Profile hook warning and non-fatal
  logs-route build diagnostic retained). Refreshed the two client submission guide images.
  Evidence: `/tmp/cosmosis-submission-standard/` (results, touch results, screenshots, capture/build
  logs). The build copy and fixture preview were removed; the user's development server/cache
  were preserved.

- **Separate holder/adviser details in submission views:** `SubmissionViewModal.js` groups saved
  Account Holders fields beneath **Account Holder 1** / **Account Holder 2**, and External Advisers
  beneath **Adviser 1** / **Adviser 2**. Each group retains the aligned label/value rows, without
  repeating its holder/adviser prefix in every label. Scoped `submissions.css` styles add a clear
  gap, divider and smaller translated subheading between each pair. Groups use stable field keys
  and only appear when saved fields exist; all other subsections retain their existing structure.
  Verification: **8 fixture browser cases pass**, covering all three roles, 1440/1104/390px,
  light/dark, paired people, single-holder/no-adviser and adviser-2-only data. Recorded values stay
  with the correct person; no empty groups or overflow. No runtime errors or unexpected API calls.
  Targeted ESLint, localization (including all 23 shortened field captions), guide integrity and
  whitespace checks pass. Refreshed the two affected client submission guide images. Evidence:
  `/tmp/cosmosis-submission-groups/` (results, grouped screenshots and capture log).

- **Submitted Information view layout:** `styles/submissions.css` now stacks every saved
  subsection as a full-width card instead of a two-/three-column grid. Each field retains one
  label/value row with aligned top edges and consistent line spacing, including on phones;
  long text wraps inside its column. This shared viewer covers clients, Investment Managers
  and Compliance Officers. Existing modal sizing, save dates/status and document links remain.
  Verification: **12 fixture browser cases pass** across all three roles, six-/single-subsection
  phases, 1440/1104/390px layouts, dark mode, long labels/values/document links, scrolling and
  Close. Stable desktop/mobile screenshots confirm full opacity, aligned rows and no overflow.
  No runtime errors or unexpected API calls. Targeted ESLint/whitespace checks and client guide
  integrity pass; refreshed only `client/submission-view.webp` and `client/submission-actions.webp`.
  Evidence: `/tmp/cosmosis-submission-rows/` (results, screenshots and capture log).
  The isolated preview was stopped/removed; the user's development server was retained.

- **Completed the interrupted onboarding persistence request:** the 15–16 Dec sessions stopped
  during final verification when credits ran out. Client form answers now persist across all six phases and
  21 subsections through `api/client-onboarding`, the shared `lib/onboarding/{contract,server}`
  validation/state contract and protected `ClientProfile.onboardingForms` records. Ordinary
  controls are controlled inputs through `FormAnswerContext`; drafts autosave, and validated
  subsection/phase completions drive progress rather than seeded phase flags.
- Phase windows provide text-only **Auto Fill** and **Use Magnifier** controls. Auto Fill creates
  fresh invented values only when clicked, for the current subsection. Next remains disabled until
  applicable required fields are valid; successful subsection completion unlocks the next section.
  Completing a phase validates the entire phase and returns to the timeline. Phase 6 also needs
  actual categorized Identity/Proof of Address uploads and checked confirmations; final completion
  verifies provider ownership and atomically stores a full answer/document snapshot.
- Saved subsections, drafts, actual values and dates replace generated submissions. Client Edit
  reopens its saved phase; editing an earlier answer invalidates downstream completion while
  retaining later answers. Investment Manager and Compliance Officer views refresh visible saved
  progress every three seconds and on focus; client forms/status refresh every two seconds, with
  local save events triggering a refresh. Their list reads omit field answers and document details;
  authorized detail reads load the requested record. On-hold/cancelled clients see status/contact screens on Onboarding,
  Submitted Information and Submitted Documents; APIs also seal answers and existing file URLs.
- The previous session applied the authorized cleanup to the six inventoried Nemesis sample
  profiles, four sample PDFs, four manager copies and five sample reports. Read-only cleanup
  plans on 16 and 18 Dec confirm **zero sample documents or shared copies**; cleanup was not reapplied.
  Accounts, manager assignments and lifecycle statuses remain available for new form entry.
- Finished missing localization integration: `catalog.js` now loads `onboardingpersistence.json`,
  including the 26 missing Help/guide/validation phrases in all nine languages. The localization
  checker now compares every JSON phrase with the actual runtime catalog, catching missing imports.
  All **2649 phrases × nine languages**, client Help/guide integrity (7 sections, 36 topics,
  125 steps, 71 images) and Investment Manager guide integrity pass. Client guide images were
  refreshed in the preceding committed work.
- Fixed saved-subsection navigation in `OnboardingPage.js` and `onboarding/PhaseModal.js`: Start
  resumes the saved current subsection; Submission Edit honors its section parameter; future
  section requests are clamped and invalid/fractional phases do not open nonexistent forms.
- Fixed a reproduced slow-save navigation race: editing while Next/Previous/Complete/Close was
  saving could discard the late edit when the modal switched sections or closed. A synchronous
  navigation guard and disabled fieldset now freeze form/upload controls during navigation saves
  and prevent duplicate navigation. Failed saves retain the draft and restore editing; ordinary
  background autosaves still allow typing and save the latest changes. The fieldset uses
  `display: contents` so Phase 6 retains its existing two-panel layout.
- Backend verification: **173 offline cases** pass (onboarding 23, saved submissions 6, document
  storage 68, reports 34, company document access 13, officer assignments 29). **Seven real MongoDB
  groups** verify full save/reload/conflicts, every subsection, staff reads, actual temporary GridFS
  files/final snapshot, halt/cancel/resume and earlier-edit invalidation. All invented users,
  profiles, files and chunks were removed; existing records were retained. Evidence:
  `/tmp/cosmosis-onboarding-mongo-{check.cjs,results.txt}`.
- Browser verification: **41 fixture groups** cover all six phases/21 subsections, draft reload,
  retry/random Auto Fill/magnifier, real saved submissions, hold/cancel/resume, slow polling,
  manager/officer progress and detail refresh, saved-section links, delayed navigation saves
  and modal layout at 1920×1080, 1440×900, 1104×792 and 390×844. Desktop header/footer remain
  82.78px/71.59px; text actions stack on mobile without overlap, preserving 80vw/90vh bounds.
  No runtime errors or unexpected live API calls. Evidence:
  `/tmp/cosmosis-onboarding-browser/` (results, staff/resume/navigation-race results, dimensions,
  slow/layout logs and desktop/mobile screenshots).
- Full-source lint and the final isolated dummy-config production build pass, with zero lint
  errors and the existing Profile hook warning. The existing `/api/logs` static-generation
  diagnostic is non-fatal. Build evidence: `/tmp/cosmosis-onboarding-final-build.log`; the
  temporary build copy and fixture preview were removed. The user's existing development
  server on port 3000 and its cache were preserved; browser evidence was retained.
- Notification generation remains deferred as explicitly requested. Phase 0 remains a legal reader
  without persisted acceptance; joint/corporate/trust forms remain unavailable.

## Previous handoff — 15 Dec 2026

- **Company View matches Edit size and alignment:** View now shares Edit's 1200px maximum width,
  760px height and viewport height limit. Its body portal follows the dashboard content-stage
  bounds through ResizeObserver/window resize, so position and frame also match with a collapsed
  sidebar. The Edit modal is unchanged. Labels/values use consistent columns and top alignment;
  identity is beside stacked contact/address cards, storage fields span the full width in paired
  rows, and Notes spans the bottom. Long labels/values wrap, with responsive stacking on phones.
  Relevant files: `superadmin/CompanyDetailsModal.js` and `superadmin/company-document-storage.css`.
  Verification: **10 fixture browser cases pass**, including exact View/Edit frame comparisons at
  1920×1080, 1440×900, 1104×792 and 390×844; sparse/long data; dark/German layouts; resizing;
  collapsed sidebar; read-only behavior, close/Escape/focus and no unexpected API calls/runtime
  errors. Targeted ESLint and whitespace checks pass. Evidence:
  `/tmp/cosmosis-company-modal-sizing/{baseline.json,results.json,alignment.json,check.cjs}`.
  English/German label/value top edges align within 2px and value columns share consistent starts.
  The isolated preview was stopped/removed; the user's development server was retained.

- **Completed Super Admin Companies View/column update:** Companies now has View, Email, Edit and
  Delete actions. Tenant Key and Phone are omitted from the table and its field filter; the search
  placeholder now describes name/contact/email. Those values remain available in company details
  and in the existing create/edit forms.
- `superadmin/CompanyDetailsModal.js` shows read-only identity/status/registration, primary contact,
  address, safe stored Drive status/account/root/quota and Notes through ModalKit. It portals above
  the dashboard, traps button focus and makes the underlying page inert. The parent only displays
  the selected company for the current Super Admin identity; View does not save or refresh storage.
  Labels and the corrected search hint have nine-language translations.
- Finished the interrupted verification: fixed focus restoration by finding the current View button
  after table cells remount, and by restoring background interaction during layout cleanup before
  the focus-return frame. Scoped title/subtitle wrapping prevents long names from overflowing View.
  All **8 fixture browser cases pass**: removed headers/filters, complete/sparse read-only details,
  Close/Escape and focus return, retained edit fields, tablet long names, mobile and dark mode.
  No data mutations, page errors or unexpected API calls; the existing table-whitespace console
  warning remains. Targeted lint and localization (2347 phrases × nine languages) pass.
  Evidence: `/tmp/cosmosis-company-view/{results.json,check.cjs}`. Relevant files: `CompaniesPage.js`,
  `superadmin/CompanyDetailsModal.js`, `superadmin/company-document-storage.css`, the shared toolbar
  and `translations/rootextras.json`. The isolated preview was stopped/removed; the user's
  development server and existing data were retained.

- **Client document options use one information row:** each on-page choice lays out its file icon,
  name, upload date/time, file type, size and availability in aligned columns with consistent gaps.
  The date/time follows the name instead of sitting below it. Long names use an ellipsis and a
  full-name tooltip. File type is omitted at ≤1200px; narrower screens simplify/wrap the metadata
  so the row stays readable. The staff Review Documents modal keeps its existing stacked metadata.
  Relevant files: `SubmittedDocumentsPage.js` and `styles/submitted-documents.css`.
  Verification: 13 fixture browser checks pass, covering horizontal alignment/non-overlap at
  1920/1440/1280/1104px, long-name tooltips, 650/390px layouts, dark mode, viewer return/focus/search
  and both staff roles. Targeted ESLint and nine-language localization pass. No runtime errors or
  unexpected API calls. Four affected guide images were refreshed and client guide integrity passes.
  Evidence: `/tmp/cosmosis-document-rows/{results.json,check.cjs,capture.log}`.
  The isolated preview was stopped/removed; the user's development server was retained.

- **Phase 6 two-column documentation layout:** checklist checkboxes and Notes share the left half;
  the entire existing upload panel occupies the right half. Equal grid columns stretch to the same
  height, with Notes filling the remaining left-panel space. At ≤820px the panels stack. Phase 6
  retains its measured 80vw × 90vh outer modal size through a scoped `onb-documentation-modal`
  class in `PhaseModal.js`; other phases keep their existing natural/max-height behavior. The
  Phase 6 section title wraps safely on phones. Relevant files: `Phase6DocumentationChecklist.js`
  and `document-uploads.css`; upload transport/storage behavior is unchanged.
- **Client Submitted Documents shows choices on the page:** the existing heading, description and
  toolbar remain, while the client table/Review modal are replaced by shared document-selection
  content directly on the page. Name/Type/Size/Upload Date filters search the choices; switching
  fields clears the prior query and date matching follows the displayed local calendar date.
  Available document buttons open the existing Document Viewer; Back/Close restores the choices,
  selected file, search and focus. Empty/unavailable/error/retry states and account identity guards
  remain. Staff roles retain their table → Review Documents radio selection → View Doc flow.
  Relevant files: `SubmittedDocumentsPage.js` and `styles/submitted-documents.css`.
- Client Help/User Guide instructions, nine-language translations and screenshot capture selectors
  are updated for the two-column form and direct document selection. These remain documentation
  for saved Phase 6 uploads; the 18 Dec persistence update also saves checklist ticks and Notes.
- Verification: **19 fixture-only browser cases pass**, including Phase 6/Phase 2 modal dimensions
  at 1920×1080, 1440×900, 1104×792 and 390×844; equal desktop column widths/heights; dummy upload;
  direct selection/viewer return/focus; all search fields; stale account responses; error/retry/empty;
  dark/mobile; and both staff roles' existing review flow. No page errors or unexpected API calls.
  All API requests, document previews and uploads were intercepted; no live client data was used.
  Full-source/capture-script lint has zero errors and the existing Profile hook warning; production
  build passes in an isolated dummy-config copy. Client guide integrity covers 36 topics/125 steps/
  71 images, localization passes 2345 phrases × nine languages, and 15 affected guide screenshots
  were refreshed. Evidence: `/tmp/cosmosis-client-layout/{baseline.json,results.json,check.cjs,build.log,capture.log}`.
  The temporary preview was stopped/removed and the production build copy removed; the user's
  development cache/server were retained.

- **Completed the interrupted company-storage follow-up:** recovered the previous session and
  supplied request. Storage migration/runtime/UI were implemented; its final officer multi-company
  document access work needed completion and verification. Super Admin can grant up to 20 extra
  companies when adding officers or editing them through Users or Compliance Officers.
- Fixed `SupervisorPage.js` to load existing `documentCompanyIds`, allow revocation, clear grants
  on a role change, remove the primary company from extra grants and omit assignments for other
  roles. The existing Users editor/add form already handled those cases. Assignment phrases were
  already translated in `companystorage.json`; all nine languages pass integrity checks.
- Fixed a confirmed concurrency issue in `api/users`: a pending ordinary profile edit could restore
  grants revoked by an administrator. PATCH now atomically matches the observed role, primary
  company and grant array, returning HTTP 409 on concurrent access changes. Added regressions for
  concurrent revocation, role changes, company changes and accounts predating the grant field.
- `documentReadScope` reloads active persisted membership/grants for each list/read request;
  officer access selects the authorized profile's company and document's pinned storage connection.
  Revoked grants stop subsequent list/GET/HEAD/download requests with the existing JWT. Client/RM
  restrictions remain, and grants do not enable document writes or other company workflows.
- Updated `docs/company-specific-google-drive-storage.md` and the schema/API/workflow descriptions
  below to remove stale claims that multi-company document access was not implemented. Deployment
  secrets/cron, OAuth publishing and live tests of a second real account remain separate follow-ups.
- Verification: **143 offline checks** (34 company storage, 67 document storage, 13 document access,
  29 officer assignments), **7 localhost groups**, **11 officer UI fixture cases**, **15 live Drive groups**, localization
  (**2323 phrases × nine languages**), full-source/affected-script lint and isolated production build
  pass. The HTTP smoke now covers real persisted officer creation, grant preservation and same-JWT
  revocation, with only invented records. The UI preview was stopped/removed; the user's dev server
  was retained. Evidence: `/tmp/cosmosis-completion-review/` and `/tmp/cosmosis-officer-ui/`.
  Live cleanup removed all 16 tracked dummy files, both invented manager subtrees and synthetic
  storage/user/profile records with zero failures. The isolated build copy was removed after success.
  Final read-only migration verification confirms all four existing documents/four copies, original
  root and zero ownership conflicts/foreign-company documents; no real file bodies were read.
  Existing diagnostics: Profile hook warning, non-fatal `/api/logs` build log, table-whitespace browser
  warning and mobile modal title/close overlap with the fixed top bar; grants and Save remain usable.

## Previous handoff — 14 Dec 2026

- **Company-specific Google Drive storage:** the supplied request is
  `/home/mos/.codex/attachments/740077ef-9e50-40d4-85d0-882aaf406644/Pasted text.txt`.
  Backend/configuration UI and runtime cutover are implemented. `StorageConnection` holds immutable
  company/account/root IDs and hidden AES-256-GCM refresh-token ciphertext; Company stores a safe
  summary. Global OAuth Client ID/Secret remain shared. Runtime `getDriveStorage({companyId,
  storageConnectionId?})` is async and uses independently cached OAuth clients; no global token/root
  fallback remains. Document/session/folder/replica/cleanup records pin their storage connection.
- Nemesis (`6989cd6585f3277b00e85b89`, legal name Nemesis Asset Management) was migrated to
  `6b1fbeade38bc904ba6d8d1b`. The supplied Google account, existing root, all four document IDs and
  four manager copies were verified and preserved. No foreign-company documents or ownership
  conflicts were found. `STORAGE_ENCRYPTION_KEY` was securely generated in ignored `.env.local`;
  its value was never printed. Legacy token/root variables were removed after successful live
  checks. A second migration using only the DB configuration reused the same connection/root.
  Evidence: `/tmp/cosmosis-company-storage-{migration,migration-repeat}.json`; metadata-only
  private backup paths are included there. Configuration and credential revisions match.
- Super Admin company create/edit has Document Storage Configuration, masked blank replacement
  token, Test/Update/Refresh/Reconnect/Disconnect and quota warnings. Ordinary company APIs return
  explicit safe DTOs. Registration without Drive is allowed. A failed supplied configuration is
  validated before company creation; rare post-create persistence failure returns a safe warning.
  The existing public `/api/register` privilege-escalation path now requires an active persisted
  Super Admin, and its public middleware bypass was removed.
- Nemesis retains `manager-client-v2` named folders and shared copies. Future company connections
  default to `client-category-v1`; their independent root holds client/category folders. Existing
  primary-company workflows are preserved; explicit Super Admin assignments extend officers'
  document reads only. Storage routing uses the authorized document's company and immutable connection.
- Verification: **34 company-storage offline checks**, **67 document/routing checks**, **17 company
  storage UI fixture cases**, **15 live Drive groups** and **6 localhost API groups** pass. The final
  localhost check repeated successfully after removal of the legacy variables. All 16 tracked dummy
  files, two invented manager subtrees and synthetic records were removed with zero failures.
  All four existing documents passed provider metadata/ownership verification after migration.
  Source lint has zero errors and the existing Profile hook warning; localization covers 2323
  phrases × nine languages. An isolated production build passes with the non-fatal logs diagnostic.
  See `docs/company-specific-google-drive-storage.md` for schema/API/UI details, migration,
  evidence, required hosting secrets and remaining production/future-account tests. Preserve the
  existing encryption key when deploying; do not generate another key for the same database.

- **Document link wording:** the shared Submitted Documents viewer (enabled and disabled action,
  covering all three roles) and Phase 6 upload list now say **Open Document in New Tab**. The new
  label is translated into all nine supported languages. New-tab link behavior and audit labels
  are retained. Relevant files: `SubmittedDocumentsPage.js`, `ClientDocumentUploads.js` and
  `translations/rootextras.json`. Verification: targeted ESLint and localization integrity.

- **Named Drive hierarchy and shared-manager copies:** implemented
  `Cosmosis Documents / Company name [ID] / Investment Manager name [ID] / Client name [ID] / files`.
  Categories remain metadata, without category subfolders for new uploads. Stable immutable keys
  reuse folders and update labels when names change. The primary manager holds the canonical file;
  other active same-company shared managers get durable, physical, server-side copies.
- `storage/documentPlacement.js` resolves authoritative company/client/manager identities, moves
  existing Drive files without changing their IDs/private URLs, retries allocated copy IDs, and
  retires obsolete copies after unsharing/reassignment/replacement/deletion. Per-profile leases,
  upload/assignment checks and observed/pending folder bindings protect concurrency and private reads.
  `StorageReplica` retains unsettled copy state without TTL. `ClientProfile` gains placement state,
  upload manager/pending folder and layout markers; `StorageFolder` gains manager ID.
- Upload completion and client assignment PATCH synchronize placement immediately; reconciliation
  also processes bounded placement batches and replica cleanup. `/api/clients/me` excludes internal
  placement state. Existing document screens and their AbortError fixes are retained.
- `scripts/reorganize-drive-documents.cjs` defaults to a read-only plan; `--apply` reorganizes only
  persisted application Drive documents and creates the current shared-manager copies. Final apply:
  two shared profiles, four existing documents; two originals moved and two new copies created,
  with four current shared copies total. All four original file IDs were preserved. No originals
  were deleted, and no profiles remain pending. It does not download real content
  or change GridFS uploads; old empty category folders are retained.
- Verification complete: **63 offline checks pass**, full source/integration-script lint has
  zero errors and the existing Profile hook warning, isolated production build passes. The updated
  live dummy integration passes all **14 groups**, including real application uploads, signed private
  reads for both managers, sharing/reassignment, replacement/delete copies and resumable uploads.
  All 16 tracked dummy files, test folders/accounts/company/profile/storage rows were removed with
  zero failures. Existing-data verification checked names/ancestry, ownership, sizes and matching
  source/copy MD5 metadata without reading real contents. The user's running dev server started
  after the schema update and was retained. Isolated build copy removed after the passing build.
  Evidence: `/tmp/cosmosis-layout-{offline-results.txt,live-results.json}` and
  `/tmp/cosmosis-drive-layout-{applied,verified}.json`. Private original placement snapshot:
  `/tmp/cosmosis-drive-layout-before-f1ee3cd6-401d-4944-81b9-554a818f5ed8.json` (mode 0600).
  See `docs/google-drive-storage.md` for the current layout and operations.

- **Submitted Documents preview cleanup:** `SubmittedDocumentsPage.js` text GET and private-PDF
  HEAD effects use local active guards instead of cleanup-triggered AbortController cancellation.
  This shared viewer serves client, Investment Manager and Compliance Officer dashboards. Late
  success/error responses are ignored after close, URL changes or retry. Text previews retain the
  200,000-character limit and cancel/release their stream reader on cleanup/completion; a response
  arriving after cleanup has its body cancelled without updating state. Other document read paths
  have no remaining explicit AbortControllers. Upload cleanup now uses the cooperative operation
  guards from the 18 Dec follow-up; notification-write cancellation remains.
  Targeted lint and **11 fixture-only Chromium cases pass**: all three roles' delayed text/PDF
  close/switch flows, text/PDF retry, a late previous-document error, truncation and pending-stream
  cleanup. Zero read-signal aborts, page errors, unhandled rejections or runtime overlays. Baseline
  native Chromium recorded the previous GET aborts but did not reproduce the host-specific overlay.
  Results/harness: `/tmp/cosmosis-abort-browser/{submitted-results.json,check-submitted.cjs}`.
  The isolated preview was stopped/removed; the user's server and live documents were untouched.

- **Phase 6 cleanup AbortError:** `ClientDocumentUploads.js` no longer aborts its read-only
  `/api/client-documents/mine` load during cleanup. This follows the existing Notifications,
  PassKeyGate and dashboard loader convention for the development error overlay. Effect-local
  active and current-account guards discard late success/error/loading updates. The upload portion
  was superseded on 18 Dec: cleanup invalidates the operation without native request abortion,
  blocking later chunks/files and stale account updates. See the latest handoff for verification.
  Targeted ESLint, seven upload-transport checks and six fixture-only Chromium lifecycle cases pass:
  StrictMode close/reopen, small/chunked upload cancellation, stale previous-account success/error
  responses and role changes. Zero page errors, unhandled rejections or runtime overlays. Native
  Chromium did not reproduce the original host's overlay before the fix, but baseline GET aborts
  were observed; the patched read path emits none. Results/harness:
  `/tmp/cosmosis-abort-browser/{results.json,check.cjs}`. The isolated preview was stopped/removed;
  the user's development server remains running and no live data was accessed.

- **Google Drive integration recovered and reviewed:** compared the 11 Dec implementation with the
  original supplied “Cosmosis – Google Drive Document Storage Integration” document. New uploads
  use private Drive storage; existing GridFS files remain readable and are not migrated or deleted.
  The service supports OAuth refresh, idempotent root/company/client/category folders, private streams,
  replacement/deletion and quota monitoring. Existing frontend designs are preserved as requested;
  replacement/deletion and Super Admin quota are backend/API capabilities, without new controls.
- Uploads above 3 MiB use protected resumable requests, capped at 3 MiB per request and 20 MiB per
  file. Server-side validation verifies content signatures, SHA-256, ownership and folder bindings.
  Durable upload sessions and deletion intents retain cleanup/recovery information until settled.
- **Verification repair:** the interrupted session left a test mock that matched alias imports but
  missed relative imports of the same Drive module. Fixed `scripts/check-document-storage.cjs`
  and added five cleanup/cron regression cases: all **49 offline checks pass**. The browser transport
  separately passes seven mocked scenarios. Renamed lint-rejected `module` bindings in this check,
  `scripts/lib/load-server-module.cjs` and `scripts/setup-google-drive.cjs`.
- Live read-only verification confirms working Google authentication, an accessible configured root
  folder, and 5 GiB total capacity with approximately 5 GiB available. All **12 live dummy-test groups**
  pass: hierarchy/categories, concurrency, PDF/PNG, MongoDB, range/full reads, replacement, deletion,
  resumable chunks and failed-write cleanup. All five tracked dummy files, synthetic company folders,
  cache rows and dummy profile were removed with zero cleanup failures; the root was retained.
  Root setup was run twice successfully with the same root ID and no environment-file changes.
  Production build passes in an isolated temporary copy (removed afterward); source plus maintenance-script ESLint passes with only the
  existing Profile hook warning. The existing `/api/logs` build diagnostic is non-fatal.
- **Deployment still needs configuration:** `.env.local` has the four Google variables, but lacks
  `CRON_SECRET`. Added `vercel.json` with daily `GET /api/cron/reconcile-documents` at 00:00 UTC
  (approximately 05:00 Asia/Karachi); it becomes active only after production deployment. Configure
  the private bearer secret and Google variables in the hosting environment. Super Admin can also trigger
  `POST /api/storage/reconcile`. Do not claim unattended cleanup or Vercel deployment is verified.
  Existing application-wide release issues in §11 are separate from this storage review.
- Full implementation/deployment reference: `docs/google-drive-storage.md`.

## Previous handoff — 11 Dec 2026

- **Phase 1 form spacing / Phase 6 upload width:** `Phase1PersonalDetails.js` has a scoped
  `.onb-phase1-personal-details` root. Holder 1/2 and Adviser 1/2 fields receive 0.5rem top/bottom
  margins, increasing separation between complete label/control units from about 17.6px to 33.6px.
  The four Investment Services units have a dedicated vertical stack with 2rem gaps and 0.75rem
  outer padding. Only its choice-group bottom margin is removed; label/control spacing is unchanged.
  Phase 6 wraps uploads and Notes in `.onb-documentation-fields`: 50% desktop, 100% at ≤820px,
  with Notes filling that shared width. Upload card and Notes textarea align exactly.
  Before/after checks across 1920×1080, 1440×900, 1104×792 and 390×844 preserve modal/header/footer
  sizes and Phase 2 layout, with no added overflow or runtime errors. Targeted lint and client-guide
  integrity pass; six affected captures refreshed and mocked upload success verified.

- **Client Settings icon:** `dashboardConfigs.client` explicitly uses `icon: "settings"` for
  its Settings entry, so the sidebar shows the shared gear while retaining the `profile` destination.
  Targeted lint and configuration/render-path checks pass.

- **Client Submissions dropdown:** the client sidebar now groups Submitted Information (`submissions`)
  and Submitted Documents (`documents`) under Submissions. Submitted Information retains the existing
  client phase rows/detail windows, with its heading and toolbar renamed. Submitted Documents reuses
  the staff storage table, Review Documents and Document Viewer for one own-account row loaded only
  from `/api/client-documents/mine`, without a staff pass key. Staff endpoints/gates remain intact.
  Data/error/modal visibility is keyed to role/company/account identity. Ordinary phase details still
  use generated sample data, while documents are persisted Phase 6 uploads.

- **Client Settings:** Company Information is omitted for client accounts in `SettingsSections.js`.
  Password, Appearance, Language and Personal Information remain available; the company name remains
  in the account summary/personal fields. Other roles retain their existing Company Information section.
  Client Help, guide steps, translations and capture script match the change; the obsolete company
  screenshot was removed and eight Settings / three Help captures refreshed. Targeted lint,
  documentation/localization integrity and client/staff browser checks pass.

- **Client Help and User Guide:** the client sidebar now includes User Guide and Help after
  Settings. Both use the existing shared layouts with client-only content, top-bar search and
  `?menu=help` / `?menu=userguide` support. Help has seven sections and 34 functions covering
  Dashboard, Onboarding, Submitted Information, Submitted Documents, Settings and both documentation pages. Its hints and
  empty-search examples describe client tasks; staff defaults are preserved through optional props.
- `clientUserGuideContent.js` provides 36 searchable topics across eight sections, with 125 steps
  and 71 real browser screenshots under `public/images/user-guide/client/`. Topics cover prerequisites,
  all six forms, uploads, contact, submissions, personal/password/preferences and navigation.
  Content distinguishes saved Phase 6 uploads from unfinished form saving, generated submission
  samples, placeholder Notify/Edit actions and the unavailable client notification inbox.
  Client guides do not advertise staff pass keys or disabled font-size controls.
- `clientguide.json` / `clienthelp.json` localize new documentation in all nine supported non-English
  languages. Screenshot examples use invented data. `scripts/user-guide/client-fixtures.cjs` and
  `generate-client-screenshots.cjs` provide an isolated capture harness that intercepts every API call,
  including document tabs, and serves generated guide images from its output directory.
  `scripts/check-client-user-guide.cjs` checks client menu coverage, topics, screenshot resources and
  translations. Run it with the existing localization and Investment Manager guide checks.
- Verification: production build and full lint pass with the existing ProfilePage hook warning.
  Client documentation, localization and Investment Manager guide integrity checks also pass.
  Browser checks cover guide resources, Help controls, mobile/dark layouts and nine languages;
  both staff roles retain their own Help/guide content with no runtime errors. Details below.

## Previous handoff — 10 Dec 2026

- **Help keeps search and navigation available:** shared RM/CO `HelpPage.js` now fills the dashboard
  content area with a 30% control column (search above an independently scrollable topic list) and a
  70% information column with its own vertical scroll. Topic links smoothly scroll only the information
  panel and focus the topic heading without moving the controls; reduced-motion requests scroll immediately.
  Search changes reset information to the top, and Back to top uses the same panel. Phones stack
  the controls above the information with independent topic scrolling, keeping search visible.
- `styles/help.css` owns the bounded flex/grid layout, responsive controls and scrollbars.
  `HelpMagnifier.js` now synchronizes cloned nested scroll positions so the lens follows the actual
  text. Topic labels are now 14px, icons 22px and counts 13px. The mobile minimum control height
  accommodates the larger options. Enabled magnification closes on the next primary mouse/pen click;
  the document capture listener ignores touch sampling and the toggle button's own pointerdown,
  preserving its normal toggle and clicked controls' actions. Escape remains available.
  Both roles' Help/guide instructions and nine-language translations describe dismissal; the CO guide
  gains one off step using its existing screenshot. Targeted lint, localization and RM guide integrity
  pass. Each role passes six fixture layout/query cases and nine magnifier interaction checks,
  including desktop/tablet/mobile/short phones, exact 30/70 ratio, larger topic metrics, fixed controls,
  click/Escape/toggle dismissal, right/middle clicks, touch sampling and unmount cleanup. Zero runtime
  errors, nav clipping or outer overflow. Regenerated all 16 Help captures and visually checked
  representative desktop/short-phone and guide images. Results: `/tmp/cosmosis-help30-results-{rm,supervisor}.json`.
  Isolated preview stopped/removed; the user's server and previous changes were retained.

- **Clients Progress hides pre-onboarding phases:** `ClientsPage.js` now returns no phase config
  for Approval pending, Under review, Awaiting registry and Scheduled clients, even when phase data
  exists. Both roles' Progress cells and search accessors display `—`; Client Info uses the same rule
  and omits its phase/progress bar. In progress, On hold and Cancelled individual clients retain
  their existing phase display; non-individual clients retain `—`. Shared helpers and APIs are unchanged.
  Targeted ESLint, whitespace and RM guide integrity checks pass. Both roles pass 11 mixed-client
  browser cases each, including stale phase data, active phases, non-individual types and Info;
  three CO Progress searches also pass, with zero runtime errors. Refreshed only the affected
  `public/images/user-guide/client-pager.webp`; the RM pagination capture contains no affected rows.
  Results: `/tmp/cosmosis-progress-browser-{rm,supervisor}.json`. The isolated preview was removed;
  the user's development server and live client records were untouched.

- **Awaiting Registry Info matches Clients Info size:** `RegistryPage.js` opts RM accounts into
  `ClientInfoModal clientPageLayout`, reusing `mk-client-info-overlay` and `mk-client-info-grid`.
  Both dialogs share the existing 1200px maximum width, fixed 640px height with viewport caps,
  content-stage position, compact rows, responsive stacking and scrollable body. No duplicated
  dimensions were added; the officer approval/review `wideDetails` layout retains its separate portal.
  The new Registry grid also uses intrinsic label-column widths from the existing approval rule so
  long labels such as Investment Manager name keep clear of their values; Clients Info is unaffected.
  Targeted ESLint and RM guide integrity pass. Eight fixture-only browser cases confirm identical
  Clients/Registry x/y/width/height at 1366×900, 768×900, 390×844 and 1366×500 in light/dark themes;
  long remarks scroll internally, header/footer remain visible and Close/Escape work without runtime
  errors or page overflow. Label/value clearance checks pass at every size/theme (at least 12px
  between side-by-side columns). CO approval/review still use body-portaled 1280px Details dialogs.
  Refreshed `public/images/user-guide/rm/registry-info-modal.webp`; results:
  `/tmp/cosmosis-registry-browser-{rm,supervisor}.json`. Isolated preview stopped and removed;
  the user's original dev server still serves `/login` (HTTP 200) without restart.

- **Investment Manager Add Attachments:** Submissions now labels `imattachments` **Add Attachments**
  in the sidebar and page heading. The description explains that additional information belongs to
  a client's record for Compliance Officer review. Help, User Guide, nine-language translations and
  the attachment screenshot generator follow the same label. The section remains a placeholder;
  attachment uploads and storage are not implemented. The officer's **IM Attachments** remains unchanged.
- Relevant files: `dashboard/config.js`, `dashboard/page.js`, `pages/rmHelpContent.js`,
  `pages/rmUserGuideContent.js`, `translations/rmguide.json` and `scripts/user-guide/rm-overview-shots.cjs`.
  Full-source ESLint passes with the existing Profile hook warning; localization (2072 phrases × nine)
  and RM guide integrity (109 topics / 525 steps / 226 screenshots) pass. Refreshed only
  `public/images/user-guide/rm/attach-{sidebar,page}.webp`. Fixture-only browser checks confirm the RM
  label/description/Help and retained officer view without runtime errors. Results:
  `/tmp/cosmosis-attachment-browser-{rm,supervisor}.json`. The isolated preview was stopped and
  removed; the user's development server was retained and no live records were changed.

## Previous handoff — 8 Dec 2026

- **Member evaluation actions stay on one line:** `styles/teamevaluations.css` sets the
  Evaluate/Team Leader Assessment action group to `flex-wrap: nowrap` and keeps both buttons from
  shrinking or wrapping their labels. Existing button sizes and the eight-pixel gap are retained;
  narrow screens use the table's existing horizontal scroll area.
  Browser checks pass for all 12 button pairs at 1366/768/390px in light/dark mode: same row, no
  overlap, clipping or page overflow, and zero runtime errors. The affected `team-evaluate-members.webp`
  guide screenshot was refreshed. Results: `/tmp/cosmosis-team-buttons-browser-results.json`.
  The isolated preview was stopped and removed; the user's development server remains running.

- **Team leader evaluations:** Investment Manager Team now has a **Details** action. Team Details
  shows the leader and members; only the current leader gets **Evaluate team members** beside Close.
  The member table offers **Evaluate** and **Team Leader Assessment**. The starter form requires an
  overall rating (1–5) and team leader remarks (up to 5,000 characters). Submission creates a dated
  member record; existing assessments remain unchanged. The separate history action lets the leader
  read saved evaluations and Compliance Officer remarks without submitting a new evaluation.
- Compliance Officer **Investment Managers → Details** now has a **Team Leader Assessment** section.
  Each assessment opens its rating, original remarks, team, author and date. **Compliance Officer Remarks**
  accepts additional dated notes, saved with officer identity and visible to the original team leader.
  Notes append rather than replace earlier remarks. Both dialogs use the existing ModalKit and table
  pagination, trap focus, keep Close visible, retain failed-save drafts and guard duplicate submits.
- Persistence: `TeamAssessment`, `lib/teamAssessments.js`, and GET/POST/PATCH `/api/team-assessments`.
  New evaluations require an active same-company current team leader and current active member;
  leaders cannot evaluate themselves. Officers read company records and append notes; managers read
  only their own authored assessments. Original snapshots and histories survive team changes/deletion.
  UUIDs make evaluation and note retries idempotent, including concurrent attempts. Middleware admits
  this route only for RM/CO. No evaluation edit/delete endpoint or migration of existing users/teams.
- UI: `RMTeamsPage.js`, `TeamEvaluationModal.js`, `TeamAssessmentHistory.js`,
  `InvestmentManagerDetailsModal.js`, `RMsPage.js`, and scoped evaluation/assessment CSS.
  Account keys and effect-local guards discard stale loads; team changes reset the RM dialog.
  CO details selection is captured with the opening account key and company to avoid stale identity data.
- The 25 isolated team assessment API/helper/model checks pass; existing 33 report checks pass.
  Full-source lint has zero errors and the existing Profile hook warning.
- All **17 browser cases** pass, including the full leader submission → officer review/remarks →
  leader reading remarks flow, failed/lost-response retries, duplicate submits, role/author filtering,
  10-row pagination, membership/account changes and 1366/390px light/dark layouts. Zero runtime errors;
  synthetic API fixtures only, no live database writes. Results:
  `/tmp/cosmosis-team-assessment-browser-results.json`. An isolated production build passes with the
  existing `/api/logs` dynamic-render diagnostic.
- Both Help/User Guides explain evaluations and officer remarks; 61 new phrases (including validation
  errors) are translated into nine languages. Localization passes **2072 phrases × nine**.
- Guide integrity passes: RM **109 topics / 525 steps / 226 screenshots** and CO **85 topics /
  342 steps / 197 screenshots**. All three new tutorials pass browser traversal of their 15 steps,
  checking every displayed instruction and decoded image with zero runtime errors. Eight new captures
  and affected RM Team/CO manager action screenshots were generated with synthetic data.
  Results: `/tmp/cosmosis-team-assessment-guide-results-{rm,supervisor}.json`.
  The isolated preview is stopped after verification; the user's original dev server is retained.

- **Report email contacts:** the bottom-right report footer now has **Contact Compliance Officer**
  for Investment Managers and **Contact Investment Manager** for Compliance Officers. Both history
  and saved/latest details use the existing system email application (`mailto:`), prefill the recipient
  and a `Client report: <client name>` subject, and leave composing/sending to the user. There is no
  client-email button. Investment Managers now also have **Latest report** in the client table.
- Investment Manager report details resolve all active Compliance Officer addresses in the same
  company, deduplicated case-insensitively. Compliance Officer history contacts the client's current
  assigned manager; opening a report contacts that report's original author using the author's current
  active-account email, including after reassignment. Missing addresses disable contact with **No email
  on file**. Generation/loading/error views do not offer contact; successful save does.
- `ClientReportsPage.js` owns the footer and encoded mailto subject/addresses. `lib/clientReports.js`
  and `/api/client-reports` expose current `assignedToEmail`, report `authorEmail`, and RM detail-only
  `complianceOfficerEmails`, with existing current-client, role, tenant and active-account checks.
  Email is resolved at read time; immutable report snapshots and the model need no migration.
- Report close focus restoration matches both client and opening action (`data-report-mode`), so a
  rerendered Latest report button receives focus instead of the client's first action.
- Both roles' Help/User Guide include the contact flow; 11 new phrases are translated into nine
  languages. Report fixtures and the screenshot generator now include contact data and dedicated
  `report-contact.webp` captures. All 33 isolated report checks and localization (2011 phrases × nine)
  pass. Full-source lint has zero errors and the existing Profile hook warning. An isolated production
  build passes with the existing `/api/logs` dynamic-render diagnostic.
- Guide integrity passes for RM **107 topics / 514 steps / 221 screenshots** and CO **84 topics /
  194 screenshots**. Both new tutorials pass browser traversal of all six steps with decoded images
  and no runtime errors. Report screenshots were regenerated using fixture APIs only.
- **Browser verification:** 55 contact assertions pass across both roles, 1366/390px and light/dark
  themes: history/details/latest recipients, save result, missing addresses, loading/error/retry/empty
  states, encoded subject/addresses, footer placement and focus trapping. Another 16 checks pass for
  restoration to the originating history/latest/generate action. Zero runtime errors or live email/API
  writes. Reports: `/tmp/cosmosis-report-contact-browser-results.json` and
  `/tmp/cosmosis-report-contact-focus-results.json`. Temporary preview is stopped after verification;
  the user's original development server remains running.

## Previous handoff — 7 Dec 2026

- **Report client eligibility corrected for both roles:** only `ongoing` (In progress), `on_hold`
  and `cancelled` clients appear in Report/Reports. Approval pending, Under review, Awaiting registry
  and Scheduled records are excluded. `lib/clientReports.js` owns the status allowlist and predicate;
  `clientReportScope` applies it to GET list/history/latest and RM POST, and `ClientReportsPage.js`
  filters loaded rows with the same predicate. Current tenant and assigned/shared restrictions remain.
  Existing snapshots are retained; history/latest and save retries are unavailable while the source
  client has an excluded status and become accessible again if the client returns to an eligible one.
  Help, both guides, nine-language descriptions and report screenshot fixtures now match this rule.
  The updated backend harness passes **27 checks**. Four browser checks cover both roles at
  1366/390px, mixed/unknown/missing statuses, search, 10+1 pagination and excluded-only empty lists.
  Report: `/tmp/cosmosis-report-eligibility-browser-results.json`. Tests use mocked APIs/DB, no live writes.
  Full lint, localization, guide integrity and an isolated production build pass (existing Profile hook
  warning and `/api/logs` dynamic diagnostic). Report screenshots were refreshed for the filtered lists;
  the temporary preview was stopped and the user's server was left running.

- **Report action buttons share one row:** `styles/clientreports.css` now uses `flex-wrap: nowrap`
  for both roles' report-table actions, retaining the standard button sizes and six-pixel gap.
  Narrow screens use the existing table scroll region. Report guide screenshots were refreshed.
  Browser geometry checks pass for all 10 button pairs in both roles at 1366/768/390px: same row,
  no overlap and no page overflow. The temporary preview was stopped after verification.

- **Client onboarding reports are implemented:** RM **Report** lists assigned/shared clients with
  In progress, On hold or Cancelled status, with **Generate report** and **View reports** actions. Generation
  automatically loads date/time and recorded onboarding progress, accepts required remarks (up to
  10,000 characters), and shows all six individual phases with green ticks for Completed and red
  crosses for Remaining. Save attaches a dated, immutable report to that client. CO **Reports** lists
  company clients in those same three statuses with **View reports** and **Latest report**; officers review rather than create.
  Both client tables and searchable report histories paginate at 10 records.
- `ClientReportsPage.js` uses the existing GenericTable, ModalKit and role styling. Modals keep
  keyboard focus inside, restore the originating button, retain failed-save drafts, prevent duplicate
  submits and reuse the same UUID when retrying unchanged remarks. Parent pages are keyed by
  company/account/role; obsolete loads ignore their results and do not abort requests.
  `ReportsPage.js` routes only RM/CO to this flow; the existing superadmin placeholder is retained.
- **Persistent report storage:** `ClientReport` + `lib/clientReports.js` + GET/POST `/api/client-reports`.
  JWT role/company/account checks and current client scope protect every read/write. RM can access
  assigned/shared clients, CO company clients, and only RM can create. The server fetches the author
  and source client, fixes the timestamp and snapshots client name/remarks/progress/phases. Unique
  company+author+request UUID makes retries idempotent, including simultaneous writes; changed
  payloads with a reused UUID return 409. Histories are newest first; `latest=true` returns one.
  Completion uses recorded `completedSteps` (or whole-form submitted/approved), weighted
  20/15/15/15/15/20. Current phase position alone never proves completion. Unsupported onboarding
  types display unavailable phases. Ordinary onboarding persistence remains the existing separate gap.
- **Report checks pass:** 27 isolated API/helper/real-model checks in
  `node scripts/check-client-reports.cjs` cover tenancy, assigned/shared scope, write role, validation,
  immutable source snapshots, dates, history/latest and duplicate/racing saves without database access.
  The original **23 browser cases passed with zero runtime exceptions:** full RM save → CO history/latest flow,
  failure/retry and lost-response handling, escaped remarks, table counts, history/search/pagination,
  focus/Cancel/Back/Close, empty/unavailable states and 1366/768/390px light/dark layouts for both roles.
  Results: `/tmp/cosmosis-client-reports-browser-results.json`; the later four status-eligibility checks
  above verify the narrowed list rule. Full lint (existing Profile warning),
  localization (2000 phrases × nine), both guide resource checks and isolated production build pass.
  Existing `/api/logs` dynamic-render diagnostic remains. Tests intercept APIs; no live report writes.
- **Report Help/User Guides follow the new flow:** nine RM report topics / 44 steps and eight CO
  report topics / 35 steps, with 29 regenerated/new screenshots and 90 added phrases in nine languages.
  `generate-client-report-screenshots.cjs` uses fictitious `client-report-fixtures.cjs`; both original
  role generators delegate their reports section to it. No other guide screenshots were regenerated.
  Current complete guides: RM 106 topics / 508 steps / 220 screenshots; CO 83 topics / 331 steps /
  193 screenshots. Resource/translation summary: `/tmp/cosmosis-client-reports-guide-integrity.json`.
  Focused browser guide verification also passes all **17 report topics / 79 steps**, decoding every
  screenshot and matching every instruction, plus **90 localized step checks across nine languages**
  for both roles. Zero runtime/image errors. Report:
  `/tmp/cosmosis-client-reports-guide-browser-results.json`. Temporary report preview stopped; the
  user's server was not restarted and the task made no live database writes or deployment.

- **RM Team membership cleanup AbortError fixed:** `dashboard/page.js` no longer aborts Team GET
  requests on focus refresh or effect cleanup. It retains effect-local `active` and request-version
  guards, so obsolete requests finish without updating a different account, replacing a newer result,
  or changing state after unmount. Cleanup removes the focus listener. Current failed/malformed
  responses still hide Team; membership revocation still leaves its active page.
  **Nine browser regression cases pass with zero runtime/unhandled-rejection errors:** overlapping
  success/failure responses, revoked membership, malformed/offline responses, company/account/role
  cleanup with pending reads, removed RM focus listener and nonmember Team deep links. Fetch
  instrumentation confirms Team reads receive no abort signal. Report:
  `/tmp/cosmosis-rm-team-abort-browser-results.json`. Targeted ESLint and isolated production build
  pass with existing build diagnostics. Tests use intercepted APIs and test-only auth steering in a
  temporary copy; no live data changes. Temporary preview stopped; no user-server restart performed.

- **Investment Manager Notifications now uses the Compliance Officer standard table:**
  `NotificationsPage.js` shares `StaffNotifications` between `rm` and `supervisor`, with Title,
  Description, Date, Status and Open columns, field search, All/Unread/Read filters and 10 rows per
  page. Open shows the same details dialog and saves the event's read status for the signed-in
  account. RM description and missing-name fallback use the Investment Manager role. Existing
  `/api/clients` assigned/shared-client scope and `/api/notification-reads` account/company/source-event
  validation already support RM; no backend access changes were needed. The dashboard's Recent
  Notifications preview is unchanged.
  Browser verification passes **15 cases with zero runtime exceptions**: RM/CO table parity, filters,
  pagination, persisted/duplicate read handling, focus restoration, loading/read/stale-event Retry,
  empty state, recipient fallback and 1366/768/390px light/dark table/dialog layouts. Tests intercept
  every API request; no live database writes. Results: `/tmp/cosmosis-rm-notifications-browser-results.json`.
  RM Help reuses the officer table/filter/details instructions with client-scoped data text. The User
  Guide now documents the table, read filters, field search, details, pagination and load/read Retry;
  all six notification topics / 18 steps and their screenshots pass browser checks. New guide text
  and the RM page description render in all nine languages. Results:
  `/tmp/cosmosis-rm-notifications-guide-browser-results.json`. Full lint passes with the existing
  Profile hook warning; localization (1910 phrases × nine), guide integrity and an isolated production
  build pass. Build retains the existing `/api/logs` dynamic-render diagnostic. The task preview was
  stopped and the user's original port3000 dev server remains running.

- **Complete Investment Manager User Guide:** expanded the original 44 topics / 147 steps to
  **106 topics / 508 steps across 15 sections** in `rmUserGuideContent.js`, following the existing
  Compliance Officer search, shortcut-tag, screenshot and step-reel pattern. Every RM sidebar destination
  is covered, plus header/sidebar controls and how to use the guide itself.
  New walkthroughs cover registration credentials, country/city/time-zone scheduling and confirmation,
  scheduled-client credentials/rescheduling, all 10-record page controls, onboarding remarks/email,
  membership-dependent Team visibility, both pass-key default/error/cancel flows, document search/view/
  retry, profile/password/pass-key/language/theme settings, Help links/magnifier/Back to top and guide
  keyboard/step navigation. Client Information sample data and unavailable Attachments actions
  are described accurately; Report now covers the implemented client-report workflow above.
- **Guide assets are complete:** all **220 referenced WebP screenshots** exist under
  `public/images/user-guide/rm/`, including 83 images missing from the earlier saved state. Existing RM
  screenshots were refreshed from the actual current UI with fictitious records. Screenshots include real
  form fields, schedule/credential controls, default/wrong-key states, an available document preview,
  preview/list Retry, unavailable files/company details, mobile navigation, and Guide/Help controls.
  `generate-rm-screenshots.cjs` now orchestrates `rm-overview-shots.cjs`, `rm-client-shots.cjs`,
  `rm-submission-shots.cjs` and `rm-support-shots.cjs` through `rm-shot-helpers.cjs`; `ONLY` selects sections.
  `rm-fixtures.cjs` remains RM-specific; shared `lib.cjs` supports optional fixture JWT cookies for an
  isolated preview with middleware enabled. Every API request is intercepted; no live data or email writes.
- **Guide integrity check:** `node scripts/check-rm-user-guide.cjs` validates unique IDs/titles, complete
  menu-section coverage, every instruction/screenshot path, valid WebP headers and all **409 displayed
  phrases × nine languages**. The existing localization check also passes (2000 catalog phrases × nine).
  Production build passes with the existing Profile hook warning and `/api/logs` dynamic-render diagnostic.
- **Guide browser verification passes:** the initial production check opened all 95 topics and traversed
  all 460 original steps, checking the displayed instruction, screenshot decoding, every dot, Back/Next and Start
  over. Also checked popular-topic shortcuts, task/synonym searches, keyboard selection, no-match/Clear,
  translated featured title/tag searches in all nine languages, and the longest tutorial at 390px/768px in
  light/dark themes. The notification follow-up checks all six current notification topics / 18 steps.
  **Zero runtime exceptions, broken screenshots or horizontal overflow.** All 220 WebP assets pass
  guide integrity checks; the initial 201 also passed independent format/dimension checks. No missing dynamic translations. Comparison
  confirmed all 185 Compliance Officer guide references were unchanged before the subsequent report
  feature updated that guide's Reports section and report screenshots.
  Reports: `/tmp/cosmosis-rm-guide-browser-results.json`, `/tmp/cosmosis-rm-guide-integrity-results.json`,
  `/tmp/cosmosis-rm-guide-image-validation.json`; screenshots include
  `/tmp/cosmosis-rm-guide-{390,768}-{light,dark}.png` and one representative view per section.
  Tests used an isolated production build, dummy database URI, fixture JWT and intercepted APIs.
  Temporary guide previews were stopped; the user's original local dev server was left running. Public
  screenshot access was also verified on the original port3000. No live database writes or deployment.
- **Corrected guide facts:** dashboard phase chart counts clients per phase; header bell opens a popover,
  sun opens Appearance, flag opens Language; Clients Edit supports all engaged statuses; table search
  fields match actual per-page dropdowns. RM Company Information is currently unavailable because its
  existing middleware allowlist blocks `/api/companies`; guide explains disabled Edit and administrator
  assistance instead of promising company edits. This task does not change that permission.
- `UserGuidePage.js` now translates featured titles and tags separately when indexing search, so searches
  in the selected language work for shortcut topics as well. Both guides retain the shared viewer
  pattern and styling; the new report workflow is documented for both roles.

- **Investment Manager Management:** the sidebar and page headings now use **Report** and **Team**.
  The Report page now generates and stores client reports for Compliance Officer review. Other roles
  keep their existing Reports/Teams labels. RM Help/guide labels and step text
  match the new names, with five added phrases translated into all nine languages.
- **Team visibility follows membership:** `dashboard/page.js` loads `/api/teams` for RM accounts and shares
  the result with `RMTeamsPage`. The existing tenant/leader/member API scope determines visibility in the
  sidebar and header search. Unknown, empty or failed membership checks hide Team; direct links wait for
  confirmation and fall back to Dashboard for nonmembers. Focus refresh adds/removes the menu and leaves
  an active Team page when membership is revoked. Responses are guarded by account/company/role and
  request version; superseded requests finish with their results ignored. No team API or Compliance Officer management changes.
- **RM default-key keypad correction:** the user saw only "Change your pass key" because the shared gate
  replaced the keypad for default keys. `PassKeyGate` now accepts `showKeypadOnDefault` (false by default),
  enabled only by RM Information/Documents pages. Their numbered keypads remain visible alongside the
  existing default-key notice and Go to Settings button. The backend still rejects default keys with 409;
  it cannot unlock either section. Compliance Officer warning/keypad behavior is unchanged.
- Follow-up verification: **17/17 live-dev browser cases pass, zero runtime exceptions** (synthetic APIs):
  member/leader/nonmember/failed/delayed Team links, sidebar and search, membership addition/revocation on
  focus, singular labels and all four role/section default/custom key states. RM default keypads and
  Settings navigation were checked at 390px. Full lint, localization (1705 phrases × 9) and an isolated
  production build pass with the existing Profile hook warning and `/api/logs` diagnostic. Report:
  `/tmp/cosmosis-rm-management-browser-results.json`; default keypad screenshots:
  `/tmp/cosmosis-rm-default-passkey-{1,2}-mobile.png`. Original local dev server remains running.
  The full RM guide refresh now includes the current Report/Team navigation labels.

- **Investment Manager pagination matches Compliance Officer:** `lib/dashboardPagination.js` returns 10 for
  `rm` and `supervisor` (other roles keep 8). Clients, Awaiting Registry, Scheduled, Teams, Reports and
  Submitted Documents inherit the rule through `GenericTable`; Onboarding Status and Submitted Information
  use the same helper. RM Notifications now uses the existing standard 10-event pagination controls.
  Dashboard overview cards/tables remain short previews, as on the Compliance Officer dashboard.
- **Submission keypads and Settings:** both roles use the existing `PassKeyGate` / `PassKeyPad` for
  Submitted Information (Pass Key 1) and Submitted Documents (Pass Key 2). `SubmissionsPage` now uses the
  same "Submitted Information" heading and standard pagination footer for RM. Both page gates are keyed
  to account/company/role identity, reset verification and displayed data on identity changes, and ask again
  when reopened. RM `PassKeySettings.js` now exposes both key forms; the earlier handoff's claim that
  backend role support automatically enabled the second Settings form was incorrect.
- RM Notifications Help text and its nine translations now explain 10-event pages.
- Verification: full lint and localization checks pass (existing `ProfilePage` hook warning only); an
  isolated production build passes. Browser verification details are recorded in the change log below.
  The existing pass keys remain UI gates; this change does not introduce server-issued unlock sessions.

## Previous handoff — 6 Dec 2026

- **Investment Manager (`rm`) dashboard brought up to par with the Compliance Officer dashboard.**
  - **Grouped sidebar** (`config.js` rm `sidebar.groups`): Dashboard; Management ▾ (Reports, Teams); Onboarding ▾ (Clients,
    Awaiting Registry, Scheduled, Onboarding Status); Submissions ▾ (Client Information = `submissions`, Client Documents =
    `documents`, Attachments = `imattachments`); Notifications, Settings, User Guide, Help. Same accordion dropdown
    behaviour as the supervisor sidebar.
  - **Teams (read-only)**: new `pages/RMTeamsPage.js` (GenericTable: Team Name / Team Leader / Team Members / Team Size,
    no row modal). `GET /api/teams` now allows role rm scoped to `leaderUserId`/`memberUserIds`; POST/PATCH/DELETE stay
    supervisor-only (`authorize(req, { allowRm: true })` on GET only).
  - **Client Documents for RMs**: `PASS_KEY_SECTIONS.documents.roles` now `["rm","supervisor"]` (RMs get Pass Key 2 in
    Settings automatically). `GET /api/client-documents` and the `/file/[id]` route allow rm scoped to
    `assignedToUserId`/`sharedWithUserIds`; `SubmittedDocumentsPage` accepts rm (`allowedRole`). Middleware rm allowlist
    adds `/api/teams` and `/api/client-documents`.
  - **Attachments page**: `IMAttachmentsPage` now takes `title`/`description`/`emptyText` props; the rm page map renders it
    as "Attachments" ("Attach additional client information for your Compliance Officer."). Content still to come.
  - **Help for RMs**: `pages/rmHelpContent.js` (13 sections). `HelpPage` takes `sections`/`description` props;
    `complianceHelpContent.js` now exports `tableSearch`/`deleteConfirmation`, and identical behaviours reuse the exact
    compliance strings (and translations). RM facts verified in the UI: RM Add Client has no username/password and submits
    for approval; no share checkbox for RMs (sharing is supervisor-only); Change status lives on collapsed Onboarding
    Status rows; RM Notifications is a plain activity list (10-event pagination added 7 Dec); Report Compliance Officer is a
    disabled placeholder.
  - **User Guide for RMs**: `pages/rmUserGuideContent.js` (14 sections, 37 topics, 11 featured tags) with 118 screenshots in
    `public/images/user-guide/rm/` generated by `scripts/user-guide/generate-rm-screenshots.cjs`
    (`NODE_PATH=... ROLE=rm BASE=http://localhost:3101 [ONLY=...] node scripts/user-guide/generate-rm-screenshots.cjs`).
    `UserGuidePage` takes `sections`/`topics`/`description`/`searchExample` props. `lib.cjs`: `ROLE=rm` signs in as the new
    `fx.rmMe` (Priya Raman); `menu()` is accordion-aware (tries each group header in turn). Fixtures add a second
    `register`-status client (Felix Marchant).
  - **Translations**: `translations/rmguide.json` (109 phrases × 9 languages), imported in `catalog.js`. Shared guide/help
    strings reuse `userguide.json`/existing catalogs.
  - Registered in `dashboard/page.js` rm map: teams, documents, imattachments, userguide, help.
- **Quick Actions moved to a full-width row under the four stat cards** (`.dsh-quick-panel` / `.dsh-quick-row`, 8 tiles:
  Pending Approvals, Under Review, Onboarding Status, Reports, Investment Managers, Teams, Client Documents, IM
  Attachments; defined in the `quickActions` array at the top of `SupervisorDashboard.js`; 8 columns → 4 ≤1280px → 2 ≤600px).
  Its old third column in the progress row is now an **Under Review** panel (up to 5 clients via `clientUnderReview`,
  "View all" → `underreview`). Extra phrases are in `translations/supervisordashboard.json`.
- **Compliance Officer dashboard refreshed** (`pages/SupervisorDashboard.js`): the four stat cards, Onboarding Progress,
  Pending Approvals and Investment Manager Performance are unchanged. The submissions table is now titled
  "Recent Client Information" ("View client information"). New third row (`.dsh-grid--supervisor-sections`, 3 equal
  columns → 2 columns ≤1150px → 1 column ≤850px) mirrors the sidebar sections: **Teams** (up to 4 teams from `/api/teams`:
  name, "Led by …", member count), **Client Documents** (aggregate counts only from `/api/client-documents`: documents
  uploaded + clients with documents, no names; "Open Client Documents" button) and **IM Attachments** (empty-state
  placeholder until that page gets content). Two extra requests were added to the existing `Promise.allSettled`.
  CSS in `dashboard/dashboard-ui.css` (end of file) and `styles/dashboard-dark-cards.css` (`.dsh-figure`); 10 new phrases
  × 9 languages in `translations/supervisordashboard.json` (imported in `catalog.js`). The User Guide's Dashboard
  screenshots/steps (and "Recently Submitted Information" wording) are now stale.
- **Compliance Officer sidebar is now grouped (dropdowns).** Order: Dashboard; Management ▾ (Investment Managers,
  Teams, Reports); Client Onboarding ▾ (Clients, Onboarding Status, Pending Approvals, Under Review);
  Submissions ▾ (Client Information, Client Documents, IM Attachments); Notifications, Settings, User Guide, Help.
  - `config.js` supervisor `sidebar.groups` = `{management, onboarding, submissions}` (`{label, icon}`); `menu` stays
    **flat** with a `group` key on grouped items, so `page.js` `menuKeys`, the header search and `pageLabel` are unchanged.
    Only the supervisor config uses groups.
  - `dashboardsidebarmenucontainer.js` groups consecutive items with the same `group` into `.menu-group` (header button
    with `aria-expanded`/`aria-controls` + chevron, panel `.menu-group-items`, nested `.menu-options.is-nested`).
    Accordion: only one group is open at a time (`openGroup` state); opening one closes the others, the active item's group is open
    initially, and a newly active menu (sidebar, search, Help) opens its group and closes the rest. Clicking (or navigating to) a
    non-dropdown item (Dashboard, Notifications, Settings, User Guide, Help) closes every open dropdown.
  - **Open/close animation**: `.menu-group-items` is a CSS grid whose row animates `0fr` ↔ `1fr` (+ opacity; `visibility`
    flips after the close so closed items are not focusable), wrapping `.menu-group-items-list` (`overflow:hidden`, border,
    indent; the 5px top gap is a margin on its first child so a closed group takes no space). The chevron rotates; reduced
    motion disables the transitions. Desktop-collapsed forces the panels open with no transition; mobile restores it.
  - Desktop-collapsed (icon-only) hides the headers and shows every item flat; the mobile drawer restores labels/dropdowns.
    CSS in `dashboardshell.css` (`.menu-group*`) and `dashboard-dark.css`.
  - Labels renamed in the sidebar only: `submissions` → "Client Information", `documents` → "Client Documents". Page
    headings, pass key prompts, Help and the User Guide still say "Submitted Information/Documents" (naming mismatch).
  - New icons in `dashboardshellicon.js`: `groupmanagement`, `grouponboarding`,
    `groupsubmissions`, `imattachments`; `DashboardUI.js` `extraIcons` has `imattachments` (+ `userguide`).
  - New placeholder page `pages/IMAttachmentsPage.js` + `pages/styles/imattachments.css` (key `imattachments`, registered in
    `dashboard/page.js`, `tableMenus` in `dashboardmenusection.js`). Content comes later: extra client information that
    Investment Managers attach, visible only to the Compliance Officer.
  - Translations: `translations/sidebargroups.json` (6 phrases × 9 languages), imported in `catalog.js`.
  - `scripts/user-guide/lib.cjs` `menu()` now ignores group headers and expands collapsed groups before clicking.
  - **Stale User Guide**: sidebar steps/screenshots in the 77 topics still show the old flat sidebar and old names;
    refresh text + regenerate screenshots (`generate-screenshots.cjs`) when requested.

- **New "User Guide" sidebar section (Compliance Officer / `supervisor` only)**, between Settings and Help
  (`config.js` key `userguide`, `userguide` icon in `dashboardshellicon.js`, `getPageMap` entry in
  `dashboard/page.js`, shared page background in `dashboardmenusection.js`). Other roles do not have it yet.
- **Page** `pages/UserGuidePage.js` + `pages/styles/userguide.css`: title/description, a "How to" panel with a
  topic search (combobox) and shortcut tags (`mk-pill tone-*`) for the 12 topics flagged `featured`. **Search is
  instant and ranked**: the dropdown opens on focus/click (empty query = all topics grouped by section, headers
  `.user-guide-group`) and re-ranks on every keystroke (`scoreTopic`: title word-start 12, title substring 8,
  keywords 6/4, section 3, step text 1; every typed word must match; diacritic-insensitive, optional trailing
  "s", stop words ignored; matches in the English and the current-language text; matches highlighted with
  `<mark>`). So "remove" finds the delete topics, "mail" the email topics, "pin" the pass-key topics,
  "logout", "zoom", "timeline" etc. work without a tag. ArrowUp/Down/Enter/Esc supported. Below it the viewer
  shows "Please search for a topic to find guidelines on" until a topic is chosen; then the left side is a
  16:10 cropped screenshot and the right side the one-line instruction ("Step N of M"), Back/Next at the bottom
  of the instruction card (Next becomes "Start over" on the last step), and clickable progress dots underneath.
  The instruction card is a vertical **step reel** (`StepReel` in `UserGuidePage.js`, `.user-guide-reel*` CSS): all
  steps are listed top to bottom, the current one is centred and sharp, the others are blurred/faded by distance
  (`data-distance`) with a top/bottom mask, and the track slides (`translateY`, measured in `useLayoutEffect`)
  when the step changes. Steps are clickable; reduced-motion disables the animation.
- **Help → User Guide link**: every Help section card (except Help itself) has a "Go to guide" button next to
  "Open section" (`.compliance-help-actions`/`.compliance-help-guide` in `help.css`) that calls
  `onNavigate("userguide")`. It opens the guide page only (not pre-filtered by section). Added a `userguide` icon to
  `extraIcons` in `pages/dashboard/DashboardUI.js`; new phrase "Go to guide" is in `userguide.json`.
  Stacks to one column at ≤980px; dark mode via `--ug-*` variables.
- **Content is data-driven**: `pages/userGuideContent.js` (`userGuideTopics`: id, `featured?`, `tag?`, title,
  section, tone, keywords, steps `{image, text}`; `userGuideSections` = dropdown group order). Screenshots are
  flat WebP files in `public/images/user-guide/` (184, reused between topics). **77 topics across 14 sections**
  covering every Compliance Officer page: Dashboard, Top Bar and Sidebar, Investment Managers, Teams, Clients,
  Onboarding Status, Pending Approvals, Under Review, Reports, Notifications, Submitted Information, Submitted
  Documents, Settings, Help. Only `featured` topics get a tag (add-/edit-/email-/delete-manager, add-team,
  add-client, approve-client, review-client, unlock-information, change-password, change-pass-key, dark-mode).
  **To add a topic**: add screenshots to
  `scripts/user-guide/generate-screenshots.cjs`, add the topic to `userGuideContent.js` (with `keywords` for
  synonyms), add the new English
  strings (title, tag, section, step texts) to `src/lib/i18n/translations/userguide.json` (9 languages, same
  `{placeholders}`), then run `node scripts/check-localization.cjs`. Step texts/titles are passed through
  `<UiText text={...}/>` dynamically, so the checker does **not** flag missing ones — check them yourself
  (import `userGuideContent.js` and compare every title/tag/section/step text/keyword-free string, plus the
  page's UI strings such as "Matching topics", with the keys of `userguide.json`).
- **Screenshots are real and generated, not hand-made**: `scripts/user-guide/` (`generate-screenshots.cjs`,
  `lib.cjs`, `fixtures.cjs`, `sample-document.png`). It drives headless Chrome (playwright-core) against a
  preview copy of the app with `/api/**` intercepted and **fake data only** ("Northbridge Capital", invented
  people), a fixed clock (`NOCLOCK=1` disables), `/api/companies`, `/api/client-documents` and
  `PATCH /api/notification-reads` mocks. It draws an orange highlight on the target, crops to the relevant part
  of the page (16:10; `shot(..., {exact:true})` frames only the `include` boxes, ignoring the highlight) from a
  1800×1100 viewport and writes WebP via sharp. 19 sections (`ONLY=managers,teams,...` to run a subset). Re-run
  after any UI change that makes a screenshot stale (see §12).
- `catalog.js` imports `userguide.json` (251 phrases × 9 languages).
- **Bug fixed on the way**: `GenericTable.js` used `filterableFields = []` as a default prop (a new array every
  render), which made tanstack's `autoResetPageIndex` loop and froze the page when typing in the Notifications
  search. Now a module-level `NO_FIELDS` constant.
- Verification: `node scripts/check-localization.cjs` passes, `npx eslint src` has 0 errors (1 existing warning
  in `ProfilePage.js`), isolated production build passes, fixture-based browser check: grouped dropdown on
  focus, ranked results + keyword synonyms, Enter/arrows, Next/Back/dots, 12 tags only, narrow layout, all
  images load, no console errors.
- Limitations: screenshots are English/light mode only (image alt text is the translated step text); the Email
  and Verify steps stop at the button (`mailto:` / external site); the Document Viewer screenshot shows
  "inline preview not available" for the placeholder image; no font-size topic (feature disabled); the Notify
  Investment Manager button is disabled so it has no topic.

## Previous handoff — 5 Dec 2026

- **Keypad section line**: under "Please enter pass key" the `PassKeyGate` subtitle now adds a second
  line naming the section — "Submitted Information" (Pass Key 1) or "Submitted Documents" (Pass Key 2)
  via `SECTION_TITLES` (existing translations).

- **Keypad heading**: `PassKeyGate` title is now "Enter Pass Key 1" (Submitted Information) /
  "Enter Pass Key 2" (Submitted Documents) via the `Enter {passKey}` key in `passkeys.json`
  (replaced the old "Pass key required"). `submissions.css` sets `white-space: nowrap` on the
  keypad card's `.mk-title` so it stays on one line.
- **Pass key keypad modal polish** (shared by Submitted Information and Submitted Documents via
  `PassKeyGate`/`PassKeyPad`): filled slots now draw an inline SVG asterisk (`.pk-star`) so it is
  truly centered (the "*" glyph sat high); Cancel/Enter are centered in the footer and the card is
  narrower (380px) via `.sub-gate-overlay .mk-card:has(.pk-pad)` in `submissions.css`; the subtitle is
  just "Please enter pass key" (new key in `passkeys.json`, replaced ", please enter your pass key.").
  The default-pass-key warning modal is unchanged.

- **Submitted Information row actions are now two buttons, not the 3-dot menu.** `SubmissionActions` in
  `SubmissionsPage.js` renders "Details" (toggles the accordion; `aria-expanded`/`aria-controls`) and
  "View latest submission" (opens the latest phase modal). The whole `.sub-acc-head` is clickable and
  toggles the accordion (`onClick` on the head; the "View" button stops propagation). The Actions column
  is 250px (240/232px in the ≤1350/≤1100px rules); at ≤900px the buttons drop onto their own row.
  New string "View latest submission" added to `part3b.json`; dark-mode rules updated
  (`.sub-actions-btn`); Compliance help text updated.

- **Submitted Information list now has separate "Current phase" and "Status" columns**
  (`SubmissionsPage.js` + `submissions.css`). Grid is 5 columns: Client, Current phase
  ("Current phase N · name"), Status (pill), Date created, Actions; media rules (≤1350/1100px) and the
  ≤900px stacked layout were updated (`.sub-acc-current` and `.sub-acc-progress`, which now holds only
  the status pill, are separate grid items). The "Added · date" meta under the client name is hidden in
  the default row (`.sub-acc:not(.open) .sub-acc-meta`) and still shown when expanded.

- **Submitted Information rows match the Onboarding Status default row** (CSS only, in
  `pages/styles/submissions.css`). Default (not expanded) `.sub-acc-head`: 13px top/bottom padding
  (also in the ≤900px rule), 36px chevron circle, 14px client name, 12px meta/phase/date text, and
  the name + "Added · date" on one line (`.sub-acc-who` is a wrapping row). Expanded
  (`.sub-acc.open`) keeps the original 9px padding and stacks name over date.

- **Onboarding Status row: default (not expanded) vs expanded.** The user's "uncollapsed" requests
  were all about the default list row, not the expanded one. Default row (`.onbs-item`, styles in
  `onboardingstatus.css`): 13px top/bottom padding (`13px 16px 13px 12px`; also 13px 12px in the
  ≤1180px rule), 42px avatar with 21px icon, 14px name, 12px "date · Investment Manager" meta on the
  same line as the name, and the "Individual" type tag sits in `.onbs-capsules` right before the
  status capsule (always, both states; it is no longer next to the name). Expanded row
  (`.onbs-item.open`): original sizing (9px padding, 45px avatar, 14px name) but the meta is stacked —
  name on top, then "Added <date>", then "Investment Manager: …" (`.onbs-meta-date` /
  `.onbs-meta-manager` become block, `.onbs-meta-sep` hidden). Note: at viewport widths ≤1180px a
  media rule overrides the base padding. Verified in the browser at 1600px wide, both states.

- **Sidebar account block is now static.** `dashboardaccountmenu.js` (used with `sidebar` under the
  logo) renders a plain avatar + name + role block with no button, chevron or Settings/Log Out
  dropdown; Log Out and Settings live only in the top-right account menu (the non-`sidebar` branch,
  unchanged). The role is on one line under the name (`white-space: nowrap`, ellipsis) via
  `.dashboard-sidebar-account` rules in `dashboardshell.css`. The collapsed sidebar still shows just
  the avatar. Verified in the browser expanded and collapsed.
- **Settings layout: two columns.** The six accordions are split into two side-by-side columns of
  three (`.settings-accordion-columns` in `settings.css`; JSX in `SettingsSections.js`): left =
  Change Profile Password, Change Pass Key, Appearance; right = Language, Personal Information,
  Company Information. Each column is its own bordered list, so opening one accordion only grows its
  own column (`align-items: start`). Below 900px the columns stack. Inside this section the pass
  key, password and information grids are single-column because each column is ~half width. Only one
  accordion is open at a time, as before. Compact fields (rules after `.settings-accordion-columns` in
  `settings.css`): Personal/Company Information show three data points per row (1 column ≤760px);
  each pass key form puts Current Password, New Pass Key and Confirm New Pass Key in one row
  (columns 1.5fr/1fr/1fr, inputs bottom-aligned, long placeholders ellipsised; 1 column ≤760px); the
  password form stays single-column. Verified in the browser at ~830px content width.
- **Settings: Security split into two accordions.** `SettingsSections.js` now renders
  **Change Profile Password** (key `password`, description "Update the password you use to sign
  in", contains the existing `securityForm` from `ProfilePage`) and **Change Pass Key** (key
  `passkeys`, description "Set the 4-digit pass keys that protect sensitive sections", contains
  `PassKeySettings`). The old single `security` section key no longer exists. The Change Pass Key
  accordion is shown only for roles with pass keys (`hasPassKeys(role)` exported from
  `PassKeySettings.js`: Compliance Officer and Investment Manager); `PassKeySettings` lost its inner
  heading and divider. `PassKeyGate.js` "Go to Settings" now calls `openSection("passkeys")`.
  Help entries were renamed ("Change Profile Password", "Change Pass Key") and the account-summary
  help text lists the new section names. New translations: `translations/securitysections.json`
  (spread in `catalog.js`). Verified in the browser as a Compliance Officer: six accordions, one
  open at a time, both forms render, and the gate warning's Go to Settings opens Change Pass Key;
  localization (1317 phrases × 9) and ESLint pass. Older notes below that say "Security accordion"
  refer to these two sections.
- **Settings: Edit buttons moved.** The Personal Information and Company Information Edit buttons
  no longer sit in the accordion header; `SettingsAccordion` (`SettingsSections.js`) renders
  `editAction` inside the panel after the children, in `.settings-accordion-actions` (flex-end, i.e.
  bottom-right; rule in `settings.css`). Button class, aria-label, title and `data-log-title` are
  unchanged. Help strings (`complianceHelpContent.js`) and their 9 translations
  (`supplement1.json`/`supplement2.json`) now say "bottom-right corner".
- **Settings → Appearance → Font size.** Two independent sliders (`pages/FontSizeSettings.js`,
  rendered inside the Appearance accordion): **Headings** and **Text**, each with four stops
  Small (−1.5px), **Default** (0), Medium (+1.5px), Big (+3px) — Default sits between Small and
  Medium, 1.5px per step. Stored per account as `preferences.headingSize` / `preferences.textSize`
  (`small|default|medium|big`, default `default`; `User.js`, constants `FONT_SIZE_STEPS`,
  `FONT_SIZE_STEP_PX`, `FONT_SIZE_OFFSETS` in `src/lib/userPreferences.js`, validated by
  `validatePreferencePatch`, saved through `PATCH /api/me/preferences` via `PreferencesContext`
  `setHeadingSize`/`setTextSize`, same optimistic save/rollback as language/theme).
  `useDashboardTheme.js` sets `--fs-heading-offset` / `--fs-text-offset` (px) on `<html>` while the
  dashboard is mounted and removes them on cleanup.
- **How sizes scale (build-time):** `postcss-font-scale.cjs` (repo root) rewrites every `font-size`
  declaration in CSS under `src/app/dashboard/` to `calc(<original> + var(--fs-text-offset, 0px))`
  (or `--fs-heading-offset` for headings). Source CSS is untouched. Skipped: `em`, `%`, keywords,
  `inherit`, values already containing `--fs-` (em/% inherit scaling naturally). **Heading
  heuristic:** a rule is a heading if any selector's last compound is `h1`–`h6` or a class with the
  word-segment `title`/`titles`/`heading` (`subtitle` is not matched); everything else is text. A
  new heading class should follow that naming or it will scale as text. `dashboardshell.css` also
  sets `html[data-dashboard-theme] body { font-size: 16px }` so undeclared text scales.
  **`postcss.config.js` (new) replaces Next's default PostCSS config**, so it re-declares Next's
  flexbugs-fixes and preset-env (same options as Next's default) before the font-scale plugin.
  Plugins must be string/creator form (`plugin.postcss = true`) for Next 14.2.
- Localization: new `translations/appearance.json` (spread in `catalog.js`); Appearance description
  is now "Theme and font size". Help: new "Appearance: Font size" entry. `scripts/check-user-
  preferences.cjs` covers the new keys, steps and invalid values.
- Verification: `check-localization` passes (1310 phrases × 9), `check-user-preferences` passes,
  ESLint 0 errors (existing Profile warning), isolated production build passes; built CSS has 212
  text-offset and 23 heading-offset `calc()` declarations (plus rem/var variants) and only 3 plain
  px sizes remain (non-dashboard CSS). Browser-verified later (see the follow-up below).
- Limitations: the font scale only applies inside the dashboard (public pages/login unaffected);
  heading detection is name-based.
- **Font size is currently HIDDEN/DISABLED (3 Dec 2026, user request):** sizes will be tuned page by
  page instead. `FONT_SIZE_SETTINGS_ENABLED = false` in `src/lib/userPreferences.js` hides the
  Appearance → Font size sliders and its Help entry, and `useDashboardTheme.js` forces both offsets to
  0px so every size is Default (saved headingSize/textSize values are kept but ignored). All code,
  preference storage, translations and the PostCSS plugin remain; set the flag to `true` to re-activate.
- **Follow-up (Compliance Officer "sizes don't work"):** a `next dev` server started before
  `postcss.config.js` existed does not pick it up — **restart `npm run dev`** after pulling this.
  Verified in a real browser with a throwaway supervisor: every text element on Dashboard, Clients,
  Onboarding Status, Teams, Notifications and Help changes between Default and Big (0 unchanged).
  The remaining gaps were JS inline sizes, now fixed through `dashboardshell/fontScale.js`
  (`scaledText("0.8rem")` → `calc(0.8rem + var(--fs-text-offset, 0px))`): client status/progress
  capsules and modal field/button styles (`ClientsPage.js`, `clientStatusShared.js`), the chart SVG
  text (`DashboardUI.js`, via `style` — `calc()`/`var()` do not work in the `fontSize` attribute) and
  `Phase4RiskProfile.js`. **Any new inline/JS font size must use `scaledText()`.** Sparkline stat
  captions (`.dsh-stat--sparkline .dsh-stat-description` at the end of `dashboard-ui.css`) now sit
  in normal flow at the card bottom so Big sizes grow the card instead of overlapping. Known: the
  progress-chart x-axis labels already crowd at Default and crowd more at Big.

## Previous handoff — 4 Dec 2026

- Follow-up (500 on Change Pass Key): `PATCH /api/me/passkeys` selected `role +passKey… +passwordHash`;
  `passwordHash` is **not** `select:false`, so the inclusive projection omitted it and
  `bcrypt.compare` threw "data and hash arguments required". It now lists `passwordHash`
  explicitly. Verified against the real DB through a temp dev copy with a throwaway user (deleted
  afterwards): GET status, default-key 409, `0000` rejected, change 200, same-key rejected, verify
  200/401, other section still default, lockout 429 after 5 failures. Lesson: `+field` only
  re-adds `select:false` fields; non-hidden fields must be named in an inclusive select.
- Follow-up (AbortError): `PassKeyGate.js` no longer calls `abort()` on unmount/cancel (it triggered
  the dev-overlay "signal is aborted without reason"); it uses the `mounted` guard to ignore late
  responses, matching the repo convention. Targeted ESLint passes.
- **Pass keys replace the account-password gate** on Submitted Information (Pass Key 1; Investment
  Manager + Compliance Officer) and Submitted Documents (Pass Key 2; Compliance Officer). New
  accounts, and every existing account with no stored hash, are on the default `0000`
  ("default by absence" — no migration needed). Backend: `src/lib/passKeys.js` (constants, format,
  bcrypt hash/compare, default detection, lockout constants), `api/me/passkeys` (GET status
  `{sections:{information|documents:{isDefault}}}` for the user's role; PATCH `{section,
  currentPassword,newPassKey}` — requires the **account password**, a 4-digit key, not `0000`, and
  different from the current key; stores a bcrypt hash and resets the guard) and
  `api/me/passkeys/verify` (POST `{section,passKey}`: default key → 409 `PASS_KEY_DEFAULT`,
  locked → 429, wrong → 401, success → `{success:true}`; 5 failures lock for 5 minutes). `User`
  gained `passKeyHashes.{information,documents}` and `passKeyGuard.{failures,lockedUntil}`, all
  `select:false`. Routes sit under `/api/me`, so middleware needed no change.
- UI: `submissions/PassKeyGate.js` (replaces deleted `PasswordGate.js`; props `section`,
  `onVerified`, `onCancel`, `sectionLabel`) loads status on mount. Default key → amber warning
  modal with **Cancel** (to Dashboard) and **Go to Settings** (`openSection("security")` via
  `useSettingsNavigation`, which opens the Security accordion). Otherwise a keypad modal
  (`submissions/PassKeyPad.js`: masked 4-slot display, 3×4 keypad with Clear/Backspace, physical
  keyboard + numpad digits, Backspace, Delete clears, Enter submits; `data-log-ignore` keeps key
  presses out of ActionLogger; Escape still closes via `ModalShell`). `pages/PassKeySettings.js`
  renders the "Change Pass Key" block under Change Password in the Security accordion (rendered
  from `SettingsSections.js`): Compliance Officer sees Pass Key 1 and Pass Key 2, Investment
  Manager sees Pass Key 1. Styles: `pages/styles/passkey.css` (uses `--mk-*` tokens, dark mode
  automatic) and `.settings-passkey*` rules in `settings.css`. New `backspace` and `alertTriangle`
  icons in `modalkit/Icon.js`.
- Localization: new `src/lib/i18n/translations/passkeys.json` (imported/spread in `catalog.js`),
  terms de Zugangscode / fr code d'accès / es clave de acceso / it codice di accesso / pl kod dostępu /
  nl toegangscode / pt código de acesso / sv åtkomstkod / tr erişim kodu. Help
  (`complianceHelpContent.js`) updated: gate entries reworded, new "Security: Change Pass Key".
  Older password-gate help phrases remain in the catalog as harmless orphans.
- Verification: `node scripts/check-localization.cjs` passes (1297 phrases × 9), `npx eslint src`
  0 errors (only the existing Profile `fetchUserDetails` warning), isolated production build
  passes with both new routes listed, and a Node check of the helpers (default detection, hash,
  format). **Not browser-tested** and the API routes were not exercised against a live database.
- Limitations: the pass key is still a **UI gate** — `/api/clients` and `/api/client-documents`
  return data regardless; only verification/changing is server-checked and rate-limited. The key is
  required on every open of the section (no remembered unlock). Superadmin has neither section.
  No admin reset of a forgotten pass key exists yet (a user can only change it with their account
  password, so a forgotten non-default key needs a password-confirmed change or DB reset).

## Previous handoff — 3 Dec 2026

- Settings navigation follow-up: ordinary Settings entry through the sidebar, gear, account
  menu or search now starts with every accordion closed, including after using the language
  flag. `dashboardshell.js` issues a fresh navigation request with no section for ordinary
  navigation; only the flag explicitly requests Language. `SettingsSections.js` clears the
  open section for those ordinary requests, so a previous flag request cannot replay later.
  Repeated flag clicks still open Language; unrelated theme/user rerenders preserve manual
  accordion choices. Targeted ESLint and fixture-based Chrome navigation checks pass; report:
  `/tmp/cosmosis-settings-navigation-results.json`. No live database changes or deployment.

- Settings is available to **all four roles** through the existing `profile` menu key.
  Sidebar/account menu labels now say Settings. `SettingsPage` still reuses `ProfilePage settings`;
  Security, Appearance, **Language**, Personal Information and Company Information use the
  existing single-open accordion pattern. Account data, profile/company editing and password
  changes retain their existing APIs and English values.
- Language offers **English (default), German, French, Spanish, Italian, Polish, Dutch,
  Portuguese, Swedish and Turkish** in that order, with local SVG flags, native names and one
  selected check mark. English uses **England’s St George’s Cross**, not the UK flag.
  The selected flag appears beside the light/dark header buttons for every role, including
  mobile. It opens Settings directly at Language; focus waits until the page loader removes
  inert. The list supports arrows, Home/End, Escape, Tab and ordinary button activation.
  Its trigger retains focus while a preference save is pending.
- `User.preferences` stores `{language,theme}` per account. Missing/invalid historic preferences
  normalize to `en`/`light`; no migration is needed. `GET /api/me` returns these defaults.
  `PATCH /api/me/preferences` accepts only supported language/theme codes and atomically
  updates dot paths for the authenticated actor. It cannot target a different account or
  change business/profile data. Existing `/api/me` middleware prefixes already permit it.
- `PreferencesProvider`, inside `UserProvider`, is keyed by account ID; account changes reset
  preferences and cancel queued work. Saves are optimistic and serialized. Latest failures
  roll back to the confirmed value, expose a translated error and allow retry. Confirmed
  values also update UserContext. **Theme no longer uses browser-wide localStorage**;
  language and appearance restore from the account on login/reload on any device.
- `LanguageProvider` supplies `useTranslation()` and `UiText`. `src/lib/i18n/catalog.js` and
  `translations/*.json` contain 1,252 English source phrases with nine translated variants.
  Use explicit UI display boundaries for headings, buttons, field captions, placeholders,
  help, accessibility names, dialogs, loading/errors, table headers and chart phase labels.
  Interpolation preserves supplied English values. **Never translate record values, option
  values/captions, client/company/person names, roles/status data, entered text, countries/cities,
  file/document contents, exports, API payloads or database records.** Legal reader documents
  remain English. Formatting sites that previously used browser-default dates now use en-GB.
  Do not translate entire DOM trees. New UI phrases need all nine catalog variants.
- The document language follows the interface preference; browser auto-translation is disabled
  to protect English data. Explicit English `data-log-title` values are retained; ActionLogger
  reverses known localized fallback labels before writing click records. Settings flag/option
  interactions have explicit English audit titles.
- Verification: `node scripts/check-localization.cjs` checks 1,252 phrases × nine locales,
  498 explicit UI source phrases, duplicate/nonempty entries, interpolation placeholders,
  fallback, English interpolated data and audit names. `node scripts/check-user-preferences.cjs`
  checks allowlists/defaults, actor-only atomic writes, invalid JSON, missing users, rapid
  changes, rollback, independent setting failures and unmount/account isolation without a DB.
  Full-source ESLint passes with the existing Profile effect-dependency warning. Isolated
  production build passes. Headless Chrome fixture tests cover all ten languages, selected
  flag/check mark, all four roles, English data in tables/dialogs/forms/PATCH requests, saved
  reload, rollback, mobile width and keyboard focus. Report:
  `/tmp/cosmosis-language-browser-results.json`; screenshot `/tmp/cosmosis-language-mobile.png`.
  No live DB writes, emails or deployment were performed. Public/login copy remains the
  default English before account preferences can be loaded; existing unpersisted ordinary
  onboarding form fields remain an earlier product limitation.

## Previous handoff — 26 Nov 2026

- Compliance Officer table field selectors now derive every displayed data column, including
  computed columns. Clients offers Name, Status, Progress, Onboarding Type, Assigned To,
  Shared With and Assigned By; Progress matches both percentage and phase text. Pending
  Approvals and Under Review now include Status and Onboarding Type. Action buttons remain
  outside search choices; other roles retain their explicit field lists.
- Submitted Information adds Date created to its officer filters and broad search. Notifications
  adds All Fields/Title/Description/Date/Status search alongside its Read/Unread dropdown.
  Formatted dates use text search; optional column metadata preserves Notifications' broader
  user/email/date search without widening selected-column matches. Help describes these controls.
  Onboarding Status keeps the simplified status/phase/search toolbar requested earlier.
- Compliance Officer Clients now gives all seven data columns equal widths, including
  Onboarding Type, with a separate 300px Actions column. A desktop minimum width keeps
  headings and progress badges readable; long status labels wrap inside their badges.
  Constrained desktop layouts scroll inside the existing table region. At 1100px and
  below, the existing labelled card layout remains.
- Onboarding Status removes the All Fields selector and its state. Search always covers
  client name, created date, remarks, status and phase, alongside the existing status/phase
  dropdowns. The desktop controls occupy at most 840px like other table filters; search
  moves below the two dropdowns at 700px and all controls stack at 420px.
- Notifications filters omit the visible Status/Search titles while retaining accessible
  control names. The search uses Clients' filter sizing: an 840px maximum row with matching
  select widths/gaps and mobile stacking at 400px. Search/filter behavior remains in place.
- Compliance Officer Notifications loading again uses effect-local active guards, matching
  the earlier dashboard cleanup fix. Its two GETs finish in the background after navigation,
  retry or Strict Mode cleanup; obsolete successes, errors and loading updates are ignored.
  Cleanup no longer calls `abort()` for these loads, removing the reported AbortError trigger.
  Mark-as-read requests retain their existing cancellation and confirmation behavior.
  Sixteen controlled lifecycle checks, full-source ESLint and an isolated build pass; see log.

- Compliance Officer **Notifications** is now a standard table with **Title, Description,
  Date, Status (Read/Unread), Open** and the shared 10-record footer. Search covers titles,
  descriptions, dates and affected users; the Status dropdown combines All/Unread/Read with
  search. Open replaces the navigation arrow and shows a small details dialog with title,
  full description, date/time, affected user/email, current recipient and confirmed status.
- Opening an unread event saves a per-account read receipt through `/api/notification-reads`;
  only successful matching responses update Read. Read state persists in MongoDB across visits
  and is isolated by user/company. Failed loads show Retry without guessing statuses; failed
  marking leaves Unread and offers Retry in the dialog. Stale event retry reloads source data.
  `NotificationDetailsModal.js` portals to body with focus trapping/restoration and responsive
  light/dark styling. Investment Manager activity and superadmin notifications retain their views.
- `NotificationRead`, `lib/notificationReads.js` and the new GET/PATCH route store/validate a
  canonical profile ID + event kind + source timestamp key. New event timestamps start Unread;
  idempotent writes preserve first read time. Server checks actor, tenant, source event date and
  accessible client scope. Existing `clientEvents` only gains subject/event metadata; its older
  IDs, descriptions, sorting and activity destinations retain their contracts. GenericTable's
  optional `resetPaginationKey` resets custom-filter pages; other callers retain existing behavior.
- Settings accordions now open and close with reversible 320ms height and opacity
  transitions. A zero-to-one fractional grid row handles each panel's natural height;
  padding lives inside the clipped inner wrapper so closed panels leave no gap. Closed
  content becomes inert/aria-hidden immediately, and visibility hides after the closing
  animation. Reduced-motion users get immediate transitions.
- Compliance Officer Settings now starts with four compact summary cards in one horizontal
  row: **Account Status, Role, Company, Member Since**. Narrow screens scroll this row locally
  rather than stacking the cards or widening the page. Below them, **Security, Appearance,
  Personal Information, Company Information** are phone-style accordions, initially closed
  with one section open at a time. Personal/company headings have compact sibling Edit
  buttons opening the existing dialogs; missing company data leaves a notice/disabled Edit.
- `SettingsSections.js` and `styles/settings.css` own this layout. Security receives the
  existing password form from `ProfilePage`; Appearance uses one accessible Dark mode switch
  tied to the shell's persisted theme. Personal/company values stay read-only until Edit.
  The summary prefers the live company name so edits appear immediately. Other roles retain
  their existing Profile card presentation; the shared main Settings heading remains in use.
- Help's Back to top label is **14px**. The magnifying-glass control above it now enables a
  real circular **2× text-reading lens**, replacing the earlier cursor-only implementation.
  The lens follows the pointer over Help and magnifies the actual content underneath, while
  the original page retains its layout. Click the control again or press Escape to disable
  it; leaving Help also clears it. The control exposes `aria-pressed` and an active outline.
- Help now shows a circular **Back to top** button at the bottom-right after scrolling down
  more than 240px. It smoothly scrolls the actual dashboard content container to the top and
  focuses the Help heading; reduced-motion users get an immediate return. Theme-aware colors,
  mobile/safe-area positioning and extra bottom padding keep the final content accessible.
- Compliance Officer Settings now uses the shared `management-table-heading` for its title
  and introductory description, matching other pages' typography, colors, spacing and mobile
  sizing in both themes. `ProfilePage settings` omits the legacy profile header/title/subtitle
  classes; other roles' Profile presentation retains those classes.
- Onboarding Status's main title now inherits the shared `--dashboard-heading-color`
  (`#59638f` in light mode), matching other page titles. Removed the page-specific navy h1
  override from `styles/onboardingstatus.css`; existing dark heading rules still apply.
- Compliance Officer Submitted Information now uses the shared `ManagementTablePagination`
  footer below the client list, matching other tables' position, record count, page controls,
  responsive layout and light/dark styles. It retains 10 clients per page and existing filter
  resets/clamping. The Investment Manager's Submissions toolbar retains its existing pager.
- Compliance Officer **Profile** is now **Settings**, with a gear icon in both themes.
  The internal menu key remains `profile`, preserving existing header/account links and URLs.
  `SettingsPage` reuses `ProfilePage settings`: personal/company editing and password changes
  remain available, and the Appearance accordion provides a **Dark mode** toggle between
  sun/light and moon/dark labels. Both icons also appear in the officer's header. Header and Settings share the
  shell's existing persisted theme through `DashboardThemeContext`; other roles retain their
  existing Profile labels and header toggle. Account menus also say Settings for officers.
- **Help** appears directly below Settings for Compliance Officers. `HelpPage.js`,
  `complianceHelpContent.js` and `styles/help.css` document all 13 destinations, their
  functions, actions, dialog contents and data fields. Search matches section/function/action/
  field descriptions, supports multiple terms, result counts, clear and no-results states.
  The section list jumps to a focused heading; Open section navigates to the actual page.
  Reports and generated submission data limitations are stated in the guide.
- Submitted Information and Submitted Documents password prompts now portal into the current
  `.dashboard-page-view` and center within `.dashboard-content-stage`, below the header and
  beside the sidebar. They use a page-scoped nonmodal dialog; the shell stays usable while
  protected page controls remain inert. Cancel, Close and Escape return to Dashboard.
  Cancelling/unmounting aborts password verification; reopening requires verification again.
- The existing Submitted Documents flow is implemented: persisted Phase 6 client uploads,
  company-scoped document counts/storage, Review Documents radio selection, Document Viewer,
  Open Document and back/close navigation. PDFs from the private file endpoint now have a HEAD
  availability/type check plus loading/error/Retry Preview. Text previews now read a bounded
  stream (200,000 displayed characters), indicate truncation and offer Retry Preview.
- Document files are stored in MongoDB GridFS with tenant/profile/user metadata. The existing
  `/api/client-documents` officer list, `/mine` client list, `/upload` client POST and
  `/file/[id]` GET/HEAD routes have role/tenant/ownership checks. Ordinary onboarding form
  fields still lack persistence; document uploads are the implemented exception.
- Verification details and remaining limits are recorded in the 25 Nov change-log entry.

## Previous handoff — 24 Nov 2026

- All nine Compliance Officer list destinations use **10 records per page**: Investment
  Managers, Teams, Clients, Onboarding Status, Pending Approvals, Under Review, Reports,
  Notifications and Submissions. `src/lib/dashboardPagination.js` owns the role-specific size:
  `supervisor` gets 10; other roles retain 8 on paginated tables/client lists.
- GenericTable's row model and footer use the shared policy, as do the two custom client
  accordions. Compliance Officer Notifications now slices the full activity list into pages
  of 10 with the existing pagination controls; Investment Manager Notifications retains its
  full list. Filters/user/page-size changes reset the relevant page; data shrink clamps indexes.
  Reports still has no report data source and displays the existing empty state under this rule.
- Pending Approvals and Under Review Details now use `ClientInfoModal`'s `wideDetails`
  variant: a 1280px desktop maximum, two four-row information cards with intrinsic label
  minimums, stacked cards at 1100px and below, and existing mobile detail rows. This variant
  portals to body so the wider card stays above the sidebar. Remarks retain their existing
  styles; other callers retain the standard 720px dialog. Verification is in the latest log.
- Compliance Officers now have **Notifications** in the sidebar after Reports and a working
  **View recent client activity** link in the header bell menu. The existing Notifications
  page derives recorded client activity from company-scoped `/api/clients`, matching the
  Investment Manager view with company-wide subtitle/scope. No new notification API was needed.
- Compliance Officers now have **Teams** directly below **Investment Managers**. `TeamsPage.js`
  provides a searchable table, Add/Edit/View dialogs, password-confirmed deletion, **Email Team
  Leader**, and **Send message to team**. The latter opens the officer's email application with
  the leader and every member addressed; it does not send automatically or create in-app chat.
- Teams **View** uses the shared blue `management-row-action is-info` style, matching other
  tables' Info buttons in light and dark mode, including hover states.
- Teams use `src/models/Team.js` and `/api/teams` (GET/POST/PATCH/DELETE). Only role `supervisor`
  can manage teams, scoped to its JWT company. Each team has one leader and at least one
  distinct member, chosen from active same-company `rm` users. Editing can reassign the leader
  and add/remove members; team membership never changes `User.role` or client ownership.
- Team names are unique within the company after trimming, Unicode normalization and lowercasing.
  APIs validate assignment IDs, reject tenant overrides, and preserve IDs for unavailable
  accounts while omitting their contact data. UI blocks incomplete group emails and asks for
  account repair. Add/Edit/View/Delete dialogs portal to the body for correct stacking.
- New files: `src/models/Team.js`, `src/lib/teamValidation.js`, `src/app/api/teams/route.js`,
  dashboard `pages/TeamsPage.js` and `pages/styles/teams.css`. Integration adds Teams navigation,
  icon, table Add action, middleware prefix and `isActive` in the existing safe users list.
  `GET /api/users?role=rm` retains managers with missing optional email/phone details so they
  remain available for assignment; other user lists retain their existing completeness filter.
  Delete confirmations block dismissal/repeated submission while pending, surface operation errors,
  and retain the dialog for retry. Teams dialogs confine keyboard focus and make the background inert.
- Displayed designations are **Investment Manager** and **Compliance Officer** across dashboard
  navigation, profiles, user/manager administration, client workflow labels, CSV exports,
  onboarding contact actions, public/demo copy, login help and HTML/plain-text emails.
- `src/lib/roles.js` centralizes `getRoleLabel` and `formatRoleText`. Role tables, filters,
  generic details, fallback greetings and account identities display the new names; historic
  audit titles are formatted when rendered without rewriting their records.
- Persisted role codes remain `rm` and `supervisor`, and menu IDs remain `rms` and
  `supervisors`. JWTs, schema enums, authorization, tenant/ownership checks, CSS selectors,
  API request/response fields (including `assignedRm` and `rmRemarks`) and user data retain
  their existing contracts. No account migration is needed. Use the helpers whenever a
  stored role is shown to a user; never rename the stored codes as a copy change.
- Earlier handoffs and change-log entries retain the role names used at that time.
- Verification results and layout adjustments are recorded in the 24 Nov change-log entry.

## Previous handoff — 23 Oct 2026

- Dark mode now uses dedicated `dashboard-theme/sidebar-dark.webp` and `title-dark.webp`
  artwork with navy fields and luminous teal/violet waves. The sidebar uses normal blending;
  hero and management title backgrounds retain their two layers with a transparent first
  gradient so the artwork is visible. All existing background sizing/placement and light-mode
  assets remain in use. Eight focused desktop/mobile comparisons pass; see the log below.
- Dashboard dark mode is available beside Notifications in the top bar for every role,
  including mobile. The moon/sun toggle exposes its pressed state and remembers the choice
  in `localStorage` under `cosmosis-dashboard-theme`. Light remains the default.
- `useDashboardTheme.js` restores the preference after mounting, synchronizes other tabs,
  and sets `html[data-dashboard-theme]` so portaled dialogs share the palette. Storage errors
  do not prevent switching. The HTML attribute is removed when the dashboard unmounts.
- The designs in `public/images/dark mode designs/` guide colors only. Existing typography,
  geometry, content and controls retain their source rules. Dark styles are split into
  `styles/dashboard-dark.css` (tokens/shell/common actions), `dashboard-dark-cards.css`
  (overview/notifications/profile/charts), `dashboard-dark-tables.css` (tables/submissions/
  onboarding status) and `dashboard-dark-dialogs.css` (dialogs/client onboarding/forms/loaders).
  All overrides are scoped to the dark HTML attribute, including overlays outside the shell.
  Full lint and isolated production build pass with the existing Profile warning. Browser
  verification passes 54 desktop/mobile comparisons and six theme-preference/lifecycle cases;
  layout, fonts and existing background placement match light mode. Details are in the log.
- Removed the decorative bottom-right RM page icons at the user's request. The icon layer,
  wrapper and related CSS are gone; `subcomps/dashboardmenusection.js` and
  `styles/dashboardshell.css` are restored to their pre-icon versions. RM heading styling
  and the client Onboarding background/timeline fixes remain in place.
- All eight RM sidebar pages now use Scheduled Onboarding's primary heading and introductory
  description styling. The shared rules live in `pages/styles/managementtable.css`; the shell's
  `data-role="rm"` scopes DashboardHero, Profile Overview and page-specific table overrides.
  Headings use Poppins, 32px, weight 600, `#59638f`, 1.2 line height and -0.8px letter spacing.
  Descriptions use Poppins, 15px (13px at 760px and below), weight 400, `#7c88b8`, 1.6 line
  height and full opacity. Card, section and modal titles retain their existing hierarchy.
  All 24 browser comparisons across the eight pages at 1672px, 1366px and 390px match
  Scheduled exactly and pass header overflow checks. See the change-log entry for artifacts.
- Client Onboarding now shares the Submissions page background: pale blue with the soft
  gradient/title image across the top. `subcomps/dashboardmenusection.js` applies the same
  `dashboard-management-content` background class to client Onboarding, and its scoped
  `.onb-container` is transparent so the legacy background image cannot cover it.
  Focused ESLint and desktop/mobile Chrome background comparisons pass; details are below.
- Client onboarding timeline detail tags now stay inside their matching subsection columns.
  Tags, headings and dashed guides share equal column widths; each tag retains its staggered
  row with an inset for its focus outline. Entry animations move vertically within the column.
- Narrow columns place the status icon and chevron above the wrapping label. At 1100px and
  below, labelled full-width rows remain stacked and the desktop column guides are hidden.
- Files: `onboarding/PhaseDetails.js` and `onboarding/onboarding.css` under dashboard pages.
  Existing subsection actions and saved submission colors retain their behavior.
- Verification: all 42 tags (21 subsections in both submission states) pass column/content
  bounds, heading alignment and native hit checks at eight viewport/sidebar layouts. Four
  animation samples per tag also stay inside the column. Checks render the actual component
  and stylesheet with local Poppins fonts in headless Chrome; they do not exercise live API
  data or form persistence. Report: `/tmp/cosmosis-subsection-browser-results.json`; screenshots:
  `/tmp/cosmosis-subsection-{desktop,laptop,mobile}.png`. Full ESLint passes with the existing
  Profile effect-dependency warning, and an isolated production build passes.

## Previous handoff — 22 Oct 2026

- Client Onboarding now follows `public/images/client_dashbaord_new_timeline_view.png`.
  The progress card uses teal current/completed nodes, purple pending nodes, saved-completion
  check badges, outlined selected nodes and solid completed/dashed pending connectors.
  The saved current phase opens initially; phase triggers still toggle the inline panels.
- Phase details include a description, Contact RM and a scoped solid-teal Start button,
  a pale phase number, a status-colored section track, subsection labels, dashed guides and
  staggered bars. Incomplete sections use purple/lavender bars, tracks and hollow dot markers;
  completed sections use teal/mint bars and check marks based on saved completion.
  At narrow sizes the phase track scrolls inside its card and subsection bars become stacked
  full-width rows with their own labels. The decorative number is hidden on phones.
- Each subsection is a button opening the existing phase form at its matching section heading,
  scrolling and focusing that heading. Closing returns focus to the initiating subsection or
  Start button; after Next phase, it returns to the newly selected phase's Start button.
  Form overlays are portaled to `document.body` so the isolated dashboard stage/sidebar cannot
  cover them. Form dimensions remain 80vw with a 90vh maximum and existing header/footer sizes.
- Phase 0 Prerequisites now also portals its overlay to `document.body`, centered across the
  viewport above the sidebar/header. `onb-prerequisites-backdrop` shares the form overlay's
  dimming and 6px background blur. Legal document styling and scroll gates retain their rules.
- Files: `OnboardingPage.js`, `onboarding/{OnboardingTimeline,PhaseDetails,PhaseModal,PrerequisitesModal}.js`
  and `onboarding/onboarding.css` (relative to dashboard pages). Phase 0's legal reader,
  RM mail links, saved completion logic and the existing form fields remain connected.
- Form persistence and independent subsection submission are still absent; subsection status
  inherits its phase's saved submission state. Local browser checks use intercepted fixtures,
  without live database writes, email delivery or deployment.

Verification details are recorded in the 22 Oct change-log entry below.

## Previous handoff — 21 Oct 2026

- Clients-page Info dialogs use `mk-client-info-overlay`, sharing the content-stage layout
  below the header/beside the sidebar and a 1200px maximum width. Their height is fixed at
  640px, capped by available viewport height, so short and long RM remarks do not resize the
  card. Header/footer stay visible; the body scrolls through the five information sections.
  Compact rows and stacking below 1000px preserve access on small screens. This is the
  non-scheduled Info dialog in `ClientsPage.js`, distinct from `ClientInfoModal.js` used by
  approval/review/registry pages. Scheduled records retain `ScheduledDetailsModal`.
- Supervisor Clients removes the Phone column and its filter/search hint. Phone remains in
  client forms/details and the RM Clients table. `GenericTable` now forwards `className` to
  `TablePageLayout`; `ClientsPage` supplies `supervisor-clients-table` only for supervisors.
  Scoped table rules remove the 800px minimum and use standard 55px desktop rows. The 300px
  Actions column keeps all four buttons on one line; Status, Progress and Onboarding Type
  have reserved widths, and the remaining text columns share the space. Long text uses an
  ellipsis with its full value in a native hover title and in Info. `GenericTableTbody` reads
  the optional column `meta.showTitle` flag; only these supervisor text columns enable it.
  At 1100px and below, labelled records retain all eight fields and native headers; Actions
  uses the full record width so its four buttons still stay on one line.
  Files: `ClientsPage.js`, `GenericTable.js`, `styles/managementtable.css`,
  `pagecomponents/ManagementTableToolbar.js`,
  `pagecomponents/generictablecomps/generictabletbody.js` and `modalkit/modalkit.css`.
- Compact-row verification: at 1672×941, 1366×768 and collapsed-sidebar laptop all three
  fixture rows, including long names/shared lists, measure exactly 55px. In all five layouts
  (also 844×390 and 390×844) every row's Email/Edit/Info/Delete buttons share the same top
  coordinate; all 60 native button hit tests pass with no table/document horizontal overflow.
  Full name/assignment/shared values remain in native hover titles and Info; Phone remains
  absent for supervisors and present for RMs. Production build and ESLint pass with the same
  two existing lint warnings. No runtime errors; two existing table whitespace warnings remain.
  Report: `/tmp/cosmosis-supervisor-clients-compact-browser-results.json`; screenshots:
  `/tmp/cosmosis-supervisor-clients-compact-{desktop,laptop,landscape,mobile,laptop-collapsed}.png`.
  Browser data used intercepted API fixtures; no live database writes or deployment.
- Earlier Clients Info/table verification: ten Info cases compare short remarks against approximately
  10,000 characters at 1672×941, 1366×768, 844×390, 390×844 and collapsed-sidebar laptop.
  Card/header/body/footer bounds are identical for each short/long pair: 640px card height,
  reduced to 306px only for the short landscape viewport. Last remarks text and Created are
  reachable through only body scrolling; title/Email/Close remain accessible. Table wrappers
  have equal client/scroll widths at all five sizes (1312, 1006, 519, 324 and 1188px) even
  with long client/shared RM names. Eight columns remain, Phone is absent only for supervisors,
  and Phone remains in Info/Edit and the RM table. Email mailto, Info/Close/Edit and search
  filtering pass. No runtime errors; two existing table whitespace warnings remain. Full
  ESLint and an isolated production build pass with the same two existing lint warnings.
  Report: `/tmp/cosmosis-supervisor-clients-browser-results.json`; screenshots include
  `/tmp/cosmosis-supervisor-clients-{desktop,laptop,landscape,mobile,laptop-collapsed}-{short,long}.png`
  and `/tmp/cosmosis-supervisor-clients-table-{desktop,laptop,landscape,mobile,laptop-collapsed}-supervisor.png`.
  Tests use intercepted API fixtures, without live database writes or email delivery.
- RM Scheduled Onboarding's Client Schedule Details modal now uses
  `overlayClassName="mk-scheduled-details-overlay"`. It shares the company modal's 1200px
  maximum width and content-stage positioning below the top bar/beside the sidebar, with a
  shorter 640px maximum height capped by available dynamic viewport space. Header/footer
  remain visible while the body scrolls. Compact detail rows/sections reduce content height;
  section columns stack below 1000px, and credentials/location values wrap on small screens.
  Company dimensions retain their 760px cap. Files: `ScheduledDetailsModal.js` and
  `modalkit/modalkit.css`; the shared spacing variable is now `--mk-content-gap`.
- Scheduled-details verification: five browser cases at 1672×941, 1366×768, 844×390,
  390×844 and collapsed-sidebar laptop pass. All four sections/eight detail rows are reachable
  using only body scrolling; header/footer and credential actions remain accessible. Long
  96-character usernames, 94-character passwords and remarks do not cause horizontal overflow.
  Native clipboard readback, password Show/Hide, nested Edit schedule open/cancel and Close
  pass at every size. Two company Add/Edit regressions retain 1200×760 desktop dimensions.
  No runtime errors; two existing table whitespace warnings remain. ESLint and isolated
  production build pass with the same two lint warnings. Report:
  `/tmp/cosmosis-scheduled-details-browser-results.json`; screenshots:
  `/tmp/cosmosis-scheduled-{desktop,laptop,landscape,mobile,laptop-collapsed}.png`.
  API data was intercepted with local fixtures; no live credentials or database writes used.
- All dashboard main page headings now share `--dashboard-heading-size: 32px` and
  `--dashboard-heading-color: #59638f` from `.dashboard-container`. This covers every role's
  dashboard hero (including Superadmin Dashboard), Notifications, table/list pages, Profile
  Overview, Client Onboarding and the individual page's Onboarding Progress title. Removed
  the hero/table/Profile mobile size overrides so
  titles stay 32px at every viewport. Rules live in `dashboard/dashboard-ui.css`,
  `styles/{managementtable,profilepage}.css`, `onboarding/onboarding.css` and the shared shell
  stylesheet. Section/card titles and public/login page typography retain their hierarchy.
- Heading verification: 60 fixture-based browser cases cover every role's 29 sidebar
  destinations at 1672×941 and 390×844, plus the corporate onboarding branch at both sizes.
  Every main title computes to 32px and `rgb(89, 99, 143)` with no heading/document overflow.
  Superadmin Dashboard wraps cleanly onto two mobile lines. No runtime exceptions or
  unexpected console errors; three existing table whitespace warnings remain. Final isolated
  production build and ESLint pass (same two lint warnings). Report:
  `/tmp/cosmosis-heading-browser-results.json`; screenshots include
  `/tmp/cosmosis-heading-superadmin-dashboard-{desktop,mobile}.png` and
  `/tmp/cosmosis-heading-client-{onboarding,profile}-mobile.png`. API data was intercepted
  with local fixtures; no live database verification or deployment.
- Add Company and Edit Company use the scoped `mk-company-overlay`, positioned within the
  existing dashboard content stage below the header and beside the sidebar. The modal is up
  to 1200px wide and 760px tall, capped by the available dynamic viewport height with outer
  spacing. The shared header height is now `--dashboard-header-height: 60px`.
- `superadmin/SuperadminForms.js` arranges company details/address, contact/online presence,
  and branding/notes in paired sections on wide screens. Sections stack at 1000px; the
  existing field grids stack at 720px. Inputs and notes are more compact. The title, close
  button and footer remain visible while only the form body scrolls. Edit notes span both
  columns. Existing fields, validation, nested updates and submit handlers are retained.
- Shared dashboard loading now has a **1200ms minimum**, continuing while any registered
  page data source is pending. `loading/CosmosisLoader.js` displays `Loading` without dots,
  uses the application's `--sitedark` gray (`#6d7692`), and draws one continuous opaque
  1.8px circular line. The two logo circles still orbit; reduced motion disables animation.
  The overlapping dashed trail that caused uneven line weight is removed.
- Main files: `CompaniesPage.js`, `ScheduledDetailsModal.js`, `superadmin/SuperadminForms.js`, `modalkit/modalkit.css`,
  `loading/{CosmosisLoader.js,cosmosisloader.css,DashboardPageLoading.js}` and
  `../styles/dashboardshell.css` (dashboard-page-relative paths).

Verification: `npx eslint src` passes with zero errors and the same two existing warnings
(Onboarding image and Profile effect dependency). An isolated production build passes.
Ten fixture-based browser cases cover Add/Edit at 1672×941, 1366×768, 844×390 and 390×844,
plus a collapsed-sidebar laptop. Cards stay below the top bar and beside the sidebar, with
visible close/save controls, no horizontal form overflow and all fields/notes reachable by
scrolling only the form body. Create/edit retain 21/18 controls and their nested POST/PATCH
payloads. Fast data shows the loader for 1231ms; a 2100ms request keeps it visible for 2126ms.
Computed color, uniform ring, dot-free text and reduced-motion behavior pass. No runtime
exceptions or unexpected console errors; three existing `GenericTableThead` whitespace-in-tr
warnings remain. Report: `/tmp/cosmosis-company-loader-browser-results.json`; screenshots:
`/tmp/cosmosis-company-{add,edit}-{desktop,laptop,landscape,mobile,laptop-collapsed}.png`.
The preview used intercepted API fixtures; no live database writes or deployment were tested.

## Previous handoff — 20 Oct 2026

All four role home dashboards and the shared sidebar/header now follow the supplied
`RM_Dashboard_design.png`, `SUpervisor_dashbaord_design.png`, `client_dashboad_design.png`
and `Superadmin Dashboard design.png` in `public/images`.

- The sidebar is 262px on the reference desktop canvas, with the supplied gray logo, user
  identity, teal active item and lavender/wave background. It collapses on desktop and opens
  as a drawer at 760px and below. The 60px header retains menu search and provides profile,
  account/logout and notification controls. Poppins is the application-wide typeface,
  including the home dashboards, navigation, charts, controls and existing forms/modals.
- `public/images/dashboard-theme/` contains clean background crops from
  `support_image_instructions.png`; sidebar, navigation header and page title use them.
  Its README explains the two optional background assets. The supplied support sheet's wave
  differs slightly from the waves drawn in the reference screens; CSS aligns its placement.
- `pages/dashboard/DashboardUI.js` and `dashboard-ui.css` provide scoped `dsh-` hero,
  stat, chart, list, table, action, badge and donut primitives. SVG charts require no new
  dependency. The role pages no longer import the legacy role dashboard CSS files.
- RM and supervisor summaries use scoped `/api/clients` data; supervisor team totals and
  performance also use `/api/users`. RM random counts and sample people were removed.
  Chart/performance filters and all dashboard actions navigate existing pages. Supervisor
  submission rows label the recorded relationship as **Assigned RM**, since no submitter
  actor is stored. `pages/dashboard/data.js` contains these shared derivations.
- The client dashboard uses its own saved onboarding state, recorded completed phases,
  uploads and updated timestamp from `/api/clients/me`. A stored zero progress is respected;
  malformed phase numbers are clamped. The profile completion indicator counts ten personal
  information fields; it is an estimate, not a persisted backend percentage.
- Superadmin totals, company pipeline and five most recent audit records use existing APIs.
  Each request fails independently. Report rows link to the existing Reports page; system
  health/compliance metrics show unavailable because no monitoring API exists.
- RM notification cards and the formerly blank Notifications page now show dated client
  creation/submission/approval activity. This is a derived activity feed, not a persisted
  unread-notification or delivery system. The header links RMs to it.
- Existing list-page background branding, onboarding pages, phase forms and their modal
  constraints remain in place. Added buttons retain readable audit titles.
- Application-wide capsule follow-up: dashboard `Badge` now wraps the existing ModalKit
  `StatusPill`, which normalizes workflow/status labels through its shared `STATUS_TONES`.
  In progress uses `#E3F8F2` / `#17B89B`, Under review uses `#EFEAFD` / `#6D4FD8`,
  phase/progress capsules use `#ECEFF7` / `#6D7692`. Capsules are fully rounded with
  semibold labels; compact dashboard sizing remains responsive. The RM orange review
  override is removed. Pending/demo/hold remain amber, scheduling/registry blue, and
  rejected/inactive/cancelled red. Demo/request pages now use the same shared pill, legacy
  `.status-*` CSS matches the original palette, and the client modal's percentage is slate.
- Application-wide typography follow-up: the modal's Poppins family now applies to regular,
  medium, semibold and bold UI text. `layout.js` installs `--font-poppins` on `<html>`;
  `globals.css` sets the family and makes native controls inherit it. Arial overrides in
  the shell/home dashboards and SVG charts are removed. Public mobile menus, the onboarding
  information glyph and modal credential text inherit the same family; stale Geist template
  declarations and serif fallbacks are normalized. Poppins weights 100–900 remain loaded;
  existing font sizes, weight choices and modal dimensions are preserved.
  Header status capsules wrap within their available mobile space to accommodate Poppins.
  Browser platform-font inspection confirms Poppins Regular (400), Medium (500), SemiBold
  (600) and Bold (700) across all four dashboards, controls, chart labels and desktop/mobile
  modals. Desktop/laptop/mobile checks report no runtime errors; the Superadmin mobile
  content remains exactly 390px wide after the header capsule wrap adjustment.
- Follow-up runtime fix: the five new dashboard/activity loaders use an effect-local
  `active` flag during cleanup. Every asynchronous success, error and loading update checks
  this flag, so late responses cannot update an inactive effect after navigation, user
  changes or React Strict Mode remounts. Cleanup no longer aborts fetches, removing the
  reported `AbortError: signal is aborted without reason` trigger at the Superadmin cleanup.
  Requests can finish in the background after cleanup; their results are ignored. The
  supervisor loader also catches unexpected failures outside its per-request result handling.
- Logout follow-up: `dashboard/page.js` awaits successful session cleanup, prevents duplicate
  logout attempts/competing auth redirects, then uses `window.location.replace("/login")`
  to request a fresh login document. A failed cleanup keeps the current session and shows
  a retry message. The context only clears its user after a successful response, and its
  initial session-check effect ignores responses from cleaned-up Strict Mode effects.
  Middleware allows the exact `/api/logout` path without a valid token, so expired/missing
  sessions can still clear the cookie. The endpoint expires the root-path cookie with
  `maxAge: 0`, matching login's `sameSite: lax`, and returns `Cache-Control: no-store`.

Verification: `npx eslint src` passes with zero errors and two existing warnings (Onboarding
image and Profile effect dependency). An isolated production build passes. Browser fixtures
cover all roles at 1672×941, 1366×768 and 390×844, scoped content overflow, zero/empty/error
states, company/client filters, approvals/activity/profile navigation, account menus, desktop
collapse and the mobile drawer. These checks use local API fixtures and do not validate live
database records or deploy the app.

Follow-up verification: 25 focused lifecycle checks execute the actual five components'
transpiled effects with controlled response headers/bodies. They verify cleanup before
success/failure, cleanup while JSON is pending, Strict Mode setup/cleanup/setup isolation,
and normal error reporting while mounted. All pass. The temporary harness is
`/tmp/cosmosis-dashboard-lifecycle.cjs`; it requires only the already-installed Next compiler.
Twelve targeted Chrome regression cases also pass: delayed native response headers/deferred
native JSON completion, Strict Mode remounts, Dashboard/Notifications → Profile → back,
stale-response isolation, and Superadmin/Supervisor partial failures and recovery. Across
205 intercepted API requests there are no window errors, unhandled rejections or CDP errors.
The report is `/tmp/cosmosis-dashboard-abort-browser-results.json`; this fixture run did not
reproduce the original abort error before the fix, and deferred JSON completion is not a
streamed-body test. The updated isolated production build and ESLint pass.

Logout verification: seven real endpoint cases cover missing, expired and malformed tokens
and all four valid roles. Nine browser cases cover header/sidebar logout for every role and
a simulated 503 failure followed by a successful real retry. A 650ms delay confirms navigation
waits for cookie cleanup; duplicate clicks produce one request. Each success renders the
login form, removes the cookie, stays signed out after reload/back and rejects direct
dashboard navigation. All 45 document responses succeeded with zero browser runtime errors.
Report: `/tmp/cosmosis-logout-browser-results.json`; other API data uses local fixtures.
ESLint and an isolated production build pass (the same two existing lint warnings).
The running app's `/login` independently returned 200 with its form. The original reported
404 was not reproduced; the redirect race and expired-session cleanup defect are addressed.

## Previous handoff — 16 Oct 2026

Implementation baseline before this documentation update: **`17d080a` on `main`**. The working
tree was clean when this update began. Re-check `git status` before continuing; old change-log
entries describe earlier stages of development.

The latest completed work is the **client Onboarding timeline and its phase actions**:

- Clicking Phase 1–6 expands that phase's own subheadings inline. Clicking it again collapses
  the panel; selecting another phase switches panels. The layout follows
  `public/images/onboarding_detail_timeline.jpg`, with staggered gradient bars and the RM
  accordion's 800 ms height/fade animation. Reduced-motion users get immediate transitions.
- Each panel has **Contact RM**, then **Start Phase N**, before the large light-gray phase
  number. Contact RM opens the user's configured email composer addressed to the assigned RM,
  with a phase-specific subject; missing RM email disables the action. Start Phase N opens
  that phase's existing full form modal. Next phase updates the modal and expanded panel;
  closing restores focus to the corresponding Start button.
- Submitted phases use **green solid tracks and green tick icons**; pending phases use
  **red dotted tracks and red cross icons**. Submission comes from `completedSteps` or
  whole-form status `submitted`/`approved`. Viewing, starting, or moving between phases does
  not submit them. `currentStep` indicates progress only.
- Each subsection currently inherits its phase's submission status. Forms still need a
  persistence/submit API, and independent subsection submission is not tracked. Submissions
  pages still use dummy data. Phase 0 retains its existing gated legal-document reader;
  completed form phases are the current evidence that prerequisites were read.

Files to start with (dashboard paths are relative to
`src/app/dashboard/components/dashboardshell/pages/`):

| File | Responsibility |
|---|---|
| `OnboardingPage.js` | Fetches onboarding/RM contact, derives submission state, coordinates panel and modal navigation |
| `onboarding/OnboardingTimeline.js` | Phase triggers, status classes, accordion ARIA and audit titles |
| `onboarding/PhaseDetails.js` | Panel header/actions, subsection bars, green ticks/red crosses, collapsed-panel focus exclusion |
| `onboarding/onboarding.css` | Timeline/status styling, reversible animation and responsive header layout |
| `onboarding/PhaseModal.js`, `onboarding/phases/Phase1..6*.js` | Existing full forms; preserve 80vw width, 90vh maximum height and existing header/footer sizes |
| `clientStatusShared.js` | Shared phase names and `PHASE_SECTIONS` headings |
| `src/app/api/clients/me/route.js` (repo-relative) | Returns `assignedRm: { name, email }` or `null`; requires assigned user, RM role, and matching profile/token/RM tenant; safe contact projection only |

The implementation passed ESLint (0 errors, 4 existing warnings), an isolated production build,
10 mocked API checks, and fixture-based browser checks at 1440×900, 1104×792 and 375×812.
Checks covered all six forms, email link addressing, Next/close/focus, status colours, hidden
panel controls and unchanged modal dimensions. Temporary preview/build processes were stopped
and their directories removed. These were local checks; deployment and live email delivery
were not part of this work.

The user's remaining requested work is recorded in §11: onboarding persistence, internal
notifications, generated external emails, toast triggers, a complete superadmin click audit
trail, and redesigns of all four dashboards using images the user will provide. Continue from
the user's next instruction and preserve the existing phase/modal constraints in §9.

---

## 1. What the product is

**Cosmosis** is a multi-tenant digital **client onboarding** platform for wealth-management firms
(the main tenant is "Nemesis"). Investment Managers create clients, a Compliance Officer approves
them, the Investment Manager registers them (credentials are emailed immediately or at a scheduled time), and the
client then completes a 6-phase onboarding form. A public marketing site, a login page and a
role-based dashboard live in the same Next.js app.

Roles (`User.role`): `superadmin`, `supervisor`, `rm`, `client`. Every non-superadmin user belongs to
one `Company` (tenant). Data is scoped by `companyId`. Display `rm` as **Investment Manager**
and `supervisor` as **Compliance Officer** using `lib/roles.js`; these stable internal codes
also remain in the technical examples below.

## 2. Stack and how to run

- Next.js **14.2.31 App Router**, React 18, **plain JavaScript** (no TypeScript), `@/*` → `src/*`.
- Filled onboarding PDFs use server-only PDFKit with embedded local Poppins fonts. Keep `pdfkit`
  in `experimental.serverComponentsExternalPackages`; bundling its fontkit data loader breaks
  Next 14 production route imports. Font output tracing is configured for all three PDF callers.
- MongoDB via **Mongoose 8**. Auth: **JWT in an HttpOnly cookie** (`jsonwebtoken` in API routes, `jose` in middleware), `bcrypt` for passwords.
- Email: **nodemailer** (Gmail SMTP). Tables: `@tanstack/react-table`.
- Styling: plain CSS files imported by components + inline styles. **No Tailwind, no CSS modules** (the default `page.module.css` is unused). Font: **Poppins** via `next/font` → CSS var `--font-poppins`.
- Verification uses scoped offline regression scripts, isolated browser fixtures, localhost/live
  dummy integration checks, lint and production builds (see §12).
- Scripts: `npm run dev | build | start | lint`. Package manager in `package.json` is yarn, but `package-lock.json` is present too.

### Environment variables (names only — never commit values)

| Name | Used for |
|---|---|
| `MONGODB_URI` | `src/lib/mongodb.js` (throws on import if missing) |
| `JWT_SECRET` | signing/verifying the login cookie (`api/login`, `lib/auth.js`, `middleware.js`) |
| `CREDENTIALS_SECRET` | AES key for stored scheduled passwords (falls back to `JWT_SECRET`). **Do not change after data exists** — stored passwords become undecryptable |
| `SMTP_USER`, `SMTP_PASS` | Gmail sender for credentials/registration emails (`SMTP_PASS` must be a Google App Password) |
| `APP_URL` | public base URL for email links (login link, logo); falls back to the request origin |
| `CRON_SECRET` | Bearer token required by `/api/cron/dispatch-scheduled` and `/api/cron/reconcile-documents` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Shared server-only Google OAuth application credentials (`drive.file` scope) |
| `STORAGE_ENCRYPTION_KEY` | Existing private 32-byte base64/hex AES-GCM key protecting company refresh tokens; preserve across servers/deployments |
| `EMAIL_USER`, `EMAIL_PASS` | contact-form mailer (`api/contact`) |
| `SUPERADMIN_EMAIL` | recipient of demo-request emails (`api/requestdemo`) |

`.env.local` is git-ignored. **`db_credentials.txt` and `cookies.txt` at the repo root ARE tracked by git** — see §11.
Company refresh tokens and root folder IDs are stored in protected MongoDB connections. Runtime
does not read `GOOGLE_REFRESH_TOKEN` or `GOOGLE_DRIVE_FOLDER_ID`; both legacy variables were removed
locally after the verified Nemesis migration.

## 3. Repository map

```
src/
  middleware.js                 Auth + role gate for /dashboard/* and /api/*
  app/
    layout.js                   Root layout: Poppins font, UserProvider + LanguageProvider
    globals.css                 Design tokens (:root), global .dash-action-btn / .dash-btn-* classes
    page.js                     Public marketing home page
    login/                      Login page (see §9)
    dashboard/
      page.js                   Role-aware dashboard shell: picks the page by ?menu= / activeMenu
      config.js                 dashboardConfigs: sidebar menu per role
      components/ActionLogger.js  Global click logger (see §7)
      components/dashboardshell/
        dashboardshell.js       Sidebar + header + content frame
        subcomps/               Header, sidebar, menu section pieces
        styles/                 Shell/dashboards CSS
        pages/                  ONE FILE PER SIDEBAR PAGE + shared UI (see §6)
    api/                        Route handlers (see §5)
    context/UserContext.js      { user, login, logout, loading }; auto-login via GET /api/me; account-keyed PreferencesProvider
    context/LanguageContext.js  Explicit UI-only translations; data remains English
    components/                 Public site: layoutcomponens (header/footer), pagecomponents (home sections)
    data/                       JSON copy: homepagedata/homaepagedata.json (sic), loginpagedata/loginpagedata.json
  lib/                          Server + client helpers (see §7)
  models/                       Mongoose models (see §4)
  utils/generatePassword.js     Random password generator
scripts/                        backfillLogs.js, inspectNemesis*.js, seedNemesisClients.js  (utility scripts, *not reviewed*)
public/images/                  All images. login-bg.webp = login background. example_modal_1..5.png = design references
```

Class-name prefixes (keep using them): `dsh-` role home dashboards, `dash-` global buttons, `generic-table-` tables, `onbs-` onboarding
*status* page, `onb-` client onboarding *form*, `sub-` submissions, `mk-` modal kit, `login-`/`loginform-` login.

## 4. Data models (`src/models`)

- **User** — `username` (unique, lowercase), `passwordHash`, `role`, `companyId`/`companyName`
  (required unless superadmin; a `pre("validate")` hook enforces it), hidden `documentCompanyIds`
  (up to 20 extra companies for officer document reads only), `fullName`, `email`, `phone`,
  `isActive` (default true), four default-enabled `imPermissions` flags (submittedInformation,
  submittedDocuments, downloadData, addClients), hidden `imAccessRevision` for officer updates,
  hidden `internalNotificationEvents` for original IM access-change notices,
  `createdBy`, `passKeyHashes.{information,documents}` and `passKeyGuard`
  (4-digit pass key bcrypt hashes + lockout counters, all `select:false`; absent hash = default `0000`), and per-account `preferences.language`/`preferences.theme` (en/light defaults) and `preferences.headingSize`/`preferences.textSize` (`small|default|medium|big`, default `default`). Timestamps.
- **Company** — `name`, `legalName`, `tenantKey` (unique slug), `status` (active/suspended), contact,
  address, registration/tax/website, private Drive `logo` metadata/pin/hash and safe `logoUrl`, safe `documentStorage` status/account/root,
  quota/current-document usage and check dates; internal configuration revision is hidden.
- **StorageConnection** — immutable company/account/root/layout identity, hidden AES-GCM encrypted
  refresh token and credential revision; status/quota/check dates. Unique Google account ownership
  and one current connection per company; historical pins remain addressable by ID.
- **ClientProfile** — one per client user (`userId` unique). Key fields:
  - Tenancy/ownership: `companyId`, `companyName`, `createdByUserId`, `assignedToUserId` (the Investment Manager), `isShared`, `sharedWithUserIds`, `createdByNameSnapshot`.
  - `status` (workflow, see §8): `approval_pending → under_review → register → scheduled → ongoing | on_hold | cancelled`, then client final submission → `im_verification` → assigned-manager verification → `compliance_verification` → officer verification → `completed` (default `ongoing`).
  - Scheduling: `scheduledRegistrationAt` (Date, UTC), `scheduledCountry`, `scheduledCity`, `scheduledTimeZone` (IANA), `scheduledCredentialsEnc` (**`select:false`**, AES-GCM), `registeredAt`, `approvedAt`, `approvedByUserId`.
  - `onboardingType`: `individual | joint | corporate | trust`. Only **individual** has a form.
  - `onboarding`: `{ status (not_started|in_progress|submitted|approved|rejected), currentStep (1–6), completedSteps[], progress 0–100, submittedAt, approvedAt, rejectedAt, rejectionReason }`.
  - `onboardingForms` (**`select:false`**) stores schema version, optimistic revision, six phase answer-entry arrays (`{name,value}` keeps dotted field names out of MongoDB keys), subsection save/completion dates and the final answer/document snapshot. Validated writes also synchronize supported canonical profile fields; `documents.uploads` retains actual provider uploads. Derived `onboarding.sections`, `sectionStatuses` and `phaseProgress` describe individual saved subsections.
  - `onboardingVerification` (**`select:false`**) embeds the immutable Final Onboarding Report,
    its author/request ID/revision/timestamps, final remarks, six phase completion records and
    documents. Hidden `onboardingVerificationHistory` retains earlier reports after client amendments. Unique partial company/author/request index and archived request checks support retry handling.
  - `onboardingImVerification` and `onboardingImVerificationHistory` (**`select:false`**) store original
    and archived IM decisions with author identity/name, required remarks, revision, submission time,
    verification time and retry UUID. Final reports embed the original IM review plus CO identity/remarks.
  - `rmRemarks`.
  - Hidden `internalNotificationEvents` stores original assigned-recipient client activity;
    source form/upload mutations append atomically with their metadata.
  - Drive uploads/history, folder claims, upload sessions (including replaced connection), replicas
    and cleanup tasks all pin `storageConnectionId`. Private reads resolve the authorized profile's
    company plus this immutable pin, never the currently selected account alone.
- **StorageFolder** — unique folder claim key, Drive folder ID, parent/company/client/category and
  manager ID/readable name/readiness. Preallocated IDs and unique claims prevent duplicate folders
  across processes; names update while immutable company/manager/client keys remain stable.
- **DocumentUploadSession** — company/client/profile, UUID, storage ID, expected hash/size/type,
  Drive references, private resumable URL, lease/progress/status and replacement references.
  Unique `{companyId,userId,uploadId}` and storage ID; TTL applies only after settlement.
- **StorageCleanup** — unique durable Drive deletion intent with ownership references, status,
  attempts and safe error code. Pending tasks have no TTL; settled tasks expire later.
- **StorageReplica** — unique canonical-file/manager claim and preallocated copy ID, with private
  company/client/profile/storage/folder bindings, source version, copy/cleanup state, lease and
  attempts. Unsettled replicas have no TTL. Current canonical IDs remain in `documents.uploads`.
- **Team** — `companyId`, `name`, normalized `nameKey`, exactly one `leaderUserId`, distinct
  nonempty `memberUserIds` (excluding leader), `createdByUserId`, timestamps, hidden
  `teamRevision`/`internalNotificationEvents` and nullable `deletedAt`. Active queries exclude
  deleted tombstones; deletion retains notices and releases the old internal name key. Unique index on
  `{companyId, nameKey}`; all assigned users must be active Investment Managers in that tenant.
- **TeamAssessment** — immutable company/team/member/leader IDs and name snapshots, request UUID,
  overall rating (integer 1–5), required remarks (5,000 characters), and server date. Unique
  `{companyId,leaderId,requestId}` supports retry-safe creation; member/leader history indexes support
  records review. `complianceRemarks` contains appended officer identity/name, remarks, server date
  and an officer+UUID retry key. Team deletion does not remove assessments.
- **NotificationRead** — immutable `companyId`, reader `userId`, `profileId`, event kind
  (`created|submitted|approved|phase_completed|phase_report_submitted|phase_report_required|internal`), source `eventDate`,
  canonical `key`, phase `eventId` where applicable and first `readAt`.
  `profileId` is optional only for internal account/team events. Unique `{companyId,userId,key}`
  index isolates read state; another index supports latest reads.
- **ClientReport** — immutable tenant/client/author IDs, author/client name snapshots, request UUID,
  server `createdAt`, required remarks, onboarding type, recorded progress and six phase snapshots.
  Unique `{companyId,authorId,requestId}` prevents duplicate saves; tenant/client/date/ID index serves
  newest-first history. No update/delete endpoint.
- **OnboardingReportEventSchema** — embedded in hidden `ClientProfile.onboardingReportEvents`,
  with immutable UUID/type, original author ID/name/role, remarks, server date, phase/completion
  identity, saved revision and manager snapshot. Records initial submission, CO decisions,
  phase completion and phase report events; final reviews remain in their existing snapshots.
  `createdByRoleSnapshot` supplements the original creator ID/name. Hidden optional
  `onboardingReportRequestKeys` atomically claims author/UUID keys through a partial unique
  company/key index, excluding empty legacy arrays. No report update/delete API.
- **FilledOnboardingPdf** — immutable version identity, scope/fingerprint/hash/size/page count
  and pinned Google Drive version-file metadata. The optional hidden legacy `bytes` field is
  migration-only; new PDF content is stored in Drive. App reads use the committed snapshot or
  original report binding and never fall back to Mongo binary content.
- **FilledOnboardingPdfState** — profile ID as primary key, company/client/connection, stable
  current Drive file ID, published artifact ID and fenced publication journal. Active leases
  are never automatically stolen; failed known writes repair from the actual saved binding.
- **Log** — audit trail: `userId`, `role`, denormalised `name/username/companyId/companyName`, `action`, `actionTitle`, `metadata`, `ip`, `userAgent`. Indexed by time/company/user.
- **DemoRequest** — requests from the public "request a demo" form *(not reviewed in detail)*.

All models use `mongoose.models.X || mongoose.model(...)`. DB connection is cached on `global.mongoose` (`lib/mongodb.js`).

## 5. Authentication, authorisation and the API

### Auth flow
1. `POST /api/login` → bcrypt compare → signs a JWT `{id, username, role, companyId}` (1 day) → sets HttpOnly cookie `token` (`secure` in production, `sameSite: lax`).
   Clients with `isActive === false` get **403** ("account not active yet") — this is how scheduled clients are blocked until their email is sent.
2. `UserContext` calls `GET /api/me` on every page load to restore the session; `login()` calls `/api/login` then `/api/me`.
3. `POST /api/logout` clears the root-path cookie, including for missing/expired sessions.
   The dashboard awaits a successful response, clears context state, then replaces the
   current document with `/login`; duplicate logout/auth redirects are suppressed.
   Failed cleanup retains the session and reports an error for retry.
4. API handlers await `verifyToken(req)` (`lib/auth.js`; reads cookie, falls back to `Authorization: Bearer`).
   Every IM request revalidates persisted role/company/activation; sensitive handlers also
   enforce current IM data/create/download permissions. Inactive IMs cannot log in or keep
   using an older token. Compliance manages these settings under Management → IM Access Control.

### `middleware.js` (first line of defence)
- `PUBLIC_PATHS` (prefix match): `/login`, `/api/login`, `/api/requestdemo`, `/api/cron`.
- `/api/logout` is also public by exact path match, for idempotent session cleanup.
- Everything else under `/dashboard/*` and `/api/*` needs a valid `token`; missing/invalid → redirect to `/login`.
- `ROLE_RULES` = allowed **path prefixes per role** (non-matching → JSON 403):
  - superadmin: `/dashboard, /api/companies, /api/users, /api/register, /api/clients, /api/log, /api/logs, /api/demo-requests, /api/demo-users, /api/me, /api/logout, /api/verify-password, /api/storage`
  - supervisor: `/dashboard, /api/users, /api/companies, /api/clients, /api/teams, /api/team-assessments, /api/client-documents, /api/client-onboarding, /api/onboarding-verification, /api/client-reports, /api/notification-reads, /api/me, /api/logout, /api/verify-password, /api/log`
  - rm: `/dashboard, /api/users, /api/clients, /api/teams, /api/team-assessments, /api/client-documents, /api/client-onboarding, /api/onboarding-verification, /api/client-reports, /api/notification-reads, /api/me, /api/logout, /api/verify-password, /api/log`
  - client: `/dashboard, /api/me, /api/clients/me, /api/client-onboarding, /api/client-documents/mine, /api/client-documents/upload, /api/client-documents/file, /api/logout, /api/log`
- **When you add an API route, add its prefix to `ROLE_RULES` or it will 403.** Handlers must still do their own fine-grained role/tenant checks.

### API surface (`src/app/api/**/route.js`)

| Route | Methods | Notes |
|---|---|---|
| `users/im-access` | GET PATCH | Active persisted CO only; lists/reads own-company IM permissions including inactive accounts. Strict boolean PATCH with revision CAS and audit log; no role/company/password changes. |
| `login`, `logout`, `me` (GET/PATCH profile), `me/change-password`, `verify-password` | | `verify-password` checks the logged-in user's password (used by delete confirmations; the Submitted Information/Documents gates now use pass keys instead) |
| `me/passkeys` | GET, PATCH | Pass key status per section for the user's role / change a pass key (needs account password; new key must be 4 digits, not `0000`, different). See §8 |
| `me/passkeys/verify` | POST | Verifies a 4-digit pass key for `information` or `documents`; 409 if still default, 429 when locked (5 failures → 5 min), 401 if wrong |
| `register` | POST | Active persisted Super Admin required; former public privilege-escalation path closed |
| `me/preferences` | PATCH | Authenticated account only; strict language/theme allowlists, atomic dot-path writes, no-store response. |
| `users` | POST GET PATCH DELETE | Manage Compliance Officers/Investment Managers/users within tenant rules (superadmin→Compliance Officers, Compliance Officer→Investment Managers…). Active Super Admin alone manages/views `documentCompanyIds`; PATCH atomically rejects concurrent role/company/grant changes with 409. |
| `teams` | GET POST PATCH DELETE | Compliance Officer manages teams; Investment Manager GET is limited to led/member teams; scoped to JWT tenant; create/edit name, leader and members; `?id=` for PATCH/DELETE; safe manager contact projections; duplicate company name409 |
| `team-assessments` | GET POST PATCH | Active RM/CO only. GET requires teamId and/or memberId, company-scoped; RM sees only own authored assessments. RM POST `{teamId,memberId,rating,remarks,requestId}` requires current leadership/member and saves immutable snapshots. CO PATCH `?id=` with `{remarks,requestId}` appends dated remarks. Both writes are retry-safe; historical reads survive team changes. No edit/delete of original assessments. |
| `notification-reads` | GET PATCH | Compliance Officer/Investment Manager account+company-scoped receipts. Legacy PATCH validates `{profileId,eventType,eventDate}`; phase/internal events require stable `eventId` and validate it/date/recipient against the scoped source ledger. Internal account/team events allow null profileId. Idempotently records first read time; changed source events409. |
| `client-reports/onboarding` | GET POST | Staff scoped history/tasks. GET `?profileId=` merges original lifecycle/manual/verification reports; `?tasks=1` returns phase obligations and expanded internal notifications. Assigned active IM POST `{profileId,completionId,remarks,requestId}` saves a required current phase report with retry/CAS checks. |
| `client-reports` | GET POST | Engaged clients (ongoing/on_hold/cancelled/im_verification/compliance_verification, plus readable legacy awaiting_verification): RM assigned/shared, CO company clients. GET list excludes completed; authorized `?profileId=` history and `&latest=true` retain completed access for Records. Returns counts/latest dates and current contact fields: client `assignedToEmail`, report `authorEmail`, RM detail-only `complianceOfficerEmails` (active same-company officers). RM-only POST `{profileId,remarks,requestId}` stores immutable server-derived snapshot with idempotent UUID retry. No-store responses; no edit/delete. |
| `companies`, `companies/[id]/users` | POST GET PATCH DELETE / GET DELETE | Active Super Admin management; ordinary company GET restricted to persisted membership; safe storage DTOs |
| `companies/[id]/storage`, `storage/test-connection` | GET POST / POST | Active persisted Super Admin; protected connection lifecycle/draft validation, no credential fields in results |
| `companies/[id]/logo` | PUT GET HEAD | Private company logo. Super Admin/primary-company CO upload one PNG/JPEG/WebP (2 MiB/4096px); persisted own-company accounts read. Verify pinned Drive ownership/content, metadata-only optimistic replacement; no extra document-grant access. |
| `clients` | GET POST PATCH DELETE | Core client list + lifecycle. PATCH `action: "approve"` → `register`; `action: "review"` → `under_review`; `{status}` for ongoing/on_hold/cancelled; Investment Managers may only change status of their own engaged clients. GET also runs `dispatchScheduledOnboardings()` as a backup trigger |
| `clients/registry` | POST PATCH | Investment Manager only. POST registers a client now, or `action:"schedule"` (stores encrypted password + schedule, `isActive=false`); PATCH edits basic details before registration |
| `clients/scheduled` | GET PATCH | Investment Manager only. GET decrypts credentials for the details modal; PATCH re-schedules |
| `clients/me` | GET | Active persisted client only: safe own profile, derived saved onboarding progress and assigned manager contact. `?view=status` returns the lightweight status/contact/progress response; blocked clients receive no profile answers/uploads. |
| `client-onboarding` | GET PATCH | Active persisted client reads/saves own forms; assigned/shared RM and same-company CO read `?list=1` summaries or `?profileId=` details. PATCH takes `{phase,section,answers,revision,completeSection?,completePhase?}`, validates ordering/types/required fields and atomically matches revision/status/account type; 409 on conflict/blocked workflow, 422 on incomplete sections. Final phase verifies document ownership and unchanged upload bindings before storing full snapshot. |
| `client-onboarding/activity` | POST | Active own client only: first charges/terms reader milestone or available draft phase start. Server-derived recipient/time, strict keys, lifecycle/revision/assignment guards and atomic deduplication. |
| `client-onboarding/pdf` | GET HEAD | Authorized current version/context fingerprint binding or `reportId`-bound original report PDF; private ranges/download and officer company grants. |
| `onboarding-verification` | GET POST | Role-scoped pending queues; `?records=1` completed clients; `?profileId=` scoped details/history. Assigned active IM saves required IM remarks then advances to compliance. Company CO saves required compliance remarks and immutable final report/completed status. Shared IM reads only. Revision/UUID/snapshot protections apply at both stages. |
| `client-documents`, `client-documents/mine`, `client-documents/upload`, `client-documents/file/[id]` | GET / GET / POST / GET+HEAD+DELETE | Officer primary+explicitly-granted-company list/reads and Investment Manager assigned/shared-client list, client's own list/upload; active persisted grants reloaded every request. Private Drive/legacy GridFS streams use the authorized profile company and pinned connection with role/profile/provider bindings and byte ranges. New uploads use Drive, validated types/content/hash/size and idempotent UUIDs. Optional `replaceStorageId` creates a new version and preserves history. DELETE requires an own ongoing Drive document; durable cleanup intent protects retries. |
| `client-documents/upload/[id]` | GET PUT DELETE | Owning-client resumable upload status, bounded 3 MiB chunks and cancellation; private Drive session URLs stay server-side. |
| `storage/status?companyId=...`, `storage/reconcile` | GET / POST | Active Super Admin only: company quota/connection/80-90-95% thresholds and bounded manual document reconciliation; no global account default. |
| `cron/reconcile-documents` | GET | Bearer `CRON_SECRET` required; removes abandoned uploads and superseded/deleted Drive files only after checking active references. Daily production schedule in `vercel.json`. |
| `cron/dispatch-scheduled` | GET | Needs `Authorization: Bearer <CRON_SECRET>`; sends all due scheduled onboardings |
| `log`, `log/batch`, `logs` | POST / POST / GET | Write audit entries; `logs` GET is superadmin only |
| `demo-requests`, `demo-users`, `requestdemo`, `contact` | | Public-site/demo machinery *(not reviewed in detail)*. `demo-users` returns password hashes (superadmin only via middleware). `contact` is not in `PUBLIC_PATHS`, so anonymous calls are redirected — nothing in the UI calls it |

## 6. Dashboard architecture (`src/app/dashboard`)

- **`page.js`** is a client component wrapped in `<Suspense>` (needed for `useSearchParams`). It
  reads `user.role`, takes `config.sidebar.menu[0]` as the default menu (or `?menu=<key>`), and renders
  `getPageMap(role, setActiveMenu)[activeMenu]` inside `<DashboardShell>`. Add a page = create the
  component, add it to `getPageMap`, add a menu entry in `config.js`.
- **`config.js`** sidebar per role:
  - superadmin: dashboard, companies, supervisors, users, logs, reports, profile
  - supervisor: dashboard, clients, onboardingstatus, verification (Compliance Verification), approvals, underreview, submissions, documents, imattachments, rms, imaccess (IM Access Control), teams, reports, records, notifications, profile (Settings), userguide, help (sidebar groups: onboarding, submissions, management; Reports is top-level)
  - rm: dashboard, clients, registry, scheduled, onboardingstatus, verification (IM Verification), submissions, documents, imattachments (Add Attachments), teams (Team, only when membership is confirmed), reports (Reports), records, notifications, profile (Settings), userguide, help (sidebar groups: onboarding, submissions, management; Reports is top-level)
  - client: **dashboard, onboarding, submissions (Submitted Information), documents (Submitted Documents), profile (Settings), userguide, help**; the two submitted pages form the Submissions group.
- **Pages** (`dashboardshell/pages/`): `ClientsPage` (create/edit/info/delete clients), `ApprovalsPage` (approve/review/verify), `UnderReviewPage`, `RegistryPage` (awaiting registry: register now / schedule / edit), `ScheduledPage` + `ScheduledDetailsModal`, `OnboardingStatusPage` (expandable rows + timeline), `SubmissionsPage` (accordion, pass key gate), `SubmittedDocumentsPage` (document storage/review/viewer), `SettingsPage` (all-role settings via `ProfilePage`), `HelpPage` (searchable role-specific reference; client content in `clientHelpContent.js`), `UserGuidePage` (step-by-step screenshot tutorials; Compliance Officer content in `userGuideContent.js`, RM content in `rmUserGuideContent.js`, client content in `clientUserGuideContent.js`), `ClientSubmissionsPage`, `ClientDashboard`, `OnboardingPage` (client phase timeline), `RMsPage`, `TeamsPage`, `SupervisorPage`, `UserPage`, `CompaniesPage`, `LogsPage`, `ProfilePage`, `ReportsPage`, role home dashboards (`RMDashboard`, `SupervisorDashboard`, `SuperAdminDashboard`), `GenericTable` + `pagecomponents/` (header, filter, thead/tbody, modal).
- **Shared logic**: `clientStatusShared.js` — `STATUS_LABELS`, `STATUS_COLORS`, `PHASE_CONFIG` (6 phases → 20/35/50/65/80/100 %), `PHASE_SECTIONS`, `getPhaseConfig`, `actionBtnStyle`, `ClientStatusBadge`, legacy modal style objects. `modalkit/` — see §9a.
- **Home dashboard UI**: `pages/dashboard/DashboardUI.js`, `dashboard-ui.css` and `data.js` — shared `dsh-` primitives and real client activity/phase aggregations; each role page still owns its API fetches. `NotificationsPage` reuses the activity derivation for Investment Manager and Compliance Officer menus.
- **Notifications**: Compliance Officers and Investment Managers share a searchable sidebar reader,
  full inline message/metadata pane and persisted per-account read receipts. Events come from client
  creation/submission/approval timestamps plus persisted phase completions and IM phase reports.
  Assigned IMs additionally receive internal prerequisite/phase/subsection/upload/amendment activity,
  Compliance decisions, actual permission changes and team/leadership updates. Separate phase-report
  prompts open pending obligations; source User/Team notices need no client profile.
  Opening details marks the actual source event read after server confirmation. Phase rows open
  the required IM report form or related history; visible refresh preserves read state. IM actions
  require current assignment and CO reads its company. A shell-level account-scoped provider
  polls `/api/notifications` every five visible seconds; the page, bell previews and at most
  six translucent incoming alerts share the same source and confirmed read state. Sidebar
  titles show a top-right read/unread icon; date/name and Client/Compliance Officer/IM sender
  badge occupy one line below the title, with ellipsis and full tooltips where needed.
  Message footers contain the recorded sender, relevant client and recipient; no dashboard
  or company block is shown, and account-only notices have no duplicate Investment Manager row.
- **Help**: both staff roles and clients share a bounded 30% search/topic control column and 70% scrollable
  information column. Topic clicks and Back to top scroll information only, honoring reduced motion;
  mobile stacks the fixed controls above the scrollable information. The topic list has independent
  scrolling when necessary. HelpMagnifier copies nested scroll positions into its inert reading clone.
  Topics use 14px labels, 22px icons and 13px counts. Once enabled, the magnifier dismisses on the
  next primary mouse/pen click, its toggle button or Escape; touch gestures remain available for sampling.
- **Data fetching pattern**: each page `fetch("/api/...", { credentials: "include" })` in `useEffect`; global account state is in `UserContext`/`PreferencesContext`; `LanguageContext` supplies explicit UI translation. Pagination/filtering is client-side. `getDashboardPageSize` (`lib/dashboardPagination.js`) sets every paginated role to 10 records. Staff Notifications instead displays matching events in its independently scrolling sidebar reader.
- `GenericTable` preserves the selected page when fresh data arrives, including the Clients page's
  three-second visible refresh. Search text/field, page size and explicit custom-filter reset keys
  return to page 1; removed records clamp an invalid page to the final available page.
- **Page loading**: `loading/DashboardPageLoading.js` wraps the keyed destination in the content
  stage; `useDashboardPageLoading` registers pending page data. The logo stays visible for at
  least 1200ms and as long as registered data is pending. The content is inert while covered.
  Background requests and audit logging do not register as blocking data sources.
- **`ActionLogger`** is mounted once and logs every click (see §7). Put `data-log-title="…"` on buttons you add so the audit log is readable (keep the existing ones when restyling).

## 7. Cross-cutting libraries (`src/lib`)

- `mongodb.js` cached connection · `auth.js` `verifyToken` · `credentialCrypto.js` AES-256-GCM `encryptSecret/decryptSecret` (key = sha256(`CREDENTIALS_SECRET`||`JWT_SECRET`)).
- `parseSchedule.js` validates `{country, city, timeZone (IANA via Intl), scheduledAt (future)}`.
- `dispatchScheduledOnboardings.js` — the dispatcher (see §8). `sendCredentialsEmail.js` + `emails/clientRegistrationEmail.js` — HTML/text credentials email with inline logo (`public/images/cosmosis_logo_dark_dashboard.png`).
- Logging: client `logUIAction` (`lib/logUIAction.js` → `/api/log`, immediate) and the batching `lib/logger.js` (→ `/api/log/batch`, flush at 10 entries / 5 s / unload). Server `enrichLog.js` resolves name/company for a log row (falls back to `metadata.username` for failed logins). `ActionLogger` uses the batching logger.

## 8. Core workflows

### Client onboarding reports
Both staff Records pages use **Reports** for the complete chronological onboarding history;
Records also offers **Portfolio** for inline Information/Documents/Reports; the main Reports
page above Records retains only manual Generate/View/Latest report actions. The history reader
matches Document Viewer dimensions, with report titles/dates on the left and full report plus
author/designation/date below on the right. These merge the hidden lifecycle
ledger with existing manual snapshots and current/archived verification remarks, preserving original
authors/roles/dates. CO Review/Approve require separate remarks; current phase completions require
assigned-IM reports before final IM verification. Phase notifications connect the IM submission to
CO review. See [docs/onboarding-report-history.md](docs/onboarding-report-history.md) for permissions,
retry behaviour, historical data and the ledger capacity limit.

RM sidebar → Reports lists accessible In progress, On hold, Cancelled, IM verification and Compliance verification clients; completed clients appear in Records. Generate report fetches current recorded
progress/phases and server time; required remarks plus Save create a dated snapshot for that client.
Save time, actor and completion are derived on the server. Both roles have View reports (newest-first
history with a searchable scrolling sidebar and persistent larger report pane) and Latest report
(direct details). The newest report is selected first; Arrow Up/Down, Home/End and clicking a title
switch the viewed snapshot. All saved reports remain in the sidebar without history pagination.
Back to reports after generating returns to this reader. CO sidebar → Reports lists tenant clients in those same statuses.
The report footer opens the system email application with a client report subject: RM Contact Compliance
Officer addresses all active company officers; CO Contact Investment Manager addresses the selected
report's original author in history/details/latest, or the assigned manager when history is empty,
using current account emails.
Missing emails disable contact. Users compose and send the message themselves.
Snapshots retain original remarks/names/date/completion when the source client changes. Current client
authorization is checked again for every history request. Completion is based on recorded phase data,
not currentStep/backfilled progress; unsupported types show unavailable. No uploads/PDF/edit/delete.

### Client lifecycle (`ClientProfile.status`)
`approval_pending` (created by Investment Manager/Compliance Officer) → **Compliance Officer** `review` → `under_review` → **Compliance Officer** `approve` → `register` ("Awaiting registry", Investment Manager) →
Investment Manager registers: **now** → `ongoing` + `isActive=true` + credentials email; **scheduled** → `scheduled` + `isActive=false` + encrypted password stored →
dispatcher activates → `ongoing`. Before final submission, the Investment Manager can set `ongoing` / `on_hold` / `cancelled`. Client final submission sets `im_verification`; assigned-manager verification saves IM remarks and sets `compliance_verification`; only company Compliance Officer verification saves compliance remarks and the final report and sets `completed`. A valid client amendment atomically updates answers/PDF, archives the prior IM review and any previous final report and returns to IM verification. Generic lifecycle/type updates cannot reopen submitted records. Investment Managers cannot touch `approval_pending/under_review/register/scheduled`.
"Verify" in Approvals just opens `https://www.nemesisam.com/` in a new tab.

### Scheduled onboarding (credentials emailed at a chosen local time)
1. Investment Manager picks country + city (European list in `scheduling/europeLocations.js`, each city → IANA zone), date, time. `timeUtils.zonedTimeToUtc` converts to a UTC instant (rejects non-existent DST times). The UI shows AM/PM + the Investment Manager's own time before confirming.
2. `POST /api/clients/registry {action:"schedule"}` stores `scheduledRegistrationAt` (UTC), place, zone and the AES-encrypted password; client stays `isActive=false`.
3. **Nothing in the Next.js process wakes up by itself.** Delivery is triggered by (a) an **external cron** calling `GET /api/cron/dispatch-scheduled` with the bearer secret every minute, and (b) as a backup, every `GET /api/clients` (any Compliance Officer/Investment Manager/superadmin loading the list).
4. `dispatchScheduledOnboardings` atomically claims due profiles (`findOneAndUpdate` scheduled→ongoing), decrypts the password, emails the client, sets `isActive=true`, wipes the stored secret/schedule. On failure it flips the profile back to `scheduled` for retry.
5. Deployment plan: **Vercel Hobby** (cron limited to daily) ⇒ use **cron-job.org** (free, every minute, header `Authorization: Bearer <CRON_SECRET>`). The app has **not been deployed yet**; set the env vars in §2 first. Local test: loop `curl` against `localhost:3000/api/cron/dispatch-scheduled`.

### Team management
Compliance Officer sidebar → **Teams** → **Add Team**. Enter the name, select one team leader,
and use repeatable **Team Member** dropdowns/**Add Team Member** for members. The leader is
included separately and cannot also be a member. Edit supports renaming, leader reassignment
and membership changes; View lists names/emails. Deletion removes only the team record after
the existing password check. **Email Team Leader** opens one addressed email; **Send message
to team** opens one group email with unique leader/member addresses. Missing/deactivated
accounts or missing/invalid email addresses disable incomplete email actions and are shown
for repair. No automatic messages are sent. Teams are grouping records, not new user roles.

Investment Manager Team → Details displays team contacts for current members. Current leaders alone
can choose Evaluate team members, then Evaluate beside a member. The starter form saves rating 1–5
and required remarks as a permanent Team Leader Assessment on that member's record. The member table's
Team Leader Assessment action opens the leader's own dated histories and officer notes. Compliance
Officer Investment Managers → Details → Team Leader Assessment opens all company evaluations for the
selected manager; Details reads an evaluation and Save remarks appends Compliance Officer Remarks.
Original author/name/date/remarks remain unchanged. Officers' notes are visible to the assessment's
original leader; other managers cannot read peer-authored evaluations. New assessments require current
leadership/membership; historical records remain stored when teams or memberships change.

### Client onboarding form (individual only)
Client sidebar → **Onboarding** (`OnboardingPage`): a timeline of Phase 0–6. Clicking phases 1–6 toggles an inline accordion; clicking the open phase closes it, and selecting another shows that phase's own sections.
- **Phase 0** (Prerequisites, `PrerequisitesModal` + `onboarding/legal/*`): read-only legal documents. The overlay portals to `document.body` above the full dashboard, centered with the same 6px backdrop blur as the phase forms. Internal reader styling and two-document scroll gates retain their rules. **Do not restyle without being asked.**
- **Phases 1–6**: `onboarding/PhaseDetails.js` displays the selected phase's subheadings from `PHASE_SECTIONS`, following `public/images/client_dashbaord_new_timeline_view.png`: descriptions, subsection labels, a status-colored solid track, dashed vertical guides and staggered tags confined to their matching equal-width subsection columns (purple/lavender when incomplete, teal/mint when complete). Dense columns put icons above wrapping text. The saved current phase opens initially. Panels retain the 800 ms reversible height/fade transition; reduced-motion users get immediate transitions. Phase buttons have `aria-expanded`, `aria-controls`, focus styles and `data-log-title`; collapsed panels are inert and their action controls are excluded from keyboard focus. At 1100px and below, subsection tags stack as labelled full-width rows without desktop column guides; only the phase track scrolls horizontally.
- **Panel actions** (top-right, before the pale phase number): **Contact Investment Manager** opens a `mailto:` compose link addressed to the assigned Investment Manager, with a phase-specific subject (disabled if no email); **Start Phase N** opens the phase form at its current saved subsection. Unlocked subsection buttons open their matching form section. Closing restores the initiating control; completing a phase returns to the timeline, expands the next phase and focuses its trigger. Opening/viewing a form does not change submission status.
- **Submission colours**: the shared saved-answer contract validates recorded subsection/phase completions before awarding progress. Legacy `currentStep`, completed flags and seeded percentages cannot fabricate submissions. Completed/current timeline nodes are teal, pending nodes purple; incomplete subsections are lavender and completed subsections mint with ticks. Phase 0 remains a read-only prerequisite reader without a persisted legal acceptance record.
- **Phase forms** (`PhaseModal` + `phases/Phase1..6*.js`) use controlled `FormAnswerContext` primitives in `onboarding/fields.js`. Only the current subsection is shown; applicable conditional fields participate in validation. Draft edits autosave after 650ms; Close flushes pending changes, failed saves preserve edits with Retry, and revision conflicts merge untouched server fields with the current dirty patch. Auto Fill generates fresh examples for the visible subsection; Use Magnifier reuses the Help reader. Completion validates the whole phase and returns to the timeline; later phases/sections remain locked until predecessors complete.
- `OnboardingPage` loads saved forms through `/api/client-onboarding`; client status/contact is refreshed through `ClientOnboardingAccessProvider`. Saved subsection progress refreshes visible manager/officer status, clients, submissions and home dashboards. Non-individual types retain the coming-soon message. Final Phase 6 requires actual Identity and Proof of Address documents and stores a protected full snapshot after provider ownership checks.

### Submissions (saved form records)
`SubmissionsPage` (Investment Manager + Compliance Officer): pass key gate (`PassKeyGate` with `section="information"` → `/api/me/passkeys/verify`, 4-digit keypad, Pass Key 1, default `0000` must be changed first, asked on every open; **client-side gate only**) → paginated accordion of engaged clients (ongoing/on_hold/cancelled/im_verification/compliance_verification (legacy awaiting_verification remains readable)) → per-phase rows (`PhaseRow`) → `SubmissionViewModal`. Completed clients' saved information is available in Records → View information/Portfolio instead.
`ClientSubmissionsPage` shows only the completed client's own saved phases (no staff accordion or pass key gate), with All Fields / Phase number / Phase name / Status search. The shared client gate mounts this page and its viewers only at lifecycle `completed`; On hold/Cancelled show the same centered status panel as Onboarding, verification stages show review notices and other incomplete states show the completion-required notice. All blocked backgrounds contain only safe progress summaries. `useSavedOnboarding` refreshes protected summaries/details; `buildSavedSubmissions` includes saved drafts, exact applicable values and recorded dates, with individual subsection completion states. Blank or legacy seeded profiles have no invented rows. A completed client's **Edit** opens the matching saved form via `?menu=onboarding&phase=&section=`. Saving returns to IM verification and closes both submitted pages until completion again. Normal draft forms remain in Onboarding. The unfinished Notify action was removed; automatic notifications remain deferred. Contact Investment Manager opens the system email app.

All six phase data views share a 1200px maximum width, capped to the content stage, and have
Search data before Use Magnifier and the close cross. Search matches saved labels/values and
section/group headings, highlights matching rows in yellow and scrolls only the modal body.
Enter/Shift+Enter cycle results; Escape clears a focused search before closing the modal.
The header stacks when the actual card width is at most 760px, including tablet sidebar layouts.
The saved-data lens preserves grouping,
wrapping and theme; Escape dismisses it before closing the modal. Mobile controls sit above
the title with Edit on a separate row. Saved answers and the onboarding form modal sizes are unchanged.

The separate Clients table/Info progress display is limited to individual clients after the
approval/registration workflow. Approval pending, Under review, Awaiting registry and Scheduled show
`—` without a phase tooltip or progress bar; the Progress search accessor follows the same rule.

### Submitted Documents (persisted uploads)
New Phase 6 uploads use the primary Google Drive provider; legacy GridFS uploads remain readable.
Drive layout is named company → manager → client name/ID → files directly. Shared active company
managers get physical copies in their own client folders; canonical file IDs/private URLs remain
stable through organization and reassignment. Upload/assignment/delete operations synchronize the
layout, with bounded reconciliation handling pending copies, renames and obsolete managed copies.
`ClientDocumentUploads` sends small multipart requests or resumable chunks through protected APIs.
Unmount/account changes invalidate its upload operation without calling native abort. The transport
checks the operation before/after hashing and every request, stopping subsequent chunks/files and
discarding stale results. An in-flight request may finish; reopening refreshes persisted documents.
`documents.uploads` retains provider/file/folder IDs, owner/category/uploader, size/hash/status/version
and approval/compliance metadata; `documents.history` preserves replaced/deleted record snapshots.
API replacement and deletion do not add controls or alter existing review screens. See
`docs/google-drive-storage.md` for endpoint payloads, setup, cleanup scheduling and verification.

`SubmittedDocumentsPage` serves Compliance Officer and Investment Manager roles with a fresh page-scoped pass key gate (`PassKeyGate`, `section="documents"`, Pass Key 2) →
primary/explicitly-granted company client table for officers, assigned/shared-client table for Investment Managers (Client Name, Documents Uploaded, Total Storage Used) → Review → Document Viewer. Staff tables exclude completed clients, whose documents remain in Records → View docs/Portfolio.
The reader matches Reports: titles and file details in a searchable left sidebar, selected
PDF/image/text preview on the right, independently scrolling content and a stacked mobile layout.
The first available permitted document opens initially; sidebar buttons switch files immediately.
Counts and byte totals come from persisted upload records;
unknown legacy sizes are labelled rather than assumed zero. File metadata includes original
name, MIME type, bytes and uploaded time. Safe images, private PDFs and plain text can preview;
Open Document in New Tab handles other supported links/types when permitted. Back/Close returns
directly to the table. Verification/final reports pass the corresponding document set to the
same reader, preserving archived file bindings. These review views have no upload/edit/delete actions.
Both roles can change Pass Key 1 and Pass Key 2 in Settings → Change Pass Key. RM default keys show the keypad with a setup notice; Compliance Officer default keys retain their standalone setup warning.
Client sidebar → Submissions → Submitted Documents is mounted only at lifecycle `completed`
through the same live status gate as Submitted Information. It keeps the heading/description/search/filter but
shows document choices and count/storage summary directly on the page, without a client table or
Review modal/pass key. Name, Type, Size and Upload Date filters operate on those choices. Clicking
an available document opens the shared viewer; Back/Close returns to the page with search,
selection and focus retained. It loads only `/api/client-documents/mine` for the signed-in client,
with clear empty/unavailable/error/retry states; it never requests the staff list. Rendered
choices, errors and dialogs are tied to the current role/company/account identity, and inactive
loads cannot replace a later account’s results. Client uploads remain available in Phase 6,
alongside the saved form fields above. The shared form/upload API read/list/HEAD/range/download access permits ongoing,
IM verification, Compliance verification and completed onboarding; upload changes require an ongoing, unsubmitted form. Submitted answers use the protected amendment flow.
Staff authorized reads retain their scoped access.

Phase 6 places both checklist checkboxes and Notes in one left panel, with the complete upload
panel on the right. Desktop panels each occupy half the available width and stretch equally in
height; Notes fills the space below the checkbox choices. At ≤820px they stack in reading order.
The form preserves its previous modal/header/footer dimensions and uses the existing upload API.

## 9. UI system and conventions (follow these for any new UI)

### Design tokens
- Dark mode uses the shared `dashboard-dark*.css` overrides under
  `html[data-dashboard-theme="dark"]`: navy canvas/surfaces, light text, periwinkle secondary
  text, and the existing semantic teal/violet/amber/blue/red accents on dark tinted fills.
  Keep changes color-only; do not copy layout/font differences from the dark reference PNGs.
  Use the `--dm-*` variables for additional dark styles. Theme scope must include body-portaled
  dialogs while remaining absent from public/login pages after dashboard unmount.
- Font: **Poppins** (`var(--font-poppins), Arial, sans-serif`) application-wide, matching the modals. The font variable is defined on `<html>`; headings, controls, navigation and SVG chart text inherit it. Weights 100–900 are loaded by `layout.js`. Do not add separate Arial, serif, Playfair, Geist or monospace UI overrides. Root tokens in `globals.css`: `--sitegreen #21CFB2`, `--sitedark #6D7692` (slate), `--sitewhite`.
- Dashboard main page headings use `--dashboard-heading-size: 32px` and
  `--dashboard-heading-color: #59638f`, declared on `.dashboard-container`. Keep these values
  on desktop and mobile for DashboardHero, TablePageLayout, Profile Overview and Client
  Onboarding (including its Onboarding Progress title). Section/card/modal headings keep
  their existing hierarchy.
- Investment Manager primary headings and introductory descriptions share Scheduled Onboarding's rule in
  `styles/managementtable.css`. Scope other header variants with the shell's `data-role="rm"`:
  heading weight 600, line height 1.2, letter spacing -0.8px; description color `#7c88b8`,
  weight 400, line height 1.6, full opacity, size 15px or 13px at 760px and below. Both inherit
  Poppins. Keep this shared source instead of adding per-page Investment Manager typography overrides.
- Palette used everywhere (hex, keep consistent): ink `#1a1a1a`; slate `#6d7692`; **soft green** fill `#e3f8f2` / text+icon `#17b89b` / hover `#d3f3ea`; slate-soft `#eceff7` (hover `#e1e5f0`); blue `#e6effd`/`#3a6fd8`; violet `#efeafd`/`#6d4fd8`; amber `#fef0dc`/`#c26a0a`; red `#fde8e8`/`#d03a3a`; card border `#e6e9f1`; divider `#eef0f5`.
- Radii: buttons/inputs **10px**, cards 14–18px, pills fully round. Icons: stroke, 1.8px, `currentColor`, inside a soft-tinted rounded **square tile**.

### Buttons (`globals.css`, class `dash-action-btn` + one variant)
`dash-btn-green` (= `dash-btn-green-soft`: light green fill, dark green text), `dash-btn-danger`, `dash-btn-neutral`, `dash-btn-info`, `dash-btn-purple` — shared buttons use **soft tinted fills with coloured text**. The client onboarding panel's Start Phase button has a **scoped solid-teal override** matching the user's 22 Oct reference; do not extend it to shared/table/modal buttons. Sizes come from the `actionBtnStyle` inline object (`padding .4rem .75rem`, weight 600, radius 10px) — do not change table button sizes. Modal buttons use `ModalButton` (`primary` = soft green, `neutral`, `danger`, `info`, `violet`). Pagination: `.generic-table-page-btn` (active = soft green).
### Capsules/pills
Status colours come from `clientStatuses.js`, re-exported as `STATUS_COLORS` by `clientStatusShared.js`: approval pending orange, under review rose, awaiting registry blue, scheduled cyan, ongoing teal, IM verification lime, compliance verification violet, completed emerald, on hold yellow and cancelled red; border = fill. The legacy awaiting-verification key aliases IM verification. **Phase / progress capsules are slate-soft** (`#eceff7` / `#6d7692`).
Use `StatusPill` from `modalkit/ModalKit.js` (or dashboard `Badge`, which wraps it) for new
capsules. Known status text or the explicit `status` prop determines its shared tone, so
In Progress stays teal and Under Review stays rose across roles and pages. `tone` is
the fallback for non-status labels; teal/mint map to green, purple to violet, orange to
amber and gray to slate. Keep phase labels/percentages slate; do not add role-specific
badge color overrides.
The six requested dark-mode lifecycle pills (In progress, Cancelled, On hold, Completed,
Under review and Approval pending) share ModalKit's dark fills/text through the exact
paint overrides in `dashboard-dark-tables.css`. Keep `client-status-badge` on the shared
inline badge so the same colours work when rendered outside a table. The overrides are
scoped to `html[data-dashboard-theme="dark"]`; light-mode paint remains unchanged.

### 9a. Modal kit (`dashboardshell/pages/modalkit/`)
`ModalKit.js` (read its header comment for the design rules), `modalkit.css`, `Icon.js` (stroke icon set — add icons here). Components: `ModalShell` (props `icon|avatar, title, badges, subtitle, onClose, footer, size sm|md|lg, as/wrapperProps` for forms, `iconTone`, `headerActions`, `overlayClassName`), `ModalSection`, `ModalGrid`, `DetailList/DetailRow`, `Stat`, `StatusPill` + `STATUS_TONES`, `ModalButton`, `ModalField/ModalInput/ModalSelect/ModalTextarea/ModalPasswordInput` (these now forward `required` to the native element), `CopyButton`, `initialsOf`. Escape closes, body scroll is locked, backdrop is blurred.
Design references: `public/images/example_modal_1..5.png` (1 scheduled details, 2/3 client info, 4 edit Investment Manager form, 5 add client form).
Converted to the kit: `ClientInfoModal`, `ScheduledDetailsModal`, `DeleteConfirmModal`, Add/Edit/Info modals in `ClientsPage`, `RegistryPage` modals, `ScheduleOnboardingModal` (+`SearchableSelect`), `RMsPage` Add/Edit, `ApprovalsPage`/`UnderReviewPage` footers, `ProfilePage` edit modals, `PassKeyGate` (replaced `PasswordGate`), `SubmissionViewModal`, and superadmin Add/Edit Company, Add/Edit User and Edit Compliance Officer (`superadmin/SuperadminForms.js`, `CompaniesPage`, `UserPage`, `SupervisorPage`).
Team Details/member evaluation uses `TeamEvaluationModal`; CO manager details uses
`InvestmentManagerDetailsModal` with shared `TeamAssessmentHistory`, all body-portaled ModalKit dialogs.
Pending Approvals and Under Review opt into `ClientInfoModal wideDetails`: 1280px maximum,
body-portaled overlay, intrinsic minimum label columns in the two information cards, and
stacking at 1100px. Remarks styling and other ClientInfoModal callers retain their defaults.
Company View uses the read-only, body-portaled `CompanyDetailsModal` with a fixed overlay tracking
the content stage. It shares Edit's `mk-company-overlay` width/height limits, with a 760px card
clamped to the viewport. Its field grid uses aligned labels/values and responsive sections;
scoped header wrapping supports long names. Company Add/Edit uses
`overlayClassName="mk-company-overlay"` and `mk-company-fields` to fit the
content stage beneath the top bar. Scheduled details uses `mk-scheduled-details-overlay`,
sharing the 1200px width/positioning while capping height at 640px (company remains 760px).
Both keep their header/footer visible and scroll the body; other modal sizes retain their rules.
Clients-page Info and RM Awaiting Registry Info use `mk-client-info-overlay` with a fixed 640px height (viewport capped),
1200px maximum width, compact rows and a scrollable body, so remarks never determine card size.
Registry opts in via `ClientInfoModal clientPageLayout`; approval/review `wideDetails` retains its layout.
**Not yet converted** (still old inline-style modals): the generic row-details modal (`pagecomponents/tablemodal.js`) and `LogsPage` filters.

### 9b. Client onboarding phase modals (1–6) — hard constraint
Their **width/height must not change** (`.onb-modal { width:80vw; max-width:80vw; max-height:90vh }`, header 82.8px, footer 71.6px). `PhaseModal` portals its overlay to `document.body` above the dashboard stage's stacking isolation; `initialSection` optionally scrolls/focuses the matching `.onb-section-title`. Restyling is scoped with the class **`.onb-v2`** added to the backdrop in `PhaseModal.js` (blurred backdrop, 18px radius, icon tile, round close). Form look lives in `onboarding.css` ("Form primitives" section): section titles with icon tile, label icon tiles, 10px inputs with green focus ring, custom radios/checkboxes (soft green + dark green tick), bordered cards (`.onb-holder-col`, `.onb-sig-block`), tables with rounded ring (`.onb-table-wrap`; outer cell borders made transparent to keep size identical). `SectionTitle` takes an `icon` prop (icons from `modalkit/Icon.js`). Phase 0 retains the base `.onb-modal*` reader classes and soft-green buttons, but now also portals to `document.body`; its `onb-prerequisites-backdrop` shares only the form overlay's dimming/blur.

## 9c. Login page (`src/app/login`) — redesigned to match `public/images/new_log_screen.png`
- `page.js` (server) renders `LoginHero` (logo, headline, description, 3 feature icons), `MidSectionRightPart` (glass card), `LoginBottomSection` (Terms/Privacy). Copy comes from `app/data/loginpagedata/loginpagedata.json`.
- Layout is drawn on the **1672×941 design canvas**: `.login-container { --u: min(100vw/1672, 100vh/941) }` and every position/size is `calc(N * var(--u))`; the stage is centred **without `transform`** (a transformed ancestor breaks `position:fixed` toasts). Below 900px it switches to a stacked layout with `--u: .95px`.
- Background: `public/images/login-bg.webp` (optimised from the supplied `login back ground.png`, which can be deleted). Card uses `backdrop-filter` glass.
- Form: `MidSectionLoginFormSection` keeps the original procedure (3 s min loader, success → `/dashboard`, `logUIAction("login_success"|"login_failed")`, toasts). New: labelled fields with leading icons, show/hide-password toggle (`LoginIcon`), gradient Log In button with arrow.
- **Intentionally removed**: "Remember me" and "Forgot password?" / reset form (Investment Managers change passwords for users). Do **not** re-add unless asked.
- Toasts: one component `notifs/logintoast.js` (`success` green, `warning` yellow for failed login, `info` blue for "unable to login"): tinted fill, dark outline, dark text, square icon tile; rendered in a fixed top-right `.login-toasts` stack outside the glass card.

---

## 10. Change log — what was done in the last four days

### 31 Dec 2026 — Audit every IM/client page and stop remaining IM loading flashes
- Replace whole-user data dependencies in Clients, Awaiting Registry, Scheduled Onboarding
  and Onboarding Status with stable account/company/role identities. Keep background client
  data updates and live permissions while preserving initial navigation/account loading.
- Audit all other IM and client destinations, form snapshot handling, status/permission
  gates and shared loader boundaries. Client status refreshes already avoid repeated page
  loading, so no client behavior change was necessary. Verification is in the latest handoff.

### 31 Dec 2026 — Stop IM dashboard reloading during background access checks
- Key the dashboard data effect to role/account/company identity. Previously every refreshed
  `/api/me` user object restarted the effect and showed the shared loader for at least
  1.2 seconds, including on the 15-second permission poll and returning to the tab.
- Keep initial loading, three-second client refresh and live permission/session checks.
  Verification details are recorded in the latest handoff.

### 31 Dec 2026 — Shorten IM permission titles
- Removed “Submitted” from Information access, Documents access and Download data across
  IM Access Control headers/filters/dialogs, matching notification labels, Compliance Help
  and nine-language translations. Updated existing test expectations and documentation;
  underlying permission flags and descriptions are unchanged.
- Focused ESLint, localization, 18 offline notification groups, browser-script syntax and
  whitespace checks pass. Browser suites/build and guide captures were not rerun for this
  copy-only change.

### 31 Dec 2026 — Remove Username and Phone from IM Access Control
- Keep Name, Email, activation, permission indicators and Actions; remove the two columns
  from field filters and adjust table widths/alignment. Refresh the table guide capture.
- Scope changes to this table; account data and permission controls remain unchanged.

### 31 Dec 2026 — Center and border both Portfolio pass-key prompts
- Use a shared gate layout for Information and Documents, centering both prompts in the
  same right-hand pane position. Add a matching rounded border and responsive internal
  keypad sizing; tall prompts retain accessible scrolling on short screens.
- Keep the presentation scoped to Portfolio. Verification evidence is in the latest handoff.

### 31 Dec 2026 — Correct notification message details and remove Dashboard information
- Remove the dashboard/company metadata; show the recorded sender, relevant client and
  recipient without duplicating account-only recipients. Use known role/Unavailable fallbacks
  and avoid assigning a verifier from a historical completion timestamp alone.
- Keep the notification sidebar badges, complete messages and confirmed receipts intact.
  Verification and guide refresh evidence are recorded in the latest handoff.

### 31 Dec 2026 — Finish compact notifications and completed-client visibility verification
- Show a top-right read/unread icon and one-line date/name/sender-role metadata on notification
  sidebar entries. Preserve saved actors, receipt retries, full messages and responsive themes;
  infer only known legacy event sources and leave unknown historical creators Unavailable.
- Complete regression verification of saved completed-client filters while keeping Records'
  protected readers and report history available. Refresh staff guidance, translations and
  13 guide images. See latest handoff for verification results and evidence.

### 30 Dec 2026 — Manual View reports sidebar and report pane
- Replace the manual report history table/detail switching with the shared wide reader layout:
  searchable newest-first titles on the left and original report sections in the larger right pane.
- Preserve report snapshots and Generate/Latest dialogs, add keyboard selection and stable opener
  focus, and direct Compliance contact to the selected author. Update Help/Guides/translations,
  documentation and 31 report captures. Verification and evidence are in the latest handoff.

### 30 Dec 2026 — Show saved IM permission values in table columns
- Add four read-only permission columns with green ticks for enabled settings and dashes for
  disabled settings. Keep the Profile activation Active/Inactive badge and Permissions action.
- Reuse permission labels/defaults and search; scope wrapping/widths to this table and refresh
  the guide images. Focused lint, localization, browser and whitespace verification pass.

### 30 Dec 2026 — Portfolio, notification reader, global alerts and bell previews
- Remove Onboarding history from standalone Reports; add Portfolio beside Records' existing
  actions with gated Information/Documents/Reports panes and original report/file bindings.
- Replace the staff notification table/modal with a searchable sidebar reader. Share one
  safe global polling feed between reader, six-title translucent alert queue and bell menu.
- Preserve confirmed receipts, protected reads, live permission handling, report actions,
  keyboard and focus restoration. Update guidance/translations/captures and record final
  browser/offline/build evidence in the latest handoff.

### 30 Dec 2026 — Internal client and Compliance notifications for Investment Managers
- Persist scoped client reader/progress/upload/submission activity with original actors and
  metadata; create independent phase-completion and required-report notices.
- Include original Compliance decisions/remarks, actual permission changes and team/leadership
  updates in the shared inbox. Retain deleted-team history with scoped soft deletion.
- Extend safe notification receipts to account/team events, show all unread counts in the
  opened bell and update guidance/translations/captures. Tests, build and limitations are
  recorded in the latest handoff and docs/internal-notifications.md.

### 30 Dec 2026 — Match Records background to the shared table pages
- Classify Records alongside Clients, Reports and verification in the dashboard shell.
  Reuse the existing light/dark table-page backgrounds for Investment Managers and
  Compliance Officers. No page-specific background CSS is required.

### 30 Dec 2026 — Document sidebar and preview reader matching Reports
- Replace staff radio selection/View Doc staging with one shared reader: document titles,
  type, size and upload time in a searchable left sidebar; selected preview on the right.
- Share the layout with client, Records and verification/report document viewers, preserving
  original archived document sets, permissions, retries, focus restoration and source-page filters.
- Add responsive/keyboard handling, update role guidance/translations and refresh document
  guide images. Browser, guide, lint/localization and isolated build results are in the handoff.

### 30 Dec 2026 — Finish interrupted IM Access Control verification and guide assets
- Complete the pending backend, browser, localization, guide and build verification for all
  five Compliance-managed IM controls; record final results in the latest handoff.
- Add both referenced but missing Compliance User Guide screenshots. Make the browser suite
  tolerate React Strict Mode's duplicate read effects and select the mobile sidebar's own
  close button. Document both access browser suites and the guide capture command.

### 29 Dec 2026 — Compliance controls for IM activation and permissions
- Add Management → IM Access Control with an all-IM table and five working switches, strict
  scoped API updates, stale-edit reload and server audit records. Default existing access on.
- Enforce activation on login/old tokens; enforce information, documents, downloads and client
  creation at data APIs and UI. Refresh live IM permissions and remove revoked open views/forms.
- Prevent legacy staff-account takeover and restricted client-password resets. Update guidance,
  translations and isolated API/browser verification. Final results are in the latest handoff.

### 29 Dec 2026 — Wide report reader, standalone Reports and completed-client Records
- Replace the report history table with a Document Viewer-sized reader: searchable report
  titles/dates on the left, full report and original author details on the right, with
  independent scrolling and keyboard selection. Preserve pending tasks and final report access.
- Move Reports out of Management and directly above Records for both staff roles. Exclude
  completed clients from Clients/Onboarding Status and remove them on live refresh while
  keeping their Records and historical/submission access. Update role guidance and fixtures.
- Verify 35 intercepted browser groups, refresh 14 guide captures and pass full-source ESLint,
  localization, Investment Manager/client guide and whitespace checks. The isolated production
  build passes with 1,076 matching source/public files; see the latest handoff for evidence.

### 29 Dec 2026 — Staff report history, required decision/phase remarks and notifications
- Replace Records' single Report action with Reports history for both roles. Include original
  creation remarks, CO under-review/approval decisions, phase reports, manual snapshots and
  both verification stages with original authors, roles, dates and retained prior cycles.
- Commit lifecycle/phase events atomically, require CO decision remarks and assigned-IM phase
  reports, and expose actionable IM/CO notifications with durable read receipts and live counts.
  Final IM verification waits for current phase report obligations while clients may continue.
- Update scoped APIs, role Help/User Guides, nine-language catalog and intercepted screenshot
  fixtures. Verification and current limits are recorded in the latest handoff above.

### 29 Dec 2026 — Restrict client submitted pages to completed onboarding
- Submitted Information and Submitted Documents reuse Onboarding's On hold/Cancelled
  status panels and remain closed throughout IM/Compliance review and other incomplete
  states. Private child views are never mounted while closed; live status updates remove
  open viewers. Completed clients retain the existing information/document screens.
- Preserve normal Onboarding/Phase 6 and staff access. Update Help/User Guide/translations,
  completed screenshot fixtures and browser regression coverage. Verification is recorded
  in the latest handoff above.

### 29 Dec 2026 — Finish six dark-mode status pill colours
- Match table/accordion status fills and text to the existing dark ModalKit tones for
  In progress, Cancelled, On hold, Completed, Under review and Approval pending. Extend
  these overrides to standalone shared badges through `client-status-badge`.
- Preserve light colours, other statuses, pill sizing and layout. Full-source ESLint
  and an isolated production build pass; browser verification is recorded above.

### 23 Dec 2026 — IM/compliance verification stages, Records and client status panels

- Replace one-stage manager completion with required IM and Compliance Officer decisions/remarks.
  Both role queues show their own stage, and Records lists completed clients with scoped submission
  links and final report access. Amendments reset reviews while preserving historical reports.
- Centralize a unique lifecycle palette across tables/modals; show 10 records for every paginated
  role; put Clients Edit last; remove duplicate verification client names and status dropdown.
- Add centered status/contact panels with a blurred onboarding page and an unaffected sidebar.
  Hold/cancel use safe progress previews; submitted amendment links retain editable modal access.
- Update role guides, translations and scoped offline/browser regressions. Verification details
  and remaining limitations are recorded in the latest handoff above.

### 22 Dec 2026 — Taller document preview and concurrent filled-PDF reads

- Compacted file metadata/help into the viewer title description and expanded only the shared
  document viewer to use the available viewport. The PDF embed opens in whole-page fit.
- Reproduced warm HEAD/range requests competing for the publication journal; healthy committed
  reads now avoid redundant writer leases, while actual publication/recovery remains serialized.
- Added concurrent private-read/repair regressions and isolated desktop/mobile viewer checks;
  updated the existing verification browser assertions for the PDF fit fragment. See the
  latest handoff for measurements and final verification.

### 22 Dec 2026 — Institutional completed onboarding PDF design

- Replaced equal boxed fields with the supplied design's branded cover, contents, line fields,
  grouped financial/holder tables, question responses, signature blocks and document register.
- Added normalized schema/snapshot document modeling and tenant-scoped logo loading; current
  artifacts refresh under renderer 3 while archived report-bound versions retain their bytes.
- Added repeatable PDF structure/fidelity/pagination and private-logo checks, invented branded
  sample/fixture artwork provenance, and updated the PDF workflow documentation. Final checks
  and remaining limits are in the latest handoff above.

### 22 Dec 2026 — Company logos in private Google Drive storage
- Replaced the Super Admin company form's former Logo URL text field with optional image
  selection, local preview, discard and saved-logo replacement. Compliance Officers get the
  same controls in their company editor; company details/settings display the saved image.
- Added private GET/HEAD/PUT logo APIs and metadata-only Company binding. Reuse the named
  company folder and pin the company's Drive connection; enforce image/size/dimension limits,
  active persisted role/tenant checks, ownership/content verification and optimistic replacement.
  Ordinary company writes cannot inject bindings. Registration retries retain the created ID;
  failed replacement preserves the saved logo and reports already-saved company details.
- Updated the nine-language catalog, Compliance Officer help and `docs/company-logos.md`.
  Cleanup of superseded/uncommitted app-owned logos is best effort; automated logo orphan
  reconciliation remains a limitation. Verification: 46 new offline groups, 16 browser groups,
  shared storage/PDF regressions, full-source lint, localization and isolated production build
  pass. No existing live company/logo changes or deployment were performed.

### 21 Dec 2026 — Store generated onboarding PDFs in Google Drive

- Generated bytes now live in the company's pinned Drive connection. A stable current
  **Filled Onboarding Form.pdf** sits in the client's document folder and is replaced at the
  same file ID on saved edits. Private immutable files in Onboarding Form History retain exact
  originals for prior reports. MongoDB stores only version metadata/references and the per-profile
  `FilledOnboardingPdfState` publication journal; new generation never stores PDF binaries there.
- Added full scoped/hash readback before publication/migration, provider checksum validation on
  reads, metadata-only warmed HEAD and ownership-checked restoration after failed profile commits.
  Active leases are not stolen. An uncommitted first publication retires its deleted Drive ID;
  pending upload retries reuse persisted version IDs. See `docs/onboarding-verification.md` for
  explicit stopped-worker recovery and migration commands.
- Added a default read-only generated-PDF migration with `--apply` upload/verify/synchronize/unset
  stages. An apply-only metadata connection is opened before model-backed helpers; the dry-run
  neither reads binaries nor contacts Drive. Failures report a safe stage/code without credentials.
- The real invented-client integration passes: initial Drive publication, private HEAD/ranges,
  two answer edits at the same current Drive ID, original report PDF retention, metadata-only
  Mongo persistence and preservation of supporting uploads. All invented users/forms/files/folders
  were removed after verification. Evidence: `/tmp/cosmosis-pdf-drive/`.
- Actual migration completed: both Test Client Four PDF versions are Drive-backed and verified,
  the one current file is beside its other documents, and zero generated PDF rows retain Mongo
  binaries. Revision 43 and all legal answers/status/uploads/reports remain unchanged. Protected
  GET/HEAD/range reads pass against the migrated bytes; the current file remains 26 pages.
- Validation: 269 offline/backend/provider/migration groups, 29 browser groups, full-source
  lint (one existing Profile hook warning), localization/guide checks and an isolated production
  build pass. No package dependencies or application layout changes were needed for this move.

### 21 Dec 2026 — Uniform filled PDF, full instructions and synchronized submitted edits

- Replaced variable-height PDF field cards with one 169.09 × 112 pt size across the entire form,
  including continuation cards. Added every source agreement/note, field instruction/format,
  legend and product warning through `formExplanations.js`; source parity is checked by
  `scripts/check-form-explanations.cjs`. A4, three columns, full choices and phase separation remain.
- Submitted clients now have explicit Save Changes for onboarding amendments. All six resulting
  phases must stay valid. PDF generation precedes the atomic answer/snapshot/PDF commit; failed
  generation or conflicts preserve the previous version. No-op saves leave verification intact.
  An actual amendment preserves completion, updates the submission date and returns to Awaiting
  verification. Existing final reports and original PDFs remain accessible in Verify history.
- Added renderer-version/context cache refresh for current PDFs and immutable `reportId` reads,
  hidden report history and separate answer-edit/upload permissions. Uploaded supporting evidence
  stays read-only after submission. Updated client guidance and nine-language translations.
- Refreshed only Nemesis Test Client Four's stored PDF (15 → 26 pages, 242 uniform field boxes),
  retained revision 43 and verified saved answers, status, uploaded documents and reports unchanged.
  Actual own form/document reads, HEAD and byte ranges pass; unchanged reads reuse the new binding.
  Evidence is private under `/tmp/cosmosis-pdf-redesign/`.
- Validation: 230 backend/PDF/amendment groups, source-copy parity, 29 fixture browser groups,
  full-source lint (one existing Profile hook warning), localization/client/IM guides and an
  isolated production build. Browser checks cover atomic saves/retries, Cancel/no-autosave,
  earlier reports/PDFs, staff permissions and desktop/mobile/dark layouts.

### 21 Dec 2026 — Finish interrupted onboarding PDF and verification work

- Recovered the final request from the previous session and checked the saved end-to-end
  implementation. Corrected filled-PDF choices to retain their complete form captions, including
  experience year ranges and investment percentage wording; added PDF extraction regressions.
- Final report headings, client information and nested phase/document viewers now use the client
  name saved with that immutable report. Review and completion still use the current client name.
- Updated client Help/User Guide copy for final submission, the generated filled form, Awaiting
  verification/Completed and read-only review; retained the existing screenshots. Corrected
  document-access and ordinary-report status descriptions in this handoff.
- Replayed the offline/integration/PDF checks and completed production/guide verification;
  current results and the browser replay command are recorded in the latest handoff and
  `docs/onboarding-verification.md`.

### 18 Dec 2026 — Filled onboarding PDF and final verification

- Final client submission now generates the complete six-phase three-column filled form, lists it
  in Submitted Documents and atomically enters Awaiting verification. Submitted answers/uploads
  are sealed while information/documents stay readable.
- Added Verification for both staff roles, exact existing phase/document viewers, assigned-IM-only
  final remarks/report completion, CO review/contact, completed-report access and translations/guides.
- Added scoped generated-PDF caching, snapshot-bound GET/HEAD/ranges and immutable embedded final
  reports with concurrency/idempotency checks. Protected generic lifecycle updates from reopening
  submissions, including final-submit races. See latest handoff and docs/onboarding-verification.md.

### 18 Dec 2026 — Stop Phase 6 uploads safely during cleanup

- Replaced the remaining cleanup-triggered upload abort with operation/account guards shared with
  the transport, covering hashing, small uploads, resumable sessions/chunks and recovery/status reads.
  Current requests can finish; later requests and stale success/error/audit updates are blocked.
- Verified 19 transport regressions plus the 68 storage/23 onboarding offline cases, lint,
  localization/guide integrity and an isolated production build; evidence is in the latest handoff.
- All 12 actual-component StrictMode browser cases pass with no native document-request signal
  aborts, unhandled rejections or runtime overlays; interrupted batches issue no further requests.

### 18 Dec 2026 — Staff navigation order and stable Clients pagination

- Reordered both staff menus to Dashboard, Onboarding, Submissions, Management and standalone
  links, retaining the existing menu items and dropdown behavior.
- Refreshed affected staff navigation guide images and corrected their capture group targets
  and report-fixture import loader.
- Fixed the reproduced Clients refresh/page-reset conflict through GenericTable's controlled
  pagination: preserve valid pages during fresh reads; retain deliberate filter resets and clamp
  pages when the result count shrinks. All 13 fixture browser groups, lint, localization/guide
  integrity and the isolated production build pass; evidence is recorded in the latest handoff.

### 18 Dec 2026 — Find and highlight saved submission rows

- Added compact modal search, local label/value/context matching, yellow row highlights,
  internal scroll-to-result, Enter navigation and clear/no-match states across all phase views.
- Added accessible translated search labels/status/instructions and magnifier highlight copying.
- Completed interrupted verification; fixed native Escape ordering and tablet header overflow
  using a card-width container query. Refreshed submission guide images. All 44 browser groups,
  lint, localization/guide checks and the final isolated production build pass. Restored the local
  development server/cache after a build collision; port 3000 responds normally.

### 18 Dec 2026 — Standardize submission data-view width and magnifier

- Removed narrower single-subsection sizing so all six phase views match Personal Details.
- Added text Use Magnifier before the close cross, with responsive header placement and reuse
  of the existing reading lens for saved data, including grouped holder/adviser fields.

### 18 Dec 2026 — Separate account holders and advisers in submission details

- Added titled, spaced groups for saved Account Holder 1/2 and Adviser 1/2 details within their
  existing subsection cards, retaining label/value rows and removing repeated group-name prefixes.
- Shared client/staff viewer only; saved records and other phase subsections are unchanged.

### 18 Dec 2026 — Stack Submitted Information view sections

- Changed the shared submission detail viewer to full-width stacked subsections and aligned
  label/value rows at every viewport size. Removed the desktop/tablet column overrides.
- Verification and affected guide captures are recorded in the latest handoff above.

### 18 Dec 2026 — Complete saved onboarding and interrupted verification

- Finished verification of the six-phase/21-subsection saved-form workflow, real submissions,
  provider-verified final snapshots, visible dashboard progress and lifecycle restrictions.
- Updated report/document regression suites for saved-answer progress and sealed client reads;
  refreshed client Help/User Guide and corrected stale architecture/known-gap descriptions.
- Fixed runtime translation loading and missing phrases, strengthened runtime catalog checks,
  and corrected saved-section resume/Submission Edit navigation.
- Protected explicit navigation saves from late input changes and duplicate navigation, retaining
  uninterrupted typing during background autosaves and recoverable drafts after save failures.
- Localization and browser verification details are in the latest handoff above.

### 15 Dec 2026 — Match Company View to Edit and align information

- View matches Edit's frame and content-stage position, including responsive sizing, live window
  resize and collapsed sidebar. Company details, contact/address, storage and Notes now use
  consistent columns, top-aligned labels/values and paired storage rows.
- Ten fixture browser cases pass, including exact frame comparisons at four viewports and
  long/translated content. Targeted lint and whitespace checks pass.

### 15 Dec 2026 — Complete Super Admin company View and table columns

- Added read-only Company details through a View action; removed Tenant Key/Phone table columns
  and filter options, retaining their values in details/create/edit. Updated the search hint and labels.
- Recovered interrupted verification, repaired close-focus restoration after table remounts and
  added safe long-name wrapping. Eight mocked browser cases, targeted lint and localization pass.

### 15 Dec 2026 — Align client document names and metadata horizontally

- Client document choices show name, upload date/time and the available type/size/status details
  in one evenly spaced desktop row. Responsive rules reduce metadata on narrow screens and
  preserve filename access through a tooltip. Selection, filters and the existing viewer remain.

### 15 Dec 2026 — Balance Phase 6 and show client document selection on the page

- Moved Phase 6 checklist/Notes into the left half and the complete upload section into the right
  half, with equal panel heights, responsive stacking and safe title wrapping. Scoped modal sizing
  preserves the existing Phase 6 dimensions without changing the other phase modals.
- Client Submitted Documents replaces its one-row table/Review window with on-page choices and
  document-specific toolbar filters. Clicking opens the existing viewer; close/back retains the
  query/selection and restores focus. Staff table/review/viewer behavior remains.
- Updated client Help/User Guide content, translations and capture workflow for the final behavior.
- Verified 19 browser cases with mocked APIs, unchanged modal/header/footer dimensions and equal
  desktop panels. Refreshed 15 guide images. Source lint, documentation/localization checks and an
  isolated production build pass; only the existing Profile hook warning/non-fatal logs diagnostic remain.

### 15 Dec 2026 — Complete multi-company officer document access

- Recovered the interrupted prior request, verified the company-specific storage implementation and
  completed the Compliance Officers editor's assignment state/submission behavior.
- User PATCH rejects stale observed role/company/grants, preventing concurrent ordinary edits from
  restoring revoked document grants. Added race and legacy-account regressions.
- Documented persisted, document-only officer grants and corrected the implementation report's
  outdated single-company limitation. All assignment labels already have nine-language translations.

### 14 Dec 2026 — Clarify document link labels

- Changed document viewer and onboarding upload-list actions to **Open Document in New Tab**,
  including the disabled viewer button. Added the equivalent label in nine supported languages.
- Targeted ESLint and localization integrity checks cover this wording change.

### 14 Dec 2026 — Named Drive folders and shared-manager document copies

- Added manager/client name-based placement, durable copy/move/retry synchronization, schema
  fields and `StorageReplica`; updated upload completion, assignment PATCH, deletion and reconciliation.
- Added a safe read-only/apply reorganization script and expanded offline/live dummy test coverage.
  Sixty-three offline checks, lint (one existing warning) and isolated production build pass.
- All 14 live dummy groups pass; all 16 tracked test files and synthetic records/folders removed.
  Applied the real layout to two shared profiles/four documents: two moves, two new copies,
  zero deletions/failures/deferred operations. Independent metadata verification confirms four
  shared copies, all four original IDs unchanged, correct named folder chains and no pending profiles.
  Real document contents were not downloaded; the user's server was retained.

### 14 Dec 2026 — Fix shared Submitted Documents preview cleanup AbortError

- Replaced text-preview GET/PDF-preview HEAD cleanup aborts with per-effect active guards in
  `SubmittedDocumentsPage.js`, covering the client/RM/CO views. Retained text stream cancellation,
  reader lock release, preview truncation, authenticated file checks, retry and existing layout.
- Audited all `src` document-read paths: no additional read-fetch AbortControllers remain. Remaining
  controllers cancelled actual upload/notification mutations at this stage. Upload cleanup was
  subsequently changed to cooperative operation guards on 18 Dec; see the latest handoff.
- Targeted ESLint and 11 fixture-only browser cases pass for client/RM/CO, delayed text/PDF close
  and switch, both retry paths, late HTTP errors, text truncation and pending reader cancellation.
  Zero read-signal aborts/runtime errors/unhandled rejections/overlays. Baseline native Chromium
  observed the removed GET aborts without reproducing the original host-specific overlay. Isolated
  preview stopped/removed, no live data accessed; results in `/tmp/cosmosis-abort-browser/submitted-results.json`.

### 14 Dec 2026 — Fix Phase 6 document-list cleanup AbortError

- Removed the read loader's AbortController/signal from `ClientDocumentUploads.js`; let requests
  finish and ignore results after unmount, effect replacement or account changes. This addresses
  the reported `signal is aborted without reason` overlay at cleanup's `controller.abort()`.
- Strengthened account guards around load success/error/finally and invalidated upload operation
  state before cancelling its request. Native upload abortion was subsequently replaced by the
  cooperative request-boundary guards on 18 Dec; the original read-loader fix remains.
- Targeted ESLint, the seven existing mocked upload-transport checks and six isolated Chromium
  lifecycle cases pass. Close/reopen no longer aborts read GETs; multipart/chunk cancellation remains
  active, with no second chunk sent after close. New-account data survives late old-account success
  and 503 responses; role changes hide the UI. No runtime overlay/unhandled rejection/page error.
  Original overlay did not reproduce in native baseline Chromium; its abort trigger was observed
  before the fix and is absent afterward. Preview stopped/removed; no live requests or data writes.

### 14 Dec 2026 — Complete interrupted Google Drive verification and deployment handoff

- Recovered the original specification and reviewed storage service, providers, upload/read/delete
  routes, schemas, permissions and browser transport. No production document-code defect found.
- Fixed canonical dependency mocking in `check-document-storage.cjs` and added cleanup/cron cases;
  49 offline checks and seven browser transport checks pass. Fixed maintenance-script lint errors.
- All 12 live invented-data groups pass; all test-owned files/folders/cache/profile removed without
  cleanup failures. Authentication/root/quota work, with approximately 5 GiB available.
- Source plus integration-script lint: zero errors, one existing Profile hook warning. Isolated
  production build passes. Added daily Vercel cleanup configuration and `docs/google-drive-storage.md`;
  production secrets, cron activation and deployed-host smoke checks still require hosting setup.

### 11 Dec 2026 — Phase 1 field-unit spacing and narrower Phase 6 upload section
- Scoped extra top/bottom margins to Account Holder 1/2 and Adviser 1/2 `.onb-field` units in
  Phase 1. The label and control remain grouped with their existing inner gap. Investment Services'
  base-currency/options, additional-subaccounts textarea, income question/options and withdrawal
  textarea share a new stack with 32px gaps; the old currency-options trailing margin is removed
  to keep the spacing consistent. Other phases' shared field/card styles are unchanged.
- Phase 6 uploads and Notes share a 50%-width desktop wrapper and full width at ≤820px. Notes'
  textarea fills the wrapper, giving both sections identical outer widths and left alignment.
  Upload handlers, validation, labels, input names and modal chrome remain unchanged.
- Verification: targeted ESLint and whitespace checks pass. Twelve fixture cases compare Phases
  1, 2 and 6 before/after at 1920×1080, 1440×900, 1104×792 and 390×844: modal/header/footer dimensions
  and label/control gaps stay equal; holder/adviser unit gaps increase16px; service-unit gaps are
  32px; upload/Notes widths match; Phase 2 is unchanged. No new page/body overflow or runtime errors.
  Phase 6 body overflow at390px existed in the baseline and is retained; the outer page has none.
  Results: `/tmp/cosmosis-form-spacing-{before,after}.json`. Refreshed only `phase-1-form`,
  `phase-navigation`, `phase-6-form`, `documents-upload`, `documents-selected`, `documents-uploaded`
  guide captures. Mocked file selection/upload succeeds, the saved list grows1→2 and storage becomes
  3KB. Client guide integrity passes. Isolated preview removed; original development server retained.

### 11 Dec 2026 — Client Settings sidebar gear
- Set the client Settings item’s icon to the existing shared `settings` gear in `config.js`.
  Navigation continues to use the `profile` menu key. Targeted lint and configuration/render-path
  verification pass; no new assets or translations are required.

### 11 Dec 2026 — Client Submissions dropdown and own-document review
- Client Submissions now expands into Submitted Information and Submitted Documents. The existing
  phase list/detail view is titled Submitted Information; the legacy `submissions` menu key and
  dashboard shortcut remain compatible. The new `documents` destination also works by header
  search and deep link, which opens the matching sidebar group.
- Shared `SubmittedDocumentsPage.js` adds a client branch using only the own-documents API and one
  signed-in client storage row, with no staff key prompt. Staff list/gate behavior is retained.
  Both branches share review selection, PDF/image/text previews, Back to Documents and file links.
  Client count/storage metadata handles unknown sizes; empty uploads disable Review. Identity guards
  prevent stale rows/errors/modals across account changes. No API authorization rules were broadened.
- Client Help/guide text and nine-language translations follow the grouped navigation and separate
  real saved files from the existing generated phase samples. Client guide capture tooling supports
  `ONLY=sidebars,submissions,documents,guide,help` and mocked private PDF/image/text responses.
- Verification: full lint passes with the existing ProfilePage dependency warning. Fixture client
  browser checks pass for dropdown children, phase modal, own row/storage, search/deep link, text/PDF/
  image viewers, missing links, selection gating/retention, focus return, empty/error/retry, dark mode
  and desktop/phone layouts with no overflow. Client requests never use the staff list or pass-key
  endpoints. RM and CO regression checks retain their gates, staff lists and review controls, with
  no runtime errors. Results: `/tmp/cosmosis-client-submissions-results.json`; staff script:
  `/tmp/cosmosis-staff-documents-regression.cjs`. Production build passes; client documentation
  integrity passes 7 sections, 36 topics, 125 steps, 71 screenshots and 250 phrases × nine languages.
  Localization passes 2,267 phrases; the Investment Manager guide check passes. Regenerated affected
  client sidebar/submission/guide/Help captures plus 13 new grouped-navigation/document captures and
  visually inspected the own-row table and private PDF preview. All nine languages pass grouped
  navigation, both page titles, own-documents description and viewer checks without runtime errors:
  `/tmp/cosmosis-client-submissions-language-results.json`. Isolated preview/build removed after
  verification; original development server retained.

### 11 Dec 2026 — Remove Company Information from client Settings
- `SettingsSections.js` omits the Company Information accordion for clients. The company name in
  the account summary and Personal Information is retained; RM, CO and superadmin settings retain
  the existing Company Information section and Edit action.
- Removed the obsolete client Help function and guide step, updated the settings instruction and
  all nine translations, and removed the company capture from the client screenshot generator.
  Deleted the obsolete client company screenshot; refreshed eight Settings and three Help captures.
  Current client documentation contains 30 functions, 32 topics, 101 steps and 58 screenshots.
- Verification: targeted lint and documentation/localization checks pass. Fixture browser checks
  confirm the client's four remaining settings accordions, personal edit, theme/language controls,
  preserved summary and desktop/phone layouts without overflow. All three other roles retain an
  expandable Company Information section. Updated client Help and the two-step Settings guide pass
  with no runtime errors. Results: `/tmp/cosmosis-client-settings-results.json`; staff browser script:
  `/tmp/cosmosis-staff-company-settings.cjs`. Isolated preview removed; original dev server retained.

### 11 Dec 2026 — Add client Help and User Guide
- Added client sidebar destinations, page-map entries and client-specific Help search/empty hints.
  Shared Help and User Guide layouts, reading controls and staff content remain available.
- Added six Help sections / 31 functions and 32 guide topics / 102 steps across seven sections,
  with 59 screenshot assets, isolated client fixture/capture tooling and documentation integrity checks.
- Documented current client functionality and limitations, including saved uploads, unsaved form
  entries, sample phase summaries, placeholder Edit/Notify actions and client settings availability.
- Added complete nine-language translations through dedicated client Help/guide catalogs.
- Verification: final isolated production build and full lint passed (existing ProfilePage dependency
  warning only). Client documentation integrity passes 221 phrases × nine languages and all 59
  screenshot resources; localization passes 2,246 catalog phrases and the RM guide check passes.
  Fixture-only browser checks exercised all 32 topics / 102 steps, keyboard search, Next/Back/dots/
  Start over, Help filtering/reset/navigation/fixed controls/magnifier/Escape/Back to top, dark mode
  and 768×900 / 390×844 / 390×560 layouts without outer overflow. All nine translated interfaces
  passed Help content/search and guide title/instruction/Next/image checks. RM and CO Help/guide
  regression checks passed with correct role content. No runtime errors or unexpected API calls.
  Representative screenshots were inspected. Browser results: `/tmp/cosmosis-client-browser-results.json`,
  `/tmp/cosmosis-client-language-results.json`; staff regression script: `/tmp/cosmosis-staff-guide-regression.cjs`.
  The isolated preview/build were removed after verification; the original dev server was retained.

### 10 Dec 2026 — Refine Help proportions, topic sizing and magnifier dismissal
- Changed desktop/tablet Help to 30% search/topic controls and 70% information. Increased topic
  labels from 12px to 14px, icons from 18px to 22px and counts from 11px to 13px; phone control
  minimum heights were adjusted for the larger options without changing independent scrolling.
- Added enabled-only capture pointerdown dismissal for primary mouse/pen clicks. The activation
  click stays active; clicking the magnifier button still toggles off, right/middle clicks do not
  dismiss, and touch sampling is preserved. Normal clicked targets still perform their action.
- Updated Help, both guides and nine-language instructions, adding the missing officer dismissal
  step with the existing screenshot. Targeted lint, localization and RM guide integrity pass;
  each role's six layout/query and nine magnifier behavior checks pass with zero runtime errors.
  Refreshed all 16 Help guide captures and visually checked representative desktop/short-phone images.
  Isolated preview stopped/removed; no backend or live data changes.

### 10 Dec 2026 — Keep Help controls fixed beside scrolling information
- Reworked shared Help into 40% search/topic controls and 60% independently scrolling information,
  with a responsive stacked layout on phones. The outer Help page stays within the dashboard stage.
- Topic navigation and Back to top scroll only the information panel smoothly, or immediately with
  reduced motion; query changes reset results to the start. Topic headings receive keyboard focus
  without moving search/navigation. Topic lists scroll independently so all destinations stay reachable.
- Preserved the text magnifier by syncing cloned nested scroll offsets. Updated both roles' Help,
  guides, nine-language instructions and screenshot scripts to match the new scroller.
- An article spacer reserves room for reading controls without forcing a short pane beyond its
  container. Short phones compact the reading buttons and keep a complete horizontal topic row;
  long result counts ellipsize visually while their full live text remains available to screen readers.
- Full lint passes with the existing Profile hook warning; localization and RM guide integrity pass.
  Both roles' 14 viewport/interaction cases and six final containment checks pass without runtime
  errors, including short phones and long/no-result queries. Refreshed all 16 Help screenshots and
  visually checked representative captures. Preview removed; no backend or live data changes.

### 10 Dec 2026 — Hide Clients progress before onboarding starts
- Gated `ClientsPage.js`'s local phase config with the existing approval/registration status helper.
  Approval pending, Under review, Awaiting registry and Scheduled now display `—` in the Progress
  column and Client Info instead of a default Phase 1 / 20%; stale phase data does not bypass the rule.
- Kept the column accessor consistent for Progress filtering/search. Started individual clients retain
  their current phase percentages, and non-individual clients retain their unavailable dash.
  Targeted lint, whitespace and RM guide checks pass. Both roles' 22 mixed-client browser cases
  and three CO Progress searches pass with zero runtime errors. Refreshed the affected officer
  pagination guide screenshot. Fixture-only preview removed; no live data or backend changes.

### 10 Dec 2026 — Match Awaiting Registry and Clients Info dimensions
- Added `ClientInfoModal clientPageLayout` and enabled it for RM Awaiting Registry Info. It reuses
  the Clients page's existing overlay/grid classes for the same width, fixed height, viewport caps
  and responsive body layout. Other callers retain their current layout.
- Scoped `mk-client-info-details-grid` to the new variant and reused the existing intrinsic label
  column rule in `modalkit.css` to prevent long Registry labels from crowding their values.
- Targeted lint and RM guide integrity pass. All eight desktop/tablet/mobile/short-viewport light/dark
  geometry cases match Clients Info exactly; long remarks, visible header/footer, Close/Escape and
  overflow checks pass without runtime errors. Label/value clearance and officer approval/review
  portal checks also pass. Refreshed the Registry Info guide screenshot. The isolated preview was
  removed and the original dev server verified healthy; no backend or live client record changes.

### 10 Dec 2026 — Clarify Investment Manager Add Attachments section
- Renamed the RM Submissions attachment destination and page to **Add Attachments** and clarified
  that managers attach additional information to a client's record for their Compliance Officer.
- Matched the RM Help/User Guide labels, translated wording and screenshot generator selectors.
  The internal `imattachments` destination and officer **IM Attachments** label remain unchanged.
- This is a naming/copy correction; the existing placeholder still has no attachment upload or storage.
  Full-source lint passes with the existing Profile hook warning, localization and RM guide integrity
  pass, and both attachment guide screenshots were refreshed. Fixture-only RM/CO browser checks pass
  without runtime errors; no live client records were changed.

### 8 Dec 2026 — Align member evaluation action buttons
- Keep Evaluate and Team Leader Assessment on the same row with unchanged sizes and spacing in
  `styles/teamevaluations.css`; the existing table scroll region handles narrow viewports.
- All 12 button pairs pass browser geometry checks at 1366/768/390px in light/dark mode, with no
  runtime errors, clipping, overlap or page overflow. Refreshed the affected guide screenshot;
  `git diff --check` passes. The isolated preview was removed and the user's server retained.

### 8 Dec 2026 — Team leader assessments and Compliance Officer remarks
- Added IM Team Details, leader-only Evaluate team members, member Evaluate/Team Leader Assessment
  actions, starter rating/remarks form and saved history. Added CO Investment Manager Details with
  assessment review and appended Compliance Officer Remarks visible to the original team leader.
- Added immutable TeamAssessment storage, scoped GET/POST/PATCH, current actor/team/member checks,
  server-derived snapshots and duplicate/concurrent retry recovery; no original-record edit/delete.
- The 25 isolated assessment checks and existing 33 report checks pass. Full-source lint passes with
  only the existing Profile hook warning. Test data uses isolated doubles; no live database writes.
- All 17 cross-role browser cases pass with zero runtime errors, including save/remark retry behavior,
  author isolation, account/membership cleanup and desktop/mobile light/dark layouts. Isolated production
  build passes (existing `/api/logs` diagnostic); localization passes 2072 phrases × nine languages.
- Both guide resource/translation checks and all 15 new tutorial steps pass; eight new screenshots
  and affected existing captures were refreshed. The isolated preview was stopped; no user-server restart.

### 8 Dec 2026 — Report modal email contacts
- Added bottom-right Contact Compliance Officer for RM and Contact Investment Manager for CO in report
  history/details/latest, plus RM Latest report access and contact after a successful save. The existing
  `mailto:` flow fills current recipients and an encoded client report subject; it does not send email.
- API/helper contacts preserve tenant/current-client scope, use active accounts, distinguish report author
  from reassigned manager, and deduplicate company officer addresses. No schema or stored snapshot changes.
- Updated both Help/User Guides, nine-language copy, synthetic contact fixtures and report screenshot capture.
- Verification: 33 isolated report checks, localization (2011 × nine), full-source lint (existing Profile
  warning only), and isolated production build pass (existing `/api/logs` diagnostic).
- Both guides' integrity checks and six-step contact tutorial browser traversals pass; all report screenshots
  were refreshed with synthetic data. Report close now restores the opening mode's button after table rerenders.
- Browser checks: 55 contact assertions and 16 focus-restoration cases pass on desktop/mobile light/dark,
  with no runtime errors, live APIs or emails. The isolated preview was stopped; the user's server was retained.

### 7 Dec 2026 — Restrict Reports to clients whose onboarding has begun
- Shared eligibility allows only ongoing/on_hold/cancelled. Both role tables filter loaded records;
  the API applies the same status restriction to list/history/latest and creation. Early workflow
  statuses, unknown statuses and missing statuses cannot enter the report lists or bypass them via API.
  Existing immutable reports are preserved when a source client becomes ineligible.
- Updated both Help/User Guides, nine-language app descriptions and report fixtures/screenshots.
- The report harness passes27checks including all three allowed and four excluded statuses,
  both roles' direct history/latest access and status transitions with old snapshots. Four focused
  browser cases verify desktop/phone lists, search, 10-record pagination and empty states for both roles.
- Full lint, localization, RM guide integrity and isolated production build pass with existing warnings;
  both roles' report screenshot regeneration completes without browser exceptions.

### 7 Dec 2026 — Report action buttons in one row
- Kept RM Generate report/View reports and CO View reports/Latest report side by side using the
  report page's scoped flex rule. Standard button sizes and existing table scrolling are retained.
- Refreshed report User Guide screenshots to show the horizontal action layout.
- Verified both roles at 1366/768/390px: all 10 button pairs stay on one row without overlapping or
  overflowing the page. Existing horizontal table scrolling handles narrow viewports. Diff check passes.

### 7 Dec 2026 — Saved client onboarding reports for Investment Managers and Compliance Officers
- Replaced RM/CO report placeholders with scoped all-client tables and the requested Generate/View/
  Latest actions. Shared modals show automatic time, remarks and tick/cross phase completion; saved
  reports retain immutable snapshots, authors and timestamps, with searchable 10-record history.
- Added tenant/assignment-scoped report model/helpers/GET+POST API and middleware access. Server
  validation rejects forged snapshot fields and invalid remarks; request UUIDs prevent duplicate retries.
- Updated report Help/tutorials/translations for both roles, generated 29 report screenshots and routed
  existing screenshot generators to the new fixture-backed capture. RM guide now106topics/508steps;
  CO83topics/331steps. No other guide sections/screenshots were regenerated.
- Verification: 24 API/helper/model checks, 23 browser cases (including both roles, retry/persistence/
  latest/history/accessibility and responsive light/dark layouts), full lint, localization, guide resource
  checks, all 17 report tutorials / 79 steps plus nine-language guide checks, and isolated production
  build pass. Artifacts and remaining onboarding-persistence limits
  are recorded in the latest handoff. No deployment or live data writes.

### 7 Dec 2026 — RM Team membership loader cleanup AbortError
- Removed the Team loader's AbortController and both abort calls after the reported runtime error at
  dashboard cleanup. The existing active/version checks protect successful and failed responses;
  inactive/superseded reads cannot change membership. Focus listener cleanup remains in place.
- Targeted ESLint and an isolated production build pass. Build retains the existing Profile hook
  warning and `/api/logs` dynamic-render diagnostic. No API permissions or business behavior changes.
- Nine browser cases pass with zero runtime/unhandled-rejection errors, including delayed overlapping
  responses and cleanup during company/account/role changes. Latest membership results still control
  Team navigation, failures hide it, and nonmember deep links return to Dashboard. The report and
  isolated test setup are recorded in the latest handoff.

### 7 Dec 2026 — Investment Manager standard Notifications table
- Reused the Compliance Officer notification table and details dialog for RM, including its column
  search, read-status filters, 10-record pagination, server-confirmed read receipts and Retry states.
  RM activity stays scoped to assigned/shared clients; existing API authorization and event validation
  already cover this role. Compliance Officer styling and behavior are retained.
- Updated notification screenshot fixtures to model persisted read receipts and both load/save
  failures; refreshed the table/Open/pagination screenshots and added filter/search/details/Close/
  read-Retry/load-Retry images using fictitious data and intercepted APIs.
- Synchronized RM Help and User Guide, reusing officer instructions where behavior is identical.
  The complete guide now has 99 topics, 471 steps, 207 screenshots and 381 displayed phrases in
  nine languages. All six notification topics / 18 steps and new translated UI text pass browser checks.
- Fifteen browser cases pass across both roles and desktop/tablet/phone light/dark layouts, with zero
  runtime exceptions. Full lint (existing Profile warning), localization, guide integrity and isolated
  production build pass. Results are recorded in the latest handoff. No live data writes or deployment.

### 7 Dec 2026 — Complete Investment Manager User Guide
- Expanded RM guide content from 44 topics / 147 steps / 14 sections to 95 topics / 460 steps / 15 sections,
  covering every actual dashboard destination and workflow using the existing guide viewer pattern.
  Detailed registration, scheduling/rescheduling, credentials, pagination, both pass keys, document viewing
  and recovery, Settings, conditional Team, Guide and Help instructions are included. Current unavailable
  features are documented accurately; no business-feature backend was added.
- All 372 dynamic guide phrases are translated into nine languages. Featured title/tag translations are
  indexed separately for localized search. Compliance Officer guide content and screenshot files remain
  unchanged (185 reference files checked).
- Generated/refreshed all 201 RM screenshots using invented data and intercepted APIs. Split the reusable
  generator into four section modules and shared framing helpers; popup focus is preserved during capture.
  Added `scripts/check-rm-user-guide.cjs` to catch missing dynamic translations and screenshot resources.
- Static integrity/localization checks and isolated production build pass. Production browser checks
  traverse all 95 topics / 460 steps with no missing images or runtime exceptions; localized searches in
  nine languages and mobile/tablet light/dark layouts pass. All 201 image resources decode correctly and
  185 Compliance Officer guide reference files are unchanged. Detailed artifacts and existing application
  limitations are recorded in the latest handoff. Original local dev server remains running.

### 7 Dec 2026 — Investment Manager Report/Team and default-key keypad follow-up
- Renamed RM Reports/Teams sidebar and page headings to Report/Team; described Report as client reports
  for the Compliance Officer. No report generation/sending backend was added.
- One account-scoped `/api/teams` membership loader drives RM Team visibility, header search, direct-link
  handling and table data. Hidden until membership is confirmed; focus refresh handles membership changes,
  and removed membership leaves the Team page. Existing Compliance Officer team management is unchanged.
- RM default pass keys now show the numbered keypad plus the existing setup notice/Settings action.
  Default-key verification still returns 409 and does not load protected data; supervisor behavior unchanged.
- Updated RM Help/guide text and five localized phrases. **17/17 browser cases pass** with zero runtime
  exceptions; full lint/localization and isolated production build pass. See the latest handoff for cases,
  artifacts, pre-existing warnings and screenshot limitations. Checks used synthetic APIs and no database
  writes. A read-only status check confirmed the original missing-keypad issue was the default-key state.

### 7 Dec 2026 — Investment Manager 10-record pages and submission keypads
- `dashboardPagination.js` now applies 10-record pages to both RM and Compliance Officer. Enabled the
  standard pagination footer for RM Notifications; Submitted Information now has the same heading and
  pagination footer as the Compliance Officer page.
- Both submission pages bind verification to account/company/role and clear data/modal state on identity
  changes. The existing shared keypad prompts for Pass Key 1 (information) / Pass Key 2 (documents).
  RM Settings now renders both pass key forms, allowing the default document key to be changed.
- Updated RM Notifications Help and all nine translations to describe pagination.
- Verification: full `npm run lint` and `node scripts/check-localization.cjs` pass with one existing
  `ProfilePage` hook warning; isolated production build passes (existing `/api/logs` dynamic-render
  diagnostic). **18/18 browser cases pass with zero runtime exceptions**: RM Clients, Awaiting Registry,
  Scheduled, Teams, Onboarding Status and Notifications first/next/last pages; search resets; both roles’
  Information/Documents wrong-key rejection, keyboard/backspace/clear and mouse keypad entry, successful
  unlock, 23-client pagination, Cancel and fresh-key re-entry; both RM default warnings → Settings →
  correctly scoped key change at 390px; mobile keypad fit and empty Reports. Report:
  `/tmp/cosmosis-rm-parity-browser-results.json`; screenshots include
  `/tmp/cosmosis-rm-passkey-1.png`, `/tmp/cosmosis-rm-passkey-2-mobile.png` and
  `/tmp/cosmosis-rm-{information,documents}-settings-mobile.png`.
  Browser checks use synthetic API fixtures against the real production UI and JWT middleware; no live
  database writes or deployment. Database persistence/lockout behavior was not retested. Preview stopped.

### 6 Dec 2026 — Investment Manager dashboard: grouped sidebar, Teams, Client Documents, Attachments, User Guide, Help
- New: `pages/RMTeamsPage.js`, `pages/rmHelpContent.js`, `pages/rmUserGuideContent.js`, `translations/rmguide.json`,
  `scripts/user-guide/generate-rm-screenshots.cjs`, `public/images/user-guide/rm/*.webp` (118).
- Changed: `config.js`, `dashboard/page.js`, `middleware.js`, `lib/passKeys.js`, `api/teams/route.js`,
  `api/client-documents/route.js`, `api/client-documents/file/[id]/route.js`, `SubmittedDocumentsPage.js`,
  `IMAttachmentsPage.js`, `HelpPage.js`, `UserGuidePage.js`, `complianceHelpContent.js` (exports), `lib/i18n/catalog.js`,
  `scripts/user-guide/lib.cjs`, `scripts/user-guide/fixtures.cjs`.

### 6 Dec 2026 — Compliance Officer dashboard: Teams / Client Documents / IM Attachments row
- Changed: `pages/SupervisorDashboard.js`, `pages/dashboard/dashboard-ui.css`, `styles/dashboard-dark-cards.css`, `lib/i18n/catalog.js`.
  New: `translations/supervisordashboard.json`.

### 6 Dec 2026 — Grouped Compliance Officer sidebar + IM Attachments page
- New: `pages/IMAttachmentsPage.js`, `pages/styles/imattachments.css`, `translations/sidebargroups.json`.
- Changed: `config.js`, `dashboardsidebarmenucontainer.js`, `dashboardshellicon.js`, `DashboardUI.js`, `dashboardshell.css`,
  `dashboard-dark.css`, `dashboard/page.js`, `dashboardmenusection.js`, `lib/i18n/catalog.js`, `scripts/user-guide/lib.cjs`.

### 6 Dec 2026 — User Guide section (Compliance Officer)
- New: `pages/UserGuidePage.js`, `pages/userGuideContent.js`, `pages/styles/userguide.css`,
  `public/images/user-guide/*.webp`, `translations/userguide.json`, `scripts/user-guide/*`.
- Changed: `config.js`, `dashboard/page.js`, `dashboardshell/subcomps/dashboardmenusection.js`,
  `subcomps/microcomps/dashboardshellicon.js`, `lib/i18n/catalog.js`, `pages/GenericTable.js` (`NO_FIELDS` fix).
  77 topics / 184 screenshots / instant ranked search. Details in the 6 Dec handoff.

### 5 Dec 2026 — Security split into Change Profile Password and Change Pass Key
- `SettingsSections.js`, `PassKeySettings.js` (`hasPassKeys`), `PassKeyGate.js` (`passkeys` target),
  `settings.css`, `complianceHelpContent.js`, `translations/securitysections.json`, `catalog.js`.

### 5 Dec 2026 — Settings Edit buttons and font size

- Moved the Personal/Company Information Edit buttons into the bottom-right of their accordions.
- Added Appearance → Font size (Headings and Text sliders: Small / Default / Medium / Big, 1.5px
  per step, per account) implemented by a build-time PostCSS plugin (`postcss-font-scale.cjs`,
  `postcss.config.js`) plus `--fs-*-offset` variables. Details and limitations: see the latest handoff.

### 4 Dec 2026 — Pass keys for Submitted Information and Submitted Documents

- Replaced the account-password gates with 4-digit pass keys (Pass Key 1 / Pass Key 2), default
  `0000`, entered on a masked on-screen keypad that also accepts keyboard/numpad input. A default
  key triggers a warning modal (Cancel → Dashboard, Go to Settings → Security accordion). Added the
  Change Pass Key block under Change Password, server-side hashing, lockout, localization (9
  languages) and Help updates. Details, files, verification and limitations: see the latest handoff.

### 3 Dec 2026 — Per-account language and appearance

- Follow-up: fixed the retained language-flag navigation request reopening Language on later
  ordinary Settings visits. Normal Settings navigation resets all accordions; flag entry
  retains its direct Language destination. Targeted lint and browser navigation checks pass.
- Added the ten-language Settings selector, England/default flag, header shortcut and all-role
  Settings navigation. Kept the existing accordion, profile/security forms and responsive styles.
- Added validated User preferences/API/provider and replaced shared localStorage theme persistence.
  Localization covers signed-in UI explicitly; English business values, forms, choices, documents,
  audit titles and payloads keep their contracts. All catalog text is bundled locally.
- Added repeatable catalog and preference checks under `scripts/check-*.cjs`, updated Help and
  verified an isolated production build plus fixture-driven desktop/mobile browser behavior.
  See the latest handoff for exact checks, artifacts and remaining pre-existing form limits.


### 26 Nov — Complete Compliance Officer column filters

- `GenericTable.js` derives supervisor field choices from all accessor-key/function columns,
  rather than accepting callers' incomplete raw-field lists. Investment Managers, Teams,
  Clients, Pending Approvals, Under Review, Reports and Submitted Documents now expose every
  respective data column; Actions/Open are controls and remain excluded. Other roles' field
  lists retain their existing behavior. Clients' Progress accessor matches its percentage
  and phase display; empty Shared With and Teams member values match their displayed labels.
- `ManagementTableToolbar.js` uses the selected column's name in the search hint and honors
  `meta.filterInputType` for readable date text. Reports marks Created Date as text-searchable.
  `SubmissionsPage.js` adds Date created for officers only, matching the displayed date string.
- `NotificationsPage.js` reuses the shared column selector/search with its Read/Unread filter.
  Its scoped CSS keeps the combined controls within 840px, wraps below 600px and stacks at
  400px. The shared table supports optional `matchAllSearchTerms` for its existing multi-term
  search and `meta.searchValue` for extra All Fields terms, while selected columns stay scoped
  to their own displayed values. Existing read receipts, retry, dialogs and loading remain.
- `complianceHelpContent.js` documents all column choices, dates and combined Notifications
  filters; it also removes the stale claim that Onboarding Status has a field selector.
  Dashboard preview tables and Onboarding Status's simplified toolbar retain their layouts.
- Verification: 62 assertions against actual transformed GenericTable/toolbar and actual
  Clients/Teams/Documents/Reports columns pass, including every data-field match, computed
  accessors, broad/selected search isolation, optional multi-term matching and other-role
  compatibility. Eight Submitted Information checks also pass. Harness:
  `/tmp/cosmosis-supervisor-filters-check.cjs`. Compilation of all eight changed JavaScript
  files, Notifications CSS parsing and `git diff --check` pass. Notifications browser layout
  verification did not complete: native Chrome encountered sandbox EPERM and the optional
  escalation was aborted. No browser results are claimed for this filter change; no live
  API/database behavior, production build or deployment was exercised.

### 26 Nov — Even Compliance Officer Clients column spacing

- `styles/managementtable.css` replaces the separate Status/Progress/Onboarding Type widths
  with equal shares of the table width remaining after the 300px Actions column. The scoped
  supervisor table has a 1280px desktop minimum so narrow content columns do not crowd the
  Onboarding Type heading or progress badges; the existing focusable table region provides
  local horizontal scrolling when needed. Rows have a 60px minimum height so long status
  labels can wrap fully inside their badges; row actions remain on one line.
- The existing labelled card layout at 1100px and below resets the desktop minimum width.
  Investment Manager tables and shared table components retain their existing layout.
- Verification: PostCSS parsing and `git diff --check` pass. Headless Chrome with the actual
  Clients column renderers, shared table components, source CSS and Poppins fonts passes at
  1672px, 1366px and a true 390px iframe. Data columns measure equally (144.56px at 1672px,
  140px at 1366px); the Onboarding Type heading, status/progress badges and all actions fit.
  The desktop status cells use 5px vertical padding so wrapped badges fit compact rows.
  At 1672px all actions are visible without horizontal scrolling; at 1366px scrolling stays
  inside the table panel. Mobile cards have no page overflow. Screenshot:
  `/tmp/cosmosis-supervisor-clients-columns.png`; measurements:
  `/tmp/cosmosis-supervisor-clients-layout-results.json`. These were isolated layout checks;
  no live API/database behavior, production build or deployment was exercised.

### 26 Nov — Remove Onboarding Status field selector and compact search

- `OnboardingStatusPage.js` removes All Fields, its options, props and state. Search uses
  the original five fields directly; status/phase filtering and pagination resets remain.
- `styles/onboardingstatus.css` limits the desktop control group to 840px with two 170px
  selects and a flexible search capped at 472px. At 1100px, selects shrink to 145px with
  10px gaps; at 700px, search spans a second row, and at 420px controls stack individually.
  Existing accessible control names and shared dark theme hooks remain in use.
- Verification: Next SWC compiles the component, PostCSS parses its stylesheet and
  `git diff --check` passes. A separate code review confirms filter-state cleanup and
  responsive grid placement. Browser rendering, a production build and live API/database
  behavior were not exercised for this small UI change; no deployment occurred.

### 26 Nov — Compact Notifications filters matching Clients search width

- Removed the visible Status and Search spans from `NotificationsPage.js`, retaining the
  select/input `aria-label`s. `styles/notifications.css` now matches Clients' filter row cap,
  gap, select/search flex sizing and responsive breakpoints; the desktop search is 656px
  when the row reaches its 840px cap. Existing native controls, themes and filtering remain.
- Verification: focused component ESLint and `git diff --check` pass. Headless Chrome
  measurements of both filter layouts using the actual stylesheets match at eight viewport
  widths (1672, 1366, 1100, 760, 600, 401, 400 and 390px), including stacked controls.
  Report: `/tmp/cosmosis-notifications-filter-width-results.json`. These are isolated CSS
  layout checks; no live API/database operations or deployment occurred.

### 26 Nov — Notifications loader cleanup AbortError

- Removed the load effect's AbortController, fetch signal and cleanup abort from
  `NotificationsPage.js`. Both GETs retain effect-local active checks for success, error and
  loading state; cleanup only deactivates the old effect. This restores the established
  dashboard loader pattern after the new table reintroduced abort-driven cleanup.
- Load failures still show Retry, with a fallback message even for missing rejection details.
  Read receipt PATCH requests retain their existing controller and lifecycle handling.
- Verification: **16/16** controlled lifecycle checks pass with zero unhandled rejections,
  executing the actual component with installed Next SWC and deferred headers/JSON. Cases
  cover concurrent endpoints, HTTP/network/malformed-data failures, navigation cleanup,
  Strict Mode stale success/failure and retry isolation. Harness/report:
  `/tmp/cosmosis-notifications-lifecycle.cjs` and
  `/tmp/cosmosis-notifications-lifecycle-results.json`.
- Full-source ESLint passes with the existing Profile hook warning; isolated production build
  passes with the existing `/api/logs` dynamic-render diagnostic. No browser reproduction or
  live database testing was performed. In-flight GETs can finish after cleanup; inactive
  effects ignore them. No deployment or dependency changes.

### 25 Nov — Notifications table, details dialog and persisted read status

- Replaced the officer's activity list/arrows with GenericTable columns Title, Description,
  Date, Read/Unread Status and Open, search and a combined read-status dropdown. Standard
  pagination stays below the table at 10 records/page; custom filters reset page selection
  through GenericTable's optional `resetPaginationKey`. The menu now uses the management
  page background. Responsive record layouts preserve full mobile descriptions.
- Added `NotificationDetailsModal.js` and `styles/notifications.css`: small details with
  title/full description/date-time/affected user/email/current recipient/status, pending/error
  feedback and Retry, body portal, focus trap, and correct return to the same Open control or
  Search if filtering removes that row. Closing uses Close, X, Escape or backdrop.
- Added `NotificationRead`, `lib/notificationReads.js`, GET/PATCH `/api/notification-reads` and
  middleware prefixes for supervisors/RMs. Canonical source-date keys and a unique tenant/
  account/event index preserve first read time, handle duplicate simultaneous opens, isolate
  accounts and treat later event dates as new unread activity. PATCH checks accessible client
  and actual source date; requests reject forged tenant/user fields. UI updates Read only
  after successful server confirmation and supports retry. Read receipt PATCH requests abort
  on account/navigation changes; source GETs ignore obsolete results after cleanup.
- Added subject/type metadata to `clientEvents` without changing its legacy output contract,
  and updated Help. Existing Investment Manager/superadmin Notifications presentation remains.
- Verification: full-source ESLint passes with the existing Profile hook warning; source
  review and diff checks pass. The backend audit passes **67** actual helper/model/route checks
  using mocked auth/MongoDB (`/tmp/cosmosis-notification-read-checks.cjs`). Final isolated
  production build passes with the existing `/api/logs` dynamic-render diagnostic. **13/13**
  browser cases pass with zero runtime exceptions: 19-event pagination, combined search/status
  filters, full modal fields, confirmed read persistence/account isolation, failed load/save
  retry, row removal/focus restoration, native keyboard/modal dismissal, mobile light/dark
  bounds, pending-request navigation and legacy role views. Report:
  `/tmp/cosmosis-notifications-browser-results.json`; screenshots:
  `/tmp/cosmosis-compliance-notifications-*.png` and
  `/tmp/cosmosis-compliance-notification-details-*.png`. All browser/API data operations were
  intercepted or mocked; no live database writes, email delivery or deployment occurred.
### 25 Nov — Smooth Settings accordion opening and closing

- `SettingsSections.js` keeps accordion regions mounted for reversible open/close animation,
  replacing immediate `hidden` removal with expanded state, `aria-hidden` and `inert`. Closed
  controls leave keyboard/accessibility navigation immediately while the visual panel closes.
- `styles/settings.css` animates a 0fr↔1fr grid row over 320ms with opacity easing, natural
  content height and delayed closed visibility. A min-height-zero clipped inner wrapper holds
  a separate padded content wrapper, including mobile spacing, so collapsed panels have no
  residual height. Rapid toggles reverse the transition; reduced-motion users get no animation.
- Verification: focused ESLint and diff whitespace checks pass; independent source review
  found no issues. **3/3** targeted browser cases pass with zero runtime errors: opening and
  closing each show 16 desktop/17 mobile intermediate height frames; final closed height is
  zero. Rapid reversal, section switching, immediate closed/closing focus exclusion, dynamic
  Security result content and immediate reduced-motion endpoints pass. Report:
  `/tmp/cosmosis-settings-motion-browser-results.json`; screenshots:
  `/tmp/cosmosis-compliance-settings-motion-{desktop-light,mobile-dark}.png`.

### 25 Nov — Settings summary row and phone-style accordions

- Added `SettingsSections.js` and `styles/settings.css`. Four compact summary cards precede
  all settings controls in the requested order. They stay on one row, with local horizontal
  scrolling on small screens. Page padding follows shared management-page breakpoints.
- Added initially collapsed, single-open Security, Appearance, Personal Information and
  Company Information rows. Native buttons expose expanded state and label hidden panels;
  closed controls are excluded from focus. Personal/company Edit buttons sit alongside the
  heading and open the existing dialogs without nesting buttons or toggling the accordion.
- Appearance has one accessible light/dark switch using `DashboardThemeContext`; header
  controls, saved preference and portaled dialogs share it. Information fields wrap, missing
  company data displays an unavailable state, and live company names update after editing.
- `ProfilePage.js` reuses its existing password form in the Security panel; its validation,
  request payload and personal/company edit dialogs retain their handlers. Other roles keep
  the existing Profile layout. Password eye controls now have accessible labels/pressed state
  and fields identify current/new password autocomplete. Removed the superseded appearance
  button styles from `profilepage.css` and updated the searchable Help guide.
- Verification: full-source ESLint passes with the existing Profile hook-dependency warning;
  diff whitespace checks and isolated production build pass (existing `/api/logs` dynamic
  diagnostic). Independent source review found no issues. **13/13** browser cases pass with
  zero runtime exceptions: desktop/mobile light/dark card row/order/local scroll, accordion
  defaults/order/keyboard/single-open/hidden focus, shared switch/header/persistence, mocked
  personal/company cancel/save with updated company summary, password validation/API error/
  success/show-hide, mobile expanded panels/Edit modal bounds, and RM/client/superadmin
  Profile smoke checks. Report: `/tmp/cosmosis-settings-sections-browser-results.json`;
  screenshots use `/tmp/cosmosis-compliance-settings-sections-*.png`. Requests were intercepted
  fixtures, with no live account/company/password writes, email delivery or deployment.

### 25 Nov — Actual circular Help text magnifier

- Replaced the cursor-only implementation with `HelpMagnifier.js` and
  `styles/help-magnifier.css`: a real 200px circular lens displays the Help content under the
  pointer at **2×**, preserving the source's wrapping, typography and theme. A sanitized,
  inert, aria-hidden DOM copy is clipped inside a body portal. Duplicate IDs/ARIA/form
  references and floating controls are removed from the copy; it cannot receive clicks or
  keyboard focus. The original page layout stays unchanged.
- Pointer/scroll updates use animation-frame transforms. Source resizing, search changes and
  theme changes refresh the copy. The lens stays within the visible content area and hides
  over interactive controls or outside Help. Touch contact samples text above the finger;
  lifting hides it. The existing button, second click and Escape control enable/disable;
  toggling/navigation clean up the copy, listeners, observers and pending frames.
- `HelpPage.js` now labels the control Text magnifier and mounts the component with the page
  source ref/search version. Removed the custom SVG cursor CSS and corrected the searchable
  Help guide to describe real magnification.
- Verification: full-source ESLint passes with the existing Profile effect warning; isolated
  production build passes (existing `/api/logs` dynamic-render diagnostic). Independent source
  review found no issues. **5/5** targeted browser cases pass with zero runtime exceptions:
  source/copy glyph bounds measure exactly 2× with 0px center error in desktop light/dark and
  mobile dark; scrolling/search/theme refresh, native controls/focus, accessibility exclusion,
  toggles/Escape/navigation cleanup and native touch contact/lift pass. Report:
  `/tmp/cosmosis-help-lens-browser-results.json`; screenshots:
  `/tmp/cosmosis-compliance-actual-help-lens-{desktop-light,desktop-dark,mobile-dark,mobile-touch}.png`.

### 25 Nov — Larger Help label and magnifier cursor control

- The cursor-only magnifier described in this historical entry was replaced by the actual
  reading lens above after the user clarified the intended behavior.
- Increased Back to top text from 11px to 14px and adjusted its arrow/line spacing to fit
  desktop and mobile circles. Help's floating controls now share a fixed stack with a second
  circular search/magnifying-glass button above Back to top. The magnifier stays available
  at the top of the page, while Back to top retains its scroll threshold and smooth action.
- `HelpPage.js` toggles a Help-scoped custom SVG cursor with `aria-pressed`, a selected outline
  and Escape-to-exit; unmounting removes its key listener and active page class. The header,
  sidebar and floating buttons retain normal cursors. This changes the cursor icon only,
  without enlarging page contents. The guide documents that behavior.
- `styles/help.css` keeps both controls circular with existing theme colors and safe-area
  placement, and increases bottom padding to accommodate the stack. Focused ESLint and diff
  whitespace checks pass. **3/3** targeted browser cases pass, with zero runtime exceptions:
  desktop light/mobile dark label/circle bounds, vertical button ordering, custom cursor
  scope, click/second-click/Enter/Escape toggling, smooth Back to top/focus and key-listener
  cleanup on navigation. Report: `/tmp/cosmosis-help-magnifier-browser-results.json`;
  screenshots: `/tmp/cosmosis-compliance-help-magnifier-{desktop-light,mobile-dark}.png`.

### 25 Nov — Help Back to top button

- Added a circular, labelled Back to top control in `HelpPage.js`, fixed to the bottom-right
  after the dashboard's `.dashboard-menus-section` scrolls more than 240px. It scrolls that
  content container smoothly to zero and focuses the Help heading without jumping; reduced
  motion selects immediate scrolling. The passive scroll listener is removed on unmount.
- `styles/help.css` supplies light/dark colors from existing Help variables, desktop/mobile
  circle sizes, safe-area offsets and bottom padding so the last article remains readable.
  `complianceHelpContent.js` documents the new control as a searchable Help function.
- Verification: focused Help/content ESLint and diff whitespace checks pass. **5/5** targeted
  browser cases pass with zero runtime exceptions: desktop/mobile light/dark circle bounds,
  visible label/arrow, mouse/Enter activation, intermediate smooth-scroll positions, immediate
  reduced-motion return, Help heading focus, hidden state at the top and listener cleanup on
  navigation. Report: `/tmp/cosmosis-help-top-browser-results.json`; screenshots:
  `/tmp/cosmosis-compliance-help-back-top-{desktop,mobile}-{light,dark}.png`.

### 25 Nov — Settings title and description styling

- `ProfilePage.js` explicitly imports `styles/managementtable.css` and uses its shared
  `management-table-heading` header when rendering Settings. The title now has the standard
  32px/600-weight gray/slate styling, line height, letter spacing and margin; the description
  uses the standard color, full opacity, 15px desktop/13px mobile size and 1.6 line height.
  Shared theme rules supply the dark palette. Other Profile headers retain their classes.
- Verification: focused ESLint passes with the existing Profile hook-dependency warning,
  diff whitespace checks pass, and the shared light/dark/mobile heading cascade was reviewed.
  No account controls, data or persistence behavior changed.

### 25 Nov — Onboarding Status title color

- Removed the `.onboarding-status-table-page .management-table-heading h1` navy override
  from `pages/styles/onboardingstatus.css`. The heading now uses the same shared gray/slate
  token as other light-mode page titles; the existing dark-mode heading rule remains in use.
- Verification: checked the shared heading/token and dark-mode cascade and passed diff
  whitespace checks. This is a CSS-only correction; no runtime or data behavior changed.

### 25 Nov — Submitted Information pagination footer

- Moved the Compliance Officer pager from the top-right search toolbar to the bottom of the
  client list in `SubmissionsPage.js`, reusing `ManagementTablePagination` and the standard
  table footer styles. Counts, page selection, First/Prev/Next/Last, empty-result behavior,
  10-client pages and search resets use the existing pagination state. The footer stays hidden
  while locked/loading. Investment Manager Submissions retains its current toolbar pager.
- Verification: focused ESLint and diff whitespace checks pass; source review confirms the
  footer follows the list/empty state inside the same table panel as other tables. No API,
  data or stylesheet changes were required.

### 25 Nov — Compliance Officer Settings, Help and protected pages

- Renamed the officer's Profile destination to Settings and added matching gear/Help SVGs.
  Settings and the header provide both sun/light and moon/dark controls, using the same theme
  state/localStorage preference. Other roles retain their existing profile presentation.
- Added searchable Help for every officer destination, including function headings, dialog
  fields/actions, page-opening links, keyboard-friendly section jumps, result counts and
  clear/no-results states. The guide identifies Reports and sample submission limitations.
- Repositioned both password gates into the content stage. Cancel, Close and Escape return
  to Dashboard; cancellation aborts pending verification. Sidebar/header remain accessible,
  and entering either section again creates a fresh locked gate.
- Audited the existing document upload/list/private-file/review/viewer implementation.
  Added PDF preflight/loading/failure/retry and text preview retry with bounded streaming.
  Corrected this handoff's stale claim that no onboarding data is persisted: Phase 6 document
  uploads are already stored in GridFS; other form fields and phase submissions are not.
- Verification: full source ESLint passes (zero errors, the existing `ProfilePage`
  hook-dependency warning); the final isolated production build passes. The build retains
  the existing `/api/logs` dynamic-render diagnostic while completing successfully.
- Browser verification passes **25/25 cases**, with zero runtime exceptions: all 13 Help
  destinations and 61 function/data descriptions, modal/action/field search, no-results/reset,
  index focus and section links; both Settings/header themes and persisted preference; ten
  desktop/collapsed/mobile/landscape gate layouts in light/dark mode, stage bounds/centering,
  initial input focus, Cancel→Dashboard, wrong/correct password, reopening lock, X/Escape,
  sidebar navigation and pending-verification abort; document list Retry, selection/image/
  Open Document/back/focus, escaped text, PDF HEAD failure/retry/iframe and unavailable file
  fallbacks. Report: `/tmp/cosmosis-compliance-browser-results.json`; screenshots use
  `/tmp/cosmosis-compliance-{settings-desktop,help-*,gate-*,viewer-*}.png`.
- `/tmp/cosmosis-document-audit.cjs` additionally passes 44 actual helper/route checks using
  mocked DB/GridFS/auth dependencies (normalization, URL safety, MIME/size limits, byte ranges
  and scoped file GET/HEAD). These checks did not connect to MongoDB or perform real GridFS
  writes. All browser data and file responses were intercepted fixtures; no live database
  writes, email delivery or deployment were performed.

Commits are all titled "added changes", so this is reconstructed from the diffs.

### 24 Nov — 10 records per Compliance Officer page

- Centralized the page-size policy in `src/lib/dashboardPagination.js`: role `supervisor`
  uses 10 records; other paginated roles keep 8. `GenericTable` reads this policy for both
  its TanStack row model and footer, covering Investment Managers, Teams, Clients, Pending
  Approvals, Under Review and Reports. Its page resets when the role's size changes.
- Updated the separate Onboarding Status and Submissions accordions to use the same policy
  for slices, page counts, displayed ranges and controls. SubmissionsPagination receives its
  size explicitly. Filters and identity/page-size changes reset pages; data shrink clamps
  page indexes so a removed last page cannot leave a blank view.
- Compliance Officer Notifications now paginates the entire recorded client-activity list,
  10 events at a time, using ManagementTablePagination. Loading/errors clear stale events
  and totals. Investment Manager Notifications continues showing its complete list.
- Reports still has its existing empty data source; its shared table is configured for the
  10-record policy when report data is added. No placeholder records or report API were added.
- Verification: full lint, isolated production build and diff check pass with the existing
  Profile dependency warning and `/api/logs` static-analysis diagnostic. Browser report
  `/tmp/cosmosis-compliance-pagination-browser-results.json`: **14 cases pass, zero runtime
  or console errors**. Eight populated officer lists with 23 test records split **10/10/3**
  with correct ranges, page indicators, boundary buttons, no overlap/missing records, and
  filter resets where search is available. Reports' empty state, three Investment Manager
  8/8/7 regressions and mobile Teams/Notifications pass. A focused Pending Approvals recheck
  uses the existing page heading in `/tmp/cosmosis-compliance-pagination-approvals-recheck-results.json`.
  APIs were intercepted with fixtures; no live data mutations or deployment. Preview stopped.

### 24 Nov — wider approval/review details and Compliance Officer Notifications

- Pending Approvals and Under Review now opt into `ClientInfoModal wideDetails`, using a
  1280px desktop maximum so the eight entries in the two information cards have room on
  single lines. Labels use intrinsic minimum widths so Investment Manager name cannot overlap
  its value. The two cards stack at 1100px and below; existing mobile label/value stacking
  and wrapping for unusually long values remain available. Remarks styles/content are unchanged.
- The wide variant portals to `document.body`, keeping the wider card above the sidebar.
  Other ClientInfoModal callers retain their default size. Changes live in `ClientInfoModal.js`,
  `ApprovalsPage.js`, `UnderReviewPage.js` and `modalkit/modalkit.css`; the tablet grid override
  uses `.mk-grid.mk-approval-details-grid` so later `.mk-cols-2` rules cannot override it.
- Added Compliance Officer Notifications after Reports in `dashboard/config.js`. The header
  bell now links to recent activity for both Investment Managers and Compliance Officers.
  Existing `NotificationsPage.js` shows company-wide client activity for Compliance Officers
  from their scoped `/api/clients` response, with a company-specific subtitle; no API changes.
- Verification: focused ESLint, full isolated production build and `git diff --check` pass.
  Existing Profile hook warning and `/api/logs` static-analysis diagnostic remain unchanged.
  Browser report `/tmp/cosmosis-approvals-width-browser-results.json`: **9 cases, zero failures,
  runtime exceptions or console errors**. Four Pending Approvals sizes (1672/1366/1024/390px),
  three Under Review sizes (1366/1024/390px), and desktop/mobile Notifications sidebar/page/bell
  navigation pass. All eight sample labels/values stay on one text line without clipping or
  overlap; tablet cards stack, mobile stays within viewport, and remarks retain font/wrapping.
  Screenshots `/tmp/cosmosis-approvals-1672-details-width.png` and
  `/tmp/cosmosis-approvals-mobile-details-width.png`. Checks use mocked APIs with real compiled
  UI/middleware, no live data mutations or deployment. Isolated preview server was stopped.

### 24 Nov — Teams View button color

- Changed the View button in `pages/TeamsPage.js` from `is-neutral` to the shared `is-info`
  variant used by Clients Info. Existing light/dark colors and hover rules now apply.
- Verification: focused TeamsPage ESLint and `git diff --check` pass. This class-only change
  uses existing styles; no new CSS or behavior changes.

### 24 Nov — Compliance Officer Teams

- Added **Teams** immediately below **Investment Managers** in the Compliance Officer sidebar,
  with a matching icon, navigation search entry, management-page background and **Add Team**.
  The table searches team name, leader or members, and provides **Email Team Leader**, Edit,
  View and password-confirmed Delete. Teams are saved in MongoDB as company-scoped records.
- Add/Edit dialogs have Team Name, one Team Leader dropdown and repeatable Team Member
  dropdowns with **Add Team Member**/remove controls. Only active same-company Investment
  Managers are eligible; leader/member overlap and duplicate members are excluded. Editing
  supports leader reassignment, renaming and membership changes, retaining forms on errors.
- View lists the leader and every member's name/email. **Send message to team** opens the
  officer's email app with all unique leader/member addresses and an encoded team subject,
  as explicitly requested. Leader email is a separate mailto action. Missing/invalid email or
  unavailable accounts block incomplete group emails with an explanation; no email is sent
  automatically. Participant roles and client ownership are unaffected by team assignment.
- New model/API/validation: `src/models/Team.js`, `src/lib/teamValidation.js`,
  `src/app/api/teams/route.js`. Only authenticated `supervisor` can access, scoped to its JWT
  company; strict form/ID/assignment validation, one leader plus >=1 distinct member, safe
  contact projections and unique normalized company/team-name index. `PATCH?id=` allows
  partial edits, `DELETE?id=` returns 404 for missing/foreign records, duplicate names return 409.
- New UI: `pages/TeamsPage.js`, `pages/styles/teams.css`. Dialogs portal to body, trap keyboard
  focus, make the background inert and restore matching row-action focus after table remounts.
  Responsive records below 1250px retain all actions; notices and modals support dark mode.
- Shared integrations: dashboard config/page/menu/icon, GenericTable `onAddTeam`, toolbar
  placeholder, middleware `/api/teams` for Compliance Officers. Users-list projection now
  includes `isActive`; `role=rm` lists preserve managers with optional missing email/phone.
  Existing other user-list completeness behavior remains. DeleteConfirmModal blocks dismissal
  and duplicate submissions while pending, disables password edits and reports server errors.
- Verification: final isolated production build and full lint pass with the existing Profile
  hook-dependency warning and existing `/api/logs` static-analysis diagnostic; diff check passes.
  **85/85** actual Teams handler/helper/schema checks with real JWT/NextResponse and mocked DB,
  plus **12/12** actual users-list handler checks pass. Scripts/reports:
  `/tmp/cosmosis-teams-api-test.cjs`, `/tmp/cosmosis-teams-api-results.json`,
  `/tmp/cosmosis-team-manager-users-test.cjs`, `/tmp/cosmosis-team-manager-users-results.json`.
- Final Chrome report `/tmp/cosmosis-teams-browser-results.json`: **34 cases, zero failures,
  runtime exceptions or console errors**, at 1366×941 and 390×844. Covers eligibility, single
  leader/dynamic member rows, create/search/view/edit/reload/delete, failed save/delete retries,
  password failures, pending-delete close/double-submit guards, mailto recipients, focus
  confinement/return, loading recovery, empty/no-manager states and dark details. Screenshots
  `/tmp/cosmosis-teams-*.png`. APIs used intercepted test records; no live DB writes, external
  mail application launch, email delivery or deployment. Temporary preview server was stopped.

### 24 Nov — Investment Manager and Compliance Officer designations

- Replaced displayed Relationship Manager/RM/RMs and Supervisor/Supervisors designations
  throughout dashboard headers/sidebar/search, management forms/tables/profiles, client
  assignments/remarks/approval guidance, onboarding contact/notify/report actions, CSV labels,
  login guidance, public/demo content, legal-reader contact copy and HTML/plain-text emails.
- Added `src/lib/roles.js` (`ROLE_LABELS`, `getRoleLabel`, `formatRoleText`). Shared account
  identity, role columns, generic details and role filtering display/search full names.
  Historic log/action titles are translated only for display; stored audit records are intact.
  Dashboard loader announcements now use the configured page label instead of menu IDs.
- Existing `rm`/`supervisor` schema values, JWTs, permission/tenant/ownership rules, menu IDs,
  API fields and CSS/component identifiers remain compatible. No data migration was performed
  or needed. Creation forms still submit those existing role values under the new labels.
- Longer account-role text wraps within its sidebar identity column; the account trigger
  grows from its existing 53px minimum so full names cannot overlap the chevron.
- Relevant files: `src/lib/roles.js`; dashboard `config.js`, shared shell/table/identity
  components and affected pages; `styles/dashboardshell.css`; registration email builder;
  user/client/demo API copy; public demo form, homepage JSON and login help notice.
- Verification: full `npm run lint` and isolated production build pass. The existing Profile
  effect-dependency warning remains; build also reports existing Browserslist and dynamic
  `/api/logs` static-analysis diagnostics while completing successfully. Role-label/helper
  and email/marketing assertions pass; review confirms authorization logic and schemas are
  unchanged. `git diff --check` passes.
- Final browser report: `/tmp/cosmosis-role-browser-results.json`, **35 cases, zero failures,
  runtime exceptions or console errors**. Real compiled app/middleware rendered all four roles
  at 1366×941 and 390×844, plus client onboarding at 1150px. Checks cover full account/sidebar
  names, profiles, both role-name searches, Add User labels with original submitted codes,
  manager/client creation labels, expanded onboarding status and client contact action.
  Screenshots are `/tmp/cosmosis-role-*.png`. APIs were intercepted with fixtures; no live
  database writes, email delivery or deployment occurred. Preview used an isolated temp copy.

### 23 Oct — dark sidebar and title background artwork
- Replaced dark mode's multiply-darkened sidebar and heavily masked light title image with
  dedicated dark sibling assets, guided by the supplied references. Built-in imagegen edited
  the existing backgrounds into navy/teal/violet artwork; no UI, text or logos are baked in.
- `styles/dashboard-dark.css` selects `sidebar-dark.webp` with normal blending and uses
  `title-dark.webp` for the management header band. `dashboard-dark-cards.css` selects the same
  title asset for dashboard heroes. Transparent first gradient layers retain the original
  second image layer's sizing/position/repeat configuration. Light mode retains the originals.
- Browser canvas exports produce a 674×1626 sidebar and a 1376×130 title (generated blank
  title padding removed). The final WebP assets total 165,628 bytes. Original generated PNGs
  remain in the built-in generation directory; temporary project copies were moved to
  `/tmp/cosmosis-dark-art-source-zYWyTa`. Provenance, exact prompts and export settings live
  in `public/images/dashboard-theme/{README,dark-background-prompts}.md`.
- All eight final focused comparisons pass at 1672×941 and 390×844: RM Dashboard, Clients,
  Submissions and client Onboarding. Geometry/fonts/background size, position and repeat
  match light mode; dark images load with expected dimensions, original light URLs remain,
  and the sidebar uses normal blending. No bright surfaces, errors or document overflow.
  Visually reviewed desktop Clients and the mobile open drawer; title waves now fill the
  existing 172px management band. CSS parsing and `git diff --check` pass. This asset/CSS-only
  follow-up did not repeat the production build or broad theme preference suite.
- Focused report: `/tmp/cosmosis-dark-background-results.json`; screenshots:
  `/tmp/cosmosis-dark-mode-desktop-rm-{dashboard,clients}.png` and
  `/tmp/cosmosis-dark-mode-mobile-navigation-background.png`. Preview uses intercepted
  fixtures; no live database writes, email or deployment.

### 23 Oct — persistent dashboard dark mode
- Added a moon/sun toggle immediately after Notifications in the top bar, including phones.
  Its stable accessible name is `Dark mode`, with `aria-pressed`, a mode-specific tooltip
  and readable audit title. `DashboardShell` uses `useDashboardTheme.js` and passes the
  state/action through `DashboardDetailsSection` to `DashboardHeaderSection`.
- Light is the default; `cosmosis-dashboard-theme` stores the explicit choice locally.
  The hook restores on client mount, handles storage events/failures and removes the HTML
  theme attribute when leaving the dashboard. Root-scoped colors also cover body portals.
- The twelve supplied dark-mode reference PNGs guide a navy palette, light primary text,
  periwinkle secondary text and semantic teal/violet/amber/blue/red accents. Added four
  `dashboard-dark*.css` files for shell/common actions, overview/profile/charts, tables/
  submissions/staff onboarding, and dialogs/client forms/legal readers/loaders. Existing
  sidebar/logo/background assets receive color adjustments; their layout and cropping stay
  in the source styles. No new reference-layout elements or corner icons were added.
- CSS parsing, dark-scope and property audits pass: overrides contain paint properties and
  theme variables only, without typography, spacing or dimension rules. Original shadows
  retain their dimensions. Narrow `!important` rules only replace existing inline colors.
  Primary filter buttons and the scoped solid-teal Start Phase action keep their hierarchy.
- All 54 fixture-based Chrome comparisons pass at 1672×941 and 390×844. Coverage includes
  all four home dashboards, all eight RM pages, Add/Edit Client, Scheduled Details, Submissions
  gate, Superadmin Users/Companies and dialogs, plus client Onboarding, portaled phase form,
  prerequisites/legal reader and Submissions. Visible layout/font metrics match light mode;
  eight additional comparisons included background size/position/repeat, preserving the
  management pages' existing 172px top image band. No major light surfaces, horizontal
  document overflow or runtime errors were detected. Existing table whitespace warnings remain.
- Six preference/lifecycle cases pass: default light, persisted dark reload, persisted return
  to light, cross-tab storage event, switching with storage blocked, and logout attribute
  cleanup. Visually reviewed RM dashboard/Add Client, client Onboarding and mobile phase form.
  Report: `/tmp/cosmosis-dark-mode-browser-results.json`; screenshots:
  `/tmp/cosmosis-dark-mode-{desktop,mobile}-*.png`.
- Full ESLint passes with the existing Profile hook warning. Final isolated production build
  passes in `/tmp/cosmosis-dark-build-nfl0i2h0`; all 273 source files match the workspace.
  The existing `/api/logs` dynamic-render diagnostic remains. Preview/build use dummy env
  values and intercepted API fixtures, without live database writes, email or deployment.

### 23 Oct — RM page icons in the bottom-right corner
- **Removed in follow-up at the user's request.** Restored the pre-icon menu-section markup
  and stylesheet, removing the decoration and its wrapper. Focused ESLint and
  `git diff --check` pass; both source files match the pre-icon committed versions.
  The original implementation/verification below is historical and no longer active.
- Added an RM-only `dashboard-page-frame` around the existing scroll container in
  `subcomps/dashboardmenusection.js`. Its decorative layer reuses `DashboardShellIcon` with
  the active page key, exactly matching each page's sidebar SVG.
- `styles/dashboardshell.css` anchors the layer to the visible page area, clips the icon
  using a 30% translation on both axes (49% of its rectangle remains visible), and sizes it
  at 180–240px or 150px on mobile. Color `#00c4b0` matches the selected menu's darker gradient
  endpoint at 18% opacity. The layer ignores pointer events, is hidden from assistive
  technology and has no focus target; its z-index stays below dialogs and the shared loader.
  Other roles keep their previous layout and do not render the icon.
- Verified all eight RM pages at 1672×941 and 390×844: matching SVG markup, exact clipping,
  fixed corner position before/after scrolling, hidden overflow and accessibility attributes.
  Six additional checks cover native corner clicks, password-gate stacking and absence for
  client/supervisor. The mobile dashboard scrolls 760px while its icon remains fixed; shorter
  fixture pages need no outer scrolling. No verification/runtime errors or page/document
  horizontal overflow; existing GenericTable whitespace warnings remain.
- Visually reviewed desktop Dashboard and mobile Scheduled screenshots. Report:
  `/tmp/cosmosis-rm-corner-browser-results.json`; screenshots:
  `/tmp/cosmosis-rm-corner-{desktop,mobile}-{dashboard,scheduled}.png`.
  Full ESLint and an isolated production build pass with the existing Profile hook warning,
  Browserslist notice and `/api/logs` dynamic-render diagnostic. Preview/build copies use
  dummy environment values and browser fixtures; no live database writes or deployment.

### 23 Oct — standardize all RM page headings and descriptions
- Scheduled Onboarding's `.management-table-heading` is now the shared typography source
  for all eight RM sidebar pages: Dashboard, Clients, Awaiting Registry, Scheduled,
  Onboarding Status, Notifications, Submissions and Profile Settings. `DashboardShell`
  exposes `data-role`, and grouped RM selectors cover hero/profile headers plus table-page
  overrides, including Onboarding Status and Submissions' former custom title colors.
- Titles inherit Poppins at 32px/600, `#59638f`, line height 1.2 and letter spacing -0.8px.
  Descriptions inherit Poppins at 15px/400, `#7c88b8`, line height 1.6, normal letter spacing
  and full opacity, becoming 13px at 760px and below like Scheduled. Smaller card/section/modal
  typography retains its hierarchy; other roles' hero/profile overrides retain their styles.
- Files: `dashboardshell.js` and `pages/styles/managementtable.css` relative to
  `src/app/dashboard/components/dashboardshell/`. Full ESLint passes with the existing
  Profile effect-dependency warning. An isolated production build passes in
  `/tmp/cosmosis-rm-heading-build-ybigktfc` with the existing Browserslist notices and
  `/api/logs` dynamic-render diagnostic. Preview/build copies exclude local credentials;
  the browser preview uses intercepted fixtures, without live database writes or deployment.
- Browser verification covers all eight pages at 1672×941, 1366×768 and 390×844 using native
  sidebar navigation and the existing Submissions password gate. All 24 comparisons match
  Scheduled's computed family, size, weight, color, line height, letter spacing and opacity,
  with no header overflow. Desktop dashboard and mobile profile screenshots were visually
  reviewed. Report: `/tmp/cosmosis-rm-typography-browser-results.json`; screenshots:
  `/tmp/cosmosis-rm-typography-{desktop,mobile}-{dashboard,submissions,profile-settings}.png`.
  Six supervisor/client regression samples also pass, with their hero/profile weights and
  page-specific colors retained. No browser runtime errors or document overflow; existing
  GenericTable whitespace warnings remain. All 93 API requests used local fixtures.

### 23 Oct — match client Onboarding and Submissions backgrounds
- Client Onboarding reuses the shell background class already used by Submissions, so the
  background color, gradient, title image, size and position come from the same CSS rule.
  The scoped Onboarding container resets its entire background to transparent, removing
  its inherited `/images/background.png` layer as well as its former solid color.
- Files: `subcomps/dashboardmenusection.js` and `pages/onboarding/onboarding.css`, relative
  to `src/app/dashboard/components/dashboardshell/`. Cards and forms retain their styles.
- Focused component ESLint and `git diff --check` pass. Chrome comparisons using the actual
  shell component/styles at 1672px and 390px confirm identical computed backgrounds for
  Onboarding and Submissions, transparent Onboarding content and no document overflow.
  Visually checked the desktop result. Report: `/tmp/cosmosis-onboarding-background-results.json`;
  screenshots: `/tmp/cosmosis-onboarding-background-{desktop,mobile}.png`.
  This presentation-only follow-up did not rerun the production build or use live API data.

### 23 Oct — confine timeline tags to their subsection columns
- Replaced the 24-track grid and nine-track tag spans with one equal-width grid column per
  subsection. Aligned the heading grid with the tag grid and dashed guides, retaining staggered
  rows and adding an inset so tags and focus outlines stay inside their own columns.
- Added a 180px container query for readable wrapping in dense columns. Entry motion is now
  vertical, and stacked layouts hide the desktop guides.
- Verified all six phase panels in both submission states at 1920, 1672, 1366, 1101, 1100,
  768 and 390px, plus a collapsed-sidebar 1366px case. All 336 tag bounds/content/hit checks
  and 1,344 animation-position samples pass with no horizontal document overflow. Visually
  reviewed desktop and mobile screenshots. This is an isolated rendering of the actual
  component/styles/fonts; existing form navigation was not re-tested against live data.
- Full ESLint: zero errors, one existing Profile hook warning. Isolated production build:
  passed in `/tmp/cosmosis-timeline-build-jhjszjuq`, with existing Browserslist notices and
  the `/api/logs` dynamic-render diagnostic. Browser report:
  `/tmp/cosmosis-subsection-browser-results.json`; screenshots:
  `/tmp/cosmosis-subsection-{desktop,laptop,mobile}.png`. No deployment or database writes.

### 22 Oct — prerequisites modal positioning and background blur
- `onboarding/PrerequisitesModal.js` now portals its overlay to `document.body`, matching the
  form overlays so dashboard stacking isolation cannot place it behind the sidebar/header.
- Added `onb-prerequisites-backdrop` and shared the form overlay's dimming/6px backdrop blur
  in `onboarding/onboarding.css`. The card stays centered with its existing 80vw width and
  90vh maximum; the legal reader, document content, scrolling and navigation retain their rules.
- Verified body portal, full-viewport overlay/blur, horizontal/vertical centering and native
  header/body/footer/Close hit tests at 1672×941, 1366×768, collapsed-sidebar laptop, 844×390
  and 390×844. Both legal scroll gates, Next/Back/read-state retention, final Close, Escape
  and backdrop dismissal pass; Phase 1 form positioning/blur also passes. No browser runtime
  exceptions. Full ESLint passes with the existing Profile effect-dependency warning, and an
  isolated production build passes. Report: `/tmp/cosmosis-prerequisites-browser-report.json`;
  screenshots: `/tmp/cosmosis-prerequisites-{desktop,landscape,mobile}.png`.
  Browser client/user data uses fixtures and audit beacons are stubbed; no live database writes.

### 22 Oct — client onboarding timeline redesign
- Follow-up: incomplete detail sections now use purple/lavender bars, markers, track/dots,
  phase label, panel tint and hover/focus styling. Completed sections retain green/teal styling;
  Start Phase remains teal. Status still comes from saved completion, including the current phase.
  Verified the actual stylesheet in headless Chrome: pending gradient/markers/track are purple,
  submitted gradient/markers/track remain green, and both Start actions remain teal.
  Focused component lint and `git diff --check` pass. This follow-up changes CSS only.
- Implemented `public/images/client_dashbaord_new_timeline_view.png` in the client Onboarding
  page: teal/purple phase markers, completion badges, phase descriptions/actions/numbers,
  subsection headings/guides and staggered mint bars. The saved current phase opens initially.
- Connected all 21 subsection bars to their corresponding form headings with scrolling,
  heading focus and return focus. Preserved phase toggling, Contact RM, Start/Next/Close,
  the prerequisites reader, saved completion semantics and all existing form fields.
- Portaled phase forms above the shell so the sidebar cannot cover their controls, keeping
  the existing 80vw/90vh dimensions and header/footer rules. Scoped the solid-teal Start button
  to these panels. Narrow layouts retain visible phase names in a horizontally scrolling
  track and stack labelled subsection rows. Fixed flex sizing to prevent inner content clipping.
- Verified `npx eslint src` (zero errors, one existing Profile effect-dependency warning),
  an isolated production build, and fixture-based Chrome checks at 1672×941, 1366×768,
  768×1024 and 390×844, plus collapsed sidebar. All 21 form-section links, 60 subsection
  pointer hit tests, keyboard/return focus, native Start/Next/Close clicks, modal layering
  and bounds, RM contact/missing contact, legal scroll gates and saved/submitted states pass.
  Both document and dashboard content-scroller widths fit at every size; no browser runtime exceptions.
- Report: `/tmp/cosmosis-client-timeline-browser-report.json`; screenshots:
  `/tmp/cosmosis-client-timeline-{desktop,laptop,tablet,mobile}.png`, corresponding
  `-nine-sections.png` variants, `-desktop-form.png` and `-mobile-form.png`.
  Client/user data APIs were intercepted with local fixtures; no live database writes or deployment.
  The isolated preview used a dummy localhost MongoDB URI; native audit beacons could not
  connect to that database, so audit persistence was not verified by these UI checks.
  Form persistence and independent subsection completion remain existing limitations.

### 21 Oct — compact supervisor Clients rows and single-line actions
- Restored 55px desktop client rows and reserved a 300px Actions column for all four buttons
  on one line. Status/Progress/type widths stay predictable; longer name/assignment values
  display an ellipsis with a full native title and remain available in Info.
- Narrow labelled records give Actions the full row width. Phone remains removed only for
  supervisors; the fixed-size Info modal and other role tables retain their behavior.
- Verified exact 55px desktop/laptop rows, one-line action buttons at five layouts and no
  horizontal overflow, including 60 native button hit tests. Isolated build and ESLint pass
  (same two existing warnings); full values remain available through titles and Info.

### 21 Oct — stable Clients info modal and supervisor table fit
- Fixed the Clients Info dialog at 640px high (capped by available viewport space) and up to
  1200px wide within the dashboard content stage. Long remarks scroll through the body without
  growing the card; title/actions remain visible and narrow screens stack information sections.
- Removed Phone only from the supervisor Clients table and updated its search hint. Scoped
  fixed columns, wrapping values/actions and labelled records on narrow screens retain all
  remaining information without horizontal overflow. Client phone forms/details and the RM
  table retain Phone. Verification is recorded in the latest handoff.

### 21 Oct — scheduled onboarding details modal fit
- Applied the company modal's wider content-stage layout to RM Scheduled Onboarding details,
  with a 1200px maximum width, a 640px/available-viewport height cap and visible header/footer.
  Scoped compact rows, wrapping credentials/location values and stacked narrow-screen sections
  keep all details reachable through the body scrollbar. Company height remains 760px.
- Verified ESLint (zero errors, two existing warnings) and an isolated production build.
  Responsive layout and credential/edit-action browser results are recorded in the handoff.

### 21 Oct — consistent dashboard page headings
- Standardized every role's main dashboard/page title to 32px and #59638f through shared
  shell tokens. Updated dashboard heroes (including Superadmin Dashboard), list/table pages,
  Profile Overview and Client Onboarding, removing responsive size overrides.
- Verified ESLint (zero errors, two existing warnings) and an isolated production build.
  Browser verification of title styles and responsive wrapping is recorded in the handoff.

### 21 Oct — company modal fit and loading refinements
- Widened Add/Edit Company to a 1200px maximum, capped height at 760px and the available
  viewport, and anchored the overlay within the dashboard content stage under the top bar.
  Company form sections now use two columns on wide screens, with compact controls and a
  scrollable body between a persistent header/footer; responsive stacking preserves access.
- Reduced shared dashboard loading minimum from 2000ms to 1200ms without shortening pending
  data loads. Reused the shared dark-gray token, removed Loading dots and replaced the
  partial dashed logo trail with one uniform 1.8px circular line.
- Verified ESLint (zero errors, two existing warnings) and an isolated production build.
  Browser fixtures and final layout/timing results are recorded in the latest handoff.

### 20 Oct — all role dashboards and navigation redesign
- Rebuilt RM, supervisor, client and superadmin overview layouts from the four supplied design PNGs, with responsive cards, SVG charts, activity tables, quick actions and progress rings.
- Extracted the support sheet backgrounds into `public/images/dashboard-theme/`; rebuilt the common sidebar/header, account controls and mobile navigation. Corrected sidebar label casing and the Supervisors typo.
- Preserved live scoped API data and replaced random/hardcoded metrics. Added real derived client activity to the RM Notifications page and kept unavailable reporting/health data explicit.
- Added shared `pages/dashboard/` primitives/styles/data helpers. Preserved onboarding/form/modal constraints and non-home list-page branding. See the latest handoff above for verification and current limitations.

### 20 Oct — dashboard cleanup AbortError fix
- Replaced abort-driven cleanup in SuperAdmin, Supervisor, RM, Client and Notifications loaders with effect-local active guards on all asynchronous state updates. This removes the reported cleanup error trigger and prevents obsolete response/error/loading updates.
- Preserved independent Superadmin request failures and added a supervisor loader catch for unexpected failures. In-flight network requests may complete after navigation; inactive effects ignore them.
- Verified 25 controlled lifecycle cases, 12 targeted browser cases (zero browser errors/unhandled rejections), isolated production build and ESLint (zero errors, two existing warnings). See latest handoff for fixture coverage and limitations.

### 20 Oct — consistent status capsules application-wide
- Dashboard badges reuse ModalKit StatusPill and its original palette. Shared semantic mappings keep In Progress green, Under Review violet, pending/hold/demo amber, scheduled/registry blue, negative states red and phase/progress slate.
- Removed the RM orange review override, restored fully rounded semibold dashboard capsules, migrated demo/request capsules and corrected the client modal percentage to slate. Existing correct list/submission/onboarding capsules remain on the same original colors.
- Verified rendered capsule colors and desktop/mobile layouts across all four role dashboards, production build and ESLint (zero errors, two existing warnings).

### 20 Oct — one Poppins typeface across the application
- Removed the dashboard/sidebar/header/chart Arial overrides and made headings and native form controls inherit the modal's Poppins typeface. Moved the shared font variable to `<html>` for consistent inheritance throughout the app.
- Updated public mobile navigation, onboarding information/legal text, modal credential text and unused template font declarations. Existing normal-through-bold weights, font sizes and modal size constraints remain in place.
- Verified production build, ESLint (zero errors, two existing warnings), and actual browser platform fonts at 1672×941, 1366×768 and 390×844. Dashboard/sidebar/control/chart/modal text renders Poppins Regular, Medium, SemiBold and Bold. Allowed mobile header capsules to wrap to prevent overflow with the wider font; a focused 390px recheck passes. Report: `/tmp/cosmosis-font-browser-results.json`.

### 20 Oct — reliable logout navigation and session cleanup
- Await cookie cleanup before requesting a fresh `/login` document; prevent repeated logout
  calls and competing auth redirects. Failed cleanup retains authentication and allows retry.
- Allow the exact logout endpoint with missing/expired tokens, expire the root-path cookie
  explicitly, and ignore obsolete initial session-check effects.
- Verified seven real API cases and nine browser cases across four roles and both account
  menus, including delayed/duplicate requests, failed cleanup/retry, reload/back and protected
  navigation. Zero document errors or runtime errors; ESLint and isolated build pass.
  The original 404 was not independently reproduced; see the latest handoff for limits.

### 13–15 Oct (committed) — registry, scheduling, onboarding status
- **Approval workflow & registry**: `ClientProfile.status` extended; pages `ApprovalsPage`, `UnderReviewPage`, `RegistryPage`, `ClientInfoModal`, `clientStatusShared.js`; `POST/PATCH /api/clients/registry`; credentials email (`sendCredentialsEmail`, `clientRegistrationEmail`); middleware rules updated.
- **Scheduled onboarding**: `parseSchedule`, `credentialCrypto`, `dispatchScheduledOnboardings`, `api/clients/scheduled`, `api/cron/dispatch-scheduled`, `ScheduledPage`, `ScheduledDetailsModal`, `scheduling/*` (location list, time-zone utils, modal). Login blocks inactive clients.
- **Onboarding status page** (`OnboardingStatusPage` + `onboardingstatus.css`): expandable rows, progress, status menu, timeline detail.
- **Client onboarding form**: `PrerequisitesModal` + legal content (Phase 0), updates to phases 1/3/4/5, charges/terms PDFs.

### 16 Oct — dashboard, modal and login redesigns (committed)
Production-build fixes: lint errors in `dashboardshell.js`, `dashboarddetailssection.js`, `ScheduleOnboardingModal.js`; `/dashboard` wrapped in `<Suspense>`; `api/demo-users` marked `force-dynamic`.
1. **Onboarding status UI**: status dropdown z-index/blink fix (`.onbs-item:has(.onbs-status-list){z-index:30}`).
2. **Submissions section** (RM + supervisor + client): see §6 — password gate, accordion with plus button (soft-green circle, dark-green plus), phase rows with tick / "Completed at" / sub-section count / "Still in progress", view modal; client variant with Notify RM / Edit placeholders; client sidebar entry; `/api/clients/me` allowed for clients in `middleware.js` (also fixed the client onboarding page silently falling back to defaults).
3. **Modal kit + modal redesign** (§9a) across the RM and supervisor dashboards.
4. **Application-wide button/capsule restyle** (§9): global `dash-btn-*`, `STATUS_COLORS`, pagination, profile buttons, report/log buttons, onboarding modal buttons; Edit buttons and then all green buttons = soft green; phase capsules = slate-soft.
5. **Client Dashboard page** (new, `ClientDashboard.js`): welcome header + the four status cards moved out of the Onboarding page; Onboarding page shows the progress timeline (progress card on top, "Before You Begin" removed). At this stage phase circles were all green; the later submission-status change below gives pending phases red styling and submitted phases green styling.
6. **Bug fix**: `Phase1PersonalDetails.js` `AdviserBlock` crashed (`companyName` undefined) — now receives `companyName`.
7. **Client onboarding phases 1–6 restyled** (§9b) with verified-identical modal sizes; Phase 0 untouched.
8. **Login page redesign + toasts** (§9c); removed files: `logintopsection.js`, `loginmidsection.js`, `topsectiontextcontainer.js`, `midsectionleftpart.js`, `midsectionloginformbottomline.js`, `changepasswordform.js`, `backbuttonlogin.js`; added `loginhero.js`, `loginicon.js`, `notifs/logintoast.js`; rewrote `login.css`, `loginform.css`, `loader.css`, `notifs.css`, `loginpagedata.json`.
9. `public/images`: added `example_modal_1..5.png`, `new_log_screen.png`, `login back ground.png`, `login-bg.webp`.

The earlier dashboard/login changes are committed, including `2b12ab6`; the onboarding
accordion and phase actions are included in `17d080a`. Check current Git state rather than
treating historical work as uncommitted.

### 16 Oct — client onboarding phase accordion
- Client phases 1–6 expand inline to show only their own subheadings, replacing direct modal opening from the phase nodes. Layout follows `onboarding_detail_timeline.jpg` and expands/collapses with the RM timeline's animation timing. The initial all-green presentation was subsequently replaced by the red/green submission states below; full forms are accessible through Start Phase N.
- Phase 0 keeps its existing legal reader. Existing phase form components and modal dimensions are unchanged.
- Phase controls now provide explicit audit titles and accessible accordion state. The current onboarding step remains separate from the phase being viewed.
- Verified with ESLint (0 errors, 4 existing warnings), an isolated production build, and a fixture-based browser preview at 1440×900, 1104×792 and 375×812. Checked all phase headings, open/close animation, rapid toggles, keyboard controls, reduced motion and the unchanged prerequisite reader.

### 16 Oct — phase actions and submission status colours
- Added Contact RM and Start Phase N before each panel's pale phase number; Start reopens the matching existing full phase form, preserving the modal size constraints.
- Client timeline and subsection bars now show pending phases in red (dotted tracks, cross icons) and submitted phases in green (solid tracks, tick icons). Status follows recorded phase submission, not viewing/starting a form.
- `/api/clients/me` now includes safe contact details for the assigned RM, with role and tenant checks. Missing contact disables the compose action.
- Verified ESLint (0 errors, 4 existing warnings), isolated production build, 10 mocked API checks and browser checks at 1440×900, 1104×792 and 375×812. All six Start actions, mailto addressing, Next/close/focus, submission states and collapsed-panel focus exclusion passed. Original modal width/height limits and header/footer dimensions were preserved.

---

## 11. Known issues, risks and TODO (read before shipping)

**Security (fix first)**
1. **Resolved 14 Dec 2026:** `/api/register` requires an active persisted Super Admin and is no longer in `PUBLIC_PATHS`. Offline and real localhost checks reject anonymous privilege escalation.
2. **`db_credentials.txt` and `cookies.txt` are tracked in git.** Treat any secret in them (and in git history) as compromised: rotate, `git rm --cached`, add to `.gitignore`.
3. `/api/demo-users` returns `passwordHash` for demo users (superadmin-only through middleware). Strip the hash.
4. The staff Submitted Information/Documents pass key gates are **UI gates only**; authorized detail reads through `/api/client-onboarding` and `/api/client-documents` do not require a pass-key proof. `/api/clients` exposes safe summaries/progress rather than saved form answers. `api/login` returns different errors for unknown user vs bad password (user enumeration).
5. `middleware.js` uses prefix matching (`/api/log` also matches `/api/logs`; handlers re-check roles).

**Functional gaps**
- **Resolved 18 Dec 2026:** ordinary form fields, subsection/phase completion, saved submissions and final answer/document snapshots now persist through the protected onboarding API. Phase 6 uploads persist through the private Drive API; legacy GridFS uploads remain readable to authorized ongoing clients/staff.
- Drive production cleanup requires hosting `CRON_SECRET` plus deployment of the daily schedule in
  `vercel.json`. Higher cleanup volumes need more frequent bounded runs. Google variables are local;
  hosting environment, OAuth publishing policy and deployed large-file behavior need verification.
- Subsection completion is tracked independently. Before final submission, editing an earlier answer invalidates affected later completion while preserving its saved answers. Final submission seals the form for verification.
- Completed clients can use submitted information **Edit** to open saved phases. Submitted changes validate all phases and atomically update the PDF before returning to IM verification, which closes both submitted pages until completion again; supporting uploads remain read-only. Recorded phase completions now create IM report tasks and CO notifications. Contact Investment Manager opens an email compose window; automatic external mail/push delivery remains separate.
- Only `individual` onboarding exists; joint/corporate/trust show "coming soon".
- The generic row-details modal and Logs filters still use the old look (§9a). Compliance Officer and Investment Manager Notifications share recorded activity and phase report events with persisted per-account Read/Unread state. IM internal delivery also includes granular client activity and Compliance permission/team/decision events. Client/platform inbox delivery and external email/push notifications remain absent.
- Scheduled emails need the external cron (§8) — without it they are only sent when someone loads the client list. Not deployed yet.
- `OnboardingStatusPage`: phase capsules use slate `#eceff7` / `#6d7692`; In progress uses green `#e3f8f2` / `#17b89b`. Awaiting-registry and Scheduled share blue.
- JSON file name typo `homaepagedata.json`. Current full-source lint has zero warnings/errors;
  the Profile loader's old hook warning was resolved with identity-scoped reads on 22 Dec.
- Client onboarding reports now persist for RM/CO through `/api/client-reports`. Platform-wide reports and system health/compliance/session metrics still have no backend; home dashboards show unavailable health values.

**User-requested upcoming work (recorded 16 Oct; implement when directed)**
- Onboarding persistence was completed on 18 Dec 2026; unsupported account types remain separate follow-ups.
- Client/Compliance internal notification types, dashboard title toasts and bell previews were completed on 30 Dec 2026. External email/push delivery and client/platform inboxes remain separate follow-ups.
- Complete the superadmin audit trail for user clicks, including user name, date/time and clicked button title; build on the existing logger.
- The four role dashboard redesigns were completed on 20 Oct using the supplied images (latest handoff above).

## 12. How to verify changes (what has worked here)

- Completed-client visibility: against the isolated preview with external Playwright
  `NODE_PATH`, run `BASE=http://localhost:3101 node scripts/check-completed-client-visibility-browser.cjs`.
  Mixed completed/operational fixtures exercise both staff roles and desktop/mobile, live row
  and open-reader removal, Records' separate pass keys/information/documents/report history,
  dashboard tables and retained historical notification messages. The existing Records and
  onboarding-report-history browser suites use the inline Portfolio/notification readers.
- Dashboard readers/alerts: `node scripts/check-dashboard-notification-feed.cjs` (7 isolated
  server/normalization groups), and against the isolated localhost preview with external
  Playwright `NODE_PATH`, `BASE=http://localhost:3101 node scripts/check-dashboard-readers-browser.cjs`
  (46 groups). Existing internal notification (14), phase notification (5) and onboarding
  verification (33) browser suites now intercept the safe global feed and cover the shared
  UI. Guide fixtures also intercept `/api/notifications`; six new Portfolio/alert images
  are included in the role guide integrity checks.
- Internal notifications: `check-client-activity-notifications.cjs` (16 offline groups),
  `check-internal-notification-producers.cjs` (19), `check-internal-notifications.cjs` (18),
  plus document-storage, existing phase/report, team and onboarding suites. The isolated
  browser checks are `check-client-activity-browser.cjs` (6),
  `check-internal-notifications-browser.cjs` (10) and `check-phase-notifications-browser.cjs`
  (4); they use invented strict API interception. Replay and retention/scoping details:
  [docs/internal-notifications.md](docs/internal-notifications.md).
- Document reader: isolated dummy-config localhost preview, external Playwright `NODE_PATH`,
  `BASE=http://localhost:3101 node scripts/check-document-viewer-browser.cjs` (28 groups),
  `check-im-access-browser.cjs` (9) and `check-onboarding-report-history-browser.cjs` (15).
  The existing verification and client submitted-access browser suites cover the shared
  reader's report history and lifecycle gates. Document guide capture commands retain their
  existing `ONLY=documents`/role settings with the updated sidebar selectors.
- Onboarding report history: `node scripts/check-onboarding-report-history.cjs` exercises real
  lifecycle/phase/history handlers with isolated model/provider doubles; `node scripts/check-phase-notifications.cjs`
  covers stable receipt identities, authorization, concurrent retries and UI adaptation. Browser:
  `scripts/check-onboarding-report-history-browser.cjs`, `scripts/check-phase-notifications-browser.cjs`
  and the updated Records browser suite, using only dummy-config isolated localhost previews and
  external Playwright `NODE_PATH`. Replay details: `docs/onboarding-report-history.md`.
- `npx eslint src` (0 errors expected) and a production build **in a temp copy** — never run `next build` inside the repo while `next dev` is running (they share `.next` and the dev server breaks with `_document`/webpack-cache errors; fix = stop dev, `rm -rf .next`, restart).
  `rm -rf /tmp/cosmos-build && mkdir /tmp/cosmos-build && tar --exclude=.next --exclude=node_modules --exclude=.git -cf - . | tar -xf - -C /tmp/cosmos-build && ln -s "$PWD/node_modules" /tmp/cosmos-build/node_modules && (cd /tmp/cosmos-build && npx next build)`
- Visual checks: copy the repo to `/tmp/cosmos-preview`, delete `src/middleware.js` there, stub `api/me`, `api/clients`, `api/clients/me`, `api/login`, `api/log` with fixed JSON, run `npx next dev -p 3101`, then use the browser tools or headless Chrome (`/opt/google/chrome/chrome --headless=new --window-size=W,H --screenshot=out.png <url>`). Stop only the preview PIDs when done and delete the temp dirs.
- User Guide screenshots (`scripts/user-guide/`): start a preview copy as above (no `src/middleware.js`; the
  scripts intercept all `/api/**` themselves, so the dummy `.env.local` is enough), install `playwright-core`
  and `sharp` outside the repo (e.g. `/tmp/shots`), then
  `NODE_PATH=/tmp/shots/node_modules BASE=http://localhost:3101 CHROME_PATH=/usr/bin/google-chrome [ONLY=a,b] node scripts/user-guide/generate-screenshots.cjs`
  (rewrites `public/images/user-guide/*.webp`; set `OUT` to write elsewhere, `ONLY` to run some sections). Copy changed source to the preview copy first. Fixtures live in `fixtures.cjs` — fake data only.
- Complete RM guide screenshots use `generate-rm-screenshots.cjs` (220 WebP assets), with `ROLE=rm`,
  `NODE_PATH` pointing to external `playwright-core`/`sharp`, and `BASE` pointing only to an isolated copy.
  Set `GUIDE_JWT_SECRET` to that preview's dummy `JWT_SECRET` to keep middleware enabled; all API data
  still comes from fixture interception. `ONLY=clients,registry,scheduled` (or other section names) limits
  regeneration; `OUT` changes the destination. Then run `node scripts/check-rm-user-guide.cjs` plus the
  existing localization checker. Do not use real accounts/credentials or live APIs for screenshot writes.
- Client guide screenshots: isolated preview `BASE`, its dummy `GUIDE_JWT_SECRET`, external
  Playwright/sharp `NODE_PATH`, then `node scripts/user-guide/generate-client-screenshots.cjs`.
  Client fixtures intercept all API requests, including document tabs; generated client images are
  served from `OUT` so guide screenshots can include earlier captures before copying to the preview.
  Onboarding/upload captures retain their draft persona; the two submitted-page captures use a
  validated completed persona so they pass the current lifecycle gate.
  Run `node scripts/check-client-user-guide.cjs` and `node scripts/check-localization.cjs` afterward.
- Client submitted-page access: isolated localhost preview `BASE` (never port 3000), external
  Playwright `NODE_PATH`, then `node scripts/check-client-submission-access-browser.cjs`.
  It checks blocked notices, direct URLs, completed information/documents, live viewer removal
  and initial status loading with invented, strictly intercepted data. The existing
  `BROWSER_SCOPE=client node scripts/check-onboarding-verification-browser.cjs` also covers
  form amendments, PDF retries/history, re-verification and mobile modal/status layouts.
- Report-only screenshots: `ROLE=rm` or `ROLE=supervisor`, preview `BASE` and dummy
  `GUIDE_JWT_SECRET`, then run `node scripts/user-guide/generate-client-report-screenshots.cjs`
  with external Playwright/sharp `NODE_PATH`. Report endpoint regression checks:
  `node scripts/check-client-reports.cjs` (entirely mocked DB/auth plus in-memory Mongoose schema).
- Saved onboarding: `node scripts/check-onboarding-persistence.cjs` exercises real handlers,
  contract and Mongoose schema with isolated DB/auth/provider doubles (24 cases); run
  `node scripts/check-saved-submissions.cjs` for seven saved-value/progress/scoping regressions.
  `node scripts/reset-sample-onboarding.cjs` is a read-only inventory by default; the authorized
  one-time sample cleanup was already applied on 15 Dec. Do not reapply it to newly entered data.
- `node scripts/check-localization.cjs` verifies all translation files are included in the runtime
  catalog and each phrase resolves in all nine languages, along with source/interpolation checks.
- Team assessment backend checks: `node scripts/check-team-assessments.cjs` exercises real handlers,
  validation and schema against isolated DB/auth doubles, including leadership/tenant restrictions,
  retained history and concurrent retry-safe assessment/note writes. No live DB or network access.
- Document backend checks: `node scripts/check-document-storage.cjs` (68 offline cases) and
  `node scripts/check-company-storage.cjs` (34 company configuration/encryption/authorization cases).
  Officer access: `node scripts/check-company-document-access.cjs` (13 offline cases) and
  `node scripts/check-officer-document-assignments.cjs` (29 offline cases, including concurrent scope changes).
  Localhost company lifecycle: `node scripts/check-company-storage-http.cjs` (7 groups; temporary
  invented records only). Real Drive
  and MongoDB verification: `node scripts/check-google-drive-live.cjs` creates/deletes invented test
  data only, leaving the configured root and existing clients intact. Setup:
  `node scripts/setup-google-drive.cjs --company-id=<company-id>`; monitoring: Super Admin
  `GET /api/storage/status?companyId=<company-id>`.
  Named-layout maintenance: `node scripts/reorganize-drive-documents.cjs` plans read-only;
  add `--apply` to organize existing app-owned Drive documents and synchronize shared-manager copies.
- Team assessment screenshots: `ROLE=rm` or `ROLE=supervisor`, isolated preview `BASE`, external
  Playwright/sharp `NODE_PATH`, then `node scripts/user-guide/generate-team-assessment-screenshots.cjs`.
  It enables `TEAM_ASSESSMENT_GUIDE=1` to render a fictitious led team and saved assessments; the default
  guide fixtures preserve the existing member persona. Every API call is intercepted.
- The Google Fonts request can fail in sandboxes (build retries and still passes).
- Before restyling any phase modal, measure `.onb-modal` width/height, header and footer at 1920×1080, 1440×900 and 1104×792 and compare after.
- Keep `data-log-title` attributes when moving buttons; keep inputs' `required`/handlers when restyling forms.
