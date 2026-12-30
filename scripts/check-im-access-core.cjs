// Real IM access handlers/auth with invented in-memory users; no external services.
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const oid = (n) => n.toString(16).padStart(24, "0");
const ids = { company: oid(1), other: oid(2), officer: oid(3), manager: oid(4), foreign: oid(5), inactive: oid(6), client: oid(7) };
const clone = (value) => value === undefined ? undefined : structuredClone(value);
const at = (row, key) => key.split(".").reduce((value, part) => value?.[part], row);
let rows, actor, audits, checks = 0;
const matches = (row, query) => Object.entries(query).every(([key, value]) => {
  if (key === "$or") return value.some((item) => matches(row, item));
  const actual = at(row, key);
  if (value && typeof value === "object") {
    if ("$ne" in value) return actual !== value.$ne;
    if ("$exists" in value) return (actual !== undefined) === value.$exists;
  }
  return String(actual) === String(value);
});
function query(run) {
  return { select() { return this; }, sort() { return this; }, lean: async () => clone(run()), then(resolve, reject) { return Promise.resolve(clone(run())).then(resolve, reject); } };
}
const User = {
  findOne: (filter) => query(() => rows.find((row) => matches(row, filter)) || null),
  find: (filter) => query(() => rows.filter((row) => matches(row, filter))),
  findOneAndUpdate: (filter, update) => query(() => {
    const row = rows.find((entry) => matches(entry, filter));
    if (!row) return null;
    for (const [key, value] of Object.entries(update.$set || {})) {
      if (key.includes(".")) { const [parent, child] = key.split("."); (row[parent] ||= {})[child] = value; }
      else row[key] = value;
    }
    for (const [key, value] of Object.entries(update.$inc || {})) row[key] = (row[key] || 0) + value;
    for (const [key, value] of Object.entries(update.$push || {})) (row[key] ||= []).push(clone(value));
    return row;
  }),
};
class Log {
  constructor(entry) { this.entry = entry; }
  async save() { audits.push(clone(this.entry)); }
  static async create(entry) { audits.push(clone(entry)); }
  static async insertMany(entries) { audits.push(...clone(entries)); }
}
const overrides = {
  "@/models/User": { __esModule: true, default: User },
  "@/models/Log": { __esModule: true, default: Log },
  "@/lib/mongodb": { connectToDatabase: async () => {} },
};
const load = createServerModuleLoader({ overrides: { ...overrides, "@/lib/auth": { verifyToken: async () => clone(actor) } } });
const routes = load("src/app/api/users/im-access/route.js");
const permissions = load("src/lib/imAccess.js");
const realAuth = createServerModuleLoader({ overrides })("src/lib/auth.js");
const logLoader = createServerModuleLoader({ overrides });
const singleLog = logLoader("src/app/api/log/route.js"), batchLog = logLoader("src/app/api/log/batch/route.js");
const login = createServerModuleLoader({ overrides: { ...overrides,
  bcrypt: { __esModule: true, default: { compare: async (password, hash) => password === hash } },
} })("src/app/api/login/route.js");
function reset() {
  actor = { id: ids.officer, role: "supervisor", companyId: ids.company };
  rows = [
    { _id: ids.officer, role: "supervisor", companyId: ids.company, isActive: true, fullName: "Fixture Officer", username: "officer", passwordHash: "fixture-password" },
    { _id: ids.manager, role: "rm", companyId: ids.company, isActive: true, fullName: "Fixture IM", username: "manager", passwordHash: "fixture-password", email: "manager@example.test", documentCompanyIds: [ids.other], preferences: { theme: "dark" } },
    { _id: ids.foreign, role: "rm", companyId: ids.other, isActive: true, username: "foreign" },
    { _id: ids.inactive, role: "rm", companyId: ids.company, isActive: false, username: "inactive" },
    { _id: ids.client, role: "client", companyId: ids.company, isActive: false, username: "client", passwordHash: "fixture-password" },
  ];
  audits = [];
}
const request = (body, suffix = "") => new Request(`http://localhost/api/users/im-access${suffix}`, body === undefined ? {} : {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
async function group(title, run) { reset(); await run(); console.log(`ok ${++checks} - ${title}`); }
async function main() {
  await group("legacy IM permissions default on and inactive profiles override every grant", async () => {
    assert.deepEqual(permissions.normalizeImPermissions(), { submittedInformation: true, submittedDocuments: true, downloadData: true, addClients: true });
    assert.equal(permissions.hasImPermission({ role: "rm", imPermissions: { addClients: false } }, "addClients"), false);
    assert.equal(permissions.hasImPermission({ role: "rm", isActive: false }, "submittedInformation"), false);
    assert.equal(permissions.hasImPermission({ role: "supervisor", imPermissions: { addClients: false } }, "addClients"), true);
  });
  await group("Compliance lists every own-company IM including inactive without private fields", async () => {
    const res = await routes.GET(request()), data = await res.json();
    assert.equal(res.status, 200); assert.equal(data.users.length, 2);
    assert(data.users.some((row) => row._id === ids.inactive && !row.isActive));
    for (const row of data.users) {
      assert.equal(row.revision, 0);
      assert.deepEqual(Object.keys(row).sort(), ["_id", "fullName", "username", "email", "phone", "isActive", "imPermissions", "revision"].sort());
    }
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  });
  await group("anonymous, non-Compliance and inactive or moved Compliance cannot manage access", async () => {
    for (const candidate of [null, { ...actor, role: "rm" }, { ...actor, role: "superadmin" }, { ...actor, companyId: ids.other }]) {
      actor = candidate; const res = await routes.GET(request()); assert([401, 403].includes(res.status));
      reset();
    }
    rows[0].isActive = false;
    assert.equal((await routes.PATCH(request({ id: ids.manager, revision: 0, isActive: false }))).status, 403);
  });
  await group("foreign-company, client and officer IDs cannot be updated or disclosed", async () => {
    for (const id of [ids.foreign, ids.officer, ids.client]) {
      assert.equal((await routes.GET(request(undefined, `?id=${id}`))).status, 404);
      assert.equal((await routes.PATCH(request({ id, revision: 0, isActive: false }))).status, 404);
    }
    assert.equal(audits.length, 0);
  });
  await group("strict request validation rejects privilege injection and nonboolean switches", async () => {
    const base = { id: ids.manager, revision: 0 };
    for (const extra of [{}, { isActive: "false" }, { isActive: false, role: "superadmin" }, { imPermissions: { addClients: "false" } },
      { imPermissions: { anything: false } }, { imPermissions: [] }, { imPermissions: {} }, { imPermissions: { $set: false } }, { isActive: true, revision: -1 }]) {
      assert.equal((await routes.PATCH(request({ ...base, ...extra }))).status, 400);
    }
    assert.equal((await routes.PATCH(request({ id: ids.manager, isActive: false }))).status, 400);
    assert.equal(audits.length, 0); assert.equal(rows[1].isActive, true);
  });
  await group("partial permission changes persist, normalize legacy values and create an officer audit", async () => {
    const res = await routes.PATCH(request({ id: ids.manager, revision: 0, imPermissions: { submittedInformation: false, downloadData: false } }));
    const { user } = await res.json(); assert.equal(res.status, 200); assert.equal(user.revision, 1);
    assert.deepEqual(user.imPermissions, { submittedInformation: false, submittedDocuments: true, downloadData: false, addClients: true });
    assert.equal(user.isActive, true); assert.equal(audits.length, 1);
    assert.equal(audits[0].userId, ids.officer); assert.equal(audits[0].metadata.targetUserId, ids.manager);
    assert.equal(audits[0].metadata.before.imPermissions.submittedInformation, true);
    assert.equal(audits[0].metadata.after.imPermissions.submittedInformation, false);
  });
  await group("stale revisions fail atomically and a fresh revision can reactivate the profile", async () => {
    assert.equal((await routes.PATCH(request({ id: ids.manager, revision: 0, isActive: false }))).status, 200);
    const conflict = await routes.PATCH(request({ id: ids.manager, revision: 0, isActive: true }));
    assert.equal(conflict.status, 409); assert.equal((await conflict.json()).code, "IM_ACCESS_CONFLICT");
    assert.equal(rows[1].isActive, false); assert.equal(audits.length, 1);
    const loaded = await (await routes.GET(request(undefined, `?id=${ids.manager}`))).json(); assert.equal(loaded.user.revision, 1);
    assert.equal((await routes.PATCH(request({ id: ids.manager, revision: 1, isActive: true }))).status, 200);
    assert.equal(rows[1].isActive, true); assert.equal(rows[1].imAccessRevision, 2);
  });
  const secret = "isolated-im-access-core-fixture-secret";
  process.env.JWT_SECRET = secret;
  const token = (claims) => jwt.sign(claims, secret, { expiresIn: "1h" });
  const signedRequest = (claims) => new Request("http://localhost/api/me", { headers: { cookie: `token=${token(claims)}` } });
  await group("old IM tokens are rejected immediately after deactivation, deletion or tenancy/role changes", async () => {
    const claims = { id: ids.manager, role: "rm", companyId: ids.company }, req = signedRequest(claims);
    assert.equal((await realAuth.verifyToken(req)).role, "rm");
    rows[1].isActive = false; assert.equal(await realAuth.verifyToken(req), null); rows[1].isActive = true;
    rows[1].role = "client"; assert.equal(await realAuth.verifyToken(req), null); rows[1].role = "rm";
    rows[1].companyId = ids.other; assert.equal(await realAuth.verifyToken(req), null); rows[1].companyId = ids.company;
    rows.splice(1, 1); assert.equal(await realAuth.verifyToken(req), null);
  });
  await group("IM JWT permissions refresh from current persistence rather than signed claims", async () => {
    const claims = { id: ids.manager, role: "rm", companyId: ids.company, imPermissions: { addClients: true } }, req = signedRequest(claims);
    rows[1].imPermissions = { addClients: false };
    assert.equal((await realAuth.verifyToken(req)).imPermissions.addClients, false);
    rows[1].imPermissions.addClients = true;
    assert.equal((await realAuth.verifyToken(req)).imPermissions.addClients, true);
    const bearer = new Request("http://localhost/api/me", { headers: { authorization: `Bearer ${token(claims)}` } });
    assert.equal((await realAuth.verifyToken(bearer)).id, ids.manager);
    assert.equal(await realAuth.verifyToken(new Request("http://localhost/api/me")), null);
  });
  await group("disabled IM tokens cannot write single or batched audit logs", async () => {
    const claims = { id: ids.manager, role: "rm", companyId: ids.company };
    const logRequest = (batch) => new Request(`http://localhost/api/log${batch ? "/batch" : ""}`, {
      method: "POST", headers: { cookie: `token=${token(claims)}`, "Content-Type": "application/json" },
      body: JSON.stringify(batch ? { logs: [{ action: "fixture_click", metadata: {} }] } : { action: "fixture_click", metadata: {} }),
    });
    rows[1].isActive = false;
    assert.equal((await singleLog.POST(logRequest(false))).status, 401);
    assert.equal((await batchLog.POST(logRequest(true))).status, 401);
    assert.equal(audits.length, 0);
    rows[1].isActive = true;
    assert.equal((await singleLog.POST(logRequest(false))).status, 200);
    assert.equal((await batchLog.POST(logRequest(true))).status, 200);
    assert.equal(audits.length, 2); assert(audits.every((entry) => entry.userId === ids.manager));
  });
  await group("disabled IM cannot log in, reactivation restores login and scheduled-client gate remains", async () => {
    const loginRequest = (username, password = "fixture-password") => new Request("http://localhost/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    rows[1].isActive = false;
    const blocked = await login.POST(loginRequest("manager")); assert.equal(blocked.status, 403); assert.equal(blocked.headers.get("set-cookie"), null);
    rows[1].isActive = true;
    const allowed = await login.POST(loginRequest("manager")); assert.equal(allowed.status, 200); assert(allowed.headers.get("set-cookie").includes("HttpOnly"));
    assert.equal((await login.POST(loginRequest("client"))).status, 403);
    assert.equal((await login.POST(loginRequest("manager", "wrong-password"))).status, 401);
  });
  console.log(`IM access core checks passed: ${checks} groups.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
