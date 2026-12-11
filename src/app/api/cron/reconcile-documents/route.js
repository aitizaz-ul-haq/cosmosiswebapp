import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileDocumentStorage } from "@/lib/storage/reconcileDocuments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req) {
  const expected = process.env.CRON_SECRET;
  const supplied = req.headers.get("authorization") || "";
  const token = expected ? `Bearer ${expected}` : "";
  const headers = { "Cache-Control": "no-store" };
  if (!expected || Buffer.byteLength(supplied) !== Buffer.byteLength(token) || !timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  try { return NextResponse.json({ success: true, ...await reconcileDocumentStorage() }, { headers }); }
  catch { return NextResponse.json({ error: "Document cleanup is temporarily unavailable." }, { status: 503, headers }); }
}
