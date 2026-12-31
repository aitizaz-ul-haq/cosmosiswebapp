# Investment Manager access control

Compliance Officer → **Management → IM Access Control** lists all Investment Managers in the officer's own company, including inactive accounts. **Permissions** opens the latest saved settings for that IM. Edit the switches and choose **Save Changes**; **Cancel** discards the draft.

The table identifies each Investment Manager by Name and Email, followed by Profile activation, separate Submitted information access, Submitted documents access, Download submitted data and Add clients columns, and Actions. A tick means the saved permission is enabled; a dash means disabled, with accessible Enabled/Disabled labels. Profile activation retains its Active/Inactive badge. Permission ticks show the configured settings independently of activation, so inactive accounts can still have enabled permission flags. The displayed columns support the existing search/filter controls and update after confirmed saves or visible refresh. Narrow screens scroll within the table.

| Control | Effect when switched off |
| --- | --- |
| Profile activation | Blocks IM login and authenticated API requests from existing IM sessions. |
| Submitted information access | Blocks saved onboarding answers and submitted-information viewers. |
| Submitted documents access | Blocks submitted document lists, files and previews. |
| Download submitted data | Blocks application download requests and attachment-only file responses; disables Open Document in New Tab and hides the PDF toolbar in the application viewer. |
| Add clients | Disables Add Client and rejects client creation through both supported creation APIs. |

All four `User.imPermissions` flags default to enabled for existing and new IMs; `User.isActive` controls activation. The controls are independent: downloading a document also requires its data access. Filled onboarding PDFs contain both submitted answers and document information, so they require both data permissions. Final IM verification also requires both; report remarks and Records lists remain available without exposing saved answers or disabled document content.

The application permits private inline previews when download permission is off. Download controls are application permissions, not a way to prevent someone from capturing content they can already view. Unsupported attachment-only formats and legacy external previews cannot open through the restricted viewer.

The active IM account is read from MongoDB on every authenticated API request; permissions are checked again by the sensitive handlers. JWT claims cannot restore a disabled account or a permission removed by Compliance. The IM interface refreshes account access on focus, visibility changes and a 15-second visible interval. A refresh unmounts revoked protected content and open viewers, closes a revoked Add Client form, and redirects a deactivated session to login. Requests already served before a permission change cannot be recalled.

`GET /api/users/im-access` returns safe own-company IM summaries. `GET ?id=` loads one current IM. `PATCH` accepts only `{id, revision, isActive?, imPermissions?}` with boolean settings. A persisted active Compliance Officer is required; other roles, other companies and non-IM targets are rejected. Hidden `imAccessRevision` supports optimistic concurrency, including legacy revision zero. A stale save returns 409 and the modal requires a reload. Server audit records retain the officer, target, before/after permissions and saved revision. No password, role, company or document grants can be changed through this endpoint.

Legacy `/api/users` account mutations restrict IMs to their own assigned client accounts, preventing a manager from changing staff credentials to bypass these controls. Resetting an assigned client's password additionally requires both data permissions. Basic contact edits and initial registration of approved clients retain their existing workflow. Normal self-service account settings retain their separate endpoints.

Verification uses isolated in-memory API tests, strictly intercepted localhost browser fixtures, lint, localization/guide checks and an isolated dummy-config production build. No live account settings or client records are changed by these checks. Test scripts:

```sh
node scripts/check-im-access-core.cjs
node scripts/check-im-data-access.cjs
NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 node scripts/check-im-access-control-browser.cjs
NODE_PATH=/tmp/cosmosis-im-access-tools/node_modules BASE=http://localhost:3101 node scripts/check-im-access-browser.cjs
```

Use an isolated localhost preview with the browser fixture's dummy JWT secret; install `playwright-core` outside the repository and set `NODE_PATH` to that installation. The Compliance suite checks the table, five switches, persistence, cancel, retries and stale-edit recovery in light desktop and dark mobile views. Set `CAPTURE_GUIDE=1` on that suite to refresh `public/images/user-guide/im-access-list.webp` and `im-access-permissions.webp`. The IM suite checks permission enforcement and live revocation in the affected pages and viewers.
