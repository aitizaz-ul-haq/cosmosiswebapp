# Company-specific Google Drive storage

Implementation report for the supplied **Cosmosis – Company-Specific Google Drive Storage Implementation** request.

## Result

Nemesis Asset Management now uses a company-owned, encrypted Google Drive configuration. Its existing Google account (`alternativeemailfortesting438@gmail.com`), root folder, four documents, four shared-manager copies, file/folder IDs and private application links were preserved. Ownership verification found no foreign-company documents or conflicting references. No existing document was moved, deleted or re-uploaded by this migration.

Future companies can register without storage or connect their own Google Drive through the existing Super Admin company forms. Runtime document operations select a company's protected connection; there is no fallback to Nemesis or to global refresh-token/root variables.

## Configuration and encryption

Global server configuration remains:

| Variable | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID` | Shared Google OAuth application client ID |
| `GOOGLE_CLIENT_SECRET` | Shared OAuth application secret; never sent to the frontend |
| `STORAGE_ENCRYPTION_KEY` | Private 32-byte base64 or hexadecimal key for token encryption |
| `MONGODB_URI`, `JWT_SECRET` | Existing database and application authentication settings |
| `CRON_SECRET` | Existing authenticated reconciliation schedule; still needs deployment configuration |

A secure encryption key was generated in ignored `.env.local` without printing its value. Google refresh tokens use AES-256-GCM with a fresh 12-byte nonce, authentication tag, and additional authenticated data bound to both company ID and storage connection ID. Ciphertext cannot be decrypted after changing either binding or modifying its encrypted bytes.

The encryption key must be the **same private value on every server that accesses this database**. Configure it securely in Vercel before deploying the refactor. Do not regenerate or rotate it without explicitly re-encrypting existing credentials.

`GOOGLE_REFRESH_TOKEN` and `GOOGLE_DRIVE_FOLDER_ID` were removed from `.env.local` only after live document operations and localhost checks passed. Their values now reside in the protected connection (token encrypted; root stored as metadata). The migration was then repeated using MongoDB configuration rather than those environment variables.

## Schema changes

| Model | Changes |
|---|---|
| `Company` | Safe `documentStorage` summary: provider, connection ID, verified account email/ID, root, status, quota, warnings, current Cosmosis usage and check dates. Internal configuration revision is hidden and excluded from DTOs. |
| `StorageConnection` | Immutable company/account/root/layout identity; hidden encrypted refresh token and credential revision; connection status, quota and monitoring metadata. Unique Google account ownership and one current connection per company. Historical connections remain addressable by ID. |
| `ClientProfile.documents.uploads/history` | `storageConnectionId` pins each Drive document to its original account. Existing GridFS records retain their provider and remain readable. |
| `DocumentUploadSession` | Current and replaced connection pins keep upload recovery and old-version cleanup on the correct account. |
| `StorageFolder`, `StorageReplica`, `StorageCleanup` | Connection pin ensures cached folders, physical mirrors and cleanup tasks cannot resolve through another company's credentials. |

Ordinary company responses use explicit safe serializers. Neither plaintext tokens, ciphertext, credential revisions nor internal configuration revisions appear in company API responses.

Connection statuses are `not_configured`, `connected`, `disconnected`, `authentication_expired`, `storage_full` and `connection_error`.

## Existing company interfaces

The existing Add Company and Edit Company forms include **Document Storage Configuration**. The provider is Google Drive; administrators enter the company Google email and a masked refresh token obtained with the existing shared OAuth application. Root name defaults to Cosmosis Documents; generated root ID and connection status are read-only. For configured accounts, account identity/root remain pinned rather than allowing an implicit account migration.

Editing never pre-fills the refresh token. A replacement exists only as the administrator's temporary draft and is cleared on close, successful update, company change or account change. It is excluded from click-audit payloads and browser persistence.

Actions are Test Connection, Update Refresh Token, Refresh Storage Information, Reconnect Google Drive and Disconnect Google Drive. Test results are previews: they do not overwrite credentials or make a saved disconnected account appear connected. Existing-token authentication failures refresh the safe persisted status. Invalid replacement tokens preserve the working configuration and its status.

Company registration without storage succeeds and explains that uploads remain unavailable until connected. If credentials are supplied, they are validated before company creation. An exceptional storage-save failure after company creation returns a safe warning, leaving the company available for configuration through Edit.

Quota metrics distinguish actual Google account capacity/usage from tracked current Cosmosis documents and shared copies. Historical or pending-cleanup files can still occupy Google space outside the displayed current-document total. Unknown/pooled limits remain unavailable rather than being shown as zero. Warnings cover 80%, 90%, 95%, storage full and expired authentication. No new sidebar or separate Storage Management dashboard was introduced.

## API changes

| Endpoint | Behavior |
|---|---|
| `POST /api/companies` | Active Super Admin only; optional storage draft, safe company result; registration without storage supported |
| `GET /api/companies` | Safe company DTOs; ordinary users are limited to their persisted company membership |
| `PATCH /api/companies?id=...` | Existing company details; storage credentials are handled by the dedicated API, never ordinary PATCH |
| `DELETE /api/companies?id=...` | Requires active Super Admin; does not delete Drive files or protected storage credentials |
| `GET /api/companies/[id]/storage` | Active Super Admin only; safe persisted configuration/status |
| `POST /api/companies/[id]/storage` | `connect`, `reconnect`, `update_token`, `test`, `refresh`, `disconnect` actions |
| `POST /api/storage/test-connection` | Protected draft validation, verified Google email/account identity, quota and idempotent root creation/reuse |
| `GET /api/storage/status?companyId=...` | Protected company-scoped quota/status; no global account default |
| Existing upload/file/reconciliation APIs | Same application URLs and designs, now routed through stored company/connection pins |

Storage configuration changes are audited using company/connection IDs and action names, without credentials. Invalid JSON, unsupported input and authorization failures return sanitized responses.

An existing security issue allowed public `/api/register` calls to request a Super Admin role. This route now requires an active, persisted Super Admin, and its public middleware bypass was removed so it cannot bypass the new configuration protections.

## Routing, folders and historical references

`getDriveStorage({companyId, storageConnectionId?})` loads protected configuration, decrypts its token and returns an independent OAuth/Drive client. Cached instances are keyed by tenant, immutable connection identity and credential version. A token update never mutates an OAuth client shared by other companies.

Uploads resolve the current company through authenticated account/profile relationships and pin their connection. Viewing, HEAD checks, streaming/ranges, downloads, replacement, deletion, folder lookup, mirrors and reconciliation use the authorized document's company and stored connection. Missing or disconnected configuration returns an actionable error; it never selects another account. Historical documents continue using their original connection after an explicit active-connection change.

Nemesis retains its existing `manager-client-v2` hierarchy and shared-manager copies. Future companies default to `client-category-v1`: their independent root contains client ID folders and document-category folders. Repeated tests and concurrent folder requests reuse claimed IDs instead of duplicating folders.

Legacy remote file metadata without a connection marker is accepted only with the ownership-verified MongoDB pin and existing company/client/profile/storage bindings. Newly uploaded files include the marker. Missing or modified ownership data does not authorize cleanup; a durable task is retained for review/retry. A missing individual file does not mark an otherwise healthy company account as disconnected.

Account/root identity is immutable during ordinary credential updates. A replacement token must verify as the same Google account. A different account/root is rejected with an explicit migration-required response, preserving existing references. Disconnect preserves documents and encrypted credentials and requires an explicit reconnect action.

Google Testing-mode refresh tokens can expire after approximately seven days. The affected connection is then marked Authentication Expired and new operations report that reconnection is required. Stale failures from an older credential revision cannot expire a newer working token. No Google Cloud publishing or OAuth application changes were attempted. See [Google's refresh-token expiration documentation](https://developers.google.com/identity/protocols/oauth2#expiration).

## Migration and maintenance

`node scripts/migrate-company-google-drive.cjs` verifies the existing account/root and document ownership without reading document contents. `--apply` idempotently creates/reuses Nemesis's protected connection and adds verified connection pins. It preserves file/folder IDs and application URLs and reports foreign-company references instead of assigning them to Nemesis.

The migration was applied successfully, then repeated after removal of the legacy environment variables. The second run reused the same connection and root. Both runs verified all four documents and four mirrors, reported zero ownership conflicts/foreign documents, verified encryption/decryption, and preserved all original references. Metadata-only backups were written privately with mode 0600; no token value was included.

Maintenance commands:

```bash
node scripts/setup-google-drive.cjs --company-id=<company-id>
node scripts/reorganize-drive-documents.cjs
node scripts/reorganize-drive-documents.cjs --apply
```

Setup now refreshes the selected protected company connection. Reorganization uses each document's stored connection and its layout policy. The existing authenticated cron/manual reconciliation paths continue handling bounded folder, mirror, upload and cleanup batches.

## Verification

| Check | Result |
|---|---|
| `node scripts/check-company-storage.cjs` | **34 offline cases pass**: encryption/AAD/tamper, safe DTOs, configuration lifecycle, invalid replacements, account/root isolation, independent OAuth clients, expiry/version races, quotas, company CRUD and administrator guards |
| `node scripts/check-document-storage.cjs` | **67 offline cases pass**: existing document flows plus company routing, concurrent independent credentials, historical connection pins and future-company category layout |
| Company UI fixture browser checks | **17 pass**: registration with/without storage, all actions, expiry/invalid replacement, preview-only behavior, stale identity responses, quota states, credential handling and desktop/mobile layouts |
| `node scripts/check-google-drive-live.cjs` | **15 live groups pass** on Nemesis's actual connection with invented users/documents; both legacy globals removed inside the process |
| `node scripts/check-company-storage-http.cjs` | **6 localhost groups pass**: company registration/edit/status, safe migrated listing, unconfigured-company upload denial without Nemesis fallback, authorization/registration guards and company deletion |
| Production build | **Passes** in an isolated copy with dummy configuration, leaving the live development cache intact |
| Lint/localization | Targeted checks pass; localization covers **2320 phrases × nine languages**. Full-source lint retains the existing Profile hook warning. |

The live run covered PDFs/images, private role-authorized full/range/HEAD/download requests, server-side shared copies, reassignment/unsharing/resharing, replacement/deletion, moves and resumable uploads. All **16 tracked dummy files**, two invented manager subtrees, synthetic profiles/users and storage rows were removed with zero cleanup failures. Nemesis's company/root/connection and original files were retained. The localhost smoke removed all of its invented records.

Existing real document verification uses provider metadata and ownership bindings; real document bodies were not downloaded for testing. The final available quota is approximately **5 GiB of 5 GiB total**. Detailed byte values are available from the protected per-company status API.

Evidence is retained locally in `/tmp/cosmosis-company-storage-{migration,migration-repeat,live,http,ui-results}.json`, `/tmp/cosmosis-company-existing-documents.json` and `/tmp/cosmosis-company-build.log`. The build has the existing non-fatal `/api/logs` dynamic-render diagnostic and Profile hook warning; neither prevents a successful build.

## Files created and modified

Created: `StorageConnection.js`; `credentialEncryption.js`, `storageConnections.js`, `companyStorage.js`; company storage and draft-test API routes; `CompanyDocumentStorage.js` and its CSS; `companystorage.json`; `migrate-company-google-drive.cjs`, `check-company-storage.cjs`, `check-company-storage-http.cjs`; this report.

Modified: Company and document/session/folder/replica/cleanup schemas; Drive factory/provider/placement/reconciliation/upload helpers; company CRUD, document file, storage status, registration and middleware routes; CompaniesPage, GenericTable, SuperadminForms and the localization catalog; setup/reorganization/live/document-check scripts; `agent.md` and the earlier Drive report. Existing document viewers retain their preceding abort fixes and Open Document in New Tab wording.

## Remaining deployment and future-account checks

- Configure the **existing encryption key** and shared OAuth client settings securely in the hosting environment before deploying. No global company refresh token/root folder should be configured there. The repository's daily reconciliation still requires a production `CRON_SECRET` and deployed schedule; it was not activated on Vercel by this task.
- Only Nemesis has a live configured Google account. Independent account routing, conflicting account claims and historical pins were tested with simulated configurations. Repeat live connect/upload/view/download/replace/delete and simultaneous routing tests when a second company connects its real account. No additional account or OAuth credentials were created for this implementation.
- Existing user authorization assigns one primary company per account. Per-document storage routing is ready for an authorized company supplied by the access layer, but a new multi-company Compliance Officer assignment UI/permission model was not introduced. Existing company access was not broadened implicitly.
- The Vercel code path retains bounded 3 MiB upload requests, a 20 MiB per-file limit and protected streaming downloads. A production-host test of large uploads/downloads is still required; localhost and an isolated production build are not a deployed Vercel test.
- Cosmosis usage metrics represent active recorded documents and ready shared copies with known sizes. They exclude historical/orphan/pending-cleanup bytes; Google account quota includes those and other Google-account storage. The company UI explains that scope and unknown/pooled limits.
- OAuth publishing remains a separate user-managed task. An actual change to a company's Google account/root requires an explicit storage migration rather than editing its token.
