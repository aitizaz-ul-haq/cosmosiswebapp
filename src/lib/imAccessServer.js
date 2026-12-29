import { connectToDatabase } from "@/lib/mongodb";
import User from "@/models/User";
import { hasImPermission, normalizeImPermissions } from "./imAccess";

const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

export async function currentImAccount(actor) {
  if (actor?.role !== "rm" || !validId(actor.id) || !validId(actor.companyId)) return null;
  await connectToDatabase();
  const account = await User.findOne({ _id: actor.id, role: "rm", companyId: actor.companyId,
    isActive: { $ne: false } }).select("_id role companyId isActive imPermissions").lean();
  return account ? { ...account, imPermissions: normalizeImPermissions(account.imPermissions) } : null;
}

export async function requireImPermission(actor, key) {
  if (!actor) return false;
  if (actor.role !== "rm") return true;
  const account = await currentImAccount(actor);
  return Boolean(account && hasImPermission(account, key));
}
