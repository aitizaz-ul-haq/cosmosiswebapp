// Localhost-only integration smoke: invented users/company/profile, no Google
// account creation and no real document contents. All tracked records are removed.
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const ROOT = path.resolve(__dirname, "..");
loadEnvConfig(ROOT, false, { info() {}, error() {} });
const base = process.env.COMPANY_STORAGE_HTTP_BASE || "http://127.0.0.1:3000";
const origin = new URL(base);
if (!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)) throw new Error("This smoke test only runs against localhost.");

async function main() {
  const mongoose = require("mongoose");
  const jwt = require("jsonwebtoken");
  const { connectToDatabase } = loadServerModule("src/lib/mongodb.js");
  const User = loadServerModule("src/models/User.js").default;
  const Company = loadServerModule("src/models/Company.js").default;
  const Profile = loadServerModule("src/models/ClientProfile.js").default;
  const Session = loadServerModule("src/models/DocumentUploadSession.js").default;
  const nonce = randomUUID(), adminId = new mongoose.Types.ObjectId(), managerId = new mongoose.Types.ObjectId(), clientId = new mongoose.Types.ObjectId(), profileId = new mongoose.Types.ObjectId();
  const ownedUsers = [adminId, managerId, clientId];
  let companyId;
  const result = { success: false, checks: {}, cleanup: {} };
  const token = (id, role, tenant) => jwt.sign({ id: String(id), role, ...(tenant ? { companyId: String(tenant) } : {}) }, process.env.JWT_SECRET, { expiresIn: "15m" });
  const request = async (url, auth, options = {}) => {
    const response = await fetch(`${base}${url}`, { redirect: "manual", ...options,
      headers: { ...(auth ? { Cookie: `token=${auth}` } : {}), ...(options.headers || {}) }, signal: AbortSignal.timeout(60000) });
    const raw = await response.text();
    return { response, raw, data: (() => { try { return JSON.parse(raw); } catch { return {}; } })() };
  };
  try {
    await connectToDatabase();
    const passwordHash = require("bcryptjs").hashSync(randomUUID(), 4);
    await User.create({ _id: adminId, role: "superadmin", username: `storage-http-admin-${nonce}`, fullName: `Invented Storage Admin ${nonce}`, passwordHash, isActive: true });
    const admin = token(adminId, "superadmin");
    const created = await request("/api/companies", admin, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: `Invented Storage HTTP ${nonce}`, tenantKey: `storage-http-${nonce}`, legalName: "Invented integration company", status: "active" }) });
    assert.equal(created.response.status, 201);
    companyId = created.data.company._id;
    assert.equal(created.data.company.documentStorage.connectionStatus, "not_configured");
    result.checks.registrationWithoutStorage = true;
    const edit = await request(`/api/companies?id=${companyId}`, admin, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: `Invented Edited Storage HTTP ${nonce}`, notes: "Invented localhost verification" }) });
    assert.equal(edit.response.status, 200); assert.equal(edit.data.company.notes, "Invented localhost verification");
    const detail = await request(`/api/companies/${companyId}/storage`, admin);
    assert.equal(detail.response.status, 200); assert.equal(detail.data.documentStorage.connectionStatus, "not_configured");
    result.checks.editAndStorageStatus = true;
    const nemesis = await Company.findOne({ tenantKey: "nsam" }).lean();
    const list = await request("/api/companies", admin);
    assert.equal(list.response.status, 200);
    assert.equal(list.data.companies.find((c) => c._id === String(nemesis._id)).documentStorage.accountEmail, "alternativeemailfortesting438@gmail.com");
    for (const forbidden of ["encryptedRefreshToken", "credentialVersion", "configurationRevision", "refreshToken"]) assert(!list.raw.includes(forbidden));
    result.checks.safeMigratedCompanyListing = true;
    await User.create([
      { _id: managerId, role: "rm", companyId, companyName: edit.data.company.name, username: `storage-http-manager-${nonce}`, passwordHash, isActive: true },
      { _id: clientId, role: "client", companyId, companyName: edit.data.company.name, username: `storage-http-client-${nonce}`, passwordHash, isActive: true },
    ]);
    await Profile.create({ _id: profileId, userId: clientId, companyId, companyName: edit.data.company.name, assignedToUserId: managerId, createdByUserId: managerId, status: "ongoing" });
    const client = token(clientId, "client", companyId), manager = token(managerId, "rm", companyId);
    const body = new FormData();
    body.append("file", new Blob(["Invented unconfigured-company upload"], { type: "text/plain" }), "dummy.txt");
    body.append("uploadId", randomUUID());
    const upload = await request("/api/client-documents/upload", client, { method: "POST", body });
    assert.equal(upload.response.status, 503); assert.equal(upload.data.code, "STORAGE_NOT_CONFIGURED");
    assert.equal(await Session.countDocuments({ companyId, profileId }), 0);
    result.checks.unconfiguredCompanyCannotUseNemesisDrive = true;
    const forbidden = await request(`/api/companies/${nemesis._id}/storage`, manager);
    assert.equal(forbidden.response.status, 403);
    const unauthenticated = await request("/api/register", null, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: `storage-http-rejected-${nonce}`, password: "Invented rejected password", role: "superadmin" }) });
    assert([307, 401, 403].includes(unauthenticated.response.status));
    assert.equal(await User.countDocuments({ username: `storage-http-rejected-${nonce}` }), 0);
    result.checks.storageConfigurationAndRegistrationGuards = true;
    const deleted = await request(`/api/companies?id=${companyId}`, admin, { method: "DELETE" });
    assert.equal(deleted.response.status, 200); result.checks.authorizedCompanyDeletion = true;
    result.success = true;
  } catch {
    result.error = "A localhost company-storage smoke check failed.";
    process.exitCode = 1;
  } finally {
    if (companyId) {
      await Session.deleteMany({ companyId, profileId }).catch(() => { result.cleanup.failed = true; });
      await Profile.deleteOne({ _id: profileId, userId: clientId, companyId }).catch(() => { result.cleanup.failed = true; });
    }
    await Company.deleteOne({ ...(companyId ? { _id: companyId } : {}), tenantKey: `storage-http-${nonce}` }).catch(() => { result.cleanup.failed = true; });
    await User.deleteMany({ _id: { $in: ownedUsers } }).catch(() => { result.cleanup.failed = true; });
    result.cleanup.syntheticRecordsRemoved = !result.cleanup.failed;
    if (result.cleanup.failed) { result.success = false; process.exitCode = 1; }
    await mongoose.disconnect().catch(() => {});
    console.log(JSON.stringify(result));
  }
}
main().catch(() => { console.error("Local company-storage verification could not start."); process.exitCode = 1; });
