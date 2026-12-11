import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { getDriveStorage, safeStorageError } from "@/lib/storage/googleDriveStorage";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  const actor = verifyToken(req);
  const options = { headers: { "Cache-Control": "private, no-store" } };
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { ...options, status: 401 });
  if (actor.role !== "superadmin" || !/^[a-f\d]{24}$/i.test(actor.id || "")) return NextResponse.json({ error: "Forbidden" }, { ...options, status: 403 });
  try {
    await connectToDatabase();
    const account = await User.findOne({ _id: actor.id, role: "superadmin", isActive: { $ne: false } }).select("_id").lean();
    if (!account) return NextResponse.json({ error: "Forbidden" }, { ...options, status: 403 });
    const quota = await getDriveStorage().getStorageQuota();
    return NextResponse.json({ storageProvider: "google-drive", ...quota, thresholds: [80, 90, 95], checkedAt: new Date().toISOString() }, options);
  } catch (error) {
    const failure = safeStorageError(error);
    return NextResponse.json({ storageProvider: "google-drive", connected: false, connectionStatus: failure.code === "STORAGE_AUTH_REQUIRED" ? "reconnection_required" : "unavailable", error: failure.message, code: failure.code, checkedAt: new Date().toISOString() }, { ...options, status: failure.status });
  }
}
