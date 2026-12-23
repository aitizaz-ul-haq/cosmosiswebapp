// Real amendment/PDF/verification services against invented in-memory records.
// No DB, real accounts, provider network calls or live document writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { createFilledPdfDriveFixture } = require("./lib/filled-pdf-drive-fixture.cjs");
const { completeProfile, ids } = require("./check-onboarding-persistence.cjs");
const copy = value => {
  if (value == null || typeof value !== "object") return value;
  if (typeof value.toHexString === "function") return value.toHexString();
  if (value instanceof Date) return new Date(value);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) return value.map(copy);
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, copy(entry)]));
};
const oid = number => number.toString(16).padStart(24, "0");
const OUT = "/tmp/cosmosis-onboarding-completion/amendments";
fs.mkdirSync(OUT, { recursive: true });
const valueAt = (row, key) => key.split(".").reduce((value, part) => value?.[part], row);
function matches(row, filter) {
  if (!row) return false;
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$and") return expected.every(clause => matches(row, clause));
    if (key === "$or") return expected.some(clause => matches(row, clause));
    const actual = valueAt(row, key);
    if (expected?.$elemMatch) return Array.isArray(actual) && actual.some(entry => matches(entry, expected.$elemMatch));
    if (expected === null) return actual == null;
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
      if ("$ne" in expected) return String(actual) !== String(expected.$ne);
      if ("$in" in expected) return expected.$in.map(String).includes(String(actual));
    }
    if (Buffer.isBuffer(actual) || actual && typeof actual === "object") return JSON.stringify(actual) === JSON.stringify(expected);
    return String(actual) === String(expected);
  });
}
function setPath(row, key, value) {
  const parts = key.split(".");let parent = row;
  for (const part of parts.slice(0, -1)) parent = parent[part] ||= {};
  parent[parts.at(-1)] = copy(value);
}
const query = get => { const q = { select() { return q; }, sort() { return q; }, lean: async () => copy(await get()) };return q; };
const actors = { client: { id: ids.client, companyId: ids.company, role: "client" },
  manager: { id: ids.manager, companyId: ids.company, role: "rm" }, officer: { id: ids.officer, companyId: ids.company, role: "supervisor" } };
let state, count = 0;
const baselineLoad = createServerModuleLoader();
const { renderFilledOnboardingPdf } = baselineLoad("src/lib/onboarding/filledPdf.js");
const profiles = {
  init: async () => {},
  findOne: filter => query(() => matches(state.profile, filter) ? state.profile : null),
  find: filter => query(() => matches(state.profile, filter) ? [state.profile] : []),
  findOneAndUpdate: (filter, update) => query(async () => {
    if (state.beforeWrite) { const hook = state.beforeWrite;state.beforeWrite = null;await hook(); }
    if (!matches(state.profile, filter)) return null;
    for (const [key, value] of Object.entries(update.$set || {})) setPath(state.profile, key, value);
    for (const [key, value] of Object.entries(update.$push || {})) (state.profile[key] ||= []).push(copy(value));
    state.writes++;return state.profile;
  }),
};
const driveFixture = createFilledPdfDriveFixture({ getState: () => state });
const load = createServerModuleLoader({ overrides: {
  ...driveFixture.overrides,
  "@/lib/mongodb": { connectToDatabase: async () => {} }, "@/lib/auth": { verifyToken: req => actors[req.headers.get("x-actor")] || null },
  "@/models/ClientProfile": { __esModule: true, default: profiles },
  "@/models/User": { __esModule: true, default: {
    findOne: filter => query(() => state.users.find(person => matches(person, filter)) || null),
    find: filter => query(() => state.users.filter(person => matches(person, filter))),
  } },
  "@/lib/storage/documentProvider": { getDocumentProvider: upload => ({ getMetadata: async () => {
    if (state.providerFailure) throw new Error("Invented private provider error");
    return { storageId: upload.storageId, sizeBytes: 10, companyId: ids.company, clientId: ids.client, profileId: ids.profile };
  } }) },
  "./filledPdf": { renderFilledOnboardingPdf: async input => {
    state.renders++;if (state.pdfFailure) throw new Error("Invented private renderer error");
    return renderFilledOnboardingPdf(input);
  } },
} });
const api = load("src/app/api/client-onboarding/route.js"), pdfApi = load("src/app/api/client-onboarding/pdf/route.js");
const verificationApi = load("src/app/api/onboarding-verification/route.js"), helper = load("src/lib/onboarding/pdfDocument.js");
const access = load("src/lib/clientOnboardingAccess.js");
function reset() {
  const profile = completeProfile();profile.status = "awaiting_verification";
  state = { profile, pdfs: [], writes: 0, renders: 0, pdfFailure: false, providerFailure: false, beforeWrite: null,
    users: Object.entries(actors).map(([name, actor]) => ({ _id: actor.id, ...actor, fullName: `Fixture ${name}`, username: `fixture.${name}`, email: `${name}@example.test`, isActive: true })) };
}
const person = () => state.users.find(row => row.role === "client");
const request = (url, actor = "client", body, method = body ? "PATCH" : "GET") => new Request(`http://localhost/api/${url}`, {
  method, headers: { "Content-Type": "application/json", "x-actor": actor }, ...(body ? { body: JSON.stringify(body) } : {}),
});
const patch = (answers = { "holder1.forenames": "Updated Legal Forenames" }, options = {}) => api.PATCH(request("client-onboarding", "client", {
  phase: 1, section: 0, revision: state.profile.onboardingForms.revision, answers, ...options,
}));
async function bind() {
  const descriptor = await helper.prepareFilledOnboardingPdf({ profile: state.profile, snapshot: state.profile.onboardingForms.completedSnapshot, person: person() });
  state.profile.onboardingForms.completedSnapshot.filledFormDocument = descriptor;return descriptor;
}
const pdfRequest = (suffix = "", actor = "client", method = "GET") => request(`client-onboarding/pdf?profileId=${ids.profile}${suffix}`, actor, undefined, method);
async function complete(requestId = "10000000-0000-4000-8000-000000000001") {
  const body = { profileId: ids.profile, revision: state.profile.onboardingForms.revision,
    remarks: "Reviewed all six phases and protected documents.", requestId };
  const im = await verificationApi.POST(request("onboarding-verification", "manager", body, "POST"));
  if (![200, 201].includes(im.status)) return im;
  return verificationApi.POST(request("onboarding-verification", "officer", { ...body, remarks: "Compliance reviewed all phases and documents." }, "POST"));
}
function extracted(bytes, name) {
  const file = path.join(OUT, `${name}.pdf`);fs.writeFileSync(file, bytes);
  return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
}
async function check(name, run) { reset();await run();count++;console.log(`ok ${count} - ${name}`); }
(async () => {
  await check("Versioned generation reuses identical content and ignores non-rendered contact edits", async () => {
    const first = await bind();assert.equal(first.rendererVersion, helper.FILLED_PDF_RENDERER_VERSION);assert.match(first.fingerprint, /^[a-f\d]{64}$/);
    person().email = "updated@example.test";person().phone = "+447700900123";
    assert.equal((await helper.prepareFilledOnboardingPdf({ profile: state.profile, snapshot: state.profile.onboardingForms.completedSnapshot, person: person() })).id, first.id);
    assert.equal(state.pdfs.length, 1);assert.equal(state.renders, 1);
  });
  await check("Authorized read upgrades an older renderer binding without modifying saved form or report", async () => {
    const first = await bind();const snapshot = copy(state.profile.onboardingForms.completedSnapshot);
    state.profile.onboardingForms.completedSnapshot.filledFormDocument = { ...first, rendererVersion: 1, fingerprint: "legacy-cache-key" };
    const response = await pdfApi.GET(pdfRequest());assert.equal(response.status, 200);
    const current = state.profile.onboardingForms.completedSnapshot;
    assert.equal(current.filledFormDocument.rendererVersion, helper.FILLED_PDF_RENDERER_VERSION);
    assert.deepEqual(current.phases, snapshot.phases);assert.equal(current.submittedAt, snapshot.submittedAt);assert.equal(state.profile.onboardingForms.revision, 21);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  });
  await check("Current profile name and company headings refresh the PDF while legal answers remain unchanged", async () => {
    const original = await bind(), savedAnswers = copy(state.profile.onboardingForms.phases);
    person().fullName = "Updated Account Display Name";
    const renamed = await pdfApi.GET(pdfRequest());assert.equal(renamed.status, 200);
    assert.notEqual(state.profile.onboardingForms.completedSnapshot.filledFormDocument.id, original.id);
    assert(extracted(Buffer.from(await renamed.arrayBuffer()), "renamed-profile").includes("Updated Account Display Name"));
    state.profile.companyName = "Updated Company Display Name";
    const company = await pdfApi.GET(pdfRequest());assert.equal(company.status, 200);
    assert(extracted(Buffer.from(await company.arrayBuffer()), "renamed-company").includes("Updated Company Display Name"));
    assert.deepEqual(state.profile.onboardingForms.phases, savedAnswers);
  });
  await check("Incomplete or mismatched snapshots cannot regenerate a current PDF", async () => {
    await bind();state.profile.onboardingForms.completedSnapshot.phases[0].answers[0].value = "Unsaved tampering";
    assert.equal((await pdfApi.GET(pdfRequest())).status, 404);assert.equal(state.writes, 0);
  });
  await check("Submitted edits atomically save legal answers and a newly generated PDF at full completion", async () => {
    const first = await bind(), originalSubmittedAt = state.profile.onboardingForms.completedSnapshot.submittedAt;
    const response = await patch();assert.equal(response.status, 200);const dto = await response.json();
    assert.equal(dto.isSubmitted, true);assert.equal(dto.canEditAnswers, true);assert.equal(dto.revision, 22);assert.equal(dto.status, "im_verification");
    assert.equal(dto.onboarding.progress, 100);assert.deepEqual(dto.onboarding.completedSteps, [1, 2, 3, 4, 5, 6]);
    assert.equal(dto.forms[1].answers["holder1.forenames"], "Updated Legal Forenames");
    assert.equal(state.profile.accountHolders.holder1.forenames, "Updated Legal Forenames");
    assert.notEqual(state.profile.onboardingForms.completedSnapshot.submittedAt, originalSubmittedAt);
    assert.equal(state.profile.onboarding.submittedAt, state.profile.onboardingForms.completedSnapshot.submittedAt);
    assert.equal(dto.onboarding.submittedAt, state.profile.onboarding.submittedAt);
    assert.equal(state.profile.onboardingForms.phases[5].completedAt, originalSubmittedAt, "Phase 1 amendment must not fabricate a new Phase 6 completion");
    assert.notEqual(state.profile.onboardingForms.completedSnapshot.filledFormDocument.id, first.id);
    const savedPdf = await pdfApi.GET(pdfRequest());assert.equal(savedPdf.status, 200);
    assert(extracted(Buffer.from(await savedPdf.arrayBuffer()), "amended-form").includes("Updated Legal Forenames"));
    assert.equal(access.clientOnboardingEditable(state.profile), false);
  });
  await check("Incomplete or invalid amendments leave both submitted answers and PDF binding untouched", async () => {
    await bind();const before = copy(state.profile);
    for (const answers of [{ "holder1.forenames": "" }, { "holder1.email": "not-an-email" }, { "holder1.civilStatus": "Married" }]) {
      assert.equal((await patch(answers)).status, 422);assert.deepEqual(state.profile, before);
    }
    assert.equal(state.writes, 0);assert.equal(state.renders, 1);
  });
  await check("Unchanged submitted saves preserve completed status, report and PDF without a write", async () => {
    await bind();assert.equal((await complete()).status, 201);const before = copy(state.profile), writes = state.writes, renders = state.renders;
    const value = state.profile.onboardingForms.phases[0].answers.find(answer => answer.name === "holder1.forenames").value;
    assert.equal((await patch({ "holder1.forenames": value })).status, 200);
    assert.deepEqual(state.profile, before);assert.equal(state.writes, writes);assert.equal(state.renders, renders);
  });
  await check("Amending completed onboarding archives its original report and original PDF then requires re-verification", async () => {
    const descriptor = await bind();assert.equal((await complete()).status, 201);const original = copy(state.profile.onboardingVerification);
    assert.equal((await patch()).status, 200);assert.equal(state.profile.status, "im_verification");assert.equal(state.profile.onboardingVerification, null);
    assert.equal(state.profile.onboardingImVerification, null);assert.equal(state.profile.onboardingImVerificationHistory.length, 1);
    assert.equal(state.profile.onboardingVerificationHistory.length, 1);assert.deepEqual(state.profile.onboardingVerificationHistory[0], original);
    const dto = await (await verificationApi.GET(request(`onboarding-verification?profileId=${ids.profile}`, "manager"))).json();
    assert.equal(dto.client.finalReport, null);assert.equal(dto.client.previousReports.length, 1);assert.equal(dto.client.canComplete, true);
    const historical = await pdfApi.GET(pdfRequest(`&reportId=${String(original.reportId)}`));assert.equal(historical.status, 200);
    const artifact = state.pdfs.find(pdf => String(pdf._id) === descriptor.id);
    assert.deepEqual(Buffer.from(await historical.arrayBuffer()), driveFixture.artifactBytes(artifact));
    assert.equal((await complete()).status, 409);
    assert.equal((await complete("10000000-0000-4000-8000-000000000002")).status, 201);
    assert.equal(state.profile.status, "completed");assert.equal(state.profile.onboardingVerificationHistory.length, 1);
  });
  await check("Original report PDFs survive company logo replacement and unavailable current branding", async () => {
    const descriptor = await bind();assert.equal((await complete()).status, 201);
    const reportId = String(state.profile.onboardingVerification.reportId);
    const artifact = state.pdfs.find(pdf => String(pdf._id) === descriptor.id);
    const original = driveFixture.artifactBytes(artifact), renders = state.renders, brandingReads = state.pdfBrandingReads;
    state.profile.companyName = "New Company Display Name";state.pdfLogoIdentity = "replacement-private-company-logo";state.pdfBrandingFailure = true;
    const report = await pdfApi.GET(pdfRequest(`&reportId=${reportId}`));assert.equal(report.status, 200);
    assert.deepEqual(Buffer.from(await report.arrayBuffer()), original);
    assert.equal(state.renders, renders);assert.equal(state.pdfBrandingReads, brandingReads, "Historical reads must not consult replacement branding");
    assert.equal((await pdfApi.GET(pdfRequest())).status, 503, "Current regeneration must preserve its old binding if branding cannot be loaded");
    assert.equal(state.profile.onboardingForms.completedSnapshot.filledFormDocument.id, descriptor.id);
  });
  await check("Renderer or provider failure never saves partial amendments or supersedes the final report", async () => {
    await bind();assert.equal((await complete()).status, 201);const before = copy(state.profile);
    state.pdfBrandingFailure = true;const brandingFailure = await patch();assert.equal(brandingFailure.status, 503);
    assert.equal((await brandingFailure.json()).code, "ONBOARDING_PDF_BRANDING_UNAVAILABLE");assert.deepEqual(state.profile, before);
    state.pdfBrandingFailure = false;
    state.pdfFailure = true;assert.equal((await patch()).status, 500);assert.deepEqual(state.profile, before);
    state.pdfFailure = false;state.providerFailure = true;assert.equal((await patch()).status, 503);assert.deepEqual(state.profile, before);
  });
  await check("Concurrent revision, lifecycle, documents or final verification changes defeat an amendment commit", async () => {
    for (const mutate of [profile => { profile.onboardingForms.revision++; }, profile => { profile.status = "on_hold"; }, profile => { profile.documents.uploads.pop(); }, profile => { profile.onboardingVerification = { reportId: oid(999) }; }, profile => { profile.onboardingImVerification = { requestId: "concurrent-im-review" }; }]) {
      reset();await bind();state.beforeWrite = () => mutate(state.profile);
      assert.equal((await patch()).status, 409);assert.equal(state.profile.onboardingForms.phases[0].answers.find(answer => answer.name === "holder1.forenames").value, "Invented answer");
      assert.equal(state.writes, 0);
    }
  });
  await check("A stale amendment cannot overwrite newer answers and officer/manager cannot amend client forms", async () => {
    await bind();assert.equal((await patch(undefined, { revision: 20 })).status, 409);
    for (const actor of ["manager", "officer"]) assert.equal((await api.PATCH(request("client-onboarding", actor, { phase: 1, section: 0, revision: 21, answers: { "holder1.forenames": "Forbidden" } }))).status, 403);
    assert.equal((await pdfApi.GET(pdfRequest(`&reportId=${oid(123)}`))).status, 404);assert.equal(state.writes, 0);
  });
  await check("Amending a compliance-stage submission archives the IM review and returns it to the IM queue", async () => {
    await bind();const body = { profileId: ids.profile, revision: state.profile.onboardingForms.revision,
      remarks: "IM reviewed all submitted evidence.", requestId: "20000000-0000-4000-8000-000000000001" };
    assert.equal((await verificationApi.POST(request("onboarding-verification", "manager", body, "POST"))).status, 201);
    assert.equal(state.profile.status, "compliance_verification");const original = copy(state.profile.onboardingImVerification);
    assert.equal((await patch()).status, 200);assert.equal(state.profile.status, "im_verification");assert.equal(state.profile.onboardingImVerification, null);
    assert.deepEqual(state.profile.onboardingImVerificationHistory, [original]);assert(!state.profile.onboardingVerification);
    const co = await verificationApi.POST(request("onboarding-verification", "officer", { ...body, revision: state.profile.onboardingForms.revision }, "POST"));assert.equal(co.status, 409);
    const queue = await (await verificationApi.GET(request("onboarding-verification", "officer"))).json();assert.deepEqual(queue.clients, []);
  });
  await check("Real Mongoose casts and validates hidden immutable archived reports in the same atomic amendment update", async () => {
    await bind();await complete();const report = state.profile.onboardingVerification;
    const Model = createServerModuleLoader()("src/models/ClientProfile.js").default;
    assert.equal(Model.schema.path("onboardingVerificationHistory").options.select, false);
    const q = Model.findOneAndUpdate({ _id: ids.profile }, { $set: { status: "awaiting_verification", onboardingVerification: null }, $push: { onboardingVerificationHistory: report } }, { runValidators: true });
    const cast = q._castUpdate(q.getUpdate());assert.equal(String(cast.$push.onboardingVerificationHistory.reportId), String(report.reportId));
    assert.equal(cast.$push.onboardingVerificationHistory.remarks, report.remarks);assert.equal(cast.$set.onboardingVerification, null);
    await q.validate(cast, q.getOptions(), false);
  });
  console.log(`Passed ${count} amendment and PDF-freshness integration groups; no network or live data.`);
})().catch(error => { console.error(error);process.exitCode = 1; });
