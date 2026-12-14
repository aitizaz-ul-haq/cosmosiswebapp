import { NextResponse } from "next/server";
import { requireStorageAdministrator, storageConfigurationFailure, readCompanyStorage, configureCompanyStorage,
  testStorageConfiguration, refreshCompanyStorage, disconnectCompanyStorage } from "@/lib/storage/companyStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const options = { headers: { "Cache-Control": "private, no-store" } };
function failure(error) {
  const safe = storageConfigurationFailure(error);
  return NextResponse.json({ error: safe.error, code: safe.code, retryable: safe.retryable }, { ...options, status: safe.status });
}
export async function GET(req, { params }) {
  try {
    await requireStorageAdministrator(req);
    return NextResponse.json({ success: true, documentStorage: await readCompanyStorage(params.id) }, options);
  } catch (error) { return failure(error); }
}
export async function POST(req, { params }) {
  try {
    const actor = await requireStorageAdministrator(req);
    const raw = await req.text();
    if (Buffer.byteLength(raw) > 32768) return NextResponse.json({ error: "Storage configuration is too large.", code: "STORAGE_INVALID_REQUEST" }, { ...options, status: 413 });
    let input;
    try { input = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid storage configuration.", code: "STORAGE_INVALID_REQUEST" }, { ...options, status: 400 }); }
    const action = input?.action || "connect";
    let documentStorage;
    if (["connect", "reconnect", "update_token"].includes(action)) documentStorage = await configureCompanyStorage(params.id, input, { actor, request: req });
    else if (action === "test") documentStorage = await testStorageConfiguration(input, { companyId: params.id });
    else if (action === "refresh") documentStorage = await refreshCompanyStorage(params.id, { actor, request: req });
    else if (action === "disconnect") documentStorage = await disconnectCompanyStorage(params.id, { actor, request: req });
    else return NextResponse.json({ error: "Invalid storage action.", code: "STORAGE_INVALID_REQUEST" }, { ...options, status: 400 });
    return NextResponse.json({ success: true, documentStorage }, options);
  } catch (error) { return failure(error); }
}
