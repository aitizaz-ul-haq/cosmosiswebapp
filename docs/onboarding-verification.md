# Completed onboarding, filled PDF and verification

The client's final Phase 6 submission validates all six phases and supporting document ownership, generates **Filled Onboarding Form.pdf**, and atomically saves the final snapshot/PDF binding with lifecycle status `im_verification` (**IM verification**). Existing `awaiting_verification` records and complete legacy `ongoing` snapshots are read as the same IM stage. The client **Submitted Information** and **Submitted Documents** pages open only when the lifecycle status is **Completed**. During either review stage they show the corresponding review notice; supporting uploads remain read-only after submission. Normal draft answers and Phase 6 uploads remain available through Onboarding while onboarding is in progress.

The **IM Verification** / **Compliance Verification** page in each staff Onboarding menu has a separate queue: Investment Managers see IM-stage clients in their assigned/shared scope, and Compliance Officers see only clients at `compliance_verification` in their own company. During the IM review the compliance queue is empty for that client. The assigned active Investment Manager reviews the six submitted phases, supporting documents and filled form, enters required **IM verification remarks**, and chooses **Verify**. Shared managers retain read-only review. This saves the revision-bound IM review and advances the client to **Compliance verification**; it does not complete onboarding.

The Compliance Officer uses the same review interface, sees the saved IM remarks, enters required **Compliance verification remarks**, and chooses **Verify** in the bottom-right footer (or **Close** to leave without saving). The server verifies the previous IM decision still matches the submitted revision and submission date, revalidates the forms/document snapshot, and atomically saves an immutable **Final Onboarding Report** with lifecycle `completed` and onboarding state `approved`. The report retains both reviewers' original identity/name, timestamps and remarks. Existing historical one-stage reports remain readable without inventing a compliance decision. Completed clients appear only in the two staff roles' **Records** client table. They leave the operational Clients, Onboarding Status, Reports, Submitted Information and Submitted Documents client lists and home dashboard client rows; aggregate counts, charts and notification history retain their existing data. In Records, **View information** and **View docs** open the corresponding section directly in the wide **Portfolio** reader with its separate pass-key check, and **Portfolio** provides all three Information, Documents and Reports groups. Reports opens the complete dated staff history, including creation remarks, compliance decisions, phase reports and both verification stages; the existing final report remains available inside. See [Onboarding report history](onboarding-report-history.md) for the report ledger, mandatory phase tasks and notifications.

Newly recorded phase completions require an assigned-IM phase completion report before final IM verification. The client can continue subsequent phases while the IM reports; the verification window exposes pending tasks. Compliance review/approval decisions also require their own saved remarks. Historical completed records do not acquire invented past phase obligations.

Completed clients can edit submitted answers through Submitted Information → View → Edit. Submitted forms use explicit **Save Changes** rather than autosave or Auto Fill. Moving between subsections saves a changed valid subsection; Cancel, the close cross and Escape discard unsaved changes. A save validates all six resulting phases, stages a verified private Drive version and commits the new answers, snapshot, revision and PDF binding through the existing publication journal. It retains 100% completion, clears and archives an existing IM review, archives any final report with its original PDF, and returns the client to **IM verification**. Both submitted pages then show review notices until onboarding is completed again. Exact prior snapshots/reviews are included in the compare-and-swap, so concurrent staff approval cannot be overwritten. Generic client status/type APIs cannot reopen submitted or completed forms.

The client Onboarding page displays a centered status message over the blurred page during On hold, Cancelled, IM verification, Compliance verification and Completed states. **Submitted Information** and **Submitted Documents** reuse the same On hold and Cancelled messages, icons and contact action, and show review notices during IM/Compliance verification. Other incomplete states explain that submitted records become available after completion. Blocked submitted pages do not mount their private information/document views. The sidebar stays usable and **Contact Investment Manager** opens an addressed email composer. Status and contact remain available through the existing lightweight own-profile endpoint; on-hold/cancelled clients still receive no saved answers/uploads from the sealed endpoints. Shared form/read/upload APIs retain their existing authorization because the active onboarding form and Phase 6 upload workflow also use them.

## PDF and storage

- The PDF follows `Cosmosis_Onboarding_Redesign.pdf`: white A4 portrait pages, 45-point side margins, embedded Poppins Regular/Semibold, neutral text, thin field baselines and square lavender section strips with a green edge. Values use 10.5-point text; labels, metadata and notes are never smaller than 9.5 points. Content-aware rows and ruled tables replace the old uniform field cards.
- A company-led cover has a single-line **Client Onboarding Form** title, the recorded UTC submission date, client identity, the small Cosmosis logo and **Generated by Cosmosis**. Later pages have the company's logo in the header and a centred Cosmosis footer logo. Images retain their aspect ratio and colours. Missing optional company artwork falls back to the company name; a configured logo that cannot be verified causes a retryable failure before any saved answers or PDF binding changes.
- `pdfBranding.js` loads only the authorized profile's company metadata and the existing private, pinned, ownership-checked logo bytes. PNG/JPEG embed directly; WebP converts to PNG through the existing Next runtime codec. Metadata-only cache checks avoid logo media reads. Production tracing includes both fonts, their license, the Cosmosis artwork and codec files.
- `pdfModel.js` maps the immutable submitted snapshot and stable field IDs into ten logical sections. Holder details are grouped; NCI, US status, advisers, wealth, assets, liabilities, income, expenditure, investment experience, product warnings and attachments use tables. All applicable fields survive, including unanswered fields. No, zero, Unanswered and conditionally Not applicable remain distinct. Money formatting preserves currencies and decimal strings without calculating totals or converting amounts.
- All agreements, suitability notices, complete selected risk questions/options, the eight full product warnings and certification requirements are retained. Entry-only examples, placeholder guidance, redundant legends and unselected options are omitted. Signature records remain labelled typed text, with each holder's actual recorded signature, printed name and date kept together. Submitted file presence is labelled Submitted and never implies certification.
- Page 2 is a measured table of contents with clickable destinations; each section also has a PDF bookmark. Buffered page layout discovers the real section pages before final contents and sequential **Page X of Y** footers are populated. Long answers and tables continue at the same readable sizes, with repeated table headers. There is no twelve-page limit. Extremely long account display names use a compact username on the cover/running metadata and retain the full name in a paginated personal-details block.
- Local Poppins Regular/Semibold TTF files and their OFL license live in `public/fonts/onboarding-pdf/`. The export remains a selectable, searchable completed PDF; the live forms, validation, navigation and signature entry representation are unchanged.
- The current **Filled Onboarding Form.pdf** lives in the assigned client's Google Drive folder beside the other documents. Its file ID stays the same when answers change. Immutable versions live in that folder's private **Onboarding Form History** subfolder, so older final reports retain their exact PDFs. No public permissions or sharing invites are created.
- `FilledOnboardingPdf` retains only version metadata, checksums and company/client/profile/connection/file/folder references in MongoDB. New generation never writes PDF bytes there. `FilledOnboardingPdfState`, keyed by profile ID, records the stable current Drive ID and publication journal. The descriptor at `onboardingForms.completedSnapshot.filledFormDocument` is counted once in document lists/storage totals.
- The protected PDF endpoint authorizes the current account and profile/document scope, checks the committed artifact binding and verifies Drive ownership/folder/connection/size/checksums. Healthy already-published PDFs support concurrent HEAD/full/range reads without acquiring a publication writer lease. Fresh checks cover the authoritative saved binding, idle committed journal, pinned connection, immutable version and stable current file ownership/name/folder/version/checksums. Missing, misplaced or altered files belonging to that client retain the serialized repair path; a foreign-owned file is never a repair target. Actual first publication, changed bindings and recovery still use the existing serialized journal. It supports GET, HEAD, byte ranges, inline viewing and `download=1`. Warm HEAD/current synchronization uses provider metadata without downloading PDF media. Reads never silently fall back to MongoDB or another storage provider.
- Renderer version 3 includes the redesigned document, rendered account/company names and company-logo revision/checksum/type in cache identity. An authorized GET/HEAD or final verification upgrades an older binding. Original report-bound PDFs remain byte-for-byte historical versions and do not require current company artwork. Account contact settings remain separate from the legal onboarding answers; editing those answers regenerates the form PDF through the protected amendment save.
- Existing completed submissions still stored as `ongoing` appear as IM verification when their snapshot and saved phases are complete. A valid submitted form uses the same explicit amendment flow, while generated-document upgrades leave its saved answers unchanged.

The shared Document Viewer uses the available viewport height, with compact client/file identity, MIME type, size, submission date and fallback guidance beneath the title. Its gray PDF area fills the remaining space and starts in whole-page fit at normal browser zoom. Header/footer actions remain visible on desktop and mobile. This presentation is shared by clients, Investment Managers and Compliance Officers, including current and historical verification-document views. File links and permissions are unchanged.

## API and persistence

| Endpoint | Behavior |
| --- | --- |
| `PATCH /api/client-onboarding` | Client-only; final submission and submitted-answer amendments generate the PDF before the profile compare-and-swap. Amendments also match the exact prior snapshot/report and archive an existing final report atomically. |
| `GET /api/client-onboarding/pdf?profileId=…` | Protected generated PDF. Client owns the profile; Investment Manager is assigned/shared; Compliance Officer has primary or explicitly granted document-company access. |
| `HEAD /api/client-onboarding/pdf?profileId=…` | Same authorization and private headers; no PDF response body. |
| `GET/HEAD /api/client-onboarding/pdf?profileId=…&reportId=…` | Authorized original PDF bound to that current/archived final report; later answers, account names and renderer upgrades do not rewrite its bytes. |
| `GET /api/onboarding-verification` | Role-specific pending queue: assigned/shared IM-stage clients for managers; company compliance-stage clients for officers. No client form answers in the list. |
| `GET /api/onboarding-verification?records=1` | Completed clients within the same role/company/assignment scope, with saved final-report snapshots. |
| `GET /api/onboarding-verification?profileId=…` | Scoped verification details, phases/documents metadata, manager contact and final report. Form answers remain in the existing protected onboarding detail endpoint. |
| `POST /api/onboarding-verification` | `{profileId, revision, remarks, requestId}`; the persisted actor role determines the stage. Assigned active IM saves required IM remarks and advances to compliance; an active primary-company CO saves required compliance remarks and completes onboarding. Validates the final snapshot against saved forms and supporting document bindings at both stages. |

`ClientProfile.onboardingImVerification` and `onboardingImVerificationHistory` are hidden by default and store revision/submission-bound original IM decisions and archived decisions. `ClientProfile.onboardingVerification` is hidden by default and embeds the report identity, request UUID, actor/client name snapshots, server timestamps, submitted revision, six phase completion records, document metadata/private links and both review stages (the embedded `imVerification` snapshot and final author/remarks for compliance). `onboardingVerificationHistory` retains earlier immutable reports after amendments and appears as `previousReports` in the scoped verification response. Report persistence and lifecycle completion are one atomic profile update. There is no report edit/delete endpoint.

Drive publication and the MongoDB profile update are coordinated by a durable per-profile journal. New versions are uploaded at preallocated IDs and read back for SHA-256 verification. The lease serializes current-file replacement and the profile compare-and-swap. A known failed commit restores the actual saved version at the same current file ID; an uncommitted first publication retires its deleted ID before retrying. A lost database acknowledgement is checked against the saved binding. No possibly active lease is automatically stolen. A `repair_required` journal can recover on a later authorized operation; an abandoned active worker requires all source workers to be stopped before explicitly calling `recoverFilledOnboardingPdfCurrent({profile,force:true})` from maintenance code.

Existing generated PDFs are migrated with `node scripts/migrate-filled-onboarding-pdfs-to-drive.cjs`. Its default mode is a read-only metadata inventory. `--apply` uploads each version, verifies exact readback and ownership, synchronizes the currently bound file, then removes only the generated PDF's MongoDB `bytes` field with a scoped compare-and-swap. Immutable metadata, legal answers, uploaded documents and report history remain intact. Repeating the command verifies and reuses the same stored Drive references.

The 21 December migration moved both existing Test Client Four versions to Drive and removed both MongoDB binaries. The current 26-page file is beside the client's other documents. Revision 43 and the whole saved form/status/upload/report state were verified unchanged. The final native inventory reports two Drive-backed versions and zero rows with `bytes`; private migration and live-check evidence is under `/tmp/cosmosis-pdf-drive/`.

Each verification compare-and-swap checks the current profile/company/client, assigned manager, lifecycle, account type, form revision, exact final snapshot, exact uploads, prior IM decision and absence of an existing report. Separate unique partial indexes on company/author/request UUID protect current IM and final decisions against cross-profile replay; archived request checks prevent replay after amendments. Identical retries return the original saved stage or report. Status changes and uploads racing final submission cannot re-open or append to the submitted record.

## Verification and current limits

Replay offline checks from the repository root:

```bash
node scripts/check-onboarding-completion.cjs
node scripts/check-onboarding-verification.cjs
node scripts/check-filled-onboarding-pdf.cjs
node scripts/check-filled-onboarding-branding.cjs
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

These use invented records and isolated providers/models. PDF rendering checks use Poppler for text/font/geometry checks and independently inspect destinations, bookmarks and font sizes. A regenerated invented joint-client sample and its provenance are in `artifacts/onboarding-redesign/`; its test-only logo fixture is extracted unchanged from the supplied design proof. PDF redesign evidence and build/check logs are retained in `/tmp/cosmosis-onboarding-redesign/`; earlier workflow/browser evidence remains in `/tmp/cosmosis-onboarding-completion/`.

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
Set `BROWSER_SCOPE=staff` or `BROWSER_SCOPE=client` to run the respective checks alone.
`node scripts/check-onboarding-records-browser.cjs` with the same `NODE_PATH`/`BASE` also checks
Records eligibility, 10-row pagination, selected-client submission links and pass-key gates, final
report access, distinct status colours and Clients action order for both roles.

This covers phase/document review, PDF preview, required remarks, retry identity, saved report
names, staff role restrictions, keyboard focus, mobile/dark layout, submitted edits, failed-save
preservation, Cancel, amended PDFs and earlier report/PDF access.

`node scripts/check-filled-onboarding-drive-live.cjs --apply` exercises the real configured Drive and database using invented users/forms/documents, verifies same-file updates and original report PDFs, then deletes only its tracked test resources. It does not change existing client answers or uploads.

The Poppins PDF font supports English/Latin data and accented characters, including the nine UI language alphabets. Arabic/CJK needs a font fallback. A failed commit can leave an unreferenced private Drive version/metadata row; reference-aware orphan cleanup remains future work. Blind TTL deletion could remove a still-referenced report PDF and is not used. No production deployment is part of this change.
