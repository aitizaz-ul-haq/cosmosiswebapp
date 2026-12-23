// Full submission -> private filled PDF -> assigned-manager verification, offline.
// Real services/rendering with invented in-memory records; no network or live DB.
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { createFilledPdfDriveFixture } = require("./lib/filled-pdf-drive-fixture.cjs");
const { completeProfile, ids } = require("./check-onboarding-persistence.cjs");
const oid = n => n.toString(16).padStart(24, "0");
const clone = value => {
  if (value == null || typeof value !== "object") return value;
  if (value instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(String(value));
  if (value instanceof Date) return new Date(value);
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) return value.map(clone);
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)]));
};
const pathValue = (row, path) => path.split(".").reduce((value, key) => value?.[key], row);
const comparable = value => JSON.stringify(value, (key, entry) => entry instanceof mongoose.Types.ObjectId ? String(entry) : entry);
function matches(row, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some(part => matches(row, part));
    if (key === "$and") return expected.every(part => matches(row, part));
    const actual = pathValue(row, key);
    if (expected?.$elemMatch) return Array.isArray(actual) && actual.some(entry => matches(entry, expected.$elemMatch));
    if (expected && typeof expected === "object" && !Array.isArray(expected) && !(expected instanceof mongoose.Types.ObjectId)) {
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
      if ("$ne" in expected) return String(actual) !== String(expected.$ne);
      if ("$in" in expected) return expected.$in.map(String).includes(String(actual));
    }
    if (actual == null || expected == null) return actual == expected;
    if (Array.isArray(actual) && !Array.isArray(expected)) return actual.map(String).includes(String(expected));
    return typeof actual === "object" || typeof expected === "object" ? comparable(actual) === comparable(expected) : String(actual) === String(expected);
  });
}
function setPath(row, path, value) {
  const keys = path.split(".");let target = row;
  for (const key of keys.slice(0, -1)) target = target[key] ||= {};
  target[keys.at(-1)] = clone(value);
}
const query = getter => {
  const q = { select() { return q; }, sort() { return q; }, populate() { return q; }, lean: async () => clone(await getter()), then: (yes, no) => q.lean().then(yes, no) };
  return q;
};
let state, checks = 0;
const actors = {
  client: { id: ids.client, companyId: ids.company, role: "client" },
  manager: { id: ids.manager, companyId: ids.company, role: "rm" },
  officer: { id: ids.officer, companyId: ids.company, role: "supervisor" },
  shared: { id: ids.stranger, companyId: ids.company, role: "rm" },
};
function reset() {
  const profile = completeProfile();
  profile.onboardingForms.completedSnapshot = null;
  profile.onboardingForms.phases[5].completedAt = null;
  profile.onboardingForms.phases[5].sections[0].completedAt = null;
  profile.sharedWithUserIds = [ids.stranger];
  for (const upload of profile.documents.uploads) upload.url = `/api/client-documents/file/${upload.storageId}`;
  state = { profile, pdfs: [], writes: 0, beforeWrite: null, users: Object.entries(actors).map(([name, actor]) => ({
    _id: actor.id, companyId: actor.companyId, role: actor.role, fullName: `Example ${name}`, username: `example.${name}`, email: `${name}@example.test`, isActive: true,
  })) };
}
const profiles = {
  init: async () => {},
  findOne: filter => query(() => matches(state.profile, filter) ? state.profile : null),
  findById: id => query(() => String(id) === String(state.profile._id) ? state.profile : null),
  find: filter => query(() => matches(state.profile, filter) ? [state.profile] : []),
  findOneAndUpdate: (filter, update) => query(async () => {
    if (state.beforeWrite) { const hook = state.beforeWrite;state.beforeWrite = null;await hook(); }
    if (!matches(state.profile, filter)) return null;
    for (const [key, value] of Object.entries(update.$set || {})) setPath(state.profile, key, value);
    state.writes++;return state.profile;
  }),
};
const driveFixture = createFilledPdfDriveFixture({ getState: () => state });
const users = {
  findOne: filter => query(() => state.users.find(row => matches(row, filter)) || null),
  find: filter => query(() => state.users.filter(row => matches(row, filter))),
};
const load = createServerModuleLoader({ overrides: {
  ...driveFixture.overrides,
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  "@/lib/auth": { verifyToken: req => actors[req.headers.get("x-actor")] || null },
  "@/models/User": { __esModule: true, default: users },
  "@/models/ClientProfile": { __esModule: true, default: profiles },
  "@/lib/storage/documentPlacement": { synchronizeClientDocumentPlacement: async () => { throw new Error("Unexpected storage mutation"); } },
  "@/lib/storage/documentProvider": { getDocumentProvider: upload => ({ getMetadata: async () => ({
    companyId: ids.company, clientId: ids.client, profileId: ids.profile, storageId: String(upload.storageId), sizeBytes: 10,
  }) }) },
} });
const onboarding = load("src/app/api/client-onboarding/route.js");
const verification = load("src/app/api/onboarding-verification/route.js");
const pdf = load("src/app/api/client-onboarding/pdf/route.js");
const mine = load("src/app/api/client-documents/mine/route.js");
const clients = load("src/app/api/clients/route.js");
const request = (path, actor = "client", body, method = body ? "POST" : "GET") => new Request(`http://localhost/api/${path}`, {
  method, headers: { "x-actor": actor, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
});
const submit = () => onboarding.PATCH(request("client-onboarding", "client", { phase: 6, section: 0, answers: {}, revision: state.profile.onboardingForms.revision, completePhase: true }, "PATCH"));
async function check(name, work) { reset();await work();checks++;console.log(`PASS ${name}`); }
(async () => {
  await check("final client submission generates, binds and lists an actual private PDF", async () => {
    const response = await submit();assert.equal(response.status, 200);
    const body = await response.json();assert.equal(body.status, "im_verification");assert.equal(body.onboarding.progress, 100);
    assert.equal(state.pdfs.length, 1);assert.equal(driveFixture.artifactBytes(state.pdfs[0]).subarray(0, 5).toString(), "%PDF-");
    assert(!Object.hasOwn(state.pdfs[0], "bytes"));assert.equal(state.pdfs[0].storageProvider, "google-drive");
    assert.equal(driveFixture.currentBytes(ids.profile).length, state.pdfs[0].sizeBytes);
    const list = await (await mine.GET(request("client-documents/mine"))).json();assert.equal(list.documents.length, 3);assert.equal(list.canUpload, false);
    const generated = list.documents.find(doc => doc.kind === "filled_onboarding_form");assert(generated);assert(generated.sizeBytes > 1000);
    const read = await pdf.GET(request(`client-onboarding/pdf?profileId=${ids.profile}`));assert.equal(read.status, 200, read.status !== 200 ? await read.text() : "");assert.equal(read.headers.get("content-type"), "application/pdf");
    assert.equal(Buffer.from(await read.arrayBuffer()).length, generated.sizeBytes);
  });
  await check("IM then compliance verification writes one immutable final report and keeps form/docs readable", async () => {
    assert.equal((await submit()).status, 200);
    const list = await (await verification.GET(request("onboarding-verification", "officer"))).json();assert.equal(list.clients.length, 0);
    const input = { profileId: ids.profile, revision: state.profile.onboardingForms.revision, remarks: "All six phases and supporting documents reviewed.", requestId: "11111111-1111-4111-8111-111111111111" };
    assert.equal((await verification.POST(request("onboarding-verification", "officer", input))).status, 409);
    assert.equal((await verification.POST(request("onboarding-verification", "shared", input))).status, 403);
    const im = await verification.POST(request("onboarding-verification", "manager", input));assert.equal(im.status, 201);
    assert.equal((await im.json()).client.status, "compliance_verification");
    const queue = await (await verification.GET(request("onboarding-verification", "officer"))).json();assert.equal(queue.clients.length, 1);assert.equal(queue.clients[0].imVerification.remarks, input.remarks);
    const saved = await verification.POST(request("onboarding-verification", "officer", input));assert.equal(saved.status, 201);
    const final = await saved.json();assert.equal(final.client.status, "completed");assert.equal(final.report.phases.length, 6);assert.equal(final.report.documents.length, 3);assert.equal(final.report.remarks, input.remarks);
    const retry = await verification.POST(request("onboarding-verification", "officer", input));assert.equal(retry.status, 200);assert.equal((await retry.json()).report.id, final.report.id);
    assert.equal(state.pdfs.length, 1);assert.equal(state.writes, 3);
    const own = await (await onboarding.GET(request("client-onboarding"))).json();assert.equal(own.status, "completed");assert.equal(own.onboarding.status, "approved");assert.equal(own.phases.length, 6);
    assert.equal((await mine.GET(request("client-documents/mine"))).status, 200);
    assert.equal((await pdf.GET(request(`client-onboarding/pdf?profileId=${ids.profile}`))).status, 200);
  });
  await check("generic client status/type APIs cannot reopen submitted or verified forms", async () => {
    for (const status of ["awaiting_verification", "im_verification", "compliance_verification", "completed", "ongoing"]) {
      state.profile = completeProfile();state.profile.status = status;
      for (const [actor, body] of [["manager", { status: "ongoing" }], ["officer", { status: "on_hold" }], ["officer", { onboardingType: "corporate" }]]) {
        const response = await clients.PATCH(request(`clients?id=${ids.profile}`, actor, body, "PATCH"));assert.equal(response.status, 409);assert.equal(state.profile.status, status);
      }
    }
    assert.equal(state.writes, 0);
  });
  await check("a concurrent final submission defeats a stale generic status update", async () => {
    state.beforeWrite = () => { state.profile.status = "awaiting_verification"; };
    const response = await clients.PATCH(request(`clients?id=${ids.profile}`, "manager", { status: "on_hold" }, "PATCH"));
    assert.equal(response.status, 409);assert.equal(state.profile.status, "awaiting_verification");assert.equal(state.writes, 0);
  });
  console.log(`Passed ${checks} full onboarding-completion integration groups; no network/live data.`);
})().catch(error => { console.error(error);process.exitCode = 1; });
