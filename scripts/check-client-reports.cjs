// Run: node scripts/check-client-reports.cjs
// Exercises the real reports handlers against isolated in-memory model/auth doubles.
// No MongoDB connection, credentials, email, or network request is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("next/dist/compiled/babel/bundle");
const { completeProfile } = require("./check-onboarding-persistence.cjs");
const ROOT = path.join(__dirname, "..");
const oid = (number) => number.toString(16).padStart(24, "0");
const ids = { company: oid(1), otherCompany: oid(2), rm: oid(3), otherRm: oid(4), officer: oid(5) };
const actor = (role = "rm", overrides = {}) => ({ id: ids.rm, companyId: ids.company, role, ...overrides });
let session = actor();
let databaseCalls = 0;
let idCounter = 5000;
const state = { profiles: [], reports: [], users: [], writes: 0, raceDuplicate: false };
const clone = (value) => structuredClone(value);
const scalar = (value) => value && typeof value === "object" && value._id ? String(value._id) : String(value);
const at = (record, key) => key.split(".").reduce((value, part) => value?.[part], record);
function matches(record, query = {}) {
  return Object.entries(query).every(([key, expected]) => {
    if (key === "$or") return expected.some((item) => matches(record, item));
    if (key === "$and") return expected.every((item) => matches(record, item));
    const actual = at(record, key);
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if (expected.$in) return expected.$in.some((item) => scalar(actual) === scalar(item));
      if (expected.$ne !== undefined) return scalar(actual) !== scalar(expected.$ne);
    }
    return Array.isArray(actual) ? actual.some((item) => scalar(item) === scalar(expected)) : scalar(actual) === scalar(expected);
  });
}
function queryFor(source, filter, single = false) {
  let sort = null;
  let limit = Infinity;
  const query = {
    select() { return query; }, populate() { return query; },
    sort(value) { sort = value; return query; },
    limit(value) { limit = value; return query; },
    async lean() {
      let records = source().filter((record) => matches(record, filter)).map(clone);
      if (sort) records.sort((a, b) => {
        for (const [key, direction] of Object.entries(sort)) {
          const left = at(a, key), right = at(b, key);
          if (left < right) return -direction;
          if (left > right) return direction;
        }
        return 0;
      });
      records = records.slice(0, limit);
      return single ? records[0] || null : records;
    },
    then(resolve, reject) { return query.lean().then(resolve, reject); },
  };
  return query;
}
const ClientProfile = {
  find: (query) => queryFor(() => state.profiles, query),
  findOne: (query) => queryFor(() => state.profiles, query, true),
};
const User = {
  findById: (id) => queryFor(() => state.users, { _id: id }, true),
  findOne: (query) => queryFor(() => state.users, query, true),
  find: (query) => queryFor(() => state.users, query),
};
const ClientReport = {
  async init() {},
  find: (query) => queryFor(() => state.reports, query),
  findOne: (query) => queryFor(() => state.reports, query, true),
  async aggregate(pipeline) {
    const groups = new Map();
    for (const report of state.reports.filter((item) => matches(item, pipeline[0].$match))) {
      const group = groups.get(report.profileId) || { _id: report.profileId, reportCount: 0, latestReportAt: null };
      group.reportCount += 1;
      if (!group.latestReportAt || report.createdAt > group.latestReportAt) group.latestReportAt = report.createdAt;
      groups.set(report.profileId, group);
    }
    return [...groups.values()].map(clone);
  },
  async create(value) {
    const report = { ...clone(value), _id: oid(++idCounter) };
    if (state.reports.some((item) => item.companyId === report.companyId && item.authorId === report.authorId && item.requestId === report.requestId)) {
      const error = new Error("Duplicate request"); error.code = 11000; throw error;
    }
    state.reports.push(report);
    state.writes += 1;
    if (state.raceDuplicate) { state.raceDuplicate = false; const error = new Error("Parallel request won"); error.code = 11000; throw error; }
    return { ...report, toObject: () => clone(report) };
  },
};
const moduleCache = new Map();
const overrides = {
  "next/server": { NextResponse: { json: (body, options = {}) => ({ status: options.status || 200, headers: options.headers || {}, body: JSON.parse(JSON.stringify(body)) }) } },
  "@/lib/auth": { verifyToken: () => session },
  "@/lib/mongodb": { connectToDatabase: async () => { databaseCalls += 1; } },
  "@/models/ClientProfile": { __esModule: true, default: ClientProfile },
  "@/models/ClientReport": { __esModule: true, default: ClientReport },
  "@/models/User": { __esModule: true, default: User },
};
function load(relative) {
  const absolute = path.join(ROOT, relative);
  if (moduleCache.has(absolute)) return moduleCache.get(absolute);
  const source = fs.readFileSync(absolute, "utf8");
  const code = babel.core().transformSync(source, { plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false }).code;
  const exports = {};
  moduleCache.set(absolute, exports);
  const imports = (name) => {
    if (Object.hasOwn(overrides, name)) return overrides[name];
    if (name.startsWith("@/")) return load(`src/${name.slice(2)}.js`);
    if (name.startsWith(".")) return load(path.relative(ROOT, path.resolve(path.dirname(absolute), `${name}.js`)));
    return require(name);
  };
  vm.runInNewContext(code, { exports, require: imports, console, Date, URL, Object, JSON, Math, String, Number, Boolean, Array, Set, Map, structuredClone }, { filename: absolute });
  return exports;
}
function savedProgress(phases) {
  const completed = completeProfile();
  return {
    onboardingForms: { ...completed.onboardingForms, phases: completed.onboardingForms.phases.filter((phase) => phases.includes(phase.phase)) },
    documents: completed.documents,
    accountHolders: completed.accountHolders,
  };
}
function reset() {
  databaseCalls = 0;
  state.reports = [];
  state.writes = 0;
  state.raceDuplicate = false;
  state.users = [
    { _id: ids.rm, fullName: "Morgan Hale", username: "m.hale", email: "morgan@example.test", role: "rm", companyId: ids.company },
    { _id: ids.officer, fullName: "Alex Reed", username: "a.reed", role: "supervisor", companyId: ids.company },
  ];
  state.profiles = ["approval_pending", "under_review", "register", "scheduled", "ongoing", "on_hold", "cancelled"].map((status, index) => ({
    _id: oid(100 + index), companyId: ids.company, assignedToUserId: ids.rm, sharedWithUserIds: [],
    userId: oid(200 + index),
    status, onboardingType: "individual", createdAt: new Date(`2026-11-${String(10 + index).padStart(2, "0")}T12:00:00.000Z`),
    onboarding: { status: "in_progress", currentStep: 3, completedSteps: [1, 2] },
    ...savedProgress([1, 2]),
    secretInternalField: "do-not-serialize-profile-secrets",
  }));
  state.profiles.push({ ...clone(state.profiles[4]), _id: oid(120), assignedToUserId: ids.otherRm, sharedWithUserIds: [ids.rm] });
  state.profiles.push({ ...clone(state.profiles[4]), _id: oid(121), assignedToUserId: ids.otherRm, sharedWithUserIds: [] });
  state.profiles.push({ ...clone(state.profiles[4]), _id: oid(122), companyId: ids.otherCompany });
  state.users.push(...state.profiles.slice(0, 7).map((profile, index) => ({
    _id: profile.userId, fullName: `Client ${index + 1}`, username: `client.${index + 1}`, companyId: ids.company, role: "client",
  })));
  session = actor();
}
const request = (body, search = "") => ({ url: `https://reports.example/api/client-reports${search}`, json: async () => body });
const uuid = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
let checks = 0;
async function check(name, fn) {
  reset();
  try { await fn(); checks += 1; console.log(`ok ${checks} - ${name}`); }
  catch (error) { error.message = `${name}: ${error.message}`; throw error; }
}

async function main() {
  const api = load("src/app/api/client-reports/route.js");
  const library = load("src/lib/clientReports.js");
  assert.equal(typeof api.GET, "function");
  assert.equal(typeof api.POST, "function");
  for (const method of ["PATCH", "PUT", "DELETE"]) assert.equal(api[method], undefined, `${method} must not rewrite report history`);
  const valid = (overrides = {}) => ({ profileId: oid(104), remarks: "Client reviewed their remaining onboarding requirements.", requestId: uuid(1), ...overrides });
  const get = (search = "") => api.GET(request(undefined, search));
  const post = (body = valid()) => api.POST(request(body));
  const bodyIds = (response) => response.body.clients.map((client) => client.profileId);
  const own = oid(104), shared = oid(120), unrelated = oid(121), otherTenant = oid(122);

  await check("operational report eligibility excludes completed clients without closing history access", async () => {
    for (const status of ["ongoing", "on_hold", "cancelled", "awaiting_verification", "im_verification", "compliance_verification"]) {
      assert.equal(library.isReportClientEligible({ status }), true, status);
      assert.equal(library.isReportClientListed({ status }), true, status);
    }
    assert.equal(library.isReportClientEligible({ status: "completed" }), true);
    assert.equal(library.isReportClientListed({ status: "completed" }), false);
    for (const client of [null, {}, { status: "approval_pending" }, { status: "under_review" }, { status: "register" }, { status: "scheduled" }]) {
      assert.equal(library.isReportClientListed(client), false);
    }
    const fixture = require("./user-guide/client-report-fixtures.cjs");
    const clients = [{ profileId: own, status: "ongoing" }, { profileId: shared, status: "completed" }];
    assert.deepEqual(fixture.reportClients(clients, []).map((client) => client.profileId), [own]);
    assert.deepEqual(fixture.reportClients(clients, [], { includeCompleted: true }).map((client) => client.profileId), [own, shared]);
  });
  await check("missing sessions are denied before database access", async () => {
    session = null;
    assert.equal((await get()).status, 401);
    assert.equal((await post()).status, 401);
    assert.equal(databaseCalls, 0);
  });
  await check("only valid RM or officer identities can read", async () => {
    for (const user of [actor("client"), actor("superadmin"), actor("unknown"), actor("rm", { id: "invalid" }), actor("rm", { companyId: "invalid" }), actor("rm", { id: null })]) {
      session = user; assert.equal((await get()).status, 403);
    }
    assert.equal(databaseCalls, 0);
  });
  await check("officers cannot create reports", async () => {
    session = actor("supervisor", { id: ids.officer });
    assert.equal((await post()).status, 403);
    assert.equal(state.writes, 0);
    assert.equal(databaseCalls, 0);
  });
  await check("RM list scopes engaged assigned/shared clients and excludes pre-registration statuses", async () => {
    const response = await get();
    assert.equal(response.status, 200);
    assert.equal(response.headers["Cache-Control"], "private, no-store");
    assert.equal(response.body.clients.length, 4);
    assert(bodyIds(response).includes(shared));
    assert(!bodyIds(response).includes(unrelated));
    assert(!bodyIds(response).includes(otherTenant));
    assert.deepEqual([...new Set(response.body.clients.map((client) => client.status))].sort(), ["ongoing", "on_hold", "cancelled"].sort());
    for (const profileId of [oid(100), oid(101), oid(102), oid(103)]) assert(!bodyIds(response).includes(profileId));
    assert.equal(response.body.clients.find((client) => client.profileId === own).fullName, "Client 5");
    assert(!JSON.stringify(response.body).includes("do-not-serialize-profile-secrets"));
    assert(Number.isFinite(Date.parse(response.body.serverTime)));
  });
  await check("officers see eligible clients throughout their company and never another tenant", async () => {
    session = actor("supervisor", { id: ids.officer });
    const response = await get();
    assert.equal(response.status, 200);
    assert.equal(response.body.clients.length, 5);
    assert(bodyIds(response).includes(unrelated));
    assert(!bodyIds(response).includes(otherTenant));
    assert.deepEqual([...new Set(response.body.clients.map((client) => client.status))].sort(), ["ongoing", "on_hold", "cancelled"].sort());
    for (const profileId of [oid(100), oid(101), oid(102), oid(103)]) assert(!bodyIds(response).includes(profileId));
  });
  await check("client lists and report details expose only a current same-company active manager's email", async () => {
    state.users.find((user) => user._id === oid(204)).email = "client@example.test";
    const assertContacts = async (expected) => {
      const list = await get();
      const client = list.body.clients.find((item) => item.profileId === own);
      assert.equal(client.email, "client@example.test");
      assert.equal(client.assignedToEmail, expected);
      const detail = await get(`?profileId=${own}`);
      assert.equal(detail.body.client.assignedToEmail, expected);
    };
    await assertContacts("morgan@example.test");
    const original = clone(state.users.find((user) => user._id === ids.rm));
    for (const changes of [null, { isActive: false }, { role: "client" }, { role: "supervisor" }, { companyId: ids.otherCompany }, { email: "" }]) {
      state.users = state.users.filter((user) => user._id !== ids.rm);
      if (changes) state.users.push({ ...original, ...changes });
      await assertContacts("");
    }
  });
  await check("RM report contact resolves every active same-company officer and deduplicates addresses", async () => {
    state.users.find((user) => user._id === ids.officer).email = " alex@example.test ";
    state.users.push(
      { _id: oid(31), role: "supervisor", companyId: ids.company, email: "alex@EXAMPLE.test" },
      { _id: oid(32), role: "supervisor", companyId: ids.company, email: "second@example.test", isActive: true },
      { _id: oid(33), role: "supervisor", companyId: ids.company, email: "inactive@example.test", isActive: false },
      { _id: oid(34), role: "supervisor", companyId: ids.otherCompany, email: "other.tenant@example.test" },
      { _id: oid(35), role: "rm", companyId: ids.company, email: "unrelated.rm@example.test" },
      { _id: oid(36), role: "client", companyId: ids.company, email: "unrelated.client@example.test" },
      { _id: oid(37), role: "supervisor", companyId: ids.company },
      { _id: oid(38), role: "supervisor", companyId: ids.company, email: "  " },
    );
    assert.equal((await get()).body.complianceOfficerEmails, undefined);
    for (const suffix of ["", "&latest=true"]) {
      const response = await get(`?profileId=${own}${suffix}`);
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.complianceOfficerEmails.map((email) => email.toLowerCase()), ["alex@example.test", "second@example.test"]);
      assert(response.body.complianceOfficerEmails.every((email) => email === email.trim()));
    }
    assert.equal((await get(`?profileId=${unrelated}`)).body.complianceOfficerEmails, undefined);
    assert.equal((await get(`?profileId=${otherTenant}`)).body.complianceOfficerEmails, undefined);
    session = actor("supervisor", { id: ids.officer });
    assert.equal((await get(`?profileId=${own}`)).body.complianceOfficerEmails, undefined);
  });
  await check("RM report contact remains empty when no active officer has an email", async () => {
    state.users.find((user) => user._id === ids.officer).isActive = false;
    state.users.find((user) => user._id === ids.officer).email = "inactive@example.test";
    const response = await get(`?profileId=${own}`);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.complianceOfficerEmails, []);
  });
  await check("both roles reject excluded clients' history and latest even when reports exist", async () => {
    await post();
    const previous = state.reports[0];
    for (const [index, status] of ["approval_pending", "under_review", "register", "scheduled"].entries()) {
      const profile = state.profiles.find((item) => item.status === status);
      state.reports.push({ ...clone(previous), _id: oid(7000 + index), profileId: profile._id, requestId: uuid(100 + index) });
    }
    for (const role of ["rm", "supervisor"]) {
      session = actor(role, role === "supervisor" ? { id: ids.officer } : {});
      for (const status of ["approval_pending", "under_review", "register", "scheduled"]) {
        const profile = state.profiles.find((item) => item.status === status);
        for (const suffix of ["", "&latest=true"]) {
          const response = await get(`?profileId=${profile._id}${suffix}`);
          assert.equal(response.status, 404, `${role} ${status}${suffix}`);
          assert.equal(response.body.reports, undefined);
        }
      }
    }
  });
  await check("RM creation refuses excluded workflow statuses and accepts each eligible status", async () => {
    for (const [index, status] of ["approval_pending", "under_review", "register", "scheduled"].entries()) {
      const profile = state.profiles.find((item) => item.status === status);
      assert.equal((await post(valid({ profileId: profile._id, requestId: uuid(10 + index) }))).status, 404, status);
    }
    assert.equal(state.writes, 0);
    for (const [index, status] of ["ongoing", "on_hold", "cancelled"].entries()) {
      const profile = state.profiles.find((item) => item.status === status);
      const response = await post(valid({ profileId: profile._id, requestId: uuid(20 + index) }));
      assert.equal(response.status, 201, status);
      assert.equal(response.body.report.profileId, profile._id);
    }
    assert.equal(state.writes, 3);
  });
  await check("completed clients leave report lists while scoped history, latest and retry-safe creation remain available", async () => {
    const full = completeProfile(); const profile = state.profiles.find((item) => item._id === own);
    Object.assign(profile, { onboardingForms: full.onboardingForms, documents: full.documents, accountHolders: full.accountHolders });
    for (const [index, status] of ["awaiting_verification", "im_verification", "compliance_verification", "completed"].entries()) {
      profile.status = status; profile.onboarding = { ...full.onboarding, ...(status === "completed" ? { approvedAt: "2026-12-18T10:00:00.000Z" } : {}) };
      const list = await get(); assert.equal(list.status, 200); const summary = list.body.clients.find((client) => client.profileId === own);
      if (status === "completed") assert.equal(summary, undefined);
      else { assert.equal(summary.status, status); assert.equal(summary.progress, 100); assert(summary.phases.every((phase) => phase.completed)); }
      const input = valid({ requestId: uuid(400 + index) });
      const created = await post(input); assert.equal(created.status, 201);
      assert.equal(created.body.report.progress, 100); assert(created.body.report.phases.every((phase) => phase.completed));
      const retried = await post(input); assert.equal(retried.status, 200); assert.equal(retried.body.report.id, created.body.report.id);
      for (const role of ["rm", "supervisor"]) {
        session = actor(role, role === "supervisor" ? { id: ids.officer } : {});
        const visible = await get(); assert.equal(bodyIds(visible).includes(own), status !== "completed");
        const history = await get(`?profileId=${own}`); assert.equal(history.status, 200); assert.equal(history.body.client.status, status);
        assert.equal(history.body.reports.length, index + 1);
        const latest = await get(`?profileId=${own}&latest=true`); assert.equal(latest.status, 200);
        assert.equal(latest.body.reports.length, 1); assert.equal(latest.body.reports[0].id, created.body.report.id);
      }
      session = actor();
    }
    assert.equal(state.writes, 4);
  });
  await check("detail access enforces assigned/shared and tenant boundaries", async () => {
    for (const profileId of [own, shared]) assert.equal((await get(`?profileId=${profileId}`)).status, 200);
    for (const profileId of [unrelated, otherTenant, oid(999)]) assert.equal((await get(`?profileId=${profileId}`)).status, 404);
    session = actor("supervisor", { id: ids.officer });
    assert.equal((await get(`?profileId=${unrelated}`)).status, 200);
    assert.equal((await get(`?profileId=${otherTenant}`)).status, 404);
  });
  await check("malformed detail and latest queries fail without database access", async () => {
    for (const search of ["?profileId=invalid", "?profileId=", "?latest=true", `?profileId=${own}&latest=1`, `?profileId=${own}&latest=invalid`]) assert.equal((await get(search)).status, 400);
    assert.equal(databaseCalls, 0);
  });
  await check("forged snapshots, timestamps, authors, and tenants are rejected", async () => {
    for (const field of ["snapshot", "createdAt", "authorId", "companyId", "progress", "phases", "clientName"]) {
      assert.equal((await post(valid({ [field]: "forged" }))).status, 400, field);
    }
    assert.equal(databaseCalls, 0);
    assert.equal(state.writes, 0);
  });
  await check("remarks, profile IDs, request IDs, and JSON shapes are validated", async () => {
    const invalid = [null, [], "text", {}, valid({ profileId: { $ne: null } }), valid({ profileId: "invalid" }),
      valid({ remarks: null }), valid({ remarks: 123 }), valid({ remarks: " \n\t " }), valid({ remarks: "x".repeat(10001) }),
      valid({ requestId: "invalid" }), valid({ requestId: null })];
    for (const body of invalid) assert.equal((await post(body)).status, 400);
    assert.equal(databaseCalls, 0);
    assert.equal(state.writes, 0);
    assert.equal((await api.POST({ ...request(), json: async () => { throw new Error("Invalid JSON"); } })).status, 400);
  });
  await check("new reports use server date, account author and recorded completion", async () => {
    const before = Date.now();
    const response = await post(valid({ remarks: "  Reviewed remaining steps.\nNext review on Friday.  " }));
    const after = Date.now();
    assert.equal(response.status, 201);
    const report = response.body.report;
    assert.equal(report.profileId, own);
    assert.equal(report.remarks, "Reviewed remaining steps.\nNext review on Friday.");
    assert.equal(report.authorName, "Morgan Hale");
    assert.equal(report.authorEmail, "morgan@example.test");
    assert.equal(report.clientName, "Client 5");
    assert.equal(report.progress, 35);
    assert.deepEqual(report.phases.map((phase) => phase.completed), [true, true, false, false, false, false]);
    assert(Date.parse(report.createdAt) >= before && Date.parse(report.createdAt) <= after);
    assert(Number.isFinite(Date.parse(response.body.serverTime)));
    assert.equal(state.reports[0].companyId, ids.company);
    assert.equal(state.reports[0].authorId, ids.rm);
    assert.equal(state.writes, 1);
  });
  await check("writes accept shared clients and refuse unrelated or other-tenant clients", async () => {
    assert.equal((await post(valid({ profileId: shared }))).status, 201);
    for (const profileId of [unrelated, otherTenant, oid(999)]) assert.equal((await post(valid({ profileId, requestId: uuid(2) }))).status, 404);
    assert.equal(state.writes, 1);
  });
  await check("a missing or inactive RM cannot author a new report", async () => {
    state.users.find((user) => user._id === ids.rm).isActive = false;
    assert.equal((await post()).status, 403);
    state.users = state.users.filter((user) => user._id !== ids.rm);
    assert.equal((await post()).status, 403);
    assert.equal(state.writes, 0);
  });
  await check("legacy step and completed phase flags cannot invent saved report progress", async () => {
    const profile = state.profiles.find((item) => item._id === own);
    delete profile.onboardingForms;
    profile.onboarding = { status: "in_progress", currentStep: 6, completedSteps: [] };
    assert.equal((await post()).body.report.progress, 0);
    profile.onboarding.completedSteps = [1, 1, 6, 6, 0, -1, 7, 2.5, "invalid"];
    const response = await post(valid({ requestId: uuid(2) }));
    assert.equal(response.body.report.progress, 0);
    assert(response.body.report.phases.every((phase) => !phase.completed));
  });
  await check("legacy submitted and approved flags cannot substitute for persisted answers", async () => {
    const profile = state.profiles.find((item) => item._id === own);
    delete profile.onboardingForms;
    for (const [index, status] of ["submitted", "approved"].entries()) {
      profile.onboarding = { status, completedSteps: [] };
      const response = await post(valid({ requestId: uuid(index + 1) }));
      assert.equal(response.body.report.progress, 0);
      assert(response.body.report.phases.every((phase) => !phase.completed));
    }
  });
  await check("persisted subsection progress and complete validated forms appear in report snapshots", async () => {
    const profile = state.profiles.find((item) => item._id === own);
    Object.assign(profile, savedProgress([1]));
    profile.onboardingForms.phases[0].completedAt = null;
    profile.onboardingForms.phases[0].sections = profile.onboardingForms.phases[0].sections.slice(0, 1);
    const partial = await post();
    assert.equal(partial.body.report.progress, 3.33);
    assert(partial.body.report.phases.every((phase) => !phase.completed));
    Object.assign(profile, savedProgress([1, 2, 3, 4, 5, 6]));
    const completed = await post(valid({ requestId: uuid(2) }));
    assert.equal(completed.body.report.progress, 100);
    assert(completed.body.report.phases.every((phase) => phase.completed));
  });
  await check("unsupported onboarding types do not invent phase progress", async () => {
    for (const [index, onboardingType] of ["joint", "corporate", "trust"].entries()) {
      state.profiles.find((item) => item._id === own).onboardingType = onboardingType;
      const response = await post(valid({ requestId: uuid(index + 1) }));
      assert.equal(response.body.report.onboardingType, onboardingType);
      assert.equal(response.body.report.progress, 0);
      assert.deepEqual(response.body.report.phases, []);
    }
  });
  await check("saved history keeps its old snapshot and name after client changes", async () => {
    const saved = (await post()).body.report;
    const profile = state.profiles.find((item) => item._id === own);
    profile.onboarding = { status: "approved", completedSteps: [1, 2, 3, 4, 5, 6] };
    Object.assign(profile, savedProgress([1, 2, 3, 4, 5, 6]));
    state.users.find((user) => user._id === profile.userId).fullName = "Updated client name";
    state.users.find((user) => user._id === ids.rm).fullName = "Updated RM name";
    const response = await get(`?profileId=${own}`);
    assert.equal(response.body.client.progress, 100);
    assert.equal(response.body.client.fullName, "Updated client name");
    assert.deepEqual(response.body.reports, [saved]);
    const next = (await post(valid({ requestId: uuid(2), remarks: "Second review." }))).body.report;
    assert.equal(next.progress, 100);
    assert.equal(next.authorName, "Updated RM name");
    assert.equal(saved.progress, 35);
  });
  await check("history and latest contact each report's author rather than the assigned manager", async () => {
    const first = (await post(valid({ profileId: shared }))).body.report;
    state.users.push({ _id: ids.otherRm, companyId: ids.company, role: "rm", fullName: "Other manager", email: "other.manager@example.test" });
    session = actor("rm", { id: ids.otherRm });
    const second = (await post(valid({ profileId: shared, requestId: uuid(2) }))).body.report;
    session = actor("supervisor", { id: ids.officer });
    for (const suffix of ["", "&latest=true"]) {
      const response = await get(`?profileId=${shared}${suffix}`);
      assert.equal(response.status, 200);
      assert.equal(response.body.reports[0].id, second.id);
      assert.equal(response.body.reports[0].authorEmail, "other.manager@example.test");
      assert.equal(response.body.reports[0].authorId, undefined);
      if (!suffix) assert.equal(response.body.reports.find((report) => report.id === first.id).authorEmail, "morgan@example.test");
    }
    state.users.find((user) => user._id === ids.rm).email = "updated.manager@example.test";
    const history = await get(`?profileId=${shared}`);
    assert.equal(history.body.reports.find((report) => report.id === first.id).authorEmail, "updated.manager@example.test");
    assert.equal(history.body.reports.find((report) => report.id === first.id).authorName, "Morgan Hale");
  });
  await check("unavailable, inactive, changed-role or other-tenant report authors have no contact email", async () => {
    await post();
    const original = clone(state.users.find((user) => user._id === ids.rm));
    session = actor("supervisor", { id: ids.officer });
    for (const changes of [null, { isActive: false }, { role: "client" }, { role: "supervisor" }, { companyId: ids.otherCompany }, { email: "" }]) {
      state.users = state.users.filter((user) => user._id !== ids.rm);
      if (changes) state.users.push({ ...original, ...changes });
      for (const suffix of ["", "&latest=true"]) {
        const response = await get(`?profileId=${own}${suffix}`);
        assert.equal(response.status, 200);
        assert.equal(response.body.reports[0].authorEmail, "");
        assert.equal(response.body.reports[0].authorName, "Morgan Hale");
      }
    }
  });
  await check("save retries resolve the author's current email without changing the stored snapshot", async () => {
    const first = (await post()).body.report;
    state.users.find((user) => user._id === ids.rm).email = "new.address@example.test";
    const retry = await post();
    assert.equal(retry.status, 200);
    assert.deepEqual(retry.body.report, { ...first, authorEmail: "new.address@example.test" });
    assert.equal(state.writes, 1);
    assert.equal(state.reports[0].authorEmail, undefined);
  });
  await check("identical retries return the same report without another write", async () => {
    const first = await post(valid({ remarks: "  Same report.  " }));
    state.profiles.find((item) => item._id === own).onboarding.completedSteps = [1, 2, 3, 4, 5, 6];
    const retry = await post(valid({ remarks: "Same report." }));
    assert.equal(retry.status, 200);
    assert.deepEqual(retry.body.report, first.body.report);
    assert.equal(state.writes, 1);
  });
  await check("reused request IDs with changed remarks or client are conflicts", async () => {
    await post();
    assert.equal((await post(valid({ remarks: "Changed remarks." }))).status, 409);
    assert.equal((await post(valid({ profileId: shared }))).status, 409);
    assert.equal(state.writes, 1);
  });
  await check("concurrent duplicate inserts recover the original immutable report", async () => {
    state.raceDuplicate = true;
    const response = await post();
    assert.equal(response.status, 200);
    assert.equal(state.writes, 1);
    assert.equal(response.body.report.id, state.reports[0]._id);
  });
  await check("request identity is scoped by author", async () => {
    await post(valid({ profileId: shared }));
    state.users.push({ _id: ids.otherRm, companyId: ids.company, role: "rm", fullName: "Other manager" });
    session = actor("rm", { id: ids.otherRm });
    const response = await post(valid({ profileId: shared }));
    assert.equal(response.status, 201);
    assert.equal(state.writes, 2);
    assert.equal(response.body.report.authorName, "Other manager");
  });
  await check("history is newest first, latest limits one and summaries count all reports", async () => {
    const first = (await post()).body.report;
    const second = (await post(valid({ requestId: uuid(2), remarks: "Second report." }))).body.report;
    const third = (await post(valid({ requestId: uuid(3), remarks: "Third report." }))).body.report;
    // A tie must still put the later inserted record first.
    const tied = new Date(); state.reports.forEach((report) => { report.createdAt = tied; });
    const response = await get(`?profileId=${own}`);
    assert.deepEqual(response.body.reports.map((report) => report.id), [third.id, second.id, first.id]);
    assert.equal(response.body.client.reportCount, 3);
    assert.equal(response.body.client.latestReportAt, tied.toISOString());
    const latest = await get(`?profileId=${own}&latest=true`);
    assert.deepEqual(latest.body.reports.map((report) => report.id), [third.id]);
    assert.equal(latest.body.client.reportCount, 3);
    assert.equal((await get(`?profileId=${own}&latest=false`)).body.reports.length, 3);
  });
  await check("history cannot leak after client access is removed", async () => {
    await post();
    const profile = state.profiles.find((item) => item._id === own);
    profile.assignedToUserId = ids.otherRm;
    assert.equal((await get(`?profileId=${own}`)).status, 404);
    assert.equal((await post()).status, 404);
    assert.equal(state.writes, 1);
  });
  await check("current status eligibility gates old history and duplicate retries without deleting snapshots", async () => {
    const saved = (await post()).body.report;
    const profile = state.profiles.find((item) => item._id === own);
    profile.status = "scheduled";
    for (const role of ["rm", "supervisor"]) {
      session = actor(role, role === "supervisor" ? { id: ids.officer } : {});
      assert(!bodyIds(await get()).includes(own));
      assert.equal((await get(`?profileId=${own}`)).status, 404);
      assert.equal((await get(`?profileId=${own}&latest=true`)).status, 404);
    }
    session = actor();
    assert.equal((await post()).status, 404);
    assert.equal(state.writes, 1);
    profile.status = "ongoing";
    const restored = await get(`?profileId=${own}`);
    assert.deepEqual(restored.body.reports, [saved]);
    assert.equal(state.writes, 1);
  });
  await check("maximum-length remarks and uppercase identifiers are accepted canonically", async () => {
    // Use identifiers containing hex letters so canonicalization is observable.
    const client = state.profiles.find((item) => item._id === own);
    client._id = "abcdefabcdefabcdefabcdef";
    const response = await post(valid({ profileId: client._id.toUpperCase(), requestId: "ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF", remarks: "x".repeat(library.CLIENT_REPORT_REMARKS_LIMIT) }));
    assert.equal(response.status, 201);
    assert.equal(state.reports[0].profileId, client._id);
    assert.equal(state.reports[0].requestId, "abcdefab-cdef-4abc-8def-abcdefabcdef");
    assert.equal(response.body.report.remarks.length, 10000);
  });
  await check("hydrated report documents refuse identity and snapshot field rewrites", async () => {
    await post();
    const Model = load("src/models/ClientReport.js").default;
    assert(Model.schema.indexes().some(([fields, options]) => options.unique
      && fields.companyId === 1 && fields.authorId === 1 && fields.requestId === 1), "duplicate-save protection needs a unique author/tenant/request index");
    const document = Model.hydrate(state.reports[0]);
    const original = document.toObject();
    document.remarks = "Tampered remarks";
    document.authorName = "Forged manager";
    document.clientName = "Forged client";
    document.companyId = ids.otherCompany;
    document.profileId = unrelated;
    document.authorId = ids.otherRm;
    document.requestId = uuid(999);
    document.createdAt = new Date("2000-01-01T00:00:00.000Z");
    document.progress = 100;
    document.onboardingType = "corporate";
    document.phases[0].completed = false;
    document.phases[0].title = "Forged phase";
    const after = document.toObject();
    assert.deepEqual(after, original);
    assert.equal(document.validateSync(), undefined);
  });
  console.log(`Client report checks passed: ${checks}. No database or network access was used.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
