The [sample completed form](Filled-Onboarding-Form-Sample.pdf) demonstrates the supplied redesign with an invented joint submission, two advisers, typed signature records and four sample attachments. Its source is `scripts/lib/onboarding-redesign-sample.cjs`; no live client data is used.

The sample company uses the Nemesis artwork supplied in `Cosmosis_Onboarding_Redesign.pdf`. Production resolves each client's own company logo through the existing private company storage controls. Page numbers, contents links and bookmarks follow the actual rendered content.

Regenerate the sample and run the PDF fidelity, pagination and private-download checks with:

```sh
node scripts/check-filled-onboarding-pdf.cjs
```

The checks use the existing Node dependencies and Poppler's `pdftotext` and `pdffonts` commands. Additional stress documents and diagnostics are written under `/tmp/cosmosis-onboarding-redesign/`.
