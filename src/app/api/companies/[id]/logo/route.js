import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import User from "@/models/User";
import Log from "@/models/Log";
import { LOGO_MAX_BYTES, saveCompanyLogo, getCompanyLogo } from "@/lib/storage/companyLogo";
import { serializeCompany, storageConfigurationFailure } from "@/lib/storage/companyStorage";
import { StorageError } from "@/lib/storage/googleDriveStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function authorize(req, companyId, write = false) {
  const token = await verifyToken(req);
  if (!token || !validId(token.id)) throw new StorageError("STORAGE_UNAUTHORIZED", "Unauthorized", 401);
  if (!validId(companyId)) throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid company ID.", 400);
  await connectToDatabase();
  const actor = await User.findOne({ _id: token.id, role: token.role, isActive: { $ne: false } })
    .select("_id role companyId fullName username").lean();
  if (!actor || !["superadmin", "supervisor", "rm", "client"].includes(actor.role)
    || (actor.role !== "superadmin" && String(actor.companyId) !== companyId)
    || (write && !["superadmin", "supervisor"].includes(actor.role))) {
    throw new StorageError("STORAGE_FORBIDDEN", "Forbidden", 403);
  }
  return actor;
}

function failure(error) {
  const result = storageConfigurationFailure(error);
  return json({ error: result.error, code: result.code }, result.status);
}

async function boundedBody(req) {
  const limit = LOGO_MAX_BYTES + 64 * 1024;
  const tooLarge = () => new StorageError("STORAGE_LOGO_TOO_LARGE", "Choose a company logo no larger than 2 MB.", 413);
  const declared = Number(req.headers.get("content-length"));
  if (declared > limit) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new StorageError("STORAGE_LOGO_INVALID", "Choose a company logo to upload.", 400);
  const chunks = []; let size = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.length;
      if (size > limit) { await reader.cancel().catch(() => {}); throw tooLarge(); }
      chunks.push(Buffer.from(result.value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}

export async function PUT(req, { params }) {
  try {
    const companyId = params.id;
    const actor = await authorize(req, companyId, true);
    const type = req.headers.get("content-type") || "";
    if (!/^multipart\/form-data(?:;|$)/i.test(type)) throw new StorageError("STORAGE_LOGO_INVALID", "Choose a company logo to upload.", 415);
    const bytes = await boundedBody(req);
    let form;
    try { form = await new Response(bytes, { headers: { "Content-Type": type } }).formData(); }
    catch { throw new StorageError("STORAGE_LOGO_INVALID", "Choose a company logo to upload.", 400); }
    const files = form.getAll("file");
    const file = files[0];
    if (files.length !== 1 || !file || typeof file.arrayBuffer !== "function" || !file.name) {
      throw new StorageError("STORAGE_LOGO_INVALID", "Choose one company logo to upload.", 400);
    }
    const saved = await saveCompanyLogo(companyId, { bytes: Buffer.from(await file.arrayBuffer()), mimeType: file.type, name: file.name },
      { assertAuthorized: () => authorize(req, companyId, true) });
    await Log.create({ userId: actor._id, role: actor.role, companyId, name: actor.fullName || actor.username,
      username: actor.username, action: "company_logo_updated", actionTitle: "Company logo updated",
      metadata: { revision: saved.logo.revision }, ip: req.headers.get("x-forwarded-for") || "unknown",
      userAgent: req.headers.get("user-agent") || "unknown" }).catch(() => {});
    const company = serializeCompany(saved, { includeStorage: actor.role === "superadmin" });
    return json({ success: true, company, logo: company.logo });
  } catch (error) { return failure(error); }
}

async function read(req, { params }, head) {
  try {
    const companyId = params.id;
    await authorize(req, companyId);
    const { bytes, logo } = await getCompanyLogo(companyId, { head, assertAuthorized: () => authorize(req, companyId) });
    return new Response(head ? null : bytes, { headers: {
      "Content-Type": logo.mimeType, "Content-Length": String(logo.size),
      "Content-Disposition": "inline", "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
    } });
  } catch (error) {
    const response = failure(error);
    return head ? new Response(null, { status: response.status, headers: response.headers }) : response;
  }
}

export const GET = (req, context) => read(req, context, false);
export const HEAD = (req, context) => read(req, context, true);
