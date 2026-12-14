// Isolated company-storage checks. No real credentials, database or Google API.
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const id = (n) => n.toString(16).padStart(24, "0");
const ids = { a: id(1), b: id(2), admin: id(3), rm: id(4), inactive: id(5) };
let state, checks = 0;
const scalar = (value) => value?._id ? String(value._id) : String(value);
function clone(value) {
  if (value instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(String(value));
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clone(v)]));
  return value;
}
function valuesAt(value, parts) {
  if (!parts.length) return Array.isArray(value) ? value : [value];
  if (Array.isArray(value)) return value.flatMap((entry) => valuesAt(entry, parts));
  return valuesAt(value?.[parts[0]], parts.slice(1));
}
function matches(record, filter = {}) {
  return Object.entries(filter).every(([key, wanted]) => {
    const values = valuesAt(record, key.split("."));
    if (wanted && typeof wanted === "object" && !(wanted instanceof mongoose.Types.ObjectId)) {
      if ("$ne" in wanted) return values.every((v) => scalar(v) !== scalar(wanted.$ne));
      if ("$in" in wanted) return values.some((v) => wanted.$in.some((w) => scalar(w) === scalar(v)));
    }
    return values.some((v) => scalar(v) === scalar(wanted));
  });
}
function apply(record, update) {
  for (const [key, value] of Object.entries(update.$set || {})) {
    const parts = key.split("."); let target = record;
    for (const part of parts.slice(0, -1)) target = target[part] ||= {};
    target[parts.at(-1)] = clone(value);
  }
}
function query(getter) {
  const result = { select() { return result; }, sort() { return result; }, lean: async () => clone(getter()), then(resolve, reject) { return result.lean().then(resolve, reject); } };
  return result;
}
function model(name) {
  const source = () => state[name];
  return {
    init: async () => {},
    findById: (value) => query(() => source().find((r) => scalar(r._id) === scalar(value)) || null),
    findOne: (filter) => query(() => source().find((r) => matches(r, filter)) || null),
    find: (filter) => query(() => source().filter((r) => matches(r, filter))),
    exists: async (filter) => { const row = source().find((r) => matches(r, filter)); return row ? { _id: row._id } : null; },
    countDocuments: async (filter = {}) => source().filter((r) => matches(r, filter)).length,
    updateOne: async (filter, update) => { const row = source().find((r) => matches(r, filter)); if (row) apply(row, update); return { matchedCount: row ? 1 : 0 }; },
    findOneAndUpdate: (filter, update) => {
      const row = source().find((r) => matches(r, filter)); if (row) apply(row, update);
      return query(() => row || null);
    },
    findByIdAndUpdate: (value, update) => {
      const row = source().find((r) => scalar(r._id) === scalar(value)); if (row) Object.assign(row, clone(update));
      return query(() => row || null);
    },
    findByIdAndDelete: async (value) => {
      const index = source().findIndex((r) => scalar(r._id) === scalar(value)); return index < 0 ? null : source().splice(index, 1)[0];
    },
    create: async (input) => {
      if (name === "connections" && state.failConnectionSave) throw new Error("Invented sensitive database-save detail");
      if (name === "connections" && source().some((r) => r.googleAccountId === input.googleAccountId || (r.isCurrent && scalar(r.companyId) === scalar(input.companyId)))) {
        const error = new Error("Invented duplicate"); error.code = 11000; throw error;
      }
      const row = { _id: new mongoose.Types.ObjectId(), ...clone(input) }; source().push(row); return clone(row);
    },
  };
}
class StorageError extends Error {
  constructor(code, message, status = 503, retryable = false) { super(message); Object.assign(this, { name: "StorageError", code, status, retryable }); }
}
function fakeStorage(options) {
  state.factories.push(options);
  const token = options.refreshToken;
  const accounts = { "dummy-a": { accountEmail: "a@example.test", googleAccountId: "account-a" }, "dummy-a-new": { accountEmail: "a@example.test", googleAccountId: "account-a" }, "dummy-b": { accountEmail: "b@example.test", googleAccountId: "account-b" } };
  return {
    getAccountInfo: async () => {
      if (state.onAccountInfo) { const run = state.onAccountInfo; state.onAccountInfo = null; run(); }
      if (!accounts[token]) throw new StorageError("STORAGE_AUTH_REQUIRED", "Storage needs to be reconnected.");
      return accounts[token];
    },
    getStorageQuota: async () => state.quota,
    ensureRootFolder: async () => {
      const root = options.rootFolderId || `root-${accounts[token].googleAccountId}`;
      if (!state.roots.has(root)) state.roots.set(root, { id: root, name: options.rootFolderName, mimeType: "application/vnd.google-apps.folder" });
      return root;
    },
    getFileMetadata: async (root) => { const row = state.roots.get(root); if (!row) throw new StorageError("STORAGE_NOT_FOUND", "Missing document.", 404); return row; },
  };
}
function reset() {
  state = { companies: [{ _id: ids.a, name: "Invented A", documentStorage: {} }, { _id: ids.b, name: "Invented B", documentStorage: {} }], connections: [], profiles: [], replicas: [], logs: [], factories: [], roots: new Map(),
    users: [{ _id: ids.admin, role: "superadmin", isActive: true }, { _id: ids.rm, role: "rm", companyId: ids.a, isActive: true }, { _id: ids.inactive, role: "superadmin", isActive: false }],
    quota: { totalBytes: 1000, usedBytes: 900, availableBytes: 100, utilizationPercent: 90, warningThreshold: 90, warnings: [80, 90] } };
}
function harness() {
  const noNetwork = () => { throw new Error("Network disabled in company storage checks"); };
  const users = model("users");
  class TestUser {
    constructor(input) { Object.assign(this, input); }
    async save() { return users.create(this); }
  }
  Object.assign(TestUser, users);
  const overrides = {
    "@/lib/mongodb": { connectToDatabase: async () => {} },
    "@/models/Company": { __esModule: true, default: model("companies") },
    "@/models/StorageConnection": { __esModule: true, default: model("connections") },
    "@/models/ClientProfile": { __esModule: true, default: model("profiles") },
    "@/models/StorageReplica": { __esModule: true, default: model("replicas") },
    "@/models/User": { __esModule: true, default: TestUser },
    "@/models/Log": { __esModule: true, default: model("logs") },
    "@/lib/auth": { verifyToken: (request) => {
      const role = request.headers.get("authorization");
      return role === "Bearer admin" ? { id: ids.admin, role: "superadmin" } : role === "Bearer inactive" ? { id: ids.inactive, role: "superadmin" } : role === "Bearer forged-admin" ? { id: ids.rm, role: "superadmin" } : role === "Bearer rm" ? { id: ids.rm, role: "rm", companyId: ids.b } : null;
    } },
    "./googleDriveStorage": { createGoogleDriveStorage: fakeStorage, StorageError,
      safeStorageError: (error) => error instanceof StorageError ? error : new StorageError("STORAGE_UNAVAILABLE", "Storage is unavailable.", 503, true) },
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options), next: () => new Response(null, { headers: { "x-middleware-next": "1" } }), redirect: (url) => Response.redirect(url, 307) } },
    bcrypt: { __esModule: true, default: { hash: async () => "invented-password-hash" } },
    jose: { jwtVerify: async (token) => {
      if (!["admin", "rm", "client"].includes(token)) throw new Error("Invented invalid token");
      return { payload: { role: token === "admin" ? "superadmin" : token } };
    } },
    googleapis: { google: noNetwork },
    "googleapis/build/src/apis/drive": { drive: noNetwork, auth: { OAuth2: noNetwork } },
  };
  const load = createServerModuleLoader({ overrides });
  const routed = { ...overrides };
  delete routed["./googleDriveStorage"];
  routed["googleapis/build/src/apis/drive"] = {
    auth: { OAuth2: class {
      constructor() { state.oauth ||= []; state.oauth.push(this); }
      setCredentials(credentials) { this.credentials = credentials; }
    } },
    drive: ({ auth }) => ({ files: {}, about: { get: async () => ({ data: { storageQuota: auth.credentials.refresh_token.startsWith("dummy-b") ? { limit: "2000", usage: "500" } : { limit: "1000", usage: "100" } } }) } }),
  };
  const routingLoad = createServerModuleLoader({ overrides: routed });
  return { load, routingLoad, api: load("src/lib/storage/companyStorage.js"), credentials: load("src/lib/storage/storageConnections.js"), crypto: load("src/lib/storage/credentialEncryption.js") };
}
const connectA = (api) => api.configureCompanyStorage(ids.a, { accountEmail: "a@example.test", refreshToken: "dummy-a" });
async function check(name, work) { reset(); await work(harness()); checks += 1; console.log(`ok ${checks} - ${name}`); }
async function main() {
  const names = ["STORAGE_ENCRYPTION_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_DRIVE_FOLDER_ID"];
  const prior = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.STORAGE_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.GOOGLE_CLIENT_ID = "invented-shared-client";
  process.env.GOOGLE_CLIENT_SECRET = "invented-shared-secret";
  process.env.GOOGLE_REFRESH_TOKEN = "must-not-be-used-as-fallback";
  process.env.GOOGLE_DRIVE_FOLDER_ID = "must-not-be-used-as-fallback";
  try {
    await check("refresh tokens use randomized authenticated encryption bound to company and connection", async ({ crypto }) => {
      const binding = { companyId: ids.a, storageConnectionId: ids.admin }, token = "invented refresh token";
      const encrypted = crypto.encryptStorageRefreshToken(token, binding);
      assert(!encrypted.includes(token)); assert.notEqual(encrypted, crypto.encryptStorageRefreshToken(token, binding));
      assert.equal(crypto.decryptStorageRefreshToken(encrypted, binding), token);
      assert.throws(() => crypto.decryptStorageRefreshToken(encrypted, { ...binding, companyId: ids.b }));
      assert.throws(() => crypto.decryptStorageRefreshToken(encrypted, { ...binding, storageConnectionId: ids.rm }));
      const parts = encrypted.split("."); const bytes = Buffer.from(parts[3], "base64"); bytes[0] ^= 1; parts[3] = bytes.toString("base64");
      assert.throws(() => crypto.decryptStorageRefreshToken(parts.join("."), binding));
    });
    await check("encryption requires a dedicated valid 32-byte server key", async ({ crypto }) => {
      const original = process.env.STORAGE_ENCRYPTION_KEY;
      try { for (const value of ["", "short", Buffer.alloc(16).toString("base64")]) { process.env.STORAGE_ENCRYPTION_KEY = value; assert.throws(() => crypto.encryptStorageRefreshToken("dummy", { companyId: ids.a, storageConnectionId: ids.admin })); } }
      finally { process.env.STORAGE_ENCRYPTION_KEY = original; }
    });
    await check("company and connection summaries never include ciphertext, tokens or revision fields", async ({ api }) => {
      const company = { _id: ids.a, name: "A", encryptedRefreshToken: "private cipher", documentStorage: { _id: ids.admin, encryptedRefreshToken: "private cipher", refreshToken: "dummy-token", credentialVersion: "private revision", configurationRevision: "private revision", connectionStatus: "connected" } };
      const output = JSON.stringify(api.serializeCompany(company));
      for (const secret of ["private cipher", "dummy-token", "private revision", "encryptedRefreshToken", "configurationRevision"]) assert(!output.includes(secret));
    });
    await check("valid connection stores only encrypted token and verified account/root metadata", async ({ api, crypto }) => {
      const summary = await connectA(api), row = state.connections[0];
      assert.equal(summary.connectionStatus, "connected"); assert.equal(summary.accountEmail, "a@example.test"); assert.equal(summary.rootFolderId, "root-account-a");
      assert.equal(state.connections.length, 1); assert.equal(crypto.decryptStorageRefreshToken(row.encryptedRefreshToken, { companyId: ids.a, storageConnectionId: row._id }), "dummy-a");
      assert(!JSON.stringify(summary).includes("dummy-a")); assert.equal(state.logs.length, 1); assert(!JSON.stringify(state.logs).includes("dummy-a"));
    });
    await check("repeat configuration and same-account token replacement preserve root and connection IDs", async ({ api }) => {
      const first = await connectA(api), second = await api.configureCompanyStorage(ids.a, { accountEmail: "a@example.test", refreshToken: "dummy-a-new" });
      assert.equal(first.storageConnectionId, second.storageConnectionId); assert.equal(first.rootFolderId, second.rootFolderId); assert.equal(state.connections.length, 1); assert.equal(state.roots.size, 1);
    });
    await check("bad replacement credentials do not overwrite a working connection", async ({ api }) => {
      await connectA(api); const before = clone(state.connections[0]), company = clone(state.companies[0].documentStorage);
      await assert.rejects(api.configureCompanyStorage(ids.a, { refreshToken: "invented-invalid" }), { code: "STORAGE_AUTH_REQUIRED" });
      assert.deepEqual(state.connections[0], before); assert.deepEqual(state.companies[0].documentStorage, company);
    });
    await check("email mismatch, cross-company account reuse and implicit account/root changes are rejected", async ({ api }) => {
      await assert.rejects(api.configureCompanyStorage(ids.a, { accountEmail: "b@example.test", refreshToken: "dummy-a" }), { code: "STORAGE_ACCOUNT_MISMATCH" });
      await connectA(api);
      await assert.rejects(api.configureCompanyStorage(ids.b, { accountEmail: "a@example.test", refreshToken: "dummy-a" }), { code: "STORAGE_ACCOUNT_IN_USE" });
      await assert.rejects(api.configureCompanyStorage(ids.a, { accountEmail: "b@example.test", refreshToken: "dummy-b" }), { code: "STORAGE_MIGRATION_REQUIRED" });
      await assert.rejects(api.configureCompanyStorage(ids.a, { rootFolderId: "another-root" }), { code: "STORAGE_MIGRATION_REQUIRED" });
      assert.equal(state.connections.length, 1);
    });
    await check("draft tests reuse their root and never persist credentials or replace a saved token", async ({ api }) => {
      const input = { accountEmail: "a@example.test", refreshToken: "dummy-a" };
      const first = await api.testStorageConfiguration(input), second = await api.testStorageConfiguration(input);
      assert.equal(first.rootFolderId, second.rootFolderId); assert.equal(state.connections.length, 0);
      await connectA(api); const before = clone(state.connections[0]);
      await api.testStorageConfiguration({ refreshToken: "dummy-a-new" }, { companyId: ids.a });
      assert.deepEqual(state.connections[0], before);
    });
    await check("credential resolution has no global fallback and rejects another company's connection ID", async ({ api, credentials }) => {
      const a = await connectA(api);
      const b = await api.configureCompanyStorage(ids.b, { accountEmail: "b@example.test", refreshToken: "dummy-b" });
      assert.equal((await credentials.resolveDriveConnectionCredentials({ companyId: ids.a })).refreshToken, "dummy-a");
      assert.equal((await credentials.resolveDriveConnectionCredentials({ companyId: ids.b })).refreshToken, "dummy-b");
      await assert.rejects(credentials.resolveDriveConnectionCredentials({ companyId: ids.a, storageConnectionId: b.storageConnectionId }), { code: "STORAGE_CONNECTION_UNAVAILABLE" });
      await assert.rejects(credentials.resolveDriveConnectionCredentials({ companyId: ids.admin }), { code: "STORAGE_NOT_CONFIGURED" });
      assert(a.storageConnectionId);
    });
    await check("disconnect preserves protected credentials/documents and requires explicit reconnect", async ({ api, credentials }) => {
      await connectA(api); const encrypted = state.connections[0].encryptedRefreshToken;
      const disconnected = await api.disconnectCompanyStorage(ids.a); assert.equal(disconnected.connectionStatus, "disconnected");
      assert.equal(state.connections[0].encryptedRefreshToken, encrypted);
      await assert.rejects(api.refreshCompanyStorage(ids.a), { code: "STORAGE_DISCONNECTED" });
      await assert.rejects(credentials.resolveDriveConnectionCredentials({ companyId: ids.a }), { code: "STORAGE_DISCONNECTED" });
      assert.equal((await api.configureCompanyStorage(ids.a, {})).connectionStatus, "connected");
    });
    await check("quota thresholds and unavailable pooled capacity stay explicit", async ({ api }) => {
      const full = await connectA(api); assert.equal(full.warningThreshold, 90); assert.deepEqual(full.warnings, [80, 90]);
      state.quota = { totalBytes: null, usedBytes: 900, availableBytes: null, utilizationPercent: null, warningThreshold: null, warnings: [] };
      const pooled = await api.refreshCompanyStorage(ids.a); assert.equal(pooled.totalStorage, null); assert.equal(pooled.utilizationPercent, null); assert.equal(pooled.connectionStatus, "connected");
      state.quota = { totalBytes: 1000, usedBytes: 1000, availableBytes: 0, utilizationPercent: 100, warningThreshold: 95, warnings: [80, 90, 95] };
      assert.equal((await api.refreshCompanyStorage(ids.a)).connectionStatus, "storage_full");
    });
    await check("old-token failures cannot expire a replacement connection or its company summary", async ({ api, credentials }) => {
      await connectA(api); const before = clone(state.connections[0]);
      await api.configureCompanyStorage(ids.a, { refreshToken: "dummy-a-new" });
      await credentials.recordDriveConnectionFailure({ companyId: ids.a, storageConnectionId: before._id, credentialVersion: before.credentialVersion, code: "STORAGE_AUTH_REQUIRED" });
      assert.equal(state.connections[0].connectionStatus, "connected"); assert.equal(state.companies[0].documentStorage.connectionStatus, "connected");
      const current = state.connections[0];
      await credentials.recordDriveConnectionFailure({ companyId: ids.a, storageConnectionId: current._id, credentialVersion: current.credentialVersion, code: "STORAGE_AUTH_REQUIRED" });
      assert.equal(current.connectionStatus, "authentication_expired"); assert.equal(state.companies[0].documentStorage.connectionStatus, "authentication_expired");
    });
    await check("externally missing documents do not mark a healthy company connection as failed", async ({ api, credentials }) => {
      await connectA(api); const row = state.connections[0];
      await credentials.recordDriveConnectionFailure({ companyId: ids.a, storageConnectionId: row._id, credentialVersion: row.credentialVersion, code: "STORAGE_NOT_FOUND" });
      assert.equal(row.connectionStatus, "connected");
    });
    await check("configuration compare-and-swap rejects a stale save after another update", async ({ api }) => {
      await connectA(api); const row = state.connections[0];
      state.onAccountInfo = () => { row.credentialVersion = "newer-request"; };
      await assert.rejects(api.configureCompanyStorage(ids.a, { refreshToken: "dummy-a-new" }), { code: "STORAGE_CONNECTION_CHANGED" });
      assert.equal(row.credentialVersion, "newer-request");
    });
    await check("storage configuration APIs deny missing, wrong-role and inactive accounts", async ({ load }) => {
      const draft = load("src/app/api/storage/test-connection/route.js"), company = load("src/app/api/companies/[id]/storage/route.js");
      for (const [authorization, status] of [["", 401], ["Bearer rm", 403], ["Bearer inactive", 403]]) {
        const request = () => new Request("https://fixture.test/api/storage/test-connection", { method: "POST", headers: { authorization }, body: JSON.stringify({ accountEmail: "a@example.test", refreshToken: "dummy-a" }) });
        assert.equal((await draft.POST(request())).status, status);
        assert.equal((await company.GET(request(), { params: { id: ids.a } })).status, status);
      }
      assert.equal(state.factories.length, 0);
    });
    await check("successful admin API previews contain no credential and preserve private cache headers", async ({ load }) => {
      const route = load("src/app/api/storage/test-connection/route.js");
      const response = await route.POST(new Request("https://fixture.test/api/storage/test-connection", { method: "POST", headers: { authorization: "Bearer admin" }, body: JSON.stringify({ accountEmail: "a@example.test", refreshToken: "dummy-a" }) }));
      assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
      const body = await response.text(); assert(!body.includes("dummy-a")); assert(!body.includes("encryptedRefreshToken")); assert.equal(JSON.parse(body).documentStorage.accountEmail, "a@example.test");
    });
    await check("stored expired credentials mark only their company and reconnect restores the existing identity", async ({ api, crypto }) => {
      const before = await connectA(api), row = state.connections[0];
      row.encryptedRefreshToken = crypto.encryptStorageRefreshToken("invented-expired-token", { companyId: ids.a, storageConnectionId: row._id });
      await assert.rejects(api.refreshCompanyStorage(ids.a), { code: "STORAGE_AUTH_REQUIRED" });
      assert.equal(row.connectionStatus, "authentication_expired"); assert.equal(state.companies[0].documentStorage.connectionStatus, "authentication_expired");
      assert.equal(state.companies[1].documentStorage.connectionStatus, undefined);
      const after = await api.configureCompanyStorage(ids.a, { refreshToken: "dummy-a-new" });
      assert.equal(after.connectionStatus, "connected"); assert.equal(after.storageConnectionId, before.storageConnectionId); assert.equal(after.rootFolderId, before.rootFolderId);
    });
    await check("future explicit account migration can retain historical document connection credentials", async ({ api, credentials, crypto }) => {
      const original = await connectA(api), old = state.connections[0], nextId = id(90);
      old.isCurrent = false;
      state.connections.push({ _id: nextId, companyId: ids.a, isCurrent: true, googleAccountId: "account-b", accountEmail: "b@example.test", rootFolderId: "root-account-b", rootFolderName: "Cosmosis Documents", layoutVersion: "client-category-v1", connectionStatus: "connected", credentialVersion: "migrated-current",
        encryptedRefreshToken: crypto.encryptStorageRefreshToken("dummy-b", { companyId: ids.a, storageConnectionId: nextId }) });
      state.companies[0].documentStorage.storageConnectionId = nextId;
      assert.equal((await credentials.resolveDriveConnectionCredentials({ companyId: ids.a })).refreshToken, "dummy-b");
      assert.equal((await credentials.resolveDriveConnectionCredentials({ companyId: ids.a, storageConnectionId: original.storageConnectionId })).refreshToken, "dummy-a");
    });
    await check("actual Drive service initializes independent OAuth clients and never uses global company credentials", async ({ api, routingLoad }) => {
      await connectA(api); await api.configureCompanyStorage(ids.b, { accountEmail: "b@example.test", refreshToken: "dummy-b" });
      const service = routingLoad("src/lib/storage/googleDriveStorage.js");
      const [a, b] = await Promise.all([service.getDriveStorage({ companyId: ids.a }), service.getDriveStorage({ companyId: ids.b })]);
      assert.notEqual(a, b); assert.equal(a.companyId, ids.a); assert.equal(b.companyId, ids.b);
      assert.equal((await a.getStorageQuota()).totalBytes, 1000); assert.equal((await b.getStorageQuota()).totalBytes, 2000);
      assert.equal(state.oauth.length, 2); assert.deepEqual(state.oauth.map((auth) => auth.credentials.refresh_token).sort(), ["dummy-a", "dummy-b"]);
      assert(state.oauth.every((auth) => auth.forceRefreshOnFailure === true));
      await assert.rejects(service.getDriveStorage(), { code: "STORAGE_INVALID_REQUEST" });
      await assert.rejects(service.getDriveStorage({ companyId: ids.admin }), { code: "STORAGE_NOT_CONFIGURED" });
      const oldA = a; await api.configureCompanyStorage(ids.a, { refreshToken: "dummy-a-new" });
      assert.notEqual(await service.getDriveStorage({ companyId: ids.a }), oldA);
      assert.equal(state.oauth[0].credentials.refresh_token === "dummy-a" || state.oauth[1].credentials.refresh_token === "dummy-a", true);
    });
    await check("company storage API actions connect, preview, update, refresh and disconnect with safe DTOs", async ({ load }) => {
      const route = load("src/app/api/companies/[id]/storage/route.js"), context = { params: { id: ids.a } };
      const request = (body) => new Request("https://fixture.test/api/companies/a/storage", { method: "POST", headers: { authorization: "Bearer admin" }, body: JSON.stringify(body) });
      const call = async (input) => { const response = await route.POST(request(input), context); assert.equal(response.status, 200); const text = await response.text(); assert(!text.includes("dummy-a")); assert(!text.includes("encryptedRefreshToken")); return JSON.parse(text).documentStorage; };
      const initial = await call({ action: "connect", accountEmail: "a@example.test", refreshToken: "dummy-a" });
      const savedToken = state.connections[0].encryptedRefreshToken;
      await call({ action: "test", refreshToken: "dummy-a-new" }); assert.equal(state.connections[0].encryptedRefreshToken, savedToken);
      assert.equal((await call({ action: "update_token", refreshToken: "dummy-a-new" })).storageConnectionId, initial.storageConnectionId);
      assert.equal((await call({ action: "refresh" })).connectionStatus, "connected");
      assert.equal((await route.GET(request({}), context)).status, 200);
      assert.equal((await call({ action: "disconnect" })).connectionStatus, "disconnected");
      assert.equal((await call({ action: "reconnect" })).storageConnectionId, initial.storageConnectionId);
      assert.equal((await route.POST(request({ action: "unexpected" }), context)).status, 400);
    });
    await check("storage API rejects malformed, primitive and oversized configuration bodies", async ({ load }) => {
      const route = load("src/app/api/storage/test-connection/route.js");
      for (const body of ["null", "[]", '"string"', "{"]) {
        assert.equal((await route.POST(new Request("https://fixture.test/api/storage/test-connection", { method: "POST", headers: { authorization: "Bearer admin" }, body }))).status, 400);
      }
      assert.equal((await route.POST(new Request("https://fixture.test/api/storage/test-connection", { method: "POST", headers: { authorization: "Bearer admin" }, body: " ".repeat(32769) }))).status, 413);
      assert.equal(state.factories.length, 0);
    });
    await check("company writes require an active persisted Super Admin and reject forged role claims", async ({ load }) => {
      const companies = load("src/app/api/companies/route.js");
      for (const [authorization, status] of [["", 401], ["Bearer rm", 403], ["Bearer inactive", 403], ["Bearer forged-admin", 403]]) {
        const request = (method) => new Request(`https://fixture.test/api/companies?id=${ids.a}`, { method, headers: { authorization }, ...(method === "POST" ? { body: JSON.stringify({ name: "Invented", tenantKey: "invented" }) } : {}) });
        assert.equal((await companies.POST(request("POST"))).status, status);
        assert.equal((await companies.DELETE(request("DELETE"))).status, status);
      }
      assert.equal(state.companies.length, 2); assert.equal(state.factories.length, 0);
    });
    await check("a company can register without storage and receives an explicit unconfigured summary", async ({ load }) => {
      const companies = load("src/app/api/companies/route.js");
      const response = await companies.POST(new Request("https://fixture.test/api/companies", { method: "POST", headers: { authorization: "Bearer admin" }, body: JSON.stringify({ name: "Invented Unconfigured", tenantKey: "unconfigured" }) }));
      assert.equal(response.status, 201); const body = await response.json();
      assert.equal(body.company.documentStorage.connectionStatus, "not_configured"); assert.equal(state.connections.length, 0); assert.equal(state.companies.length, 3);
    });
    await check("configured company registration preflights credentials and reuses the tested root", async ({ load }) => {
      const companies = load("src/app/api/companies/route.js");
      const response = await companies.POST(new Request("https://fixture.test/api/companies", { method: "POST", headers: { authorization: "Bearer admin" }, body: JSON.stringify({ name: "Invented Configured", tenantKey: "configured", documentStorage: { provider: "google_drive", accountEmail: "a@example.test", refreshToken: "dummy-a" } }) }));
      assert.equal(response.status, 201); const text = await response.text(), body = JSON.parse(text);
      assert.equal(body.company.documentStorage.connectionStatus, "connected"); assert.equal(state.connections.length, 1); assert.equal(state.roots.size, 1);
      assert.equal(state.factories.length, 2); assert.equal(state.factories[1].rootFolderId, body.company.documentStorage.rootFolderId);
      assert(!text.includes("dummy-a")); assert(!text.includes("encryptedRefreshToken"));
    });
    await check("invalid credentials and account conflicts cannot create a company", async ({ api, load }) => {
      const companies = load("src/app/api/companies/route.js");
      const request = (token) => new Request("https://fixture.test/api/companies", { method: "POST", headers: { authorization: "Bearer admin" }, body: JSON.stringify({ name: "Invented Rejected", tenantKey: "rejected", documentStorage: { accountEmail: "a@example.test", refreshToken: token } }) });
      assert.equal((await companies.POST(request("invented-invalid"))).status, 503); assert.equal(state.companies.length, 2);
      await connectA(api); assert.equal((await companies.POST(request("dummy-a"))).status, 409); assert.equal(state.companies.length, 2);
    });
    await check("a post-registration storage-save failure returns a safe warning and preserves the company", async ({ load }) => {
      state.failConnectionSave = true;
      const companies = load("src/app/api/companies/route.js");
      const response = await companies.POST(new Request("https://fixture.test/api/companies", { method: "POST", headers: { authorization: "Bearer admin" }, body: JSON.stringify({ name: "Invented Recoverable", tenantKey: "recoverable", documentStorage: { accountEmail: "a@example.test", refreshToken: "dummy-a" } }) }));
      assert.equal(response.status, 201); const text = await response.text(), body = JSON.parse(text);
      assert(body.storageWarning); assert.equal(body.company.documentStorage.connectionStatus, "not_configured"); assert.equal(state.companies.length, 3);
      assert(!text.includes("sensitive database-save detail")); assert(!text.includes("dummy-a"));
    });
    await check("company reads sanitize storage summaries and use database tenant membership instead of token claims", async ({ api, load }) => {
      await connectA(api); state.companies[0].documentStorage.encryptedRefreshToken = "must-not-appear";
      const companies = load("src/app/api/companies/route.js");
      const get = (url, authorization) => companies.GET(new Request(`https://fixture.test${url}`, { headers: { authorization } }));
      const all = await get("/api/companies", "Bearer admin"); assert.equal(all.status, 200); const allText = await all.text();
      assert(!allText.includes("must-not-appear")); assert(!allText.includes("configurationRevision")); assert(!allText.includes("encryptedRefreshToken"));
      assert.equal((await get(`/api/companies?id=${ids.b}`, "Bearer rm")).status, 403);
      const own = await get(`/api/companies?id=${ids.a}`, "Bearer rm"); assert.equal(own.status, 200); assert.equal((await own.json()).company.documentStorage, undefined);
      const ownList = await get("/api/companies", "Bearer rm"); const body = await ownList.json(); assert.equal(body.companies.length, 1); assert.equal(body.companies[0]._id, ids.a); assert.equal(body.companies[0].documentStorage, undefined);
      assert.equal((await get("/api/companies?count=true", "Bearer rm")).status, 403);
    });
    await check("ordinary company edits cannot configure storage or alter another company's details", async ({ api, load }) => {
      await connectA(api); const original = clone(state.companies[0].documentStorage);
      const companies = load("src/app/api/companies/route.js");
      const patch = (companyId, body, authorization = "Bearer rm") => companies.PATCH(new Request(`https://fixture.test/api/companies?id=${companyId}`, { method: "PATCH", headers: { authorization }, body: JSON.stringify(body) }));
      assert.equal((await patch(ids.a, { name: "Forbidden", documentStorage: { refreshToken: "dummy-b" } })).status, 403);
      assert.equal((await patch(ids.b, { name: "Forbidden" })).status, 403);
      const own = await patch(ids.a, { name: "Renamed A" }); assert.equal(own.status, 200); assert.equal((await own.json()).company.documentStorage, undefined);
      assert.deepEqual(state.companies[0].documentStorage, original);
      assert.equal((await patch(ids.a, { name: "Admin renamed A", documentStorage: { encryptedRefreshToken: "must-not-save" } }, "Bearer admin")).status, 200);
      assert.deepEqual(state.companies[0].documentStorage, original);
    });
    await check("deleting a company does not call Drive or destroy its historical storage credentials", async ({ api, load }) => {
      await connectA(api); const before = clone(state.connections[0]), calls = state.factories.length;
      const companies = load("src/app/api/companies/route.js");
      const response = await companies.DELETE(new Request(`https://fixture.test/api/companies?id=${ids.a}`, { method: "DELETE", headers: { authorization: "Bearer admin" } }));
      assert.equal(response.status, 200); assert.equal(state.companies.length, 1); assert.deepEqual(state.connections[0], before); assert.equal(state.factories.length, calls);
    });
    await check("registration cannot mint anonymous or unauthorized privileged accounts", async ({ load }) => {
      const register = load("src/app/api/register/route.js");
      const request = (authorization) => new Request("https://fixture.test/api/register", { method: "POST", headers: { authorization }, body: JSON.stringify({ username: "invented-new-admin", password: "invented-test-password", role: "superadmin" }) });
      for (const [authorization, status] of [["", 401], ["Bearer rm", 403], ["Bearer inactive", 403], ["Bearer forged-admin", 403]]) assert.equal((await register.POST(request(authorization))).status, status);
      assert.equal(state.users.length, 3);
      const allowed = await register.POST(request("Bearer admin")); assert.equal(allowed.status, 200); const text = await allowed.text(); assert(!text.includes("passwordHash")); assert(!text.includes("invented-password-hash"));
      assert.equal(state.users.length, 4); assert.equal((await register.POST(request("Bearer admin"))).status, 400);
    });
    await check("middleware no longer bypasses registration and restricts storage configuration to Super Admin", async ({ load }) => {
      const { middleware } = load("src/middleware.js");
      const request = (pathname, token) => ({ nextUrl: { pathname }, url: `https://fixture.test${pathname}`, cookies: { get: () => token ? { value: token } : undefined } });
      assert.equal((await middleware(request("/api/register"))).status, 307);
      assert.equal((await middleware(request("/api/register", "rm"))).status, 403);
      assert.equal((await middleware(request("/api/register", "admin"))).headers.get("x-middleware-next"), "1");
      assert.equal((await middleware(request("/api/storage/test-connection", "client"))).status, 403);
      assert.equal((await middleware(request("/api/storage/test-connection", "admin"))).headers.get("x-middleware-next"), "1");
      assert.equal((await middleware(request("/api/storage-credentials", "admin"))).status, 403);
    });
    await check("company registration and editing reject malformed bodies and storage field types before mutation", async ({ load }) => {
      const companies = load("src/app/api/companies/route.js");
      const request = (method, body) => new Request(`https://fixture.test/api/companies?id=${ids.a}`, { method, headers: { authorization: "Bearer admin" }, body });
      for (const body of ["null", "[]", '"text"', "{"]) {
        assert.equal((await companies.POST(request("POST", body))).status, 400);
        assert.equal((await companies.PATCH(request("PATCH", body))).status, 400);
      }
      for (const documentStorage of ["bad", [], { refreshToken: 42 }, { accountEmail: {} }]) {
        const body = JSON.stringify({ name: "Invalid configuration", tenantKey: "invalid", documentStorage });
        assert.equal((await companies.POST(request("POST", body))).status, 400);
      }
      assert.equal(state.companies.length, 2); assert.equal(state.factories.length, 0);
    });
    await check("current Cosmosis usage separates logical bytes and mirrored physical bytes from account quota", async ({ api }) => {
      await connectA(api); const connectionId = state.connections[0]._id;
      state.profiles.push({ _id: id(70), companyId: ids.a, documents: { uploads: [
        { storageProvider: "google-drive", storageConnectionId: connectionId, driveFileId: "source-a", sizeBytes: 4 },
        { storageProvider: "google-drive", storageConnectionId: connectionId, driveFileId: "source-b", sizeBytes: 12 },
        { storageProvider: "gridfs", storageConnectionId: connectionId, driveFileId: "legacy", sizeBytes: 900 },
        { storageProvider: "google-drive", storageConnectionId: id(99), driveFileId: "other-account", sizeBytes: 200 },
      ] } });
      state.replicas.push({ companyId: ids.a, storageConnectionId: connectionId, status: "ready", sourceDriveFileId: "source-a" },
        { companyId: ids.a, storageConnectionId: connectionId, status: "planned", sourceDriveFileId: "source-b" },
        { companyId: ids.b, storageConnectionId: connectionId, status: "ready", sourceDriveFileId: "source-b" });
      const summary = await api.refreshCompanyStorage(ids.a);
      assert.equal(summary.cosmosisLogicalStorageBytes, 16); assert.equal(summary.cosmosisStorageBytes, 20); assert.equal(summary.usedStorage, 900);
      state.profiles[0].documents.uploads.push({ storageProvider: "google-drive", storageConnectionId: connectionId, driveFileId: "unknown-size", sizeBytes: null });
      assert.equal((await api.refreshCompanyStorage(ids.a)).cosmosisUnknownSizeCount, 1);
    });
    await check("real schemas hide encrypted credentials and enforce unique Google-account/current-company ownership", async () => {
      const load = createServerModuleLoader();
      const Connection = load("src/models/StorageConnection.js").default, Company = load("src/models/Company.js").default;
      assert.equal(Connection.schema.path("encryptedRefreshToken").options.select, false);
      assert.equal(Connection.schema.path("credentialVersion").options.select, false);
      assert.equal(Connection.schema.path("companyId").options.immutable, true);
      assert.equal(Connection.schema.path("googleAccountId").options.immutable, true);
      assert.equal(Connection.schema.path("rootFolderId").options.immutable, true);
      assert(Connection.schema.indexes().some(([keys, options]) => keys.googleAccountId === 1 && options.unique));
      assert(Connection.schema.indexes().some(([keys, options]) => keys.companyId === 1 && options.unique && options.partialFilterExpression?.isCurrent === true));
      assert.equal(Company.schema.path("documentStorage.configurationRevision").options.select, false);
      assert.equal(Company.schema.path("documentStorage.encryptedRefreshToken"), undefined);
    });
    console.log(`Company storage checks passed: ${checks} offline cases.`);
  } finally {
    for (const name of names) { if (prior[name] === undefined) delete process.env[name]; else process.env[name] = prior[name]; }
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
