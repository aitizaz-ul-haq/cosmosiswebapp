// Exercise real permission guards and handlers with invented model/provider data.
// No database, credentials, network, uploaded files or live records are used.
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { completeProfile, ids } = require("./check-onboarding-persistence.cjs");
const clone = value => value === undefined ? undefined : structuredClone(value);
const oid = number => number.toString(16).padStart(24, "0");
const claims = { manager: { id: ids.manager, companyId: ids.company, role: "rm" },
  officer: { id: ids.officer, companyId: ids.company, role: "supervisor" },
  foreign: { id: ids.manager, companyId: ids.foreign, role: "rm" } };
let state, checks = 0;
const valueAt = (record, path) => {
  const [head, ...tail] = path.split(".");
  if (Array.isArray(record)) return record.flatMap(value => valueAt(value, path));
  return tail.length ? valueAt(record?.[head], tail.join(".")) : record?.[head];
};
function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some(part => matches(record, part));
    if (key === "$and") return expected.every(part => matches(record, part));
    const actual = valueAt(record, key);
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if ("$ne" in expected) return String(actual) !== String(expected.$ne);
      if ("$in" in expected) return expected.$in.some(value => String(value) === String(actual));
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
    }
    if (Array.isArray(expected)) return JSON.stringify(actual) === JSON.stringify(expected);
    return Array.isArray(actual) ? actual.some(value => String(value) === String(expected)) : String(actual) === String(expected);
  });
}
const document = record => record && { ...clone(record), toObject() { const { toObject, ...value } = this; return value; } };
const query = getter => {
  const q = { select() { return q; }, sort() { return q; }, populate() { return q; },
    lean: async () => clone(await getter()), then: (resolve, reject) => Promise.resolve().then(getter).then(value => resolve(document(value)), reject) };
  return q;
};
function reset() {
  const profile = completeProfile();
  profile.status = "im_verification";
  state = { profiles: [profile], users: [
    { _id: ids.manager, companyId: ids.company, role: "rm", isActive: true, username: "invented-im", fullName: "Invented IM" },
    { _id: ids.officer, companyId: ids.company, role: "supervisor", isActive: true, username: "invented-co", fullName: "Invented CO" },
    { _id: ids.client, companyId: ids.company, role: "client", isActive: true, username: "invented-client", fullName: "Invented Client" },
  ], profileReads: 0, metadataCalls: 0, streamCalls: 0, writes: 0, mimeType: "application/pdf" };
}
const manager = () => state.users.find(user => user._id === ids.manager);
const permissions = value => { manager().imPermissions = value; };
class PdfError extends Error {}
const pdfModule = { FilledPdfError: PdfError, FILLED_PDF_RENDERER_VERSION: "fixture" };
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  // Deliberately stale, permission-free claims: guards must consult current accounts.
  "@/lib/auth": { verifyToken: async req => claims[req.headers.get("x-actor")] || null },
  "@/models/User": { __esModule: true, default: {
    findOne: filter => query(() => state.users.find(user => matches(user, filter)) || null),
    find: filter => query(() => state.users.filter(user => matches(user, filter))),
    findById: id => query(() => state.users.find(user => user._id === id) || null),
    findByIdAndDelete: async id => { state.writes++; state.users = state.users.filter(user => user._id !== id); },
    findOneAndUpdate: (filter, update) => query(() => {
      const user = state.users.find(row => matches(row, filter));
      if (!user) return null;
      Object.assign(user, clone(update)); state.writes++; return user;
    }),
  } },
  "@/models/Company": { __esModule: true, default: { findById: () => query(() => ({ _id: ids.company, name: "Invented Company" })) } },
  "@/models/ClientProfile": { __esModule: true, default: {
    findOne: filter => query(() => { state.profileReads++; return state.profiles.find(profile => matches(profile, filter)) || null; }),
    find: filter => query(() => { state.profileReads++; return state.profiles.filter(profile => matches(profile, filter)); }),
  } },
  "@/lib/dispatchScheduledOnboardings": { dispatchScheduledOnboardings: async () => {} },
  "@/lib/storage/documentPlacement": { synchronizeClientDocumentPlacement: async () => {} },
  "@/lib/storage/documentProvider": { getDocumentProvider: upload => ({
    getMetadata: async () => { state.metadataCalls++; return { companyId: ids.company, clientId: ids.client,
      profileId: ids.profile, storageId: upload.storageId, sizeBytes: 10, mimeType: state.mimeType, name: "Invented Document.pdf" }; },
    openReadStream: async () => { state.streamCalls++; return Readable.from([Buffer.from("0123456789")]); },
  }) },
  "@/lib/storage/googleDriveStorage": { safeStorageError: error => ({ status: 500, code: "FIXTURE_ERROR", message: error.message }) },
  "./pdfDocument": pdfModule,
  "@/lib/onboarding/pdfDocument": pdfModule,
  "./pdfBranding": { FilledPdfBrandingError: PdfError },
  "@/lib/onboarding/pdfBranding": { FilledPdfBrandingError: PdfError },
  "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
} });
const onboarding = load("src/app/api/client-onboarding/route.js");
const verification = load("src/app/api/onboarding-verification/route.js");
const verificationService = load("src/lib/onboarding/verification.js");
const documents = load("src/app/api/client-documents/route.js");
const files = load("src/app/api/client-documents/file/[id]/route.js");
const pdf = load("src/app/api/client-onboarding/pdf/route.js");
const clients = load("src/app/api/clients/route.js");
const users = load("src/app/api/users/route.js");
const req = (path, { method = "GET", actor = "manager", body } = {}) => new Request(`http://localhost${path}`, {
  method, headers: { "Content-Type": "application/json", "x-actor": actor }, ...(body ? { body: JSON.stringify(body) } : {}) });
const filePath = suffix => `/api/client-documents/file/${oid(100)}${suffix || ""}`;
const fileContext = { params: { id: oid(100) } };
async function check(name, work) { reset(); await work(); checks++; console.log(`ok ${checks} - ${name}`); }
async function main() {
  await check("revoked information permission blocks direct profile and summary reads before private data", async () => {
    permissions({ submittedInformation: false });
    for (const suffix of [`?profileId=${ids.profile}`, "?list=1"]) assert.equal((await onboarding.GET(req(`/api/client-onboarding${suffix}`))).status, 403);
    assert.equal(state.profileReads, 0);
  });
  await check("document denial removes uploaded links from otherwise permitted submitted information", async () => {
    permissions({ submittedDocuments: false });
    const response = await onboarding.GET(req(`/api/client-onboarding?profileId=${ids.profile}`));
    assert.equal(response.status, 200); const data = await response.json();
    assert(data.forms[1].answers["holder1.forenames"]); assert.deepEqual(data.uploads, []);
    assert(!JSON.stringify(data.phases).includes("/api/client-documents"));
  });
  await check("revoked document permission seals list, direct file GET and HEAD without provider reads", async () => {
    permissions({ submittedDocuments: false });
    assert.equal((await documents.GET(req("/api/client-documents"))).status, 403);
    assert.equal((await files.GET(req(filePath()), fileContext)).status, 403);
    assert.equal((await files.HEAD(req(filePath(), { method: "HEAD" }), fileContext)).status, 403);
    assert.equal(state.profileReads, 0); assert.equal(state.metadataCalls, 0);
  });
  await check("download denial leaves inline preview available but blocks GET and HEAD attachment URLs", async () => {
    permissions({ downloadData: false });
    const preview = await files.GET(req(filePath()), fileContext);
    assert.equal(preview.status, 200); assert.match(preview.headers.get("content-disposition"), /^inline;/);
    assert.equal(await preview.text(), "0123456789");
    const count = state.metadataCalls;
    assert.equal((await files.GET(req(filePath("?download=1")), fileContext)).status, 403);
    assert.equal((await files.HEAD(req(filePath("?download=1"), { method: "HEAD" }), fileContext)).status, 403);
    assert.equal(state.metadataCalls, count);
  });
  await check("download denial cannot be bypassed through non-preview MIME attachment fallback", async () => {
    permissions({ downloadData: false }); state.mimeType = "application/octet-stream";
    assert.equal((await files.GET(req(filePath()), fileContext)).status, 403); assert.equal(state.streamCalls, 0);
  });
  await check("filled-form PDF requires information, documents and requested download permissions", async () => {
    for (const denied of ["submittedInformation", "submittedDocuments", "downloadData"]) {
      permissions({ [denied]: false });
      for (const method of ["GET", "HEAD"]) assert.equal((await pdf[method](req(`/api/client-onboarding/pdf?profileId=${ids.profile}&download=1`, { method }))).status, 403);
    }
    assert.equal(state.profileReads, 0);
  });
  await check("verification detail and submission require both data privileges", async () => {
    for (const denied of ["submittedInformation", "submittedDocuments"]) {
      permissions({ [denied]: false });
      assert.equal((await verification.GET(req(`/api/onboarding-verification?profileId=${ids.profile}`))).status, 403);
      assert.equal((await verification.POST(req("/api/onboarding-verification", { method: "POST", body: {
        profileId: ids.profile, revision: 0, remarks: "Invented review", requestId: "10000000-0000-4000-8000-000000000001",
      } }))).status, 403);
    }
    assert.equal(state.profileReads, 0); assert.equal(state.writes, 0);
  });
  await check("Records metadata remains readable while document lists and report documents are redacted", async () => {
    const profile = state.profiles[0]; profile.status = "completed";
    profile.onboardingVerification = { reportId: oid(30), authorId: ids.officer, documents: [{ id: oid(100), name: "Private Document" }], phases: [] };
    profile.onboardingVerificationHistory = [clone(profile.onboardingVerification)];
    const people = new Map(state.users.map(user => [user._id, user]));
    const actor = { ...claims.manager, imPermissions: { submittedDocuments: false } };
    const dto = verificationService.serializeVerificationClient(profile, actor, people);
    assert.equal(dto.status, "completed"); assert.deepEqual(dto.documents, []);
    assert.deepEqual(dto.finalReport.documents, []); assert.deepEqual(dto.previousReports[0].documents, []); assert.equal(dto.canVerify, false);
    permissions({ submittedDocuments: false });
    const response = await verification.GET(req("/api/onboarding-verification?records=1"));
    assert.equal(response.status, 200); assert.equal((await response.json()).clients.length, 1);
  });
  await check("new-client denial covers both current and legacy creation endpoints without writes", async () => {
    permissions({ addClients: false });
    assert.equal((await clients.POST(req("/api/clients", { method: "POST", body: {} }))).status, 403);
    assert.equal((await users.POST(req("/api/users", { method: "POST", body: { role: "client", username: "invented-new",
      password: "invented-password", fullName: "Invented New Client", email: "new@example.test", phone: "+447700900111" } }))).status, 403);
    assert.equal(state.writes, 0);
  });
  await check("an old token cannot preserve removed data access or a changed company", async () => {
    assert.equal((await files.HEAD(req(filePath(), { method: "HEAD" }), fileContext)).status, 200);
    permissions({ submittedDocuments: false }); assert.equal((await files.HEAD(req(filePath(), { method: "HEAD" }), fileContext)).status, 403);
    assert.equal((await onboarding.GET(req(`/api/client-onboarding?profileId=${ids.profile}`, { actor: "foreign" }))).status, 403);
  });
  await check("Investment Managers cannot reset staff/self credentials or delete those accounts", async () => {
    for (const id of [ids.officer, ids.manager]) {
      assert.equal((await users.PATCH(req(`/api/users?id=${id}`, { method: "PATCH", body: { password: "invented-takeover" } }))).status, 403);
      assert.equal((await users.DELETE(req(`/api/users?id=${id}`, { method: "DELETE" }))).status, 403);
    }
    assert.equal(state.writes, 0);
  });
  await check("assigned-client edits remain allowed, while unassigned clients stay protected", async () => {
    const path = `/api/users?id=${ids.client}`;
    assert.equal((await users.PATCH(req(path, { method: "PATCH", body: { fullName: "Updated Invented Client" } }))).status, 200);
    assert.equal(state.users.find(user => user._id === ids.client).fullName, "Updated Invented Client");
    state.profiles[0].assignedToUserId = oid(99);
    assert.equal((await users.PATCH(req(path, { method: "PATCH", body: { fullName: "Unauthorized name" } }))).status, 403);
    assert.equal((await users.DELETE(req(path, { method: "DELETE" }))).status, 403); assert.equal(state.writes, 1);
  });
  await check("data-restricted managers cannot reset client credentials while basic contact edits remain allowed", async () => {
    const path = `/api/users?id=${ids.client}`;
    const client = state.users.find(user => user._id === ids.client);
    client.passwordHash = "original-invented-hash";
    for (const denied of ["submittedInformation", "submittedDocuments"]) {
      permissions({ [denied]: false });
      const deniedResponse = await users.PATCH(req(path, { method: "PATCH", body: { password: "invented-client-password" } }));
      assert.equal(deniedResponse.status, 403); assert.equal((await deniedResponse.json()).code, "IM_CLIENT_CREDENTIAL_ACCESS_DENIED");
      assert.equal(client.passwordHash, "original-invented-hash");
      assert.equal((await users.PATCH(req(path, { method: "PATCH", body: { fullName: `Updated ${denied}` } }))).status, 200);
    }
    permissions({});
    assert.equal((await users.PATCH(req(path, { method: "PATCH", body: { password: "invented-client-password" } }))).status, 200);
    assert.notEqual(client.passwordHash, "original-invented-hash"); assert.equal(state.writes, 3);
  });
  await check("legacy defaults and Compliance access retain ordinary previews", async () => {
    permissions({ submittedDocuments: false, downloadData: false, submittedInformation: false });
    assert.equal((await files.HEAD(req(filePath("?download=1"), { method: "HEAD", actor: "officer" }), fileContext)).status, 200);
    delete manager().imPermissions;
    assert.equal((await files.HEAD(req(filePath("?download=1"), { method: "HEAD" }), fileContext)).status, 200);
  });
  await check("the general client list exposes basic details and progress without canonical answers or document metadata", async () => {
    permissions({ submittedInformation: false, submittedDocuments: false });
    state.profiles[0].accountHolders.holder1 = { passport: "PRIVATE_CANONICAL_PASSPORT" };
    state.profiles[0].onboardingForms.phases[0].answers[0].value = "PRIVATE_SAVED_ANSWER";
    state.profiles[0].documents.uploads[0].originalName = "PRIVATE_DOCUMENT_NAME.pdf";
    const response = await clients.GET(req("/api/clients"));
    assert.equal(response.status, 200); const data = await response.json();
    assert.equal(data.clients.length, 1); assert(!JSON.stringify(data).includes("PRIVATE_"));
    assert(!Object.hasOwn(data.clients[0], "accountHolders")); assert(!Object.hasOwn(data.clients[0], "onboardingForms"));
    assert(!Object.hasOwn(data.clients[0], "documents"));
  });
  console.log(`Passed ${checks} IM data access groups; no live data or network used.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
