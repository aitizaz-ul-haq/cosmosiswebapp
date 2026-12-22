// Keep the public descriptor independent of the storage service/Company model.
export function safeCompanyLogo(company) {
  const logo = company?.logo;
  if (!logo?.revision || !logo.driveFileId) return null;
  return {
    url: `/api/companies/${encodeURIComponent(String(company._id))}/logo?v=${encodeURIComponent(logo.revision)}`,
    name: logo.name,
    mimeType: logo.mimeType,
    size: logo.size,
    updatedAt: logo.updatedAt,
    revision: logo.revision,
  };
}
