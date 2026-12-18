import { createHash } from "node:crypto";
import FilledOnboardingPdf from "@/models/FilledOnboardingPdf";
import { renderFilledOnboardingPdf } from "./filledPdf";
import { FILLED_ONBOARDING_DOCUMENT_KIND } from "./filledFormDocument";

const validId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));
const id = (value) => String(value?._id || value || "");
function stable(value) {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value.toHexString === "function") return value.toHexString();
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  return value;
}
export function filledPdfFingerprint(snapshot) {
  const content = { version: 1, submittedAt: new Date(snapshot.submittedAt).toISOString(),
    phases: [...snapshot.phases].sort((a, b) => Number(a.phase) - Number(b.phase)).map((phase) => ({ phase: phase.phase, name: phase.name, completedAt: phase.completedAt,
      answers: [...phase.answers].sort((a, b) => a.name.localeCompare(b.name)) })),
    documents: [...(snapshot.documents || [])].sort((a, b) => id(a.storageId).localeCompare(id(b.storageId))),
  };
  return createHash("sha256").update(JSON.stringify(stable(content))).digest("hex");
}
export function filledPdfDescriptor(artifact) {
  return { id: id(artifact._id), name: "Filled Onboarding Form.pdf", kind: FILLED_ONBOARDING_DOCUMENT_KIND,
    category: "Filled Onboarding Form", storageProvider: "generated", mimeType: "application/pdf", previewType: "pdf",
    sizeBytes: artifact.sizeBytes, uploadedAt: new Date(artifact.submittedAt).toISOString(),
    sha256: artifact.sha256, pageCount: artifact.pageCount,
    url: `/api/client-onboarding/pdf?profileId=${id(artifact.profileId)}` };
}

// Build/cache the immutable artifact before the caller's final profile CAS. A
// failed CAS leaves a private, unreachable row rather than exposing a PDF from
// an uncommitted snapshot. Repeated attempts reuse the same snapshot fingerprint.
export async function prepareFilledOnboardingPdf({ profile, snapshot, person = {} }) {
  const scope = { profileId: id(profile?._id), companyId: id(profile?.companyId), userId: id(profile?.userId) };
  if (!Object.values(scope).every(validId)) throw new Error("A valid client profile is required to generate the filled form.");
  const fingerprint = filledPdfFingerprint(snapshot);
  const filter = { ...scope, fingerprint };
  const fields = "_id profileId companyId userId fingerprint submittedAt sizeBytes sha256 pageCount";
  let artifact = await FilledOnboardingPdf.findOne(filter).select(fields).lean();
  if (artifact) return filledPdfDescriptor(artifact);
  const { bytes, pageCount } = await renderFilledOnboardingPdf({ profile, snapshot, person });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await FilledOnboardingPdf.init();
  try {
    artifact = await FilledOnboardingPdf.findOneAndUpdate(filter, { $setOnInsert: { ...filter, bytes, pageCount, sha256,
      name: "Filled Onboarding Form.pdf", mimeType: "application/pdf", sizeBytes: bytes.length, submittedAt: new Date(snapshot.submittedAt) } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).select(fields).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    artifact = await FilledOnboardingPdf.findOne(filter).select(fields).lean();
    if (!artifact) throw error;
  }
  return filledPdfDescriptor(artifact);
}
