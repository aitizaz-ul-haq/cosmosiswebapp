import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import { configureCompanyStorage, serializeCompany, testStorageConfiguration } from "@/lib/storage/companyStorage";
import Company from "@/models/Company";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const validId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function account(req, admin = false) {
  const token = verifyToken(req);
  if (!token || !validId(token.id)) return { response: json({ error: "Unauthorized" }, 401) };
  if (admin && token.role !== "superadmin") return { response: json({ error: "Forbidden" }, 403) };
  await connectToDatabase();
  const current = await User.findOne({ _id: token.id, role: token.role, isActive: { $ne: false } }).select("_id role companyId fullName username").lean();
  if (!current || (admin && current.role !== "superadmin")) return { response: json({ error: "Forbidden" }, 403) };
  return { actor: { id: String(current._id), role: current.role, companyId: current.companyId ? String(current.companyId) : null,
    fullName: current.fullName, username: current.username } };
}

function failure(error, message) {
  if (error?.code === 11000) return json({ error: "Company name or tenant key already exists" }, 409);
  if (error?.name === "ValidationError") return json({ error: "Please check the company details and try again." }, 400);
  if (["StorageError", "CompanyStorageError"].includes(error?.name) && Number.isInteger(error.status) && error.status >= 400 && error.status <= 599) {
    return json({ error: error.message, code: error.code }, error.status);
  }
  console.error(message);
  return json({ error: message }, 503);
}

export async function POST(req) {
  try {
    const auth = await account(req, true);
    if (auth.response) return auth.response;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid company details." }, 400);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const tenantKey = typeof body.tenantKey === "string" ? body.tenantKey.trim().toLowerCase() : "";
    if (!name || !tenantKey) return json({ error: "Missing company name or tenant key" }, 400);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantKey)) return json({ error: "Tenant key must contain lowercase letters, numbers, and hyphens only" }, 400);
    const [nameExists, keyExists] = await Promise.all([Company.exists({ name }), Company.exists({ tenantKey })]);
    if (nameExists) return json({ error: "Company name already exists" }, 409);
    if (keyExists) return json({ error: "Tenant key already exists" }, 409);
    const draft = body.documentStorage;
    if (draft != null && (typeof draft !== "object" || Array.isArray(draft)
      || (draft.accountEmail !== undefined && typeof draft.accountEmail !== "string")
      || (draft.refreshToken !== undefined && typeof draft.refreshToken !== "string"))) return json({ error: "Invalid document storage configuration." }, 400);
    const configure = draft && (draft.accountEmail?.trim() || draft.refreshToken?.trim());
    let tested;
    if (configure) tested = await testStorageConfiguration(draft);
    const company = await Company.create({ name, tenantKey, legalName: body.legalName, status: body.status,
      primaryContact: body.primaryContact, address: body.address, registrationNumber: body.registrationNumber,
      taxId: body.taxId, website: body.website, logoUrl: body.logoUrl, notes: body.notes, createdBy: auth.actor.id });
    let storageWarning;
    if (configure) {
      try {
        await configureCompanyStorage(String(company._id), { ...draft, rootFolderId: tested.rootFolderId }, { actor: auth.actor, request: req });
      } catch {
        storageWarning = "The company was created, but its document storage could not be saved. Open Edit to connect Google Drive before uploading documents.";
      }
    }
    const saved = await Company.findById(company._id).lean();
    return json({ success: true, company: serializeCompany(saved), ...(storageWarning ? { storageWarning } : {}) }, 201);
  } catch (error) { return failure(error, "Company could not be created. Please try again."); }
}

export async function GET(req) {
  try {
    const auth = await account(req);
    if (auth.response) return auth.response;
    const { actor } = auth;
    const params = new URL(req.url).searchParams;
    if (params.get("count") === "true") return actor.role === "superadmin"
      ? json({ success: true, count: await Company.countDocuments() }) : json({ error: "Forbidden" }, 403);
    const id = params.get("id");
    if (id) {
      if (!validId(id)) return json({ error: "Invalid company ID." }, 400);
      if (actor.role !== "superadmin" && id !== actor.companyId) return json({ error: "Forbidden" }, 403);
      const company = await Company.findById(id).lean();
      return company ? json({ success: true, company: serializeCompany(company, { includeStorage: actor.role === "superadmin" }) }) : json({ error: "Company not found" }, 404);
    }
    if (actor.role === "superadmin") {
      const companies = await Company.find().sort({ createdAt: -1 }).lean();
      return json({ success: true, companies: companies.map((company) => serializeCompany(company)) });
    }
    if (!actor.companyId) return json({ error: "Forbidden" }, 403);
    const company = await Company.findById(actor.companyId).lean();
    return json({ success: true, companies: company ? [serializeCompany(company, { includeStorage: false })] : [] });
  } catch (error) { return failure(error, "Companies could not be loaded. Please try again."); }
}

export async function PATCH(req) {
  try {
    const auth = await account(req);
    if (auth.response) return auth.response;
    const { actor } = auth;
    const id = new URL(req.url).searchParams.get("id");
    if (!validId(id)) return json({ error: "Invalid company ID." }, 400);
    if (actor.role !== "superadmin" && id !== actor.companyId) return json({ error: "Forbidden" }, 403);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid company details." }, 400);
    if (actor.role !== "superadmin" && Object.hasOwn(body, "documentStorage")) return json({ error: "Only the Super Admin can configure document storage." }, 403);
    if (typeof body.name !== "string" || !body.name.trim()) return json({ error: "Missing company name" }, 400);
    const update = { name: body.name.trim(), legalName: body.legalName, status: body.status, primaryContact: body.primaryContact,
      address: body.address, registrationNumber: body.registrationNumber, taxId: body.taxId, website: body.website,
      logoUrl: body.logoUrl, notes: body.notes };
    if (body.tenantKey && actor.role === "superadmin") {
      if (typeof body.tenantKey !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.tenantKey.trim().toLowerCase())) return json({ error: "Tenant key must contain lowercase letters, numbers, and hyphens only" }, 400);
      update.tenantKey = body.tenantKey.trim().toLowerCase();
    }
    const company = await Company.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
    return company ? json({ success: true, company: serializeCompany(company, { includeStorage: actor.role === "superadmin" }) }) : json({ error: "Company not found" }, 404);
  } catch (error) { return failure(error, "Company could not be updated. Please try again."); }
}

export async function DELETE(req) {
  try {
    const auth = await account(req, true);
    if (auth.response) return auth.response;
    const id = new URL(req.url).searchParams.get("id");
    if (!validId(id)) return json({ error: "Invalid company ID." }, 400);
    const deleted = await Company.findByIdAndDelete(id);
    return deleted ? json({ success: true }) : json({ error: "Company not found" }, 404);
  } catch (error) { return failure(error, "Company could not be deleted. Please try again."); }
}
