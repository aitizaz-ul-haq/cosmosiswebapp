// Real user handlers/schema with isolated auth/DB doubles; no network or credentials.
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const id = (n) => n.toString(16).padStart(24, "0");
const ids = { a: id(1), b: id(2), c: id(3), missing: id(4), admin: id(10), inactive: id(11), rm: id(12), officer: id(13), stale: id(14) };
let state, checks = 0;
const copy = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const matches = (row, filter) => Object.entries(filter).every(([key, value]) => {
  if (key === "$or") return value.some((clause) => matches(row, clause));
  if (Array.isArray(value)) return JSON.stringify((row[key] || []).map(String)) === JSON.stringify(value.map(String));
  if (value && typeof value === "object" && "$exists" in value) return (row[key] !== undefined) === value.$exists;
  if (value && typeof value === "object" && "$ne" in value) return String(row[key]) !== String(value.$ne);
  if (value && typeof value === "object" && "$in" in value) return value.$in.map(String).includes(String(row[key]));
  return String(row[key]) === String(value);
});
function reset() {
  state = { companies: [ids.a, ids.b, ids.c].map((_id, index) => ({ _id, name: `Invented company ${index}` })), logs: [],
    users: [
      { _id: ids.admin, role: "superadmin", isActive: true },
      { _id: ids.inactive, role: "superadmin", isActive: false },
      { _id: ids.rm, role: "rm", companyId: ids.a, isActive: true },
      { _id: ids.stale, role: "rm", companyId: ids.a, isActive: true },
      { _id: ids.officer, username: "invented-officer", fullName: "Invented officer", email: "officer@example.test", phone: "123", role: "supervisor", companyId: ids.a, companyName: "Invented company 0", isActive: true, documentCompanyIds: [ids.b] },
    ] };
}
class FakeUser {
  constructor(input) { Object.assign(this, { _id: new mongoose.Types.ObjectId().toString(), documentCompanyIds: [] }, copy(input)); }
  async save() { state.users.push(copy(this)); }
  toObject() { return copy(this); }
}
function query(getter, { users = false } = {}) {
  let selection = "", populateCompany = false;
  const materialize = (row, lean) => {
    if (!row) return null;
    let result = copy(row);
    if (selection && !selection.startsWith("+")) {
      const selected = selection.split(/\s+/).map((name) => name.replace(/^\+/, ""));
      result = Object.fromEntries(Object.entries(result).filter(([key]) => key === "_id" || selected.includes(key)));
    } else if (users && !selection.includes("+documentCompanyIds")) delete result.documentCompanyIds;
    if (populateCompany && result.companyId) result.companyId = copy(state.companies.find((company) => company._id === result.companyId));
    return lean || !users ? result : Object.assign(new FakeUser({}), result);
  };
  const get = (lean = false) => {
    const value = getter();
    return Array.isArray(value) ? value.map((row) => materialize(row, lean)) : materialize(value, lean);
  };
  const q = { select(fields) { selection = fields; return q; }, populate() { populateCompany = true; return q; },
    lean: async () => get(true), then(resolve, reject) { return Promise.resolve(get()).then(resolve, reject); } };
  return q;
}
Object.assign(FakeUser, {
  findOne: (filter) => query(() => state.users.find((user) => matches(user, filter)), { users: true }),
  findById: (value) => query(() => state.users.find((user) => user._id === String(value)), { users: true }),
  find: (filter) => query(() => state.users.filter((user) => matches(user, filter)), { users: true }),
  findOneAndUpdate: (filter, update) => query(() => {
    const row = state.users.find((user) => matches(user, filter));
    if (row) Object.assign(row, copy(update));
    return row;
  }, { users: true }),
  countDocuments: async (filter) => state.users.filter((user) => matches(user, filter)).length,
});
function harness() {
  const actors = {
    admin: { id: ids.admin, role: "superadmin" }, inactive: { id: ids.inactive, role: "superadmin" },
    forged: { id: ids.stale, role: "superadmin" }, rm: { id: ids.rm, role: "rm", companyId: ids.a },
    officer: { id: ids.officer, role: "supervisor", companyId: ids.a },
  };
  const load = createServerModuleLoader({ overrides: {
    "@/lib/mongodb": { connectToDatabase: async () => {} },
    "@/lib/auth": { verifyToken: (request) => actors[request.headers.get("x-actor")] || null },
    "@/models/User": { __esModule: true, default: FakeUser },
    "@/models/Company": { __esModule: true, default: {
      findById: (value) => query(() => state.companies.find((company) => company._id === String(value))),
      find: (filter) => query(() => state.companies.filter((company) => matches(company, filter))),
    } },
    "@/models/ClientProfile": { __esModule: true, default: class {} },
    "@/models/Log": { __esModule: true, default: { create: async (input) => { state.logs.push(copy(input)); } } },
    bcrypt: { __esModule: true, default: { hash: async () => "invented-password-hash" } },
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
  } });
  return load("src/app/api/users/route.js");
}
function request(method, body, actor = "admin", suffix = `?id=${ids.officer}`) {
  return new Request(`http://localhost/api/users${suffix}`, { method, headers: { "Content-Type": "application/json", "x-actor": actor },
    ...(method !== "GET" ? { body: JSON.stringify(body) } : {}) });
}
const newOfficer = (grants) => ({ username: "invented-new-officer", password: "Invented test password", fullName: "Invented new officer", email: "new@example.test", phone: "123", role: "supervisor", companyId: ids.a,
  ...(grants === undefined ? {} : { documentCompanyIds: grants }) });
const target = () => state.users.find((user) => user._id === ids.officer);
async function check(name, work) { reset(); await work(harness()); checks += 1; console.log(`ok ${checks} - ${name}`); }
async function main() {
  await check("Super Admin creates an officer with deduplicated additional document companies", async (api) => {
    const response = await api.POST(request("POST", newOfficer([ids.a, ids.b, ids.b.toUpperCase(), ids.c])));
    assert.equal(response.status, 200); const body = await response.json();
    assert.deepEqual(body.user.documentCompanyIds, [ids.b, ids.c]);
    assert.equal(state.logs.length, 1); assert.deepEqual(state.logs[0].metadata.documentCompanyIds, [ids.b, ids.c]);
    assert(!JSON.stringify(state.logs).includes("password"));
  });
  await check("Existing single-company creation defaults to no extra grants", async (api) => {
    const response = await api.POST(request("POST", newOfficer())); assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).user.documentCompanyIds, []);
  });
  await check("Super Admin updates grants through existing user editing", async (api) => {
    const response = await api.PATCH(request("PATCH", { documentCompanyIds: [ids.c] }));
    assert.equal(response.status, 200); assert.deepEqual((await response.json()).user.documentCompanyIds, [ids.c]);
    assert.deepEqual(target().documentCompanyIds, [ids.c]); assert.equal(state.logs.length, 1);
  });
  await check("Explicit empty grants immediately revoke all additional assignments", async (api) => {
    const response = await api.PATCH(request("PATCH", { documentCompanyIds: [] })); assert.equal(response.status, 200);
    assert.deepEqual(target().documentCompanyIds, []); assert.deepEqual(state.logs[0].metadata.previousCompanyIds, [ids.b]);
  });
  await check("Unrelated officer edits preserve existing grants", async (api) => {
    const response = await api.PATCH(request("PATCH", { phone: "456" })); assert.equal(response.status, 200);
    assert.deepEqual(target().documentCompanyIds, [ids.b]); assert.equal(state.logs.length, 0);
  });
  await check("Changing primary company removes it from additional grants", async (api) => {
    const response = await api.PATCH(request("PATCH", { companyId: ids.b })); assert.equal(response.status, 200);
    assert.deepEqual(target().documentCompanyIds, []); assert.equal(target().companyId, ids.b);
  });
  await check("Changing officer role clears its document-only grants", async (api) => {
    const response = await api.PATCH(request("PATCH", { role: "rm" })); assert.equal(response.status, 200);
    assert.equal(target().role, "rm"); assert.deepEqual(target().documentCompanyIds, []);
  });
  for (const concurrentChange of [
    { name: "grant revocation", body: { documentCompanyIds: [] }, expected: { documentCompanyIds: [] } },
    { name: "role change", body: { role: "rm" }, expected: { role: "rm", documentCompanyIds: [] } },
    { name: "company change", body: { companyId: ids.b }, expected: { companyId: ids.b, documentCompanyIds: [] } },
  ]) {
    await check(`A stale ordinary edit cannot undo concurrent ${concurrentChange.name}`, async (api) => {
      const originalUpdate = FakeUser.findOneAndUpdate;
      let release, ready;
      const paused = new Promise((resolve) => { ready = resolve; });
      const resume = new Promise((resolve) => { release = resolve; });
      FakeUser.findOneAndUpdate = (filter, update) => {
        if (update.phone !== "concurrent-edit") return originalUpdate(filter, update);
        ready();
        return { select: () => ({ then: (resolve, reject) => resume
          .then(() => originalUpdate(filter, update)).then(resolve, reject) }) };
      };
      try {
        const staleEdit = api.PATCH(request("PATCH", { phone: "concurrent-edit" }, "officer"));
        await paused;
        assert.equal((await api.PATCH(request("PATCH", concurrentChange.body))).status, 200);
        release();
        assert.equal((await staleEdit).status, 409);
        for (const [key, value] of Object.entries(concurrentChange.expected)) assert.deepEqual(target()[key], value);
        assert.equal(target().phone, "123");
      } finally {
        release();
        FakeUser.findOneAndUpdate = originalUpdate;
      }
    });
  }
  await check("Legacy accounts without explicit grants can still be edited", async (api) => {
    delete target().documentCompanyIds;
    const response = await api.PATCH(request("PATCH", { phone: "456" }));
    assert.equal(response.status, 200); assert.equal(target().phone, "456");
    assert.deepEqual(target().documentCompanyIds, []);
  });
  for (const grants of [null, {}, "company", ["invalid"], Array.from({ length: 21 }, () => ids.b)]) {
    await check(`Malformed grants ${JSON.stringify(grants).slice(0, 35)} reject atomically`, async (api) => {
      const response = await api.PATCH(request("PATCH", { documentCompanyIds: grants, phone: "should-not-change" }));
      assert.equal(response.status, 400); assert.deepEqual(target().documentCompanyIds, [ids.b]); assert.equal(target().phone, "123");
    });
  }
  await check("Unknown company cannot receive a grant", async (api) => {
    assert.equal((await api.PATCH(request("PATCH", { documentCompanyIds: [ids.missing] }))).status, 404);
    assert.deepEqual(target().documentCompanyIds, [ids.b]);
  });
  for (const role of ["rm", "client", "superadmin"]) {
    await check(`Assignments to ${role} are rejected`, async (api) => {
      const response = await api.PATCH(request("PATCH", { role, documentCompanyIds: [] }));
      assert.equal(response.status, 400); assert.equal(target().role, "supervisor");
    });
  }
  for (const actor of ["inactive", "forged", "officer", "rm"]) {
    await check(`Actor ${actor} cannot change document assignments`, async (api) => {
      const response = await api.PATCH(request("PATCH", { documentCompanyIds: [ids.c] }, actor)); assert.equal(response.status, 403);
      assert.deepEqual(target().documentCompanyIds, [ids.b]);
      const created = await api.POST(request("POST", newOfficer([ids.c]), actor)); assert.equal(created.status, 403);
    });
  }
  await check("Non-admin ordinary edits cannot see assignment metadata", async (api) => {
    const response = await api.PATCH(request("PATCH", { phone: "456" }, "officer")); assert.equal(response.status, 200);
    assert(!Object.hasOwn((await response.json()).user, "documentCompanyIds"));
    assert.deepEqual(target().documentCompanyIds, [ids.b]);
  });
  await check("Only active Super Admin user lists expose assignment metadata", async (api) => {
    const admin = await api.GET(request("GET", null)); assert.equal(admin.status, 200);
    assert.deepEqual((await admin.json()).users.find((user) => user._id === ids.officer).documentCompanyIds, [ids.b]);
    const officer = await api.GET(request("GET", null, "officer"));
    assert(!(await officer.text()).includes("documentCompanyIds"));
    assert.equal((await api.GET(request("GET", null, "inactive"))).status, 403);
    assert.equal((await api.GET(request("GET", null, "forged"))).status, 403);
  });
  await check("Mongo operators and dotted field updates cannot bypass assignment validation", async (api) => {
    for (const body of [{ $set: { documentCompanyIds: [ids.c] } }, { "documentCompanyIds.0": ids.c }]) {
      assert.equal((await api.PATCH(request("PATCH", body))).status, 400);
    }
    assert.deepEqual(target().documentCompanyIds, [ids.b]);
  });
  await check("Invalid JSON body shapes are rejected without mutation", async (api) => {
    for (const body of [null, [], "text"]) assert.equal((await api.PATCH(request("PATCH", body))).status, 400);
    assert.deepEqual(target().documentCompanyIds, [ids.b]);
  });
  await check("Actual User schema keeps extra grants hidden and normalizes non-officers", async () => {
    const load = createServerModuleLoader(); const User = load("src/models/User.js").default;
    assert.equal(User.schema.path("documentCompanyIds").options.select, false);
    const officer = new User({ username: "invented-schema-officer", passwordHash: "invented-hash", role: "supervisor", companyId: ids.a, documentCompanyIds: [ids.b] });
    await officer.validate(); assert.deepEqual(officer.documentCompanyIds.map(String), [ids.b]);
    const rm = new User({ username: "invented-schema-rm", passwordHash: "invented-hash", role: "rm", companyId: ids.a, documentCompanyIds: [ids.b] });
    await rm.validate(); assert.deepEqual(rm.documentCompanyIds, []);
  });
  console.log(`Passed ${checks} officer document-assignment checks.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
