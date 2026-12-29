import User from "@/models/User";
import { hasImPermission, normalizeImPermissions } from "@/lib/imAccess";

const validId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));

// Extra grants permit document reads only. Resolve them from the persisted
// account on every request so a revoked grant cannot survive in an old JWT.
export async function documentReadScope(user) {
  if (!user || !validId(user.id) || !validId(user.companyId)
    || !["client", "rm", "supervisor"].includes(user.role)) return null;
  const account = await User.findOne({
    _id: user.id, companyId: user.companyId, role: user.role, isActive: { $ne: false },
  }).select("_id role companyId isActive imPermissions +documentCompanyIds").lean();
  if (!account || !hasImPermission(account, "submittedDocuments")) return null;
  const primary = String(user.companyId).toLowerCase();
  const extra = user.role === "supervisor" && Array.isArray(account.documentCompanyIds)
    ? account.documentCompanyIds.filter(validId).map((id) => String(id).toLowerCase()) : [];
  const companyIds = [...new Set([primary, ...extra])];
  return { companyIds, companyFilter: companyIds.length === 1 ? primary : { $in: companyIds },
    imPermissions: normalizeImPermissions(account.imPermissions) };
}
