# Google Drive document storage — implementation and verification

Reviewed 14 December 2026 against the supplied **Cosmosis – Google Drive Document Storage Integration** document, then updated for the requested company/manager/client folder organization and shared-manager copies.

## Readiness

The storage implementation passes local automated checks, the production build, and live tests using invented documents only. Google authentication works and the configured private `Cosmosis Documents` root is accessible. Capacity at verification was **5,368,709,120 bytes (5 GiB)**, with **5,366,053,257 bytes available**; quota values change with account usage.

Deployment still requires the private environment variables below. In particular, `CRON_SECRET` is absent from the current local configuration. `vercel.json` now declares a daily cleanup job; it only becomes active after production deployment with that secret configured. The deployed Vercel application's large upload/download behavior has not been tested from this workspace.

## Behavior and scope

- New document bytes go to Google Drive. MongoDB stores metadata, folder references, upload sessions and cleanup records. Files are not permanently written to the application filesystem.
- Legacy GridFS uploads remain readable and are not migrated or deleted. Existing Drive documents can be reorganized in place without changing their file IDs or application links.
- The private folder hierarchy is `Cosmosis Documents / Company name [company ID] / Investment Manager name [manager ID] / Client name [client ID] / Documents`. Documents sit directly inside each client's folder; category remains metadata. Names come from current company/account records, and immutable IDs keep identical names separate. MongoDB unique claims and preallocated Drive IDs prevent duplicate folders under concurrent requests. Renaming accounts updates folder labels instead of creating new trees.
- The assigned manager's folder holds the canonical document. Each active same-company shared manager receives a physical copy in their own folder for that client. These copies consume additional Drive quota but do not duplicate the logical document in Cosmosis. This uses [Drive's preallocated-ID copy support](https://developers.google.com/workspace/drive/api/guides/create-file) for retry-safe server-side copies. No Google sharing invites or public permissions are created.
- Upload completion and assignment/sharing changes try to synchronize folder placement immediately. Failed copies/moves retain durable pending state for retry. Reconciliation also checks current names/assignments and removes managed copies no longer needed after unsharing, reassignment, replacement or document deletion. Every removal verifies the current profile and remote ownership markers; current canonical document IDs are retained during reorganization.
- OAuth access tokens refresh on the server. Tokens and resumable session URLs never enter frontend responses, logs or public sharing links. Users access documents through their Cosmosis session without signing into Google.
- Authentication, active account, company, client ownership and current Investment Manager assignment/sharing are enforced by the document APIs. Read authorization also checks remote file metadata against the persisted relationship.
- Upload validation checks size, extension, content signatures, SHA-256 and folder/owner bindings. The supported limit remains **20 MiB per file**. Files above **3 MiB** use resumable requests capped at 3 MiB; final chunks may be smaller. This stays below Vercel's default request limit and follows Google's chunk rules. See [Vercel limits](https://vercel.com/docs/functions/limitations) and [Google resumable uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
- File GET responses stream from the provider and support byte ranges. HEAD returns metadata without a body. `?download=1` requests an attachment. PDF/image/text preview behavior and existing screens are preserved.
- Replacement uploads a new version before atomically updating the document record, retaining the original metadata and compliance notes in `documents.history`. Superseded Drive bytes are subsequently reconciled. Legacy original bytes are retained.
- Deletion is available only for an owning client with ongoing onboarding and a Drive document. It records durable cleanup intent before changing the profile and attempts immediate remote deletion; failures remain retryable by reconciliation.
- Storage quota is available to active Super Admin accounts through an API, with warning thresholds at 80%, 90% and 95%. New edit/delete buttons and a quota dashboard were not requested by the original document.

## API reference

| Endpoint | Method | Access and behavior |
|---|---|---|
| `/api/client-documents` | GET | Compliance Officer company documents; Investment Manager assigned/shared clients |
| `/api/client-documents/mine` | GET | Active client's own documents; ongoing status is required for mutations |
| `/api/client-documents/upload` | POST | Client-only; multipart for small files, JSON initialization for resumable files |
| `/api/client-documents/upload/[id]` | GET / PUT / DELETE | Owning client only: resume status, bounded chunk upload, cancellation |
| `/api/client-documents/file/[id]` | GET / HEAD | Protected metadata and streaming; supports range reads and `download=1` |
| `/api/client-documents/file/[id]` | DELETE | Own ongoing Drive document only; legacy documents are preserved |
| `/api/storage/status` | GET | Active Super Admin only; quota and safe connection status |
| `/api/storage/reconcile` | POST | Active Super Admin only; run bounded folder/mirror synchronization and cleanup manually |
| `/api/cron/reconcile-documents` | GET | Bearer `CRON_SECRET`; bounded folder/mirror synchronization and cleanup, no user session required |

Replacement uses `replaceStorageId` in the existing multipart or JSON upload API. The JSON initialization fields are `uploadId` (UUID), `name`, `sizeBytes`, `sha256`, optional `category` and optional `replaceStorageId`. For multipart uploads send `file`, `uploadId`, optional `category` and optional `replaceStorageId`. The ordinary frontend upload transport preserves the existing design and does not expose replacement/deletion controls.

## Database changes

| Model | Additions |
|---|---|
| `ClientProfile` | Provider/file/folder/manager IDs, trusted pending folder during moves, company/client/uploader, category/status/version/hash, approval/compliance/history, layout pending/check/error state and placement lease; default provider remains GridFS for legacy records |
| `StorageFolder` | Unique folder claim, Drive folder ID, readable name, parent/company/manager/client/category and readiness state |
| `DocumentUploadSession` | Unique company/client/upload UUID and storage ID; primary manager, expected hash, progress, private session URL, lease, expiration and replacement references |
| `StorageCleanup` | Unique durable Drive deletion task, owner/profile references, status, attempts and safe error code |
| `StorageReplica` | Unique canonical-file/manager claim and preallocated physical copy ID; tenant/client/profile/storage/folder bindings, source version, state, attempts, lease and settled TTL |

TTL only applies to records settled through persistence or cleanup. Pending reconciliation records are not automatically erased. Models initialize their required unique indexes when used; no migration of existing upload bytes is required.

## Files introduced by the integration

- `src/lib/storage/googleDriveStorage.js`, `documentCategories.js`, `documentProvider.js`, `reconcileDocuments.js`, `documentPlacement.js`.
- `src/lib/documentUploads.js` and `src/lib/clientDocumentUpload.js`.
- `src/models/StorageFolder.js`, `DocumentUploadSession.js`, `StorageCleanup.js`, `StorageReplica.js`.
- `src/app/api/client-documents/upload/[id]/route.js`.
- `src/app/api/storage/status/route.js`, `storage/reconcile/route.js`, `cron/reconcile-documents/route.js`.
- `scripts/setup-google-drive.cjs`, `check-google-drive-live.cjs`, `check-document-storage.cjs`, `reorganize-drive-documents.cjs`, `lib/load-server-module.cjs`.

Existing files modified: `ClientProfile.js`, `clientDocuments.js`, the upload and file routes, `ClientDocumentUploads.js`, middleware, and the package manifest/lockfile to include `googleapis`.

The named-folder update additionally changes client assignment/sharing PATCH to synchronize placement, and excludes the internal placement lease from `/api/clients/me` responses. Reads accept both the recorded and trusted pending parent during a move, keeping private file URLs usable after interrupted moves or reassignment.

## Existing Drive documents

Run `node scripts/reorganize-drive-documents.cjs` for a read-only count/assignment plan. Add `--apply` to move the application's existing Drive documents into the named hierarchy and create shared-manager copies. It uses metadata and server-side copies without downloading real document contents. Re-running is idempotent. Legacy GridFS uploads and unrelated Drive files are excluded; old empty category folders are retained rather than deleting folders that might hold unrelated files. Names and credential values are not printed by the script.

This review fixed the offline test loader's relative-import mocks and lint errors in three maintenance scripts, added cleanup/cron regression coverage, added `vercel.json`, and updated this report and `agent.md`. No production document behavior or frontend layout needed alteration.

A subsequent Phase 6 runtime fix removes cleanup-triggered cancellation of the read-only document-list request, matching the other guarded loaders in this application. Late responses are discarded after unmount/account changes. Actual upload requests still cancel during cleanup; upload operation state is invalidated first. This fixes the reported development `AbortError` without changing the form design or Drive APIs.

That fix passed targeted ESLint, the seven transport checks, and six isolated Chromium lifecycle cases: Strict Mode close/reopen, small/chunked upload cancellation, previous-account responses/errors arriving after new-account data, and role changes. The chunked case sends no further chunk after close. There were no page errors, unhandled rejections or Next runtime overlays. The original overlay did not reproduce in native baseline Chromium, but its read-abort trigger was observed before the patch and eliminated afterward. All browser APIs used invented fixtures; the isolated preview was stopped and removed.

The shared Submitted Documents viewer received the same lifecycle correction for text-preview GET and PDF-preview HEAD requests, covering clients, Investment Managers and Compliance Officers. Late preview success/error responses are ignored. Text preview streams are still cancelled and their reader locks released when no longer needed; the 200,000-character display limit remains. An audit found no other explicit read-fetch AbortControllers in the document paths. Actual upload and notification-write cancellation is retained.

Targeted lint and 11 additional fixture-only Chromium checks pass: text/PDF close and document switching for all three roles, both preview retry flows, a late previous-document HTTP error, the text display limit and pending-reader cancellation. No read-signal aborts, page errors, unhandled rejections or runtime overlays occurred. Native baseline Chromium recorded the previous abort trigger without reproducing the host-specific overlay. The isolated preview was removed; real documents were untouched.

## Verification results

| Check | Result |
|---|---|
| `node scripts/check-document-storage.cjs` | **49 passed**, offline; real route/service/model code with isolated auth/DB/Drive doubles |
| Browser upload transport | **7 passed**, mocked requests: small/large upload, lost response, authoritative offset, abort, invalid offset and stalled progress |
| `node scripts/check-google-drive-live.cjs` | **12 check groups passed**, real Google Drive and MongoDB, invented test data only |
| `node scripts/setup-google-drive.cjs`, twice | **Passed**; same root ID both times, no environment-file changes |
| Full source and integration maintenance-script ESLint | **0 errors**; one existing `ProfilePage.js` hook dependency warning |
| Isolated `npm run build` | **Passed**; existing non-fatal `/api/logs` dynamic-render diagnostic and Browserslist notice |

The live run verified authentication/quota, all category folders, cross-instance concurrent folder idempotence, PDF/PNG upload, same-name isolation, MongoDB metadata round trips, protected provider metadata, full and range reads, replacement/version metadata, deletion, 3 MiB resumable chunks/status recovery and cleanup after an invented failed metadata write. All **five tracked dummy files**, their synthetic company hierarchy/cache records and dummy profile were removed; cleanup reported **zero failures**. The application root was retained. No real client document content was read.

Security checks cover unauthenticated/wrong-role/inactive accounts, cross-company/other-client reads, manager assignment/sharing, private owner/folder metadata, invalid/spoofed content, expired upload sessions, concurrent requests, lost database acknowledgments, revoked-token and rate/quota errors, safe error redaction, and active-file preservation during cleanup. These are scoped integration checks, not an application-wide security audit.

## Deployment steps

1. Configure the existing application environment variables, including `MONGODB_URI` and `JWT_SECRET`, in the intended Vercel environment.
2. Configure server-only `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` and `GOOGLE_DRIVE_FOLDER_ID`. Copy private values using the hosting settings or a secret manager; do not add a `NEXT_PUBLIC_` prefix or commit them. `.env.local` is not deployed automatically.
3. Configure a strong random **`CRON_SECRET`** in Vercel Production. The checked-in daily cron uses `GET /api/cron/reconcile-documents` at `0 0 * * *` UTC (approximately 05:00 Asia/Karachi). Vercel sends the bearer secret to the production endpoint after deployment. Daily cadence works within Hobby scheduling limits; exact start time may vary within the hour. See [securing Vercel cron jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs) and [cron scheduling limits](https://vercel.com/docs/cron-jobs/usage-and-pricing).
4. Deploy the application, verify `/api/storage/status` as an active Super Admin, then verify one authenticated reconciliation invocation and inspect its `failed`/`deferred` and `placements` counts. The daily job processes bounded batches of up to 25 placement profiles, 25 replica candidates, 25 upload sessions and 25 deletion tasks per invocation; larger workloads need a suitably frequent scheduler or manual bounded runs. A failed invocation does not remove its durable retry records.
5. Verify a synthetic upload above 4.5 MB, preview, full download and byte-range read on the deployed host. Local stream verification does not prove hosting runtime, time limit, proxy or plan behavior.

For a fresh root configuration, run `node scripts/setup-google-drive.cjs` in a private server environment with the three OAuth variables. It tests authentication/quota, creates or reuses `Cosmosis Documents`, and writes only its ID to `.env.local` while preserving other settings. Re-running with the configured root does not create a second folder.

No new Google Cloud setup was needed for the tested credentials. Before production, confirm the OAuth consent application's publishing/refresh-token policy in Google Cloud; this console state cannot be verified through the storage API. Keep the authorized `drive.file` scope. Reauthorization is necessary if the current refresh token is later revoked or expires. See [Google refresh-token expiration](https://developers.google.com/identity/protocols/oauth2#expiration).

Existing application release blockers listed in `agent.md` §11 remain separate, including the public registration endpoint accepting a requested role and tracked credentials. This storage review did not change those routes or rotate account credentials.
