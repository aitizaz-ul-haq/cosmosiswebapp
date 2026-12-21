// Small shared DTO helper. Keep PDF generation, fonts and database imports out
// of this module: document normalization also runs in the browser.
export const FILLED_ONBOARDING_DOCUMENT_KIND = "filled_onboarding_form";
const validId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));
const iso = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : null;

export function filledFormDocument(profile = {}) {
  const snapshot = profile.onboardingForms?.completedSnapshot;
  const profileId = String(profile._id || profile.profileId || "");
  if (!validId(profileId) || !iso(snapshot?.submittedAt)) return null;
  const cached = snapshot.filledFormDocument;
  if (!validId(cached?.id) && (!Array.isArray(snapshot.phases)
    || ![1, 2, 3, 4, 5, 6].every((phase) => snapshot.phases.some((entry) => Number(entry.phase) === phase && iso(entry.completedAt))))) return null;
  return {
    id: validId(cached?.id) ? String(cached.id) : `filled-form:${profileId}:${profile.onboardingForms?.revision || 0}`,
    name: "Filled Onboarding Form.pdf", kind: FILLED_ONBOARDING_DOCUMENT_KIND,
    category: "Filled Onboarding Form", storageProvider: "google-drive", mimeType: "application/pdf", previewType: "pdf",
    sizeBytes: Number.isSafeInteger(cached?.sizeBytes) && cached.sizeBytes > 0 ? cached.sizeBytes : null,
    uploadedAt: iso(snapshot.submittedAt), url: `/api/client-onboarding/pdf?profileId=${profileId}`,
    ...(cached?.sha256 ? { sha256: cached.sha256 } : {}),
    ...(Number.isSafeInteger(cached?.pageCount) ? { pageCount: cached.pageCount } : {}),
  };
}
