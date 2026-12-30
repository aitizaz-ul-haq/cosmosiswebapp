import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { IM_PERMISSION_KEYS, normalizeImPermissions } from "@/lib/imAccess";
import { assertInternalNotificationCapacity, createInternalNotificationEvent } from "@/lib/internalNotificationEvents";
import User from "@/models/User";
import Log from "@/models/Log";

export const dynamic = "force-dynamic";
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const selection = "_id fullName username email phone isActive imPermissions +imAccessRevision";
const dto = (user) => ({ _id: String(user._id), fullName: user.fullName || "", username: user.username || "",
  email: user.email || "", phone: user.phone || "", isActive: user.isActive !== false,
  imPermissions: normalizeImPermissions(user.imPermissions), revision: user.imAccessRevision || 0 });

async function officer(req) {
  const actor = await verifyToken(req);
  if (!actor) return { response: json({ error: "Unauthorized" }, 401) };
  if (actor.role !== "supervisor" || !validId(actor.id) || !validId(actor.companyId)) {
    return { response: json({ error: "Only Compliance Officers can manage IM access." }, 403) };
  }
  await connectToDatabase();
  const account = await User.findOne({ _id: actor.id, role: "supervisor", companyId: actor.companyId,
    isActive: { $ne: false } }).select("_id fullName username companyId companyName").lean();
  return account ? { actor: { ...actor, fullName: account.fullName, username: account.username, companyName: account.companyName } }
    : { response: json({ error: "Your account is unavailable." }, 403) };
}

export async function GET(req) {
  try {
    const access = await officer(req);
    if (access.response) return access.response;
    const { actor } = access, id = new URL(req.url).searchParams.get("id");
    if (id !== null && !validId(id)) return json({ error: "A valid Investment Manager is required." }, 400);
    const scope = { companyId: actor.companyId, role: "rm" };
    if (id) {
      const user = await User.findOne({ ...scope, _id: id }).select(selection).lean();
      return user ? json({ success: true, user: dto(user) }) : json({ error: "Investment Manager not found." }, 404);
    }
    const users = await User.find(scope).select(selection).sort({ fullName: 1, username: 1, _id: 1 }).lean();
    return json({ success: true, users: users.map(dto) });
  } catch (error) {
    console.error("IM access read failed:", error?.name || "Error");
    return json({ error: "Unable to load IM access. Please try again." }, 500);
  }
}

export async function PATCH(req) {
  try {
    const access = await officer(req);
    if (access.response) return access.response;
    let body;
    try { body = await req.json(); } catch { return json({ error: "A valid permissions update is required." }, 400); }
    const allowed = new Set(["id", "revision", "isActive", "imPermissions"]);
    if (!object(body) || Object.keys(body).some((key) => !allowed.has(key)) || !validId(body.id)
      || !Number.isSafeInteger(body.revision) || body.revision < 0
      || (!Object.hasOwn(body, "isActive") && !Object.hasOwn(body, "imPermissions"))) {
      return json({ error: "A valid Investment Manager and current permissions revision are required." }, 400);
    }
    if (Object.hasOwn(body, "isActive") && typeof body.isActive !== "boolean") return json({ error: "Profile activation must be on or off." }, 400);
    if (Object.hasOwn(body, "imPermissions") && (!object(body.imPermissions) || !Object.keys(body.imPermissions).length
      || Object.entries(body.imPermissions).some(([key, value]) => !IM_PERMISSION_KEYS.includes(key) || typeof value !== "boolean"))) {
      return json({ error: "Permissions must contain only supported on or off values." }, 400);
    }
    const { actor } = access, scope = { _id: body.id, role: "rm", companyId: actor.companyId };
    const before = await User.findOne(scope).select(`${selection} +internalNotificationEvents`).lean();
    if (!before) return json({ error: "Investment Manager not found." }, 404);
    const conflict = () => json({ error: "Permissions changed. Reload the latest permissions and try again.", code: "IM_ACCESS_CONFLICT" }, 409);
    if ((before.imAccessRevision || 0) !== body.revision) return conflict();
    const changes = {};
    const notificationChanges = [];
    if (Object.hasOwn(body, "isActive") && body.isActive !== (before.isActive !== false)) {
      changes.isActive = body.isActive;
      notificationChanges.push({ permission: "isActive", before: before.isActive !== false, enabled: body.isActive });
    }
    const previousPermissions = normalizeImPermissions(before.imPermissions);
    for (const [key, value] of Object.entries(body.imPermissions || {})) {
      if (previousPermissions[key] === value) continue;
      changes[`imPermissions.${key}`] = value;
      notificationChanges.push({ permission: key, before: previousPermissions[key], enabled: value });
    }
    if (!notificationChanges.length) return json({ success: true, user: dto(before) });
    const event = createInternalNotificationEvent({ type: "im_access_changed", actor, recipientId: before._id,
      details: { changes: notificationChanges } });
    assertInternalNotificationCapacity(before.internalNotificationEvents, [event]);
    const revisionMatch = body.revision === 0
      ? { $or: [{ imAccessRevision: 0 }, { imAccessRevision: { $exists: false } }] }
      : { imAccessRevision: body.revision };
    const user = await User.findOneAndUpdate({ ...scope, ...revisionMatch },
      { $set: changes, $inc: { imAccessRevision: 1 }, $push: { internalNotificationEvents: event } }, { new: true, runValidators: true }).select(selection).lean();
    if (!user) return conflict();
    await Log.create({ userId: actor.id, role: actor.role, name: actor.fullName || actor.username,
      username: actor.username, companyId: actor.companyId, companyName: actor.companyName || null,
      action: "im_access_updated", actionTitle: "Update Investment Manager Access",
      metadata: { targetUserId: String(user._id), before: { isActive: before.isActive !== false,
        imPermissions: normalizeImPermissions(before.imPermissions) }, after: { isActive: user.isActive !== false,
        imPermissions: normalizeImPermissions(user.imPermissions) }, revision: user.imAccessRevision },
    }).catch(() => console.error("IM access audit failed"));
    return json({ success: true, user: dto(user) });
  } catch (error) {
    if (error?.code === "INTERNAL_NOTIFICATION_HISTORY_FULL") return json({ error: error.message, code: error.code }, error.status);
    console.error("IM access update failed:", error?.name || "Error");
    return json({ error: "Unable to save IM access. Please try again." }, 500);
  }
}
