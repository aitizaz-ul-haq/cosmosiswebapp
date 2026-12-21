# Completed onboarding, filled PDF and verification

The client's final Phase 6 submission validates all six phases and their supporting document ownership, generates **Filled Onboarding Form.pdf**, and atomically saves the final snapshot/PDF binding with lifecycle status `awaiting_verification`. Clients retain access to their saved information, documents and PDF. Supporting uploads stay read-only after submission.

Clients can edit submitted answers through Submitted Information → View → Edit or the Onboarding timeline. Submitted forms use explicit **Save Changes** rather than autosave or Auto Fill. Moving between subsections saves a changed valid subsection; Cancel, the close cross and Escape discard unsaved changes. A save validates all six resulting phases, stages a verified private Drive version and updates the same current Drive file before committing the new answers, snapshot, revision and PDF binding. A publication journal serializes changes and restores the saved version if the profile update fails. Successful changes retain 100% completion and return the form to Awaiting verification.

The Verification entry sits in the Onboarding dropdown for Investment Managers and Compliance Officers. It lists Awaiting verification and Completed clients within the reader's existing scope. Verify reuses the six Submitted Information phase viewers and the existing document viewer. Compliance Officers can review and open a `mailto:` addressed to the assigned manager; it does not send a message automatically. Shared managers can review, but only the currently assigned active Investment Manager can complete verification.

Complete opens the report interface with all six submitted phases, supporting documents, the filled form and required final remarks. Saving records an immutable **Final Onboarding Report** and changes the client status to `completed` and onboarding state to `approved`. The report remains accessible under the Completed filter. A later client amendment archives that report and its original PDF before requiring a new review; Verify displays these earlier reports separately from the current answers. Generic client status/type APIs cannot reopen submitted or completed forms.

## PDF and storage

- The PDF uses A4 pages and three columns, with field labels above values. Every field box measures **169.09 × 112 points**. Long answers and option lists use additional boxes of that same size. Each phase starts a new page and continues onto more pages as needed. Subsection headings remain within their phase.
- Agreements, instructions, suitability statements, field guidance, examples, table legends and product risk warnings from the actual forms appear beside their phases/subsections. `formExplanations.js` preserves the form wording and company-name templates; `check-form-explanations.cjs` checks parity against all six source components.
- Every defined field is rendered. Unselected options are visible; unused conditional fields remain blank and marked Not applicable. Values come from the current committed submitted snapshot. Long values continue with their field label and phase heading rather than being clipped.
- Option captions match the form, including experience year ranges and investment percentages. Saved final reports display the client name captured at completion, including in their nested phase/document viewers.
- Local Poppins Regular/SemiBold TTF files and their OFL license live in `public/fonts/onboarding-pdf/`. Server output tracing includes these assets for submission, verification and PDF routes.
- The current **Filled Onboarding Form.pdf** lives in the assigned client's Google Drive folder beside the other documents. Its file ID stays the same when answers change. Immutable versions live in that folder's private **Onboarding Form History** subfolder, so older final reports retain their exact PDFs. No public permissions or sharing invites are created.
- `FilledOnboardingPdf` retains only version metadata, checksums and company/client/profile/connection/file/folder references in MongoDB. New generation never writes PDF bytes there. `FilledOnboardingPdfState`, keyed by profile ID, records the stable current Drive ID and publication journal. The descriptor at `onboardingForms.completedSnapshot.filledFormDocument` is counted once in document lists/storage totals.
- The protected PDF endpoint authorizes the current account and profile/document scope, checks the committed artifact binding and verifies Drive ownership/folder/connection/size/checksums. It supports GET, HEAD, byte ranges, inline viewing and `download=1`. Warm HEAD/current synchronization uses provider metadata without downloading PDF media. Reads never silently fall back to MongoDB or another storage provider.
- Renderer version 2 includes the layout/explanatory changes in cache identity along with the rendered account name/company name. An authorized GET/HEAD or final verification upgrades an older binding. Account contact settings remain separate from the legal onboarding answers; editing those answers regenerates the form PDF through the protected amendment save.
- Existing completed submissions still stored as `ongoing` appear as Awaiting verification when their snapshot and saved phases are complete. A valid submitted form uses the same explicit amendment flow, while generated-document upgrades leave its saved answers unchanged.

## API and persistence

| Endpoint | Behavior |
| --- | --- |
| `PATCH /api/client-onboarding` | Client-only; final submission and submitted-answer amendments generate the PDF before the profile compare-and-swap. Amendments also match the exact prior snapshot/report and archive an existing final report atomically. |
| `GET /api/client-onboarding/pdf?profileId=…` | Protected generated PDF. Client owns the profile; Investment Manager is assigned/shared; Compliance Officer has primary or explicitly granted document-company access. |
| `HEAD /api/client-onboarding/pdf?profileId=…` | Same authorization and private headers; no PDF response body. |
| `GET/HEAD /api/client-onboarding/pdf?profileId=…&reportId=…` | Authorized original PDF bound to that current/archived final report; later answers, account names and renderer upgrades do not rewrite its bytes. |
| `GET /api/onboarding-verification` | Staff-scoped queue summaries and saved final-report snapshots. No client form answers in the list. |
| `GET /api/onboarding-verification?profileId=…` | Scoped verification details, phases/documents metadata, manager contact and final report. Form answers remain in the existing protected onboarding detail endpoint. |
| `POST /api/onboarding-verification` | Assigned Investment Manager only; `{profileId, revision, remarks, requestId}`. Validates the final snapshot against saved forms and supporting document bindings. |

`ClientProfile.onboardingVerification` is hidden by default and embeds the report identity, request UUID, actor/client name snapshots, server timestamps, submitted revision, six phase completion records, document metadata/private links and final remarks. `onboardingVerificationHistory` retains earlier immutable reports after amendments and appears as `previousReports` in the scoped verification response. Report persistence and lifecycle completion are one atomic profile update. There is no report edit/delete endpoint.

Drive publication and the MongoDB profile update are coordinated by a durable per-profile journal. New versions are uploaded at preallocated IDs and read back for SHA-256 verification. The lease serializes current-file replacement and the profile compare-and-swap. A known failed commit restores the actual saved version at the same current file ID; an uncommitted first publication retires its deleted ID before retrying. A lost database acknowledgement is checked against the saved binding. No possibly active lease is automatically stolen. A `repair_required` journal can recover on a later authorized operation; an abandoned active worker requires all source workers to be stopped before explicitly calling `recoverFilledOnboardingPdfCurrent({profile,force:true})` from maintenance code.

Existing generated PDFs are migrated with `node scripts/migrate-filled-onboarding-pdfs-to-drive.cjs`. Its default mode is a read-only metadata inventory. `--apply` uploads each version, verifies exact readback and ownership, synchronizes the currently bound file, then removes only the generated PDF's MongoDB `bytes` field with a scoped compare-and-swap. Immutable metadata, legal answers, uploaded documents and report history remain intact. Repeating the command verifies and reuses the same stored Drive references.

The 21 December migration moved both existing Test Client Four versions to Drive and removed both MongoDB binaries. The current 26-page file is beside the client's other documents. Revision 43 and the whole saved form/status/upload/report state were verified unchanged. The final native inventory reports two Drive-backed versions and zero rows with `bytes`; private migration and live-check evidence is under `/tmp/cosmosis-pdf-drive/`.

The completion compare-and-swap checks the current profile/company/client, assigned manager, lifecycle, account type, form revision, exact final snapshot, exact uploads and absence of an existing report. A unique partial index on company/author/request UUID protects cross-profile replay; identical retries return the existing report. Status changes and uploads racing final submission cannot re-open or append to the submitted record.

## Verification and current limits

Replay offline checks from the repository root:

```bash
node scripts/check-onboarding-completion.cjs
node scripts/check-onboarding-verification.cjs
node scripts/check-filled-onboarding-pdf.cjs
node scripts/check-form-explanations.cjs
node scripts/check-onboarding-amendments.cjs
node scripts/check-drive-pdf-storage.cjs
node scripts/check-filled-onboarding-pdf-journal.cjs
node scripts/check-filled-onboarding-pdf-migration.cjs
node scripts/check-onboarding-persistence.cjs
node scripts/check-document-storage.cjs
node scripts/check-saved-submissions.cjs
node scripts/check-client-reports.cjs
node scripts/check-company-document-access.cjs
node scripts/check-officer-document-assignments.cjs
```

These use invented records and isolated providers/models; PDF rendering tests also use `pdftotext` and `pdftoppm` for extraction/visual evidence. Browser fixtures, rendered samples and build/check logs are retained in `/tmp/cosmosis-onboarding-completion/`.

The repeatable browser checks use the actual dashboard with strictly intercepted fixture APIs.
Start an isolated application copy on a localhost port other than 3000 with a dummy
`MONGODB_URI` and `JWT_SECRET`, install `playwright-core` outside this checkout, then run:

```bash
NODE_PATH=/tmp/cosmosis-browser-tools/node_modules \
BASE=http://127.0.0.1:3101 \
BROWSER_FIXTURE_JWT_SECRET=isolated-completion-fixture-secret-20261221 \
node scripts/check-onboarding-verification-browser.cjs
```

Use the isolated copy's exact dummy JWT secret and set `CHROME_PATH` if Chrome is elsewhere.
This covers phase/document review, PDF preview, required remarks, retry identity, saved report
names, staff role restrictions, keyboard focus, mobile/dark layout, submitted edits, failed-save
preservation, Cancel, amended PDFs and earlier report/PDF access.

`node scripts/check-filled-onboarding-drive-live.cjs --apply` exercises the real configured Drive and database using invented users/forms/documents, verifies same-file updates and original report PDFs, then deletes only its tracked test resources. It does not change existing client answers or uploads.

The Poppins PDF font supports English/Latin data and accented characters, including the nine UI language alphabets. Arabic/CJK needs a font fallback. A failed commit can leave an unreferenced private Drive version/metadata row; reference-aware orphan cleanup remains future work. Blind TTL deletion could remove a still-referenced report PDF and is not used. No production deployment is part of this change.
