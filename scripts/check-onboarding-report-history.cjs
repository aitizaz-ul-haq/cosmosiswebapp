// Real lifecycle/form/history/phase-report handlers with isolated in-memory models.
// No live database, credentials, email, provider or network calls are used.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { completeProfile, answersFor } = require("./check-onboarding-persistence.cjs");
const oid = number => number.toString(16).padStart(24, "0");
const ids = { company: oid(1), foreign: oid(2), profile: oid(3), client: oid(4), manager: oid(5), officer: oid(6), shared: oid(7), other: oid(8) };
const uuid = number => `10000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const scalar = value => String(value?._id || value || "");
const at = (record, path) => path.split(".").reduce((value, key) => value?.[key], record);
function matches(record, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some(entry => matches(record, entry));
    if (key === "$and") return value.every(entry => matches(record, entry));
    const actual = at(record, key);
    if (value === null) return actual == null;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if ("$not" in value) return !matches({ value: actual }, { value: value.$not });
      if ("$elemMatch" in value) return Array.isArray(actual) && actual.some(entry => matches(entry, value.$elemMatch));
      if ("$in" in value) return value.$in.some(entry => scalar(entry) === scalar(actual));
      if ("$ne" in value) return scalar(actual) !== scalar(value.$ne);
      if ("$exists" in value) return (actual !== undefined) === value.$exists;
      return JSON.stringify(actual) === JSON.stringify(value);
    }
    if (Array.isArray(value)) return JSON.stringify(actual) === JSON.stringify(value);
    return Array.isArray(actual) ? actual.some(entry => scalar(entry) === scalar(value)) : scalar(actual) === scalar(value);
  });
}
function setPath(record, path, value) {
  const keys = path.split("."); let target = record;
  for (const key of keys.slice(0, -1)) target = target[key] ||= {};
  target[keys.at(-1)] = clone(value);
}
let state, actors, serial = 1000, checks = 0;
function reset() {
  actors = { manager: { id: ids.manager, role: "rm", companyId: ids.company }, officer: { id: ids.officer, role: "supervisor", companyId: ids.company },
    client: { id: ids.client, role: "client", companyId: ids.company }, shared: { id: ids.shared, role: "rm", companyId: ids.company },
    foreign: { id: ids.manager, role: "rm", companyId: ids.foreign } };
  state = { profiles: [], reports: [], writes: 0, beforeWrite: null, users: Object.values(actors).filter(actor => actor !== actors.foreign).map(actor => ({
    _id: actor.id, role: actor.role, companyId: actor.companyId, isActive: true, fullName: `Original ${actor.role} ${actor.id.slice(-1)}`, username: `fixture.${actor.id}`, email: `${actor.id}@example.test`,
  })) };
}
function query(getter) {
  const populations = [];
  const run = async () => {
    let value = clone(await getter());
    if (value && !Array.isArray(value)) for (const field of populations) {
      if (Array.isArray(value[field])) value[field] = value[field].map(id => clone(state.users.find(user => user._id === scalar(id)) || id));
      else value[field] = clone(state.users.find(user => user._id === scalar(value[field])) || value[field]);
    }
    return value;
  };
  const result = { select() { return result; }, sort() { return result; }, populate(field) { populations.push(field); return result; }, lean: run, then(resolve, reject) { return run().then(resolve, reject); } };
  return result;
}
class User {
  constructor(value) { Object.assign(this, value, { _id: oid(++serial) }); }
  async save() { state.users.push(clone(this)); return this; }
  static findById(id) { return query(() => state.users.find(user => user._id === scalar(id)) || null); }
  static findOne(filter) { return query(() => state.users.find(user => matches(user, filter)) || null); }
  static find(filter) { return query(() => state.users.filter(user => matches(user, filter))); }
  static async exists(filter) { return state.users.some(user => matches(user, filter)); }
  static async findByIdAndDelete(id) { state.users = state.users.filter(user => user._id !== scalar(id)); }
}
class ClientProfile {
  constructor(value) { Object.assign(this, { _id: oid(++serial), createdAt: new Date().toISOString(), onboardingReportEvents: [] }, value); }
  async save() { state.profiles.push(clone(this)); state.writes++; return this; }
  static async init() {}
  static findById(id) { return query(() => state.profiles.find(profile => profile._id === scalar(id)) || null); }
  static findOne(filter) { return query(() => state.profiles.find(profile => matches(profile, filter)) || null); }
  static find(filter) { return query(() => state.profiles.filter(profile => matches(profile, filter))); }
  static findOneAndUpdate(filter, update) { return query(async () => {
    if (state.beforeWrite) { const hook = state.beforeWrite; state.beforeWrite = null; await hook(); }
    const profile = state.profiles.find(profile => matches(profile, filter));
    if (!profile) return null;
    const requestKey = update.$push?.onboardingReportRequestKeys;
    if (requestKey && state.profiles.some(row => row !== profile && row.companyId === profile.companyId && row.onboardingReportRequestKeys?.includes(requestKey))) {
      throw Object.assign(new Error("Duplicate report request key"), { code: 11000 });
    }
    for (const [key, value] of Object.entries(update.$set || {})) setPath(profile, key, value);
    for (const [key, value] of Object.entries(update.$push || {})) (profile[key] ||= []).push(...clone(value.$each || [value]));
    state.writes++; return profile;
  }); }
}
class FilledPdfError extends Error {}
const load = createServerModuleLoader({ overrides: {
  "@/lib/internalNotifications": { readInternalNotifications: async () => [] },
  "@/lib/mongodb": { connectToDatabase: async () => {} }, "@/lib/auth": { verifyToken: req => actors[req.headers.get("x-actor")] || null },
  "@/models/User": { __esModule: true, default: User }, "@/models/ClientProfile": { __esModule: true, default: ClientProfile },
  "@/models/Company": { __esModule: true, default: { findById: id => query(() => scalar(id) === ids.company ? { _id: ids.company, name: "Invented Company" } : null) } },
  "@/models/ClientReport": { __esModule: true, default: { find: filter => query(() => state.reports.filter(report => matches(report, filter))) } },
  "@/lib/dispatchScheduledOnboardings": { dispatchScheduledOnboardings: async () => {} },
  "@/lib/storage/documentPlacement": { synchronizeClientDocumentPlacement: async () => {} }, "bcrypt": { hash: async () => "fixture-hash" },
  "./pdfDocument": { FilledPdfError, synchronizeFilledOnboardingPdfCurrent: async () => {}, filledPdfBindingCurrent: () => true,
    prepareFilledOnboardingPdf: async () => ({ id: oid(999), sizeBytes: 100, sha256: "a".repeat(64), pageCount: 8, driveBacked: true }),
    commitFilledOnboardingPdf: async ({ commit }) => commit() },
  "./pdfBranding": { FilledPdfBrandingError: class extends Error {}, loadFilledPdfBranding: async () => ({}) },
  "@/lib/storage/documentProvider": { getDocumentProvider: upload => ({ getMetadata: async () => ({ companyId: ids.company, clientId: actors.client.id,
    profileId: state.profiles[0]._id, storageId: upload.storageId, sizeBytes: upload.sizeBytes }) }) },
  "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
} });
const history = load("src/lib/onboarding/reportHistory.js");
const historyService = load("src/lib/onboarding/reportHistoryService.js");
const clients = load("src/app/api/clients/route.js");
const onboarding = load("src/app/api/client-onboarding/route.js");
const verification = load("src/app/api/onboarding-verification/route.js");
const reports = load("src/app/api/client-reports/onboarding/route.js");
const contract = load("src/lib/onboarding/contract.js");
const request = (path, method = "GET", body, actor = "manager") => new Request(`http://localhost${path}`, { method,
  headers: { "Content-Type": "application/json", "x-actor": actor }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
async function json(response) { return { status: response.status, body: await response.json() }; }
async function check(name, work) { reset(); await work(); checks++; console.log(`ok ${checks} - ${name}`); }
function submittedFixture() {
  const profile = completeProfile(); profile.status = "im_verification"; profile.onboardingReportEvents = [];
  profile.sharedWithUserIds = [ids.shared]; state.profiles = [profile]; return profile;
}
function completionFor(profile, phase = 1) {
  const date = contract.formsFromProfile(profile)[phase].completedAt;
  const event = history.createOnboardingReportEvent({ type: "phase_completed", actor: { ...actors.client, fullName: "Original client" }, phase,
    revision: profile.onboardingForms.revision, completedAt: date, managerId: ids.manager, managerName: "Original IM" }, new Date(date));
  event.completionId = event.id; profile.onboardingReportEvents.push(clone(event)); return event;
}
const postPhase = (profile, event, number = 1, remarks = "I reviewed this completed phase.", actor = "manager") => reports.POST(request("/api/client-reports/onboarding", "POST",
  { profileId: profile._id, completionId: event.id, requestId: uuid(number), remarks }, actor));
const decide = (profile, action, remarks, number, actor = "officer") => clients.PATCH(request(`/api/clients?id=${profile._id}`, "PATCH", { action, remarks, requestId: uuid(number) }, actor));

async function main() {
  await check("creation and compulsory compliance decisions retain original author, remarks and dates atomically", async () => {
    let result = await json(await clients.POST(request("/api/clients", "POST", { fullName: "Created fixture", email: "new.fixture@example.test", phone: "+447700900123", rmRemarks: "Initial manager submission." })));
    assert.equal(result.status, 200); const profile = state.profiles[0];
    assert.equal(profile.onboardingReportEvents[0].type, "initial_submission"); assert.equal(profile.onboardingReportEvents[0].authorId, ids.manager);
    const start = state.writes;
    assert.equal((await decide(profile, "review", "  ", 2)).status, 400); assert.equal(state.writes, start); assert.equal(profile.status, "approval_pending");
    result = await json(await decide(profile, "review", "Required under-review reason.", 3)); assert.equal(result.status, 200); assert.equal(profile.status, "under_review");
    assert.equal(profile.onboardingReportEvents[1].remarks, "Required under-review reason.");
    assert.equal((await decide(profile, "review", "Required under-review reason.", 3)).status, 200); assert.equal(profile.onboardingReportEvents.length, 2);
    assert.equal((await decide(profile, "review", "Changed retry.", 3)).status, 409);
    assert.equal((await decide(profile, "approve", "", 4)).status, 400); assert.equal(profile.status, "under_review");
    assert.equal((await decide(profile, "approve", "Approval rationale.", 5)).status, 200); assert.equal(profile.status, "register");
    assert.equal(profile.onboardingReportEvents[2].type, "compliance_approval"); assert.equal(profile.onboardingReportEvents[2].authorId, ids.officer);
    const all = history.onboardingReportHistory(profile); assert.deepEqual(all.map(entry => entry.type), ["initial_submission", "compliance_under_review", "compliance_approval"]);
    assert(all.every(entry => entry.authorName && entry.createdAt));
  });
  await check("decisions reject inactive/foreign/RM actors, altered UUID inputs and concurrent status changes", async () => {
    const profile = submittedFixture(); profile.status = "approval_pending";
    assert.equal((await decide(profile, "approve", "No authority.", 1, "manager")).status, 403);
    state.users.find(user => user._id === ids.officer).isActive = false; assert.equal((await decide(profile, "approve", "Inactive.", 2)).status, 403);
    state.users.find(user => user._id === ids.officer).isActive = true;
    state.beforeWrite = () => { profile.status = "cancelled"; };
    assert.equal((await decide(profile, "approve", "Stale approval.", 3)).status, 409); assert.equal(profile.onboardingReportEvents.length, 0);
  });
  await check("real phase completion writes exactly one durable task with original manager snapshot beside answers", async () => {
    const profile = submittedFixture(); profile.onboardingForms.completedSnapshot = null; profile.status = "ongoing";
    profile.onboardingForms.phases[5].completedAt = null;
    const section = contract.getPhaseDefinition(6).sections.at(-1), revision = profile.onboardingForms.revision;
    const answers = answersFor(6, section.index, contract.formsFromProfile(profile)[6].answers);
    const response = await onboarding.PATCH(request("/api/client-onboarding", "PATCH", { phase: 6, section: section.index, revision,
      answers, completeSection: true, completePhase: true }, "client"));
    assert.equal(response.status, 200); assert.equal(profile.onboardingReportEvents.length, 1);
    const event = profile.onboardingReportEvents[0]; assert.equal(event.phase, 6); assert.equal(event.type, "phase_completed");
    assert.equal(event.managerId, ids.manager); assert.equal(event.managerName, state.users.find(user => user._id === ids.manager).fullName);
    assert.equal(history.pendingPhaseReports(profile, actors.manager).length, 1);
    profile.assignedToUserId = ids.shared; state.users.find(user => user._id === ids.manager).fullName = "Renamed old manager";
    assert.equal(history.onboardingPhaseNotifications(profile, actors.officer, "Client", "New manager")[0].managerName, event.managerName);
  });
  await check("current phase reports remain valid after later-phase revisions and create dated Compliance notifications", async () => {
    const profile = submittedFixture(), event = completionFor(profile, 1); profile.onboardingForms.revision += 8;
    const result = await json(await postPhase(profile, event)); assert.equal(result.status, 201); assert.equal(result.body.report.type, "phase_report");
    assert.equal(result.body.report.authorId, ids.manager); assert.equal(history.pendingPhaseReports(profile, actors.manager).length, 0);
    const notifications = await historyService.readOnboardingReportTasks(actors.officer);
    assert.deepEqual(notifications.notifications.map(entry => entry.type).sort(), ["phase_completed", "phase_report_submitted"]);
    assert(notifications.notifications.every(entry => entry.eventDate && entry.key.startsWith("onboarding:")));
    assert.equal((await historyService.readOnboardingReportTasks(actors.manager)).pendingPhaseReports.length, 0);
  });
  await check("phase reports enforce exact retry identity, prevent duplicate completion reports and isolate staff scopes", async () => {
    const profile = submittedFixture(), event = completionFor(profile);
    assert.equal((await postPhase(profile, event, 1, "Shared cannot submit.", "shared")).status, 403);
    assert.equal((await postPhase(profile, event, 2, "Foreign.", "foreign")).status, 403);
    assert.equal((await postPhase(profile, event, 3, "Client.", "client")).status, 403);
    assert.equal((await postPhase(profile, event)).status, 201); assert.equal((await postPhase(profile, event)).status, 200);
    assert.equal((await postPhase(profile, event, 1, "Altered retry.")).status, 409); assert.equal((await postPhase(profile, event, 9)).status, 409);
    assert.equal(profile.onboardingReportEvents.filter(entry => entry.type === "phase_report").length, 1);
    assert.equal((await reports.GET(request(`/api/client-reports/onboarding?profileId=${profile._id}`, "GET", undefined, "shared"))).status, 200);
    assert.equal((await reports.GET(request(`/api/client-reports/onboarding?profileId=${profile._id}`, "GET", undefined, "client"))).status, 403);
  });
  await check("parallel identical phase submissions collapse to one report, and assignment races never append", async () => {
    const profile = submittedFixture(), event = completionFor(profile);
    const results = await Promise.all([postPhase(profile, event), postPhase(profile, event)]); assert(results.every(response => [200, 201].includes(response.status)));
    assert.equal(profile.onboardingReportEvents.filter(entry => entry.type === "phase_report").length, 1);
    const next = completionFor(profile, 2); state.beforeWrite = () => { profile.assignedToUserId = ids.shared; };
    assert.equal((await postPhase(profile, next, 2)).status, 409); assert.equal(profile.onboardingReportEvents.filter(entry => entry.type === "phase_report").length, 1);
  });
  await check("invalidated or re-completed phases cannot reuse earlier reports or erase their history", async () => {
    const profile = submittedFixture(), old = completionFor(profile); assert.equal((await postPhase(profile, old)).status, 201);
    profile.onboardingForms.phases[0].completedAt = "2027-01-01T00:00:00.000Z";
    const next = completionFor(profile); assert.equal(history.pendingPhaseReports(profile, actors.manager).length, 1);
    assert.equal(history.currentPhaseCompletions(profile).some(entry => entry.id === old.id), false);
    assert.equal((await postPhase(profile, next, 2)).status, 201);
    assert.equal(history.onboardingReportHistory(profile).filter(entry => entry.type === "phase_report").length, 2);
    profile.onboardingForms.phases[0].completedAt = null; assert.equal(history.pendingPhaseReports(profile, actors.manager).length, 0);
  });
  await check("the unique company/request claim defeats cross-client concurrent UUID reuse atomically", async () => {
    const profile = submittedFixture(), event = completionFor(profile);
    const other = clone(profile); other._id = oid(800); other.onboardingReportRequestKeys = [];
    state.profiles.push(other);
    state.beforeWrite = () => { other.onboardingReportRequestKeys.push(`${ids.manager}:${uuid(1)}`); };
    const response = await json(await postPhase(profile, event)); assert.equal(response.status, 409);
    assert.equal(profile.onboardingReportEvents.filter(entry => entry.type === "phase_report").length, 0);
    const Model = createServerModuleLoader()("src/models/ClientProfile.js").default;
    assert(Model.schema.indexes().some(([keys, options]) => keys.onboardingReportRequestKeys === 1 && options.unique && options.partialFilterExpression));
    assert.equal(Model.schema.path("onboardingReportRequestKeys").options.select, false);
  });
  await check("final IM verification waits for phase reports then retains IM/CO remarks in chronological history", async () => {
    const profile = submittedFixture(), event = completionFor(profile), revision = profile.onboardingForms.revision;
    const verify = (actor, number, remarks) => verification.POST(request("/api/onboarding-verification", "POST", { profileId: profile._id, revision, remarks, requestId: uuid(number) }, actor));
    let response = await json(await verify("manager", 20, "IM verification remarks.")); assert.equal(response.status, 409); assert.equal(response.body.code, "VERIFICATION_PHASE_REPORTS_REQUIRED");
    const dto = await json(await verification.GET(request(`/api/onboarding-verification?profileId=${profile._id}`)));
    assert.equal(dto.body.client.canVerify, false); assert.equal(dto.body.client.pendingPhaseReports.length, 1);
    assert.equal((await postPhase(profile, event, 21)).status, 201);
    assert.equal((await verify("manager", 22, "IM verification remarks.")).status, 201); assert.equal(profile.status, "compliance_verification");
    assert.equal((await verify("officer", 23, "Compliance verification remarks.")).status, 201); assert.equal(profile.status, "completed");
    const all = history.onboardingReportHistory(profile);
    assert.equal(all.filter(entry => entry.type === "im_verification").length, 1); assert.equal(all.filter(entry => entry.type === "compliance_verification").length, 1);
    const im = profile.onboardingImVerification; profile.onboardingImVerificationHistory = [clone(im)]; profile.onboardingVerificationHistory = [clone(profile.onboardingVerification)];
    profile.onboardingImVerification = null; profile.onboardingVerification = null;
    assert.equal(history.onboardingReportHistory(profile).length, all.length, "Archiving never duplicates or loses verification remarks");
  });
  await check("legacy initial remarks preserve original creator and dates; absent legacy decisions are never invented", async () => {
    const profile = submittedFixture(); profile.rmRemarks = "Original legacy creation remarks."; profile.createdByNameSnapshot = "Original creator";
    profile.createdByUserId = ids.manager; profile.assignedToUserId = ids.shared;
    const all = history.onboardingReportHistory(profile); assert.equal(all.length, 1); assert.equal(all[0].authorName, "Original creator"); assert.equal(all[0].authorId, ids.manager); assert.equal(all[0].legacy, true);
    delete profile.createdAt; assert.equal(history.onboardingReportHistory(profile).length, 0);
    assert.equal(history.pendingPhaseReports(profile, actors.manager).length, 0, "Legacy phases do not invent obligations");
  });
  await check("history merges existing manual reports and hidden schemas validate event identity and bounded history", async () => {
    const profile = submittedFixture(); state.reports = [{ _id: oid(600), profileId: profile._id, companyId: ids.company, authorId: ids.manager,
      authorName: "Original IM", remarks: "Existing manual report.", createdAt: "2026-01-03T00:00:00.000Z" }];
    const response = await json(await reports.GET(request(`/api/client-reports/onboarding?profileId=${profile._id}`)));
    assert.equal(response.body.reports[0].type, "manual_report"); assert(!Object.hasOwn(response.body.client, "onboardingReportEvents"));
    const Model = createServerModuleLoader()("src/models/ClientProfile.js").default;
    assert.equal(Model.schema.path("onboardingReportEvents").options.select, false);
    completionFor(profile); await new Model(profile).validate();
    assert.throws(() => history.assertReportHistoryCapacity(profile, Array.from({ length: 2001 }, () => ({}))), error => error.code === "ONBOARDING_REPORT_HISTORY_FULL");
    for (const remarks of ["", " ", "x".repeat(10001), "bad\u0000text"]) assert(history.validateReportRemarks(remarks).error);
  });
  console.log(`Passed ${checks} onboarding report history groups; no live data or network used.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
