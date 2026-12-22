export const COMPANY_LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const COMPANY_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function companyLogoFileError(file) {
  if (!file || !COMPANY_LOGO_TYPES.includes(file.type)) return "Choose a PNG, JPEG or WebP image.";
  if (!file.size || file.size > COMPANY_LOGO_MAX_BYTES) return "Company logos must be no larger than 2 MB.";
  return "";
}

export async function uploadCompanyLogo(companyId, file) {
  const error = companyLogoFileError(file);
  if (error) throw new Error(error);
  const body = new FormData();
  body.append("file", file);
  let response;
  try {
    response = await fetch(`/api/companies/${encodeURIComponent(companyId)}/logo`, {
      method: "PUT", credentials: "include", cache: "no-store", body,
    });
  } catch { throw new Error("The company logo could not be uploaded. Please try again."); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.company?._id) {
    const messages = {
      STORAGE_LOGO_TOO_LARGE: "Company logos must be no larger than 2 MB.",
      STORAGE_LOGO_INVALID: "Choose a valid PNG, JPEG or WebP company logo, no larger than 4096 by 4096 pixels.",
      STORAGE_LOGO_CONFLICT: "The company logo or storage connection changed. Reload the company and try again.",
      STORAGE_NOT_CONFIGURED: "Google Drive must be connected before uploading a company logo. Contact your Super Admin.",
      STORAGE_DISCONNECTED: "Google Drive must be connected before uploading a company logo. Contact your Super Admin.",
      STORAGE_AUTH_REQUIRED: "Google Drive must be connected before uploading a company logo. Contact your Super Admin.",
      STORAGE_QUOTA_EXCEEDED: "Document storage is full. Please contact your administrator.",
      STORAGE_FORBIDDEN: "You do not have permission to change this company's logo.",
    };
    throw new Error(messages[result.code] || "The company logo could not be uploaded. Please try again.");
  }
  return result.company;
}
