// Real client activity/form handlers with invented in-memory data only.
// No database, account credentials, external provider or network calls.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { completeProfile, answersFor, ids } = require("./check-onboarding-persistence.cjs");
const clone = value => value === undefined ? undefined : structuredClone(value);
const at = (row, path) => path.split(".").reduce((value, part) => value?.[part], row);
const oid = n => n.toString(16).padStart(24, "0");
const actors = { client: { id: ids.client, role: "client", companyId: ids.company },
  manager: { id: ids.manager, role: "rm", companyId: ids.company },
  foreign: { id: ids.client, role: "client", companyId: ids.foreign } };
let state, checks = 0;
function matches(row, filter) {
  if (!row) return false;
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$and") return expected.every(value => matches(row, value));
    if (key === "$or") return expected.some(value => matches(row, value));
    const actual = at(row, key);
    if (expected === null) return actual == null;
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
      if ("$ne" in expected) return String(actual) !== String(expected.$ne);
      if ("$in" in expected) return expected.$in.map(String).includes(String(actual));
      if ("$size" in expected) return Array.isArray(actual) && actual.length === expected.$size;
      if ("$not" in expected) return !Array.isArray(actual) || !actual.some(value => matches(value, expected.$not.$elemMatch));
    }
    return JSON.stringify(actual) === JSON.stringify(expected);
  });
}
function setPath(row, path, value) {
  const keys = path.split("."); let parent = row;
  for (const key of keys.slice(0, -1)) parent = parent[key] ||= {};
  parent[keys.at(-1)] = clone(value);
}
const query = getter => {
  const q = { select() { return q; }, sort() { return q; }, lean: async () => clone(await getter()) };
  return q;
};
function reset() {
  const profile = completeProfile();
  delete profile.onboardingForms;
  profile.status = "ongoing"; profile.internalNotificationEvents = [];
  state = { profile, users: [{ _id: ids.client, role: "client", companyId: ids.company, isActive: true,
    username: "invented.client", fullName: "Invented Activity Client", email: "client@example.test" },
  { _id: ids.manager, role: "rm", companyId: ids.company, isActive: true, fullName: "Invented Manager" }], writes: [], beforeWrite: null, providerFailure: false };
}
class PdfError extends Error {}
const pdf = { FilledPdfError: PdfError, FILLED_PDF_RENDERER_VERSION: "fixture",
  prepareFilledOnboardingPdf: async () => ({ id: oid(900), name: "Filled Onboarding Form.pdf", kind: "filled_onboarding_form", mimeType: "application/pdf", sizeBytes: 100,
    storageProvider: "google-drive", driveBacked: true, rendererVersion: "fixture", sha256: "a".repeat(64) }),
  commitFilledOnboardingPdf: async ({ commit }) => commit(), synchronizeFilledOnboardingPdfCurrent: async () => {} };
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  "@/lib/auth": { verifyToken: async req => actors[req.headers.get("x-actor")] || null },
  "@/models/User": { __esModule: true, default: { findOne: filter => query(() => state.users.find(row => matches(row, filter)) || null), find: filter => query(() => state.users.filter(row => matches(row, filter))) } },
  "@/models/ClientProfile": { __esModule: true, default: {
    findOne: filter => query(() => matches(state.profile, filter) ? state.profile : null),
    find: filter => query(() => matches(state.profile, filter) ? [state.profile] : []),
    findOneAndUpdate: (filter, update) => query(async () => {
      if (state.beforeWrite) { const hook = state.beforeWrite; state.beforeWrite = null; await hook(); }
      if (!matches(state.profile, filter)) return null;
      state.writes.push({ filter: clone(filter), update: clone(update) });
      for (const [key, value] of Object.entries(update.$set || {})) setPath(state.profile, key, value);
      for (const [key, value] of Object.entries(update.$push || {})) {
        const rows = at(state.profile, key) || [];
        setPath(state.profile, key, [...rows, ...clone(value.$each || [value])]);
      }
      return state.profile;
    }),
  } },
  "@/lib/storage/documentProvider": { getDocumentProvider: upload => ({ getMetadata: async () => {
    if (state.providerFailure) throw new Error("Invented provider failure");
    return { companyId: ids.company, clientId: ids.client, profileId: ids.profile, storageId: upload.storageId, sizeBytes: upload.sizeBytes };
  } }) },
  "./pdfDocument": pdf,
  "@/lib/onboarding/pdfDocument": pdf,
  "./pdfBranding": { FilledPdfBrandingError: PdfError },
  "@/lib/onboarding/pdfBranding": { FilledPdfBrandingError: PdfError },
} });
const activity = load("src/app/api/client-onboarding/activity/route.js");
const onboarding = load("src/app/api/client-onboarding/route.js");
const { createInternalNotificationEvent, MAX_INTERNAL_NOTIFICATION_EVENTS } = load("src/lib/internalNotificationEvents.js");
const request = (body, actor = "client", method = "POST") => new Request("http://localhost/api/client-onboarding/activity", {
  method, headers: { "Content-Type": "application/json", "x-actor": actor }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
const record = (body, actor) => activity.POST(request(body, actor));
const save = body => onboarding.PATCH(request(body, "client", "PATCH"));
const sectionInput = (extra = {}) => ({ phase: 1, section: 0, revision: state.profile.onboardingForms?.revision || 0,
  answers: answersFor(1, 0), completeSection: true, ...extra });
const events = () => state.profile.internalNotificationEvents || [];
const event = (type, details = {}) => createInternalNotificationEvent({ type, actor: { ...actors.client, fullName: "Invented Activity Client" }, recipientId: ids.manager, clientName: "Invented Activity Client", details });
async function check(name, run) { reset(); await run(); console.log(`ok ${++checks} - ${name}`); }

async function main() {
  await check("reader milestones use the persisted client and current assigned IM with original server metadata", async () => {
    const response = await record({ type: "prerequisite_reviewed", prerequisite: "charges" });
    assert.equal(response.status, 200); assert.equal((await response.json()).recorded, true);
    assert.equal(events().length, 1); const saved = events()[0];
    assert.equal(saved.recipientId, ids.manager); assert.equal(saved.actorId, ids.client); assert.equal(saved.actorRole, "client");
    assert.equal(saved.actorName, "Invented Activity Client"); assert.equal(saved.clientName, "Invented Activity Client");
    assert.equal(saved.details.prerequisite, "charges"); assert.match(saved.id, /^[a-f\d-]{36}$/); assert(new Date(saved.createdAt).getTime() > 0);
  });
  await check("repeated and simultaneous phase/prerequisite milestones append exactly once", async () => {
    for (const body of [{ type: "prerequisite_reviewed", prerequisite: "charges" }, { type: "prerequisite_reviewed", prerequisite: "terms" }, { type: "phase_started", phase: 1 }]) {
      const responses = await Promise.all([record(body), record(body), record(body)]);
      assert(responses.every(response => response.status === 200)); assert.equal((await (await record(body)).json()).recorded, false);
    }
    assert.equal(events().length, 3); assert.equal(state.writes.length, 3);
    assert.equal(events().find(row => row.type === "phase_started").details.phaseName, "Personal Details");
  });
  await check("unknown milestones, client-controlled recipients and malformed requests cannot append activity", async () => {
    for (const body of [null, [], {}, { type: "prerequisite_reviewed", prerequisite: "unknown" }, { type: "phase_started", phase: 0 },
      { type: "phase_started", phase: "1" }, { type: "phase_started", phase: 7 }, { type: "phase_started", phase: 1, recipientId: ids.officer },
      { type: "document_uploaded", documentName: "forged" }]) assert.equal((await record(body)).status, 400);
    const malformed = new Request("http://localhost/api/client-onboarding/activity", { method: "POST", body: "{" });
    assert.equal((await activity.POST(malformed)).status, 400); assert.equal((await record({ value: "x".repeat(1100) })).status, 413);
    assert.equal(events().length, 0); assert.equal(state.writes.length, 0);
  });
  await check("anonymous, staff, foreign and inactive clients cannot record a milestone", async () => {
    for (const actor of ["missing", "manager", "foreign"]) assert([401, 403].includes((await record({ type: "phase_started", phase: 1 }, actor)).status));
    state.users[0].isActive = false; assert.equal((await record({ type: "phase_started", phase: 1 })).status, 403);
    assert.equal(events().length, 0);
  });
  await check("future phases, sealed forms and unavailable lifecycles reject activity before writes", async () => {
    assert.equal((await record({ type: "phase_started", phase: 2 })).status, 409);
    for (const status of ["on_hold", "cancelled", "scheduled", "im_verification", "compliance_verification", "completed"]) {
      state.profile.status = status; assert.equal((await record({ type: "prerequisite_reviewed", prerequisite: "terms" })).status, 409);
    }
    state.profile.status = "ongoing"; state.profile.onboardingType = "corporate"; assert.equal((await record({ type: "phase_started", phase: 1 })).status, 409);
    state.profile = completeProfile(); assert.equal((await record({ type: "phase_started", phase: 1 })).status, 409);
    assert.equal(state.writes.length, 0);
  });
  await check("concurrent reassignment retries the milestone against its new manager; a concurrent hold emits nothing", async () => {
    state.beforeWrite = () => { state.profile.assignedToUserId = oid(77); };
    assert.equal((await record({ type: "phase_started", phase: 1 })).status, 200); assert.equal(events()[0].recipientId, oid(77));
    reset(); state.beforeWrite = () => { state.profile.status = "on_hold"; };
    assert.equal((await record({ type: "phase_started", phase: 1 })).status, 409); assert.equal(events().length, 0);
  });
  await check("autosaves remain quiet and a successful first subsection completion appends beside its answers", async () => {
    assert.equal((await save(sectionInput({ answers: { "holder1.forenames": "First draft" }, completeSection: false }))).status, 200);
    assert.equal(events().length, 0);
    assert.equal((await save(sectionInput())).status, 200); assert.equal(events().length, 1);
    const saved = events()[0]; assert.equal(saved.type, "subsection_completed"); assert.equal(saved.details.section, 0);
    assert.equal(saved.details.sectionTitle, "Account Holders"); assert.equal(saved.details.phaseName, "Personal Details");
    assert(state.writes.at(-1).update.$set.onboardingForms); assert.equal(state.writes.at(-1).update.$push.internalNotificationEvents.$each[0].id, saved.id);
  });
  await check("repeated completion is quiet while a genuinely re-completed subsection records a new event", async () => {
    assert.equal((await save(sectionInput())).status, 200);
    const completedAt = state.profile.onboardingForms.phases[0].sections[0].completedAt, original = clone(events()[0]);
    assert.equal((await save(sectionInput({ answers: {} }))).status, 200);
    assert.equal(state.profile.onboardingForms.phases[0].sections[0].completedAt, completedAt); assert.deepEqual(events(), [original]);
    assert.equal((await save(sectionInput({ answers: { "holder1.forenames": "Updated after completion" }, completeSection: false }))).status, 200);
    assert.equal((await save(sectionInput())).status, 200); assert.equal(events().length, 2);
    assert.deepEqual(events()[0], original); assert.notEqual(events()[1].id, original.id);
  });
  await check("invalid completions and concurrent source changes leave both answers and notifications uncommitted", async () => {
    assert.equal((await save(sectionInput({ answers: {} }))).status, 422);
    state.beforeWrite = () => { state.profile.assignedToUserId = oid(88); };
    assert.equal((await save(sectionInput())).status, 409); assert.equal(events().length, 0); assert.equal(state.profile.onboardingForms, undefined);
    state.beforeWrite = () => { state.profile.status = "on_hold"; };
    assert.equal((await save(sectionInput())).status, 409); assert.equal(events().length, 0); assert.equal(state.writes.length, 0);
  });
  await check("final submission appends its source event and existing phase task atomically without duplicate phase notifications", async () => {
    state.profile = completeProfile(); state.profile.internalNotificationEvents = [];
    state.profile.onboardingForms.completedSnapshot = null; state.profile.onboardingForms.phases[5].completedAt = null;
    state.profile.onboardingForms.phases[5].sections[0].completedAt = null;
    const response = await save({ phase: 6, section: 0, answers: {}, revision: state.profile.onboardingForms.revision, completePhase: true });
    assert.equal(response.status, 200); assert.equal(state.profile.status, "im_verification");
    assert.deepEqual(events().map(row => row.type), ["subsection_completed", "onboarding_submitted"]);
    assert.equal(state.profile.onboardingReportEvents.filter(row => row.type === "phase_completed").length, 1);
    assert.equal(state.writes.at(-1).update.$push.internalNotificationEvents.$each.length, 2);
    assert(!JSON.stringify(await response.json()).includes("internalNotificationEvents"));
  });
  await check("failed final validation/provider reads create no submitted notification or source mutation", async () => {
    state.profile = completeProfile(); state.profile.onboardingForms.completedSnapshot = null; state.profile.onboardingForms.phases[5].completedAt = null;
    state.providerFailure = true;
    assert.equal((await save({ phase: 6, section: 0, answers: {}, revision: state.profile.onboardingForms.revision, completePhase: true })).status, 503);
    assert.equal(events().length, 0); assert.equal(state.writes.length, 0);
  });
  await check("actual submitted amendments notify once per committed save while identical retries remain quiet", async () => {
    state.profile = completeProfile(); state.profile.internalNotificationEvents = [];
    const input = sectionInput({ answers: { "holder1.forenames": "Changed submitted name" }, completeSection: false });
    assert.equal((await save(input)).status, 200); assert.equal(events().length, 1); assert.equal(events()[0].type, "onboarding_amended");
    assert.equal(events()[0].details.sectionTitle, "Account Holders");
    assert.equal((await save({ ...input, revision: state.profile.onboardingForms.revision })).status, 200); assert.equal(events().length, 1);
    assert.equal((await save(sectionInput({ answers: { "holder1.forenames": "Another actual amendment" }, completeSection: false }))).status, 200);
    assert.equal(events().length, 2);
  });
  await check("full history blocks activity and source completion without silently dropping old events", async () => {
    state.profile.internalNotificationEvents = Array.from({ length: MAX_INTERNAL_NOTIFICATION_EVENTS }, () => event("document_uploaded"));
    assert.equal((await record({ type: "phase_started", phase: 1 })).status, 413);
    const response = await save(sectionInput()); assert.equal(response.status, 413); assert.equal((await response.json()).code, "INTERNAL_NOTIFICATION_HISTORY_FULL");
    assert.equal(events().length, MAX_INTERNAL_NOTIFICATION_EVENTS); assert.equal(state.profile.onboardingForms, undefined); assert.equal(state.writes.length, 0);
  });
  await check("the byte capacity also blocks oversized retained history before any source write", async () => {
    state.profile.internalNotificationEvents = [event("document_uploaded", { documentName: "x".repeat(4 * 1024 * 1024) })];
    assert.equal((await record({ type: "phase_started", phase: 1 })).status, 413);
    assert.equal((await save(sectionInput())).status, 413); assert.equal(state.writes.length, 0);
  });
  await check("a simultaneous independent notification defeats the checked-capacity source commit", async () => {
    state.beforeWrite = () => { state.profile.internalNotificationEvents.push(event("document_uploaded")); };
    assert.equal((await save(sectionInput())).status, 409);
    assert.equal(events().length, 1); assert.equal(events()[0].type, "document_uploaded"); assert.equal(state.profile.onboardingForms, undefined);
  });
  await check("the real profile schema keeps notification events hidden and validates recipient metadata", async () => {
    const Model = createServerModuleLoader()("src/models/ClientProfile.js").default;
    assert.equal(Model.schema.path("internalNotificationEvents").options.select, false);
    const profile = new Model({ ...completeProfile(), internalNotificationEvents: [event("phase_started", { phase: 1, phaseName: "Personal Details" })] });
    await profile.validate(); assert.equal(String(profile.internalNotificationEvents[0].recipientId), ids.manager);
    profile.internalNotificationEvents[0].type = "forged"; assert(profile.validateSync().errors["internalNotificationEvents.0.type"]);
  });
  console.log(`Passed ${checks} client activity notification groups; no live data or network used.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
