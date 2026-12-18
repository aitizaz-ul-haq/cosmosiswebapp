# Completed onboarding, filled PDF and verification

The client's final Phase 6 submission validates all six phases and their supporting document ownership, generates **Filled Onboarding Form.pdf**, and atomically saves the final snapshot/PDF binding with lifecycle status `awaiting_verification`. Submitted answers and supporting uploads are then read-only. Clients retain access to Submitted Information, Submitted Documents and the PDF.

The Verification entry sits in the Onboarding dropdown for Investment Managers and Compliance Officers. It lists Awaiting verification and Completed clients within the reader's existing scope. Verify reuses the six Submitted Information phase viewers and the existing document viewer. Compliance Officers can review and open a `mailto:` addressed to the assigned manager; it does not send a message automatically. Shared managers can review, but only the currently assigned active Investment Manager can complete verification.

Complete opens the report interface with all six submitted phases, supporting documents, the filled form and required final remarks. Saving records an immutable **Final Onboarding Report** and changes the client status to `completed` and onboarding state to `approved`. The report remains accessible under the Completed filter. Client status/type APIs cannot reopen submitted or completed forms.

## PDF and storage

- The PDF uses A4 pages and three columns, with field labels above values. Each phase starts a new page and continues onto more pages as needed. Subsection headings remain within their phase; they do not create separate phase documents.
- Every defined field is rendered. Unselected options are visible; unused conditional fields remain blank and marked Not applicable. Values come from the immutable submitted snapshot. Long values continue with their field label and phase heading rather than being clipped.
- Local Poppins Regular/SemiBold TTF files and their OFL license live in `public/fonts/onboarding-pdf/`. Server output tracing includes these assets for submission, verification and PDF routes.
- Client-uploaded files continue to use the existing Google Drive/legacy read providers. The application-generated PDF is an immutable private `FilledOnboardingPdf` MongoDB artifact, not an upload fallback or a public filesystem file. Its metadata is bound at `onboardingForms.completedSnapshot.filledFormDocument`; document lists/counts/storage totals include it once.
- Artifact bytes are hidden by default. The PDF endpoint authorizes the active account and current profile/document scope, and requires the artifact ID and snapshot fingerprint to match the current saved binding. It supports GET, HEAD, byte ranges, inline viewing and `download=1`.
- Existing completed submissions still stored as `ongoing` are treated as Awaiting verification when their final snapshot and saved phases are complete. Their PDF is generated and bound on the first authorized PDF read or final verification, without reopening the client form.

## API and persistence

| Endpoint | Behavior |
| --- | --- |
| `PATCH /api/client-onboarding` | Client-only; final phase completion generates the PDF before the profile compare-and-swap. Revision, lifecycle, type and exact supporting uploads must still match at commit. |
| `GET /api/client-onboarding/pdf?profileId=…` | Protected generated PDF. Client owns the profile; Investment Manager is assigned/shared; Compliance Officer has primary or explicitly granted document-company access. |
| `HEAD /api/client-onboarding/pdf?profileId=…` | Same authorization and private headers; no PDF response body. |
| `GET /api/onboarding-verification` | Staff-scoped queue summaries and saved final-report snapshots. No client form answers in the list. |
| `GET /api/onboarding-verification?profileId=…` | Scoped verification details, phases/documents metadata, manager contact and final report. Form answers remain in the existing protected onboarding detail endpoint. |
| `POST /api/onboarding-verification` | Assigned Investment Manager only; `{profileId, revision, remarks, requestId}`. Validates the final snapshot against saved forms and supporting document bindings. |

`ClientProfile.onboardingVerification` is hidden by default and embeds the report identity, request UUID, actor/client name snapshots, server timestamps, submitted revision, six phase completion records, document metadata/private links and final remarks. Report persistence and lifecycle completion are one atomic profile update. There is no report edit/delete endpoint.

The completion compare-and-swap checks the current profile/company/client, assigned manager, lifecycle, account type, form revision, exact final snapshot, exact uploads and absence of an existing report. A unique partial index on company/author/request UUID protects cross-profile replay; identical retries return the existing report. Status changes and uploads racing final submission cannot re-open or append to the submitted record.

## Verification and current limits

Replay offline checks from the repository root:

```bash
node scripts/check-onboarding-completion.cjs
node scripts/check-onboarding-verification.cjs
node scripts/check-filled-onboarding-pdf.cjs
node scripts/check-onboarding-persistence.cjs
node scripts/check-document-storage.cjs
node scripts/check-saved-submissions.cjs
node scripts/check-client-reports.cjs
node scripts/check-company-document-access.cjs
node scripts/check-officer-document-assignments.cjs
```

These use invented records and isolated providers/models; PDF rendering tests also use `pdftotext` and `pdftoppm` for extraction/visual evidence. Browser fixtures, rendered samples and build/check logs are retained in `/tmp/cosmosis-onboarding-completion/`.

The Poppins PDF font supports the application's English/Latin data and accented characters, including its nine translated UI language alphabets. Arabic/CJK data needs a font fallback before that broader script coverage can be promised. A failed profile compare-and-swap can leave a private, unreachable generated artifact row; blind TTL deletion is deliberately avoided because it could delete a currently bound PDF. Reference-aware orphan cleanup remains future work. No production deployment or live client-data migration is part of this change.
