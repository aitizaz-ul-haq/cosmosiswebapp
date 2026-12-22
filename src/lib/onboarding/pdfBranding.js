import { decodeBuffer, encodePng } from "next/dist/server/lib/squoosh/impl";
import Company from "@/models/Company";
import { getCompanyLogo, validateCompanyLogo } from "@/lib/storage/companyLogo";

const id = (value) => String(value?._id || value || "");
const validId = (value) => /^[a-f\d]{24}$/i.test(value);
const clean = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

export class FilledPdfBrandingError extends Error {
  constructor() {
    super("The company's private logo could not be prepared. Please try again.");
    this.name = "FilledPdfBrandingError";
    this.status = 503;
    this.code = "ONBOARDING_PDF_BRANDING_UNAVAILABLE";
  }
}

const identity = (logo) => logo ? { revision: logo.revision, sha256: logo.sha256, mimeType: logo.mimeType } : null;
const sameIdentity = (left, right) => left?.revision === right?.revision
  && left?.sha256 === right?.sha256 && left?.mimeType === right?.mimeType;

// PDFKit accepts PNG/JPEG. Decode WebP with the codec shipped with the existing
// Next runtime, then encode PNG without resizing, recolouring or flattening alpha.
// Explicit externalization and output tracing preserve the codec's WASM paths
// when a Next route is bundled for production. Serialize its shared WASM state.
let codecQueue = Promise.resolve();
async function pdfImage(bytes, mimeType) {
  if (mimeType !== "image/webp") return bytes;
  const converted = codecQueue.then(async () => {
    return Buffer.from(await encodePng(await decodeBuffer(bytes)));
  });
  codecQueue = converted.catch(() => {});
  return converted;
}

// Call only after the onboarding/document service has authorized the profile.
// No arbitrary logo URL is fetched: both metadata and bytes resolve through that
// profile's tenant and the existing pinned, ownership-checked private Drive read.
// Metadata-only calls let cached PDF/HEAD requests avoid logo-media downloads.
export async function loadFilledPdfBranding({ profile = {}, includeImage = false, branding } = {}) {
  const companyId = id(profile.companyId);
  if (!validId(companyId) || (branding && id(branding.companyId) !== companyId)) throw new FilledPdfBrandingError();
  let context = branding;
  if (!context) {
    const company = await Company.findOne({ _id: companyId }).select("_id name logo").lean();
    if (!company || id(company._id) !== companyId) throw new FilledPdfBrandingError();
    const logoIdentity = identity(company.logo);
    if (logoIdentity && (!logoIdentity.revision || !/^[a-f\d]{64}$/i.test(logoIdentity.sha256 || "")
      || !["image/png", "image/jpeg", "image/webp"].includes(logoIdentity.mimeType))) throw new FilledPdfBrandingError();
    context = { companyId, companyName: clean(profile.companyName || company.name || ""), logoIdentity, companyLogo: null };
  }
  if (!includeImage || !context.logoIdentity) return { ...context, companyLogo: null };
  try {
    const { bytes, logo } = await getCompanyLogo(companyId);
    // A concurrent replacement must not bind new artwork under an old cache key.
    if (!sameIdentity(context.logoIdentity, identity(logo))) throw new FilledPdfBrandingError();
    validateCompanyLogo({ bytes, mimeType: logo.mimeType, name: logo.name });
    return { ...context, companyLogo: await pdfImage(bytes, logo.mimeType) };
  } catch {
    // A configured logo is never silently replaced by another tenant's artwork
    // or an unbranded export when its private content cannot be verified.
    throw new FilledPdfBrandingError();
  }
}
