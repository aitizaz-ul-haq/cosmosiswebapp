import { NextResponse } from "next/server";
import { requireStorageAdministrator, storageConfigurationFailure, testStorageConfiguration } from "@/lib/storage/companyStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const options = { headers: { "Cache-Control": "private, no-store" } };
export async function POST(req) {
  try {
    await requireStorageAdministrator(req);
    const raw = await req.text();
    if (Buffer.byteLength(raw) > 32768) return NextResponse.json({ error: "Storage configuration is too large.", code: "STORAGE_INVALID_REQUEST" }, { ...options, status: 413 });
    let input;
    try { input = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid storage configuration.", code: "STORAGE_INVALID_REQUEST" }, { ...options, status: 400 }); }
    if (!input || typeof input !== "object" || Array.isArray(input)) return NextResponse.json({ error: "Invalid storage configuration.", code: "STORAGE_INVALID_REQUEST" }, { ...options, status: 400 });
    const documentStorage = await testStorageConfiguration(input, { companyId: input.companyId });
    return NextResponse.json({ success: true, documentStorage }, options);
  } catch (error) {
    const failure = storageConfigurationFailure(error);
    return NextResponse.json({ error: failure.error, code: failure.code, retryable: failure.retryable }, { ...options, status: failure.status });
  }
}
