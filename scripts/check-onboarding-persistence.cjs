// Real shared validation/state transitions and protected handlers with isolated DB/auth/provider doubles.
// No environment configuration, network calls, real clients or documents.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { createFilledPdfDriveFixture } = require("./lib/filled-pdf-drive-fixture.cjs");
const oid = (n) => n.toString(16).padStart(24, "0");
const ids = { company: oid(1), foreign: oid(2), profile: oid(3), client: oid(4), manager: oid(5), officer: oid(6), stranger: oid(7), inactive: oid(8) };
const copy = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const actors = {
  client: { id: ids.client, role: "client", companyId: ids.company }, manager: { id: ids.manager, role: "rm", companyId: ids.company },
  officer: { id: ids.officer, role: "supervisor", companyId: ids.company }, stranger: { id: ids.stranger, role: "rm", companyId: ids.company },
  inactive: { id: ids.inactive, role: "client", companyId: ids.company }, foreign: { id: ids.client, role: "client", companyId: ids.foreign },
};
let state, checks = 0;
function reset() {
  state = { profiles: [{ _id: ids.profile, companyId: ids.company, companyName: "Invented Onboarding Company", userId: ids.client, assignedToUserId: ids.manager,
    sharedWithUserIds: [], createdByUserId: ids.manager, status: "ongoing", onboardingType: "individual", createdAt: "2026-01-01T00:00:00.000Z", onboarding: { currentStep: 6, completedSteps: [1, 2, 3, 4, 5], progress: 80 }, accountHolders: { isJoint: false }, documents: { uploads: [] } }],
    users: Object.values(actors).filter((actor) => actor !== actors.foreign).map((actor) => ({ _id: actor.id, role: actor.role, companyId: actor.companyId, isActive: actor.id !== ids.inactive, fullName: `Invented ${actor.role}`, username: `invented-${actor.id}`, email: "invented@example.test" })), writes: 0, metadataCalls: 0, beforeWrite: null, providerFailure: false };
}
const pathValue = (row, path) => path.split(".").reduce((value, key) => value?.[key], row);
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some((clause) => matches(row, clause));
    const actual = pathValue(row, key);
    if (value === null) return actual == null;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if ("$ne" in value) return actual !== value.$ne;
      if ("$exists" in value) return (actual !== undefined) === value.$exists;
      if ("$in" in value) return value.$in.map(String).includes(String(actual));
    }
    if (Array.isArray(value)) return JSON.stringify(actual) === JSON.stringify(value);
    if (Array.isArray(actual)) return actual.map(String).includes(String(value));
    return String(actual) === String(value);
  });
}
function setPath(row, path, value) {
  const keys = path.split("."); let target = row;
  for (const key of keys.slice(0, -1)) target = target[key] ||= {};
  target[keys.at(-1)] = copy(value);
}
const query = (getter) => {
  const q = { select() { return q; }, sort() { return q; }, lean: async () => copy(await getter()) };
  return q;
};
const driveFixture = createFilledPdfDriveFixture({ getState: () => state });
const load = createServerModuleLoader({ overrides: {
  ...driveFixture.overrides,
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  "@/lib/auth": { verifyToken: (req) => actors[req.headers.get("x-actor")] || null },
  "@/models/User": { __esModule: true, default: { findOne: (filter) => query(() => state.users.find((row) => matches(row, filter)) || null), find: (filter) => query(() => state.users.filter((row) => matches(row, filter))) } },
  "@/models/ClientProfile": { __esModule: true, default: {
    findOne: (filter) => query(() => state.profiles.find((row) => matches(row, filter)) || null),
    find: (filter) => query(() => state.profiles.filter((row) => matches(row, filter))),
    findOneAndUpdate: (filter, update) => query(async () => {
      if (state.beforeWrite) { const hook = state.beforeWrite; state.beforeWrite = null; await hook(); }
      const row = state.profiles.find((item) => matches(item, filter));
      if (!row) return null;
      for (const [key, value] of Object.entries(update.$set)) setPath(row, key, value);
      state.writes += 1; return row;
    }),
  } },
  "@/lib/storage/documentProvider": { getDocumentProvider: (upload, options) => ({ getMetadata: async () => {
    state.metadataCalls += 1;
    if (state.providerFailure) throw new Error("upstream secret-token must not leak");
    return { companyId: options.companyId, clientId: ids.client, profileId: ids.profile, storageId: upload.storageId, sizeBytes: 10, storageConnectionId: upload.storageConnectionId, folderId: upload.driveFolderId };
  } }) },
  "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
} });
const contract = load("src/lib/onboarding/contract.js");
const service = load("src/lib/onboarding/server.js");
const api = load("src/app/api/client-onboarding/route.js");
const req = (method, body, actor = "client", suffix = "") => new Request(`http://localhost/api/client-onboarding${suffix}`, { method, headers: { "Content-Type": "application/json", "x-actor": actor }, ...(method === "PATCH" ? { body: JSON.stringify(body) } : {}) });
const answersFor = (phase, section, previous = {}, context = { isJoint: false }) => {
  const answers = { ...previous };
  for (const field of contract.getSectionDefinition(phase, section).fields) {
    if (!contract.isFieldApplicable(field, answers, context)) continue;
    let value = field.type === "checkbox" ? Boolean(field.mustBeTrue) : field.options?.[0] || (field.type === "money" ? "100 GBP" : field.type === "date" ? "1990-02-15" : field.type === "country" ? "United Kingdom" : field.type === "email" ? "invented@example.test" : field.type === "tel" ? "+447700900111" : "Invented answer");
    if (/^holder[12]\.nci\.primary1$/.test(field.name)) value = true;
    answers[field.name] = value;
  }
  return Object.fromEntries(contract.getSectionDefinition(phase, section).fields.filter((field) => Object.hasOwn(answers, field.name)).map((field) => [field.name, answers[field.name]]));
};
function advanceAll({ documents = true } = {}) {
  let profile = copy(state.profiles[0]);
  if (documents) profile.documents.uploads = [{ storageId: oid(100), storageProvider: "gridfs", category: "Identity", originalName: "invented-id.txt", sizeBytes: 10 }, { storageId: oid(101), storageProvider: "gridfs", category: "Proof of Address", originalName: "invented-address.txt", sizeBytes: 10 }];
  for (const phase of contract.ONBOARDING_PHASES) for (const section of phase.sections) {
    const current = contract.formsFromProfile(profile)[String(phase.phase)].answers;
    const input = service.validateOnboardingInput({ phase: phase.phase, section: section.index, answers: answersFor(phase.phase, section.index, current), revision: profile.onboardingForms?.revision || 0, completeSection: true, completePhase: section.index === phase.sections.length - 1 });
    const result = service.prepareOnboardingUpdate(profile, input, "2026-01-02T00:00:00.000Z");
    profile.onboardingForms = result.record; profile.onboarding = result.onboarding;
  }
  return profile;
}
async function check(name, work) { reset(); await work(); checks += 1; console.log(`ok ${checks} - ${name}`); }
async function main() {
 await check("legacy seeded phase/progress never becomes submitted answers", () => {
   const summary = contract.deriveOnboardingState(state.profiles[0]); assert.equal(summary.progress, 0); assert.deepEqual(summary.completedSteps, []);
   assert.deepEqual(contract.buildSavedSubmissions(state.profiles[0]), []);
 });
 await check("complete contract covers all six phases and21 subsections without duplicate names", () => {
   assert.equal(contract.ONBOARDING_PHASES.length, 6); assert.equal(contract.ONBOARDING_PHASES.reduce((n, phase) => n + phase.sections.length, 0), 21);
   for (const phase of contract.ONBOARDING_PHASES) { const names = phase.sections.flatMap((part) => part.fields.map((field) => field.name)); assert.equal(new Set(names).size, names.length); }
 });
 await check("authentication, stale claims and inactive accounts cannot read or write", async () => {
   for (const actor of ["missing", "foreign", "inactive"]) {
     assert([401, 403].includes((await api.GET(req("GET", null, actor))).status));
     assert([401, 403].includes((await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: {}, revision: 0 }, actor))).status));
   }
   assert.equal(state.writes, 0);
 });
 await check("only clients write while authorized managers/officers read their permitted profile", async () => {
   for (const actor of ["manager", "officer"]) { assert.equal((await api.GET(req("GET", null, actor, `?profileId=${ids.profile}`))).status, 200); assert.equal((await api.PATCH(req("PATCH", {}, actor))).status, 403); }
   assert.equal((await api.GET(req("GET", null, "stranger", `?profileId=${ids.profile}`))).status, 404);
   state.profiles[0].sharedWithUserIds = [ids.stranger]; assert.equal((await api.GET(req("GET", null, "stranger", `?profileId=${ids.profile}`))).status, 200);
 });
 await check("on-hold/cancelled own reads are sealed and writes are blocked", async () => {
   for (const status of ["on_hold", "cancelled"]) { state.profiles[0].status = status; const result = await (await api.GET(req("GET"))).json(); assert(!Object.hasOwn(result, "forms")); assert(!Object.hasOwn(result, "uploads")); assert(!Object.hasOwn(result, "phases")); assert.equal((await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: {}, revision: 0 }))).status, 409); }
   assert.equal(state.writes, 0);
 });
 await check("future phases and subsections cannot be saved before predecessors", async () => {
   for (const [phase, section] of [[2, 0], [1, 1]]) { const response = await api.PATCH(req("PATCH", { phase, section, answers: {}, revision: 0 })); assert.equal(response.status, 409); }
   assert.equal(state.writes, 0);
 });
 await check("a partial subsection draft saves and reloads exactly, without invented fields", async () => {
   const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { "holder1.forenames": "Actual typed answer" }, revision: 0 }));
   assert.equal(response.status, 200); const body = await response.json(); assert.equal(body.forms[1].answers["holder1.forenames"], "Actual typed answer"); assert.equal(body.forms[1].sections[0].status, "draft"); assert.equal(body.onboarding.progress, 0);
   assert.deepEqual((await (await api.GET(req("GET"))).json()).forms[1].answers, { "holder1.forenames": "Actual typed answer" });
 });
 await check("completion rejects missing, invalid country, date, email and telephone", async () => {
   const valid = answersFor(1, 0);
   for (const [name, value] of [["holder1.forenames", ""], ["holder1.country", "Imaginary"], ["holder1.dob", "2001-02-30"], ["holder1.email", "broken"], ["holder1.mobile", "letters"]]) {
     const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { ...valid, [name]: value }, revision: 0, completeSection: true })); assert.equal(response.status, 422); assert((await response.json()).missingFields.includes(name));
   }
   assert.equal(state.writes, 0);
 });
 await check("checkbox No, optional holders/advisers and conditional fields validate honestly", () => {
   assert.equal(contract.sectionValidation(1, 5, {}).valid, true);
   assert.equal(contract.sectionValidation(1, 4, {}).valid, true);
   assert.equal(contract.isJointAnswers({ "holder2.nci.primary1": false }), false);
   const personal = answersFor(1, 0); assert(contract.sectionValidation(1, 0, personal).valid);
   personal["holder1.civilStatus"] = "Married"; assert(!contract.sectionValidation(1, 0, personal).valid);
   assert(!contract.sectionValidation(1, 4, { "adviser1.fullName": "Provided adviser" }).valid);
 });
 await check("invalid/unknown fields, Mongo operators, wrong scalar types andoversized requests are rejected atomically", async () => {
   for (const body of [{ phase: 1, section: 0, revision: 0, answers: { "$set": "bad" } }, { phase: 1, section: 0, revision: 0, answers: { "holder1.email": {} } }, { phase: 1, section: 0, revision: 0, answers: { "risk.q1": "bad" } }, { phase: 1, section: 0, revision: 0, answers: {}, companyId: ids.foreign }]) assert.equal((await api.PATCH(req("PATCH", body))).status, 400);
   assert.equal((await api.PATCH(req("PATCH", { phase: 1, section: 0, revision: 0, answers: { "holder1.forenames": "a".repeat(140000) } }))).status, 413);
   assert.equal(state.writes, 0);
 });
 await check("revision conflicts never overwrite newer saved answers", async () => {
   assert.equal((await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { "holder1.forenames": "First answer" }, revision: 0 }))).status, 200);
   const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { "holder1.forenames": "Stale answer" }, revision: 0 })); assert.equal(response.status, 409); assert.equal((await response.json()).current.forms[1].answers["holder1.forenames"], "First answer"); assert.equal(state.writes, 1);
 });
 await check("atomic profile status guard defeats concurrent manager halt", async () => {
   state.beforeWrite = () => { state.profiles[0].status = "on_hold"; };
   const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { "holder1.forenames": "Do not save" }, revision: 0 })); assert.equal(response.status, 409); assert.equal((await response.json()).code, "ONBOARDING_HALTED"); assert.equal(state.writes, 0);
 });
 await check("atomic compare-and-swap rejects a concurrent revision change", async () => {
   state.beforeWrite = () => { state.profiles[0].onboardingForms = { revision: 1, phases: [] }; };
   const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { "holder1.forenames": "Do not save" }, revision: 0 })); assert.equal(response.status, 409); assert.equal(state.writes, 0);
 });
 await check("atomic account-type guard rejects a concurrent workflow change", async () => {
   state.beforeWrite = () => { state.profiles[0].onboardingType = "corporate"; };
   const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, answers: { "holder1.forenames": "Do not save" }, revision: 0 })); assert.equal(response.status, 409); assert.equal(state.writes, 0);
 });
 await check("all subsections/phases complete to100% with a final real-answer/document snapshot", () => {
   const completed = advanceAll(); const summary = contract.deriveOnboardingState(completed); assert.equal(summary.progress, 100); assert.equal(summary.status, "submitted"); assert.deepEqual(summary.completedSteps, [1, 2, 3, 4, 5, 6]);
   assert.equal(completed.onboardingForms.completedSnapshot.phases.length, 6); assert.equal(completed.onboardingForms.completedSnapshot.documents.length, 2);
   assert.equal(completed.onboardingForms.completedSnapshot.phases[0].answers.find((answer) => answer.name === "dailyNewsWrapUp").value, false);
 });
 await check("earlier editing invalidates downstream completion while preserving saved answers", () => {
   const profile = advanceAll(); profile.onboardingForms.completedSnapshot = null; profile.onboardingForms.phases[5].completedAt = null; const result = service.prepareOnboardingUpdate(profile, service.validateOnboardingInput({ phase: 1, section: 0, answers: { "holder1.forenames": "Edited real answer" }, revision: profile.onboardingForms.revision }));
   assert.equal(result.onboarding.progress, 0); assert.equal(result.record.completedSnapshot, null); assert(result.forms[3].answers["fp.netWorth"]); assert(result.forms[6].sections.every((section) => !section.completedAt));
 });
 await check("submitted and verified forms allow complete validated answer amendments while uploads remain sealed", async () => {
   for (const status of ["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"]) {
     reset(); const profile = advanceAll(); profile.status = status;
     if (status === "completed") profile.onboarding.approvedAt = "2026-01-03T00:00:00.000Z";
     state.profiles[0] = profile;
     const read = await api.GET(req("GET")); assert.equal(read.status, 200);
     const data = await read.json(); assert.equal(Object.keys(data.forms).length, 6); assert.equal(data.status, ["ongoing", "awaiting_verification"].includes(status) ? "im_verification" : status);
     assert.equal(data.isSubmitted, true);assert.equal(data.canEditAnswers, true);
     const response = await api.PATCH(req("PATCH", { phase: 1, section: 0, revision: profile.onboardingForms.revision, answers: { "holder1.forenames": "Saved amendment" } }));
     assert.equal(response.status, 200);const updated = await response.json();assert.equal(updated.status, "im_verification");assert.equal(updated.onboarding.progress, 100);
     assert.equal(updated.forms[1].answers["holder1.forenames"], "Saved amendment");
   }
   assert.equal(state.writes, 1);
 });
 await check("phase6 needs actual categorized documents and checked confirmations", () => {
   const answers = { "docs.passport": true, "docs.utilityBill": true, "docs.notes": "No additional documents" };
   assert(!contract.sectionValidation(6, 0, answers, { uploads: [] }).valid);
   assert(!contract.sectionValidation(6, 0, answers, { uploads: [{ category: "Other Documents" }] }).valid);
   assert(contract.sectionValidation(6, 0, answers, { uploads: [{ category: "Identity" }, { category: "Proof of Address" }] }).valid);
 });
 await check("final save verifies protected provider ownership without reading document bytes", async () => {
   const profile = advanceAll(); profile.onboardingForms.completedSnapshot = null;
   profile.onboardingForms.phases[5].completedAt = null; profile.onboardingForms.phases[5].sections[0].completedAt = null;
   state.profiles[0] = profile;
   const response = await api.PATCH(req("PATCH", { phase: 6, section: 0, answers: {}, revision: profile.onboardingForms.revision, completePhase: true })); assert.equal(response.status, 200); assert.equal(state.metadataCalls, 2); const body = await response.json(); assert.equal(body.onboarding.progress, 100); assert.equal(body.status, "im_verification"); assert.equal(body.uploads.filter((document) => document.kind === "filled_onboarding_form").length, 1);
 });
 await check("provider failures are sanitized and cannot finalize a form", async () => {
   const profile = advanceAll(); profile.onboardingForms.completedSnapshot = null; profile.onboardingForms.phases[5].completedAt = null; state.profiles[0] = profile; state.providerFailure = true;
   const response = await api.PATCH(req("PATCH", { phase: 6, section: 0, answers: {}, revision: profile.onboardingForms.revision, completePhase: true })); assert.equal(response.status, 503); assert(!(await response.text()).includes("secret-token")); assert.equal(state.writes, 0);
 });
 await check("document deletion/replacement during final save defeats the snapshot commit", async () => {
   const profile = advanceAll(); profile.onboardingForms.completedSnapshot = null; profile.onboardingForms.phases[5].completedAt = null; state.profiles[0] = profile;
   state.beforeWrite = () => { state.profiles[0].documents.uploads.pop(); };
   assert.equal((await api.PATCH(req("PATCH", { phase: 6, section: 0, answers: {}, revision: profile.onboardingForms.revision, completePhase: true }))).status, 409); assert.equal(state.writes, 0);
 });
 await check("staff lists contain progress only; answers and uploads require an authorized detail read", async () => {
   state.profiles[0] = advanceAll(); const response = await api.GET(req("GET", null, "officer", "?list=1")); const body = await response.json();
   assert.equal(response.headers.get("cache-control"), "private, no-store"); assert.equal(body.clients.length, 1); assert(!Object.hasOwn(body.clients[0], "forms")); assert(!Object.hasOwn(body.clients[0], "uploads")); assert(body.clients[0].phases.every((phase) => phase.sections.every((part) => part.fields.length === 0)));
   const detail = await (await api.GET(req("GET", null, "officer", `?profileId=${ids.profile}`))).json(); assert(detail.forms[1].answers["holder1.forenames"]); assert.equal(detail.phases[5].sections[0].fields.filter((field) => field.url).length, 3);
 });
 await check("submission display hides inactive conditional answers and derives completion honestly", () => {
   const profile = advanceAll(); const forms = contract.formsFromProfile(profile); forms[1].answers["holder1.spouseName"] = "Previously entered spouse";
   const phases = contract.buildSavedSubmissions({ forms, uploads: service.onboardingUploads(profile) }); assert(!phases[0].sections[0].fields.some((field) => field.key === "holder1.spouseName"));
   forms[1].answers["holder1.forenames"] = ""; assert.equal(contract.buildSavedSubmissions({ forms, uploads: service.onboardingUploads(profile) })[0].completed, false);
 });
 await check("actual schema stores dotted names as entry values and keeps full forms hidden", async () => {
   const Model = createServerModuleLoader()("src/models/ClientProfile.js").default; assert.equal(Model.schema.path("onboardingForms").options.select, false);
   const profile = new Model(advanceAll()); await profile.validate(); assert(profile.onboardingForms.phases[0].answers.some((answer) => answer.name === "holder1.forenames"));
 });
 console.log(`Passed ${checks} onboarding persistence checks; no live data or network used.`);
}
function makeValidAnswers(phase, isJoint = false, nonce = "fixture") {
  let answers = {};
  for (const section of contract.getPhaseDefinition(phase).sections) answers = { ...answers, ...answersFor(phase, section.index, answers, { isJoint }) };
  for (const [name, value] of Object.entries(answers)) if (value === "Invented answer") answers[name] = `Invented ${nonce} ${name}`;
  return answers;
}
function completeProfile(options) { reset(); return advanceAll(options); }
module.exports = { answersFor, makeValidAnswers, completeProfile, contract, ids };
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 1; });
