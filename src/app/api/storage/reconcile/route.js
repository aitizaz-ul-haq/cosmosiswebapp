import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { reconcileDocumentStorage } from "@/lib/storage/reconcileDocuments";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req) {
  const actor = await verifyToken(req);
  const options = { headers: { "Cache-Control": "private, no-store" } };
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { ...options, status: 401 });
  if (actor.role !== "superadmin" || !/^[a-f\d]{24}$/i.test(actor.id || "")) return NextResponse.json({ error: "Forbidden" }, { ...options, status: 403 });
  try {
    await connectToDatabase();
    const account = await User.findOne({ _id: actor.id, role: "superadmin", isActive: { $ne: false } }).select("_id").lean();
    if (!account) return NextResponse.json({ error: "Forbidden" }, { ...options, status: 403 });
    return NextResponse.json({ success: true, ...await reconcileDocumentStorage() }, options);
  } catch {
    return NextResponse.json({ error: "Document cleanup is temporarily unavailable. Please try again." }, { ...options, status: 503 });
  }
}
