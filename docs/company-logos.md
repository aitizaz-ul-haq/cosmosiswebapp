# Company logos

Super Admin can select an optional company logo in **Companies → Add Company** or
**Companies → Edit**. Compliance Officers can upload or replace their own company's
logo in **Settings → Company Information → Edit**. The selected image is previewed
locally; **Save** or **Save Changes** uploads it. Discarding the selection or closing
the editor before saving leaves the saved logo intact.

Supported images are PNG, JPEG and WebP, at most **2 MiB**, with each dimension at
most **4096 pixels**. The server checks the actual image format and dimensions.
SVG and other formats are not accepted.

## Google Drive placement and retrieval

The company's existing protected Google Drive connection must be configured. Logos
use that company's account exclusively; there is no shared-account fallback. The
file is named **Company Logo.png**, **Company Logo.jpg** or **Company Logo.webp** in
the readable company folder under its configured document root. The existing
company folder is reused in the manager/client hierarchy. Other client documents
keep their existing placement.

Company API results expose `company.logo`, containing `url`, `name`, `mimeType`,
`size`, `updatedAt` and `revision`. `company.logoUrl` also points to the private app
URL for uploaded logos. Use the returned URL to retrieve the image:

```text
GET /api/companies/<company-id>/logo
HEAD /api/companies/<company-id>/logo
```

These routes require a signed-in active account. Super Admin can retrieve any
company's logo; ordinary accounts can retrieve their primary company's logo.
Additional officer document-read assignments do not extend logo access.
Responses use `private, no-store`, an authoritative image content type and
`nosniff`; Drive sharing permissions are not made public.

```text
PUT /api/companies/<company-id>/logo
Content-Type: multipart/form-data
file: <one supported image>
```

Only active persisted Super Admin and the company's primary Compliance Officers
can upload. The response contains `{success, company, logo}`. Ordinary company
POST/PATCH bodies cannot forge logo metadata or replace the saved logo URL.
Registration permissions remain unchanged: company creation is Super Admin only.

## Save and replacement behavior

Registration first saves the company and its optional Drive configuration, then
uploads the selected logo. If the logo fails, the modal retains the created
company ID and selected file. Retrying updates that company, rather than creating
a duplicate. The existing storage controls allow Super Admin to finish connecting
Drive in that same modal. Company details saved before a logo failure remain saved;
the editor reports this partial result and stays open.

Replacement uploads and verifies a new private Drive file before an optimistic
database update binds it to the company. Concurrent replacements cannot overwrite
each other silently. Provider failures, validation failures and rejected saves
preserve the previous saved logo. File contents remain in Drive; MongoDB stores
only metadata, a content hash and the pinned connection/file/folder references.
Reads verify tenant ownership, folder membership and file properties; GET also
checks the downloaded content hash.

After a successful replacement, the previous app-owned file is removed only after
confirming it is no longer current. Failed/uncommitted uploads are similarly
removed when ownership and the current binding can be confirmed. Cleanup is best
effort: a provider/database outage or a process interruption can retain a private
unreferenced logo file. These files do not replace the current logo; automated
reconciliation for company-logo orphans is not implemented.

## Verification

`node scripts/check-company-logo.cjs` exercises the real route/service/schema with
isolated database and Drive doubles, covering authorization, format/size checks,
private reads, tenant/connection isolation, metadata/content tampering, failed
uploads and optimistic concurrent replacement. Existing company-storage and
document-storage checks protect the shared Drive integration. Browser fixtures
exercise registration/edit/preview/retry behavior using invented API records.

Final verification on 22 Dec 2026: **46 logo groups**, **34 company-storage cases**,
**72 document-storage cases**, **20 generated-PDF Drive adapter groups** and **16
browser groups** pass. Full-source ESLint reports zero warnings/errors; localization
passes for 2,716 phrases across nine languages. The final production build passes
in an isolated copy with dummy configuration. No live company/logo data or Drive
files were changed during these checks. Evidence is retained in
`/tmp/cosmosis-company-logo-ui/`; the user's development server remains on port3000.
