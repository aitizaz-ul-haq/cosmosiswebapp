// Run: node scripts/check-document-storage.cjs
// Exercises real document helpers/routes/providers with in-memory auth/model/storage doubles.
// Every fixture is invented. No live MongoDB, Google Drive, credentials or client document is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { Readable, Writable } = require("node:stream");
const { createHash } = require("node:crypto");
const { File } = require("node:buffer");
const mongoose = require("mongoose");
const babel = require("next/dist/compiled/babel/bundle");
// Guard the process as well as the VM: an SDK import can otherwise bypass a VM fetch stub.
const noNetwork = () => { throw new Error("Network is disabled in document storage tests"); };
for (const module of ["node:http", "node:https"]) { const transport = require(module); transport.request = noNetwork; transport.get = noNetwork; }
global.fetch = noNetwork;
const ROOT = path.join(__dirname, "..");
const oid = (value) => Number(value).toString(16).padStart(24, "0");
const ids = { company: oid(1), otherCompany: oid(2), client: oid(3), otherClient: oid(4), rm: oid(5), otherRm: oid(6), officer: oid(7), profile: oid(8), otherProfile: oid(9), storage: oid(10), sharedProfile: oid(11), tenantProfile: oid(12) };
const actor = (role = "client", changes = {}) => ({ id: role === "rm" ? ids.rm : role === "supervisor" ? ids.officer : ids.client, companyId: ids.company, role, ...changes });
const scalar = (value) => value?._id ? String(value._id) : String(value);
function clone(value) {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof mongoose.Types.ObjectId) return new mongoose.Types.ObjectId(value.toString());
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(clone);
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, clone(entry)]));
}
function valuesAt(value, parts) {
  if (!parts.length) return Array.isArray(value) ? value : [value];
  if (Array.isArray(value)) return value.flatMap((entry) => valuesAt(entry, parts));
  return valuesAt(value?.[parts[0]], parts.slice(1));
}
function matches(record, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((part) => matches(record, part));
    if (key === "$and") return expected.every((part) => matches(record, part));
    const values = valuesAt(record, key.split("."));
    if (expected === null) return values.some((value) => value == null);
    if (expected && typeof expected === "object" && !(expected instanceof mongoose.Types.ObjectId) && !(expected instanceof Date) && !Array.isArray(expected)) {
      if ("$ne" in expected) return values.every((actual) => scalar(actual) !== scalar(expected.$ne));
      if ("$in" in expected) return values.some((actual) => expected.$in.some((entry) => scalar(actual) === scalar(entry)));
      if ("$nin" in expected) return values.every((actual) => expected.$nin.every((entry) => scalar(actual) !== scalar(entry)));
      if ("$exists" in expected) return values.some((actual) => actual !== undefined) === expected.$exists;
      if ("$elemMatch" in expected) return values.some((actual) => matches(actual, expected.$elemMatch));
      for (const [operator, predicate] of [["$lt", (a, b) => a < b], ["$lte", (a, b) => a <= b], ["$gt", (a, b) => a > b], ["$gte", (a, b) => a >= b]]) if (operator in expected) return values.some((actual) => predicate(actual, expected[operator]));
    }
    return values.some((actual) => scalar(actual) === scalar(expected));
  });
}
const state = {};
let session;
let databaseCalls = 0;
let checks = 0;
function queryFor(source, filter, single = false) {
  let populate = null, sorting = null, maximum = Infinity;
  const query = {
    select() { return query; },
    limit(value) { maximum = value; return query; },
    populate(options) { populate = options; return query; },
    sort(options) { sorting = options; return query; },
    async lean() {
      let result = source().filter((record) => matches(record, filter)).map(clone);
      if (sorting) result.sort((a, b) => {
        for (const [key, direction] of Object.entries(sorting)) { const av = a[key], bv = b[key]; if (av < bv) return -direction; if (av > bv) return direction; }
        return 0;
      });
      if (populate?.path === "userId") result.forEach((record) => { record.userId = clone(state.users.find((user) => scalar(user._id) === scalar(record.userId) && matches(user, populate.match || {})) || null); });
      result = result.slice(0, maximum);
      return single ? result[0] || null : result;
    },
    then(resolve, reject) { return query.lean().then(resolve, reject); },
  };
  return query;
}
const ClientProfile = {
  find: (filter) => queryFor(() => state.profiles, filter),
  findOne: (filter) => queryFor(() => state.profiles, filter, true),
  findOneAndUpdate(filter, update) {
    if (state.databaseFailure) throw new Error("Invented database failure");
    const record = state.profiles.find((entry) => matches(entry, filter));
    if (record) {
      for (const [key, value] of Object.entries(update.$push || {})) {
        const parts = key.split("."); let target = record;
        for (const part of parts.slice(0, -1)) target = target[part] ||= {};
        (target[parts.at(-1)] ||= []).push(clone(value));
      }
      for (const [key, value] of Object.entries(update.$set || {})) {
        if (key === "documents.uploads.$") { const index = record.documents.uploads.findIndex((upload) => matches(upload, filter["documents.uploads"].$elemMatch)); record.documents.uploads[index] = clone(value); continue; }
        const parts = key.split("."); let target = record;
        for (const part of parts.slice(0, -1)) target = target[part] ||= {};
        target[parts.at(-1)] = clone(value);
      }
      for (const [key, condition] of Object.entries(update.$pull || {})) {
        const parts = key.split("."); let target = record; for (const part of parts.slice(0, -1)) target = target[part]; target[parts.at(-1)] = target[parts.at(-1)].filter((entry) => !matches(entry, condition));
      }
      state.metadataWrites += 1;
      if (state.acknowledgementFailure) throw new Error("Invented lost database acknowledgement");
    }
    return queryFor(() => record ? [record] : [], {}, true);
  },
};
const DocumentUploadSession = {
  async init() {},
  findOne: (filter) => queryFor(() => state.sessions, filter, true),
  find: (filter) => queryFor(() => state.sessions, filter),
  findOneAndUpdate(filter, update, options = {}) {
    let record = state.sessions.find((entry) => matches(entry, filter));
    if (!record && options.upsert) { record = { _id: oid(2000 + state.sessions.length), ...clone(update.$setOnInsert), leaseToken: "", leaseUntil: null, sessionUrl: "", driveFileId: "", driveFolderId: "", replacedDriveFileId: "" }; state.sessions.push(record); }
    if (record && update.$set) Object.assign(record, clone(update.$set));
    return queryFor(() => record ? [record] : [], {}, true);
  },
  async updateOne(filter, update) {
    const record = state.sessions.find((entry) => matches(entry, filter));
    if (record) { Object.assign(record, clone(update.$set || {})); Object.keys(update.$unset || {}).forEach((key) => { delete record[key]; }); }
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 };
  },
};
const StorageCleanup = {
  async init() {},
  find: (filter) => queryFor(() => state.cleanups, filter),
  findOne: (filter) => queryFor(() => state.cleanups, filter, true),
  findOneAndUpdate(filter, update, options = {}) {
    let record = state.cleanups.find((entry) => matches(entry, filter));
    if (!record && options.upsert) { record = { _id: oid(3000 + state.cleanups.length), ...clone(update.$setOnInsert) }; state.cleanups.push(record); }
    if (record && update.$set) Object.assign(record, clone(update.$set));
    return queryFor(() => record ? [record] : [], {}, true);
  },
  async updateOne(filter, update) {
    const record = state.cleanups.find((entry) => matches(entry, filter));
    if (record) { Object.assign(record, clone(update.$set || {})); for (const [key, amount] of Object.entries(update.$inc || {})) record[key] = (record[key] || 0) + amount; }
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 };
  },
};
const User = { findOne: (filter) => queryFor(() => state.users, filter, true), find: (filter) => queryFor(() => state.users, filter) };
class FakeBucket {
  find(filter) { return { next: async () => clone(state.files.find((entry) => matches(entry, filter)) || null) }; }
  openDownloadStream(storageId, range = {}) {
    const file = state.files.find((entry) => scalar(entry._id) === scalar(storageId));
    state.downloads.push({ id: String(storageId), range });
    return Readable.from([file.bytes.subarray(range.start || 0, range.end ?? file.bytes.length)]);
  }
  openUploadStream(filename, options) {
    const id = new mongoose.Types.ObjectId(oid(1000 + state.uploads.length));
    const chunks = [];
    const stream = new Writable({ write(chunk, encoding, done) { chunks.push(Buffer.from(chunk)); done(); }, final(done) {
      if (state.storageFailure) return done(new Error("Invented storage failure"));
      const bytes = Buffer.concat(chunks); state.files.push({ _id: id, filename, metadata: options.metadata, length: bytes.length, bytes }); done();
    } });
    stream.id = id; state.uploads.push({ id, filename, options }); return stream;
  }
  async delete(id) { state.deleted.push(String(id)); state.files = state.files.filter((file) => scalar(file._id) !== scalar(id)); }
}
function loader(custom = {}, environment = {}) {
  const cache = new Map();
  const mockMongoose = { ...mongoose, mongo: { ...mongoose.mongo, GridFSBucket: FakeBucket }, connection: { db: {} } };
  const overrides = {
    "next/server": { NextResponse: { json: (body, options = {}) => Response.json(body, options) } },
    "@/lib/auth": { verifyToken: () => session },
    "@/lib/mongodb": { connectToDatabase: async () => { databaseCalls += 1; } },
    "@/models/ClientProfile": { __esModule: true, default: ClientProfile },
    "@/models/User": { __esModule: true, default: User },
    "@/models/DocumentUploadSession": { __esModule: true, default: DocumentUploadSession },
    "@/models/StorageCleanup": { __esModule: true, default: StorageCleanup },
    mongoose: { ...mockMongoose, __esModule: true, default: mockMongoose },
    googleapis: { google: {} },
    "googleapis/build/src/apis/drive": { drive: () => { throw new Error("Google must be mocked in offline tests"); }, auth: { OAuth2: class { constructor() { throw new Error("OAuth must be mocked in offline tests"); } } } },
    ...custom,
  };
  function load(relative) {
    const absolute = path.resolve(ROOT, relative);
    if (cache.has(absolute)) return cache.get(absolute);
    const code = babel.core().transformSync(fs.readFileSync(absolute, "utf8"), { plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false }).code;
    const exports = {}; cache.set(absolute, exports);
    const imports = (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith("@/")) return load(`src/${name.slice(2)}.js`);
      if (name.startsWith(".")) return load(path.relative(ROOT, path.resolve(path.dirname(absolute), name.endsWith(".js") ? name : `${name}.js`)));
      if (name.startsWith("googleapis")) throw new Error("Google must be mocked in offline tests");
      return require(name);
    };
    vm.runInNewContext(code, { exports, require: imports, console: { ...console, error(...args) { state.errors.push(args.map(String).join(" ")); }, warn() {} }, process: { env: { JWT_SECRET: "offline-test-only", GOOGLE_DRIVE_FOLDER_ID: "root-test-folder", ...environment } }, Buffer, Date, Response, Request, Headers, File, FormData, URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, TransformStream, ReadableStream, Uint8Array, setTimeout, clearTimeout, structuredClone, fetch: async () => { throw new Error("Network is disabled in document tests"); } }, { filename: absolute });
    return exports;
  }
  return load;
}
function reset() {
  databaseCalls = 0;
  session = actor();
  Object.assign(state, { files: [], uploads: [], deleted: [], downloads: [], metadataWrites: 0, databaseFailure: false, storageFailure: false, acknowledgementFailure: false, sessions: [], cleanups: [], errors: [] });
  state.users = [
    { _id: ids.client, fullName: "Fictional Client", username: "fixture.client", companyId: ids.company, role: "client", isActive: true },
    { _id: ids.otherClient, fullName: "Other Fictional Client", username: "fixture.other", companyId: ids.company, role: "client", isActive: true },
    { _id: ids.rm, companyId: ids.company, role: "rm", isActive: true },
    { _id: ids.officer, companyId: ids.company, role: "supervisor", isActive: true },
    { _id: oid(30), companyId: ids.otherCompany, role: "supervisor", isActive: true },
    { _id: oid(31), companyId: ids.otherCompany, role: "rm", isActive: true },
  ];
  const profile = { _id: ids.profile, userId: ids.client, companyId: ids.company, status: "ongoing", assignedToUserId: ids.rm, sharedWithUserIds: [], documents: { uploads: [] } };
  state.profiles = [profile, { ...clone(profile), _id: ids.otherProfile, userId: ids.otherClient, assignedToUserId: ids.otherRm }, { ...clone(profile), _id: ids.sharedProfile, userId: ids.otherClient, assignedToUserId: ids.otherRm, sharedWithUserIds: [ids.rm] }, { ...clone(profile), _id: ids.tenantProfile, userId: oid(20), companyId: ids.otherCompany }];
}
async function check(name, fn) {
  reset();
  try { await fn(); checks += 1; console.log(`ok ${checks} - ${name}`); }
  catch (error) { console.error(`Failed ${name}: ${state.errors.join(" | ")}`); throw error; }
}
const request = (pathname = "/api/client-documents", options = {}) => new Request(`https://documents.example.test${pathname}`, options);
const readJson = async (response) => ({ status: response.status, headers: response.headers, body: await response.json() });
function driveFixture() {
  const files = new Map(), folders = new Map(), resumables = new Map();
  const calls = { creates: [], updates: [], deletes: [], lists: [], gets: [], requests: [], oauth: [] };
  let next = 0;
  const controls = { quota: { limit: "1000", usage: "100", usageInDrive: "80", usageInDriveTrash: "20" }, fail: null, status: null };
  const fail = () => { if (controls.fail) throw controls.fail; };
  const missing = () => Object.assign(new Error("Invented missing file"), { response: { status: 404 } });
  const readStream = async (stream) => { const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return Buffer.concat(chunks); };
  const drive = {
    about: { async get() { fail(); return { data: { storageQuota: clone(controls.quota), user: { permissionId: "fictional-account" } } }; } },
    files: {
      async generateIds() { fail(); return { data: { ids: [`fixture-drive-${++next}`] } }; },
      async list(options) { fail(); calls.lists.push(options); return { data: { files: [...files.values()].filter((entry) => entry.name === "Cosmosis Documents" && entry.appProperties?.cosmosis === "documents-v1").map(clone) } }; },
      async create(options) {
        fail(); const input = clone(options.requestBody); calls.creates.push(input);
        if (files.has(input.id)) throw Object.assign(new Error("Invented duplicate"), { response: { status: 409 } });
        const bytes = options.media ? await readStream(options.media.body) : Buffer.alloc(0);
        const file = { ...input, size: String(bytes.length), bytes }; files.set(file.id, file); return { data: clone(file) };
      },
      async get(options, transport) {
        fail(); calls.gets.push({ options: clone(options), transport: clone(transport) });
        const file = files.get(options.fileId); if (!file) throw missing();
        if (options.alt === "media") { const match = /^bytes=(\d+)-(\d+)$/.exec(transport?.headers?.Range || ""); return { data: Readable.from([match ? file.bytes.subarray(Number(match[1]), Number(match[2]) + 1) : file.bytes]) }; }
        return { data: clone(file) };
      },
      async update(options) { fail(); calls.updates.push(clone(options.requestBody)); const file = files.get(options.fileId); if (!file) throw missing(); const bytes = await readStream(options.media.body); Object.assign(file, clone(options.requestBody), { bytes, size: String(bytes.length) }); return { data: clone(file) }; },
      async delete(options) { fail(); calls.deletes.push(options.fileId); if (!files.has(options.fileId)) throw missing(); files.delete(options.fileId); return { status: 204 }; },
    },
  };
  const folderStore = {
    async findOne(filter) { return clone([...folders.values()].find((entry) => matches(entry, filter)) || null); },
    async findOneAndUpdate(filter, update) {
      let record = [...folders.values()].find((entry) => matches(entry, filter));
      if (!record) { record = clone(update.$setOnInsert); folders.set(record.key, record); }
      if (update.$set) Object.assign(record, clone(update.$set)); return clone(record);
    },
    async updateOne(filter, update) { const record = [...folders.values()].find((entry) => matches(entry, filter)); if (record) Object.assign(record, clone(update.$set)); return { modifiedCount: record ? 1 : 0 }; },
  };
  const auth = {
    async request(options) {
      fail(); calls.requests.push(options);
      if (options.method === "POST") { const uri = `https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture-${resumables.size + 1}`; resumables.set(uri, { ...clone(options.data), received: 0, chunks: [] }); return { status: 200, headers: { location: uri } }; }
      const current = resumables.get(options.url); if (!current) throw Object.assign(new Error("Expired fixture"), { response: { status: 410 } });
      if (controls.status) return controls.status;
      const contentRange = options.headers["Content-Range"];
      const chunk = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange);
      const total = Number(chunk?.[3] || contentRange.split("/")[1]);
      if (chunk) { assert.equal(Number(chunk[1]), current.received); current.chunks.push(Buffer.from(options.data)); current.received += options.data.length; }
      if (current.received === total) { const file = { ...current, bytes: Buffer.concat(current.chunks), size: String(total) }; files.set(current.id, file); return { status: 200, data: clone(file), headers: {} }; }
      return { status: 308, headers: current.received ? { range: `bytes=0-${current.received - 1}` } : {} };
    },
  };
  class OAuth2 { constructor(...credentials) { calls.oauth.push(credentials); } setCredentials(value) { this.credentials = value; } request(options) { return auth.request(options); } }
  const google = { auth: { OAuth2 }, drive: (options) => { calls.auth = options.auth; return drive; } };
  return { drive, auth, folderStore, files, folders, resumables, calls, controls, google };
}
async function main() {
  const load = loader();
  const storage = load("src/lib/documentStorage.js");
  const clientDocs = load("src/lib/clientDocuments.js");
  const staff = load("src/app/api/client-documents/route.js");
  const mine = load("src/app/api/client-documents/mine/route.js");
  await check("document sessions reject missing, invalid and incorrect role identities", async () => {
    session = null; assert.equal(storage.documentSession(request(), ["client"]).status, 401);
    for (const identity of [actor("superadmin"), actor("client", { id: "bad" }), actor("client", { companyId: "bad" }), actor("client", { id: null })]) { session = identity; assert.equal(storage.documentSession(request(), ["client"]).status, 403); }
    session = actor("client", { id: ids.client.toUpperCase(), companyId: ids.company.toUpperCase() });
    assert.equal(storage.documentSession(request(), ["client"]).user.id, ids.client);
  });
  await check("upload verification checks actual bytes, extension, UTF-8 and bounded nonempty size", async () => {
    const fixtures = [["paper.pdf", Buffer.from("%PDF-1.7\nfictional"), "application/pdf"], ["image.png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]), "image/png"], ["image.jpg", Buffer.from([255, 216, 255, 0]), "image/jpeg"], ["image.gif", Buffer.from("GIF89afictional"), "image/gif"], ["image.webp", Buffer.from("RIFF0000WEBPfictional"), "image/webp"], ["notes.txt", Buffer.from("Invented fixture\n"), "text/plain"]];
    for (const [name, bytes, mime] of fixtures) assert.equal(storage.documentMime(bytes, name), mime);
    for (const [name, bytes] of [["fake.pdf", Buffer.from("not a PDF")], ["active.svg", Buffer.from("<svg/>")], ["bad.txt", Buffer.from([0, 255])], ["bad.txt", Buffer.from([195, 40])], ["fake.png", Buffer.from("%PDF-1.7")]]) assert.equal(storage.documentMime(bytes, name), null);
    assert(storage.validDocumentSize(20 * 1024 * 1024));
    for (const size of [0, -1, 1.5, "12", NaN, Infinity, 20 * 1024 * 1024 + 1]) assert.equal(storage.validDocumentSize(size), false);
    const filename = storage.documentFilename("../path\\name\u0000\u202e.pdf"); assert.equal(filename, "name.pdf");
    assert.equal(storage.documentFilename(`${"a".repeat(200)}.pdf`).length, 180);
  });
  await check("document ranges support full, bounded, open and suffix reads without invalid offsets", async () => {
    for (const [header, expected] of [[null, { start: 0, end: 99, partial: false }], ["bytes=5-9", { start: 5, end: 9, partial: true }], ["bytes=95-", { start: 95, end: 99, partial: true }], ["bytes=-10", { start: 90, end: 99, partial: true }], ["bytes=90-200", { start: 90, end: 99, partial: true }]]) assert.deepEqual(JSON.parse(JSON.stringify(storage.documentRange(header, 100))), expected);
    for (const header of ["bytes=-0", "bytes=100-", "bytes=9-5", "bytes=1-2,4-5", "bytes=a-b", "bytes=-", "bytes=9007199254740992-"]) assert.equal(storage.documentRange(header, 100), null);
  });
  await check("normalization preserves legacy metadata, unknown sizes and safe URLs without active previews", async () => {
    const output = clientDocs.normalizeClientDocuments({ _id: ids.profile, userId: state.users[0], documents: { uploads: [{ label: "Legacy PDF", url: "https://legacy.example.test/paper.pdf", uploadedAt: "bad" }, { originalName: "../safe.txt", url: "/api/client-documents/file/test", mimeType: "text/plain", sizeBytes: 4 }, { originalName: "unsafe.svg", url: "https://legacy.example.test/unsafe.svg", mimeType: "image/svg+xml", sizeBytes: 3 }] } });
    assert.equal(output.documentCount, 3); assert.equal(output.unknownSizeCount, 1); assert.equal(output.totalSizeBytes, null); assert.equal(output.knownSizeBytes, 7);
    assert.equal(output.documents[0].previewType, "pdf"); assert.equal(output.documents[0].uploadedAt, null); assert.equal(output.documents[1].name, "safe.txt"); assert.equal(output.documents[2].previewType, "unsupported");
    for (const url of ["javascript:alert(1)", "//evil.example/path", "https://user:password@example.test/doc", "data:text/html,x", "/\\evil.example/path"]) assert.equal(clientDocs.safeDocumentUrl(url), null);
  });
  await check("staff document lists deny unauthenticated and invalid roles before database access", async () => {
    session = null; assert.equal((await staff.GET(request())).status, 401);
    for (const identity of [actor("client"), actor("superadmin"), actor("rm", { id: "bad" }), actor("supervisor", { companyId: "bad" })]) { session = identity; assert.equal((await staff.GET(request())).status, 403); }
    assert.equal(databaseCalls, 0);
  });
  await check("officer lists stay within their company and RM lists include only assigned or shared clients", async () => {
    session = actor("supervisor"); const officer = await readJson(await staff.GET(request())); assert.equal(officer.status, 200); assert.equal(officer.body.clients.length, 3); assert.equal(officer.headers.get("cache-control"), "private, no-store");
    session = actor("rm"); const manager = await readJson(await staff.GET(request())); assert.deepEqual(manager.body.clients.map((client) => client.profileId).sort(), [ids.profile, ids.sharedProfile].sort());
    assert(!JSON.stringify(manager.body).includes(ids.tenantProfile));
  });
  await check("own-document list needs an active same-company client account and returns only that profile", async () => {
    session = null; assert.equal((await mine.GET(request())).status, 401);
    session = actor("rm"); assert.equal((await mine.GET(request())).status, 403);
    session = actor(); const result = await readJson(await mine.GET(request())); assert.equal(result.status, 200); assert.equal(result.body.canUpload, true); assert.equal(result.body.documentCount, 0); assert.equal(result.headers.get("cache-control"), "private, no-store");
    state.users[0].isActive = false; assert.equal((await mine.GET(request())).status, 403);
    state.users[0].isActive = true; state.users[0].companyId = ids.otherCompany; assert.equal((await mine.GET(request())).status, 403);
  });
  await check("paused clients can review their documents without receiving upload permission", async () => {
    for (const status of ["on_hold", "cancelled", "scheduled"]) { state.profiles[0].status = status; const result = await readJson(await mine.GET(request())); assert.equal(result.status, 200); assert.equal(result.body.canUpload, false); }
  });
  const files = load("src/app/api/client-documents/file/[id]/route.js");
  const seedFile = (changes = {}) => {
    const bytes = Buffer.from("%PDF-1.7\nInvented fixture for document access tests.");
    const file = { _id: new mongoose.Types.ObjectId(ids.storage), filename: "fictional.pdf", length: bytes.length, bytes,
      metadata: { companyId: ids.company, profileId: ids.profile, userId: ids.client, mimeType: "application/pdf" }, ...changes };
    state.files.push(file);
    state.profiles[0].documents.uploads.push({ storageId: file._id, url: `/api/client-documents/file/${file._id}`, mimeType: file.metadata.mimeType, sizeBytes: file.length, originalName: file.filename });
    return file;
  };
  const fileRequest = (options = {}, id = ids.storage) => files.GET(request(`/api/client-documents/file/${id}`, options), { params: { id } });
  await check("protected document reads reject missing sessions, invalid IDs and forbidden roles", async () => {
    seedFile(); session = null; assert.equal((await fileRequest()).status, 401);
    session = actor("superadmin"); assert.equal((await fileRequest()).status, 403);
    session = actor(); assert.equal((await fileRequest({}, "invalid")).status, 400);
    assert.equal(databaseCalls, 0);
  });
  await check("legacy GridFS PDF GET and HEAD preserve private streaming and security headers", async () => {
    const file = seedFile(); const response = await fileRequest();
    assert.equal(response.status, 200); assert.equal(await response.text(), file.bytes.toString());
    for (const [name, value] of [["cache-control", "private, no-store"], ["x-content-type-options", "nosniff"], ["x-frame-options", "SAMEORIGIN"], ["cross-origin-resource-policy", "same-origin"], ["accept-ranges", "bytes"]]) assert.equal(response.headers.get(name), value);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert(response.headers.get("content-disposition").startsWith("inline;"));
    const downloads = state.downloads.length;
    const head = await files.HEAD(request(`/api/client-documents/file/${ids.storage}`), { params: { id: ids.storage } });
    assert.equal(head.status, 200); assert.equal(head.body, null); assert.equal(state.downloads.length, downloads);
  });
  await check("byte-range document reads return precise bytes and reject invalid ranges", async () => {
    const file = seedFile(); const response = await fileRequest({ headers: { Range: "bytes=5-9" } });
    assert.equal(response.status, 206); assert.equal(await response.text(), file.bytes.subarray(5, 10).toString());
    assert.equal(response.headers.get("content-range"), `bytes 5-9/${file.length}`); assert.equal(response.headers.get("content-length"), "5");
    const invalid = await fileRequest({ headers: { Range: "bytes=999999-" } }); assert.equal(invalid.status, 416); assert.equal(invalid.headers.get("content-range"), `bytes */${file.length}`);
  });
  await check("cross-company and other-client document reads disclose no file bytes", async () => {
    seedFile();
    for (const identity of [actor("client", { id: ids.otherClient }), actor("supervisor", { id: oid(30), companyId: ids.otherCompany }), actor("rm", { id: oid(31), companyId: ids.otherCompany })]) { session = identity; const response = await fileRequest(); assert.equal(response.status, 404); }
    assert.equal(state.downloads.length, 0);
  });
  await check("RM reads require current assignment or sharing while company officers can review", async () => {
    seedFile(); session = actor("rm"); assert.equal((await fileRequest()).status, 200);
    state.profiles[0].assignedToUserId = ids.otherRm; assert.equal((await fileRequest()).status, 404);
    state.profiles[0].sharedWithUserIds = [ids.rm]; assert.equal((await fileRequest()).status, 200);
    state.profiles[0].sharedWithUserIds = []; session = actor("supervisor"); assert.equal((await fileRequest()).status, 200);
  });
  await check("deleted/inactive client accounts and orphan files cannot bypass persisted record checks", async () => {
    seedFile(); state.users[0].isActive = false; assert.equal((await fileRequest()).status, 403);
    state.users[0].isActive = true; state.profiles[0].documents.uploads = []; assert.equal((await fileRequest()).status, 404);
    assert.equal(state.downloads.length, 0);
  });
  await check("real document schemas retain legacy uploads and secure session/folder indexes", async () => {
    const schemaLoad = loader({ mongoose });
    const Profile = schemaLoad("src/models/ClientProfile.js").default;
    const Session = loader({ mongoose, "@/models/DocumentUploadSession": undefined })("src/models/DocumentUploadSession.js").default;
    const Folder = schemaLoad("src/models/StorageFolder.js").default;
    const profile = new Profile({ userId: ids.client, companyId: ids.company, documents: { uploads: [{ label: "Legacy", url: "https://legacy.example.test/file.pdf" }] } });
    const upload = profile.documents.uploads[0]; assert.equal(upload.storageProvider, "gridfs"); assert.equal(upload.version, 1); assert.equal(upload.sizeBytes, null);
    const current = new Profile({ userId: ids.client, companyId: ids.company, documents: { uploads: [{ originalName: "new.pdf", storageProvider: "google-drive", driveFileId: "drive-fixture", driveFolderId: "folder-fixture", category: "Identity", sizeBytes: 12, companyId: ids.company, clientId: ids.client, uploadedBy: ids.client, approvalStatus: "reviewed", complianceRemarks: [{ text: "Preserve this invented note" }], version: 2 }] } });
    assert.equal(current.documents.uploads[0].approvalStatus, "reviewed"); assert.equal(current.documents.uploads[0].complianceRemarks[0].text, "Preserve this invented note");
    assert(Profile.schema.path("documents.history"));
    const input = { companyId: ids.company, userId: ids.client, profileId: ids.profile, uploadId: "00000000-0000-4000-8000-000000000001", storageId: ids.storage, name: "fixture.pdf", sizeBytes: 20, expectedSha256: "a".repeat(64), expiresAt: new Date(Date.now() + 60000) };
    await new Session(input).validate();
    for (const changes of [{ sizeBytes: 0 }, { sizeBytes: 20 * 1024 * 1024 + 1 }, { expectedSha256: "bad" }, { category: "../Other Company" }, { companyId: null }, { userId: null }, { status: "unknown" }]) await assert.rejects(new Session({ ...input, ...changes }).validate());
    assert.equal(Session.schema.path("sessionUrl").options.select, false); assert.equal(Session.schema.path("leaseToken").options.select, false);
    assert(Session.schema.indexes().some(([keys, options]) => keys.companyId === 1 && keys.userId === 1 && keys.uploadId === 1 && options.unique));
    assert(Session.schema.indexes().some(([keys, options]) => keys.purgeAt === 1 && options.expireAfterSeconds === 0));
    assert(!Session.schema.indexes().some(([keys, options]) => keys.expiresAt === 1 && options.expireAfterSeconds !== undefined), "Uncleaned sessions must survive expiry for reconciliation");
    assert(Folder.schema.indexes().some(([keys, options]) => keys.key === 1 && options.unique));
    assert(Folder.schema.indexes().some(([keys, options]) => keys.driveFolderId === 1 && options.unique));
  });
  const google = load("src/lib/storage/googleDriveStorage.js");
  const serviceFor = (fixture, options = {}) => google.createGoogleDriveStorage({ drive: fixture.drive, auth: fixture.auth, folderStore: fixture.folderStore, rootFolderId: "", accountKey: "invented-account", ...options });
  await check("Google OAuth uses configured refresh credentials and SDK refresh-on-failure", async () => {
    const fixture = driveFixture();
    const googleLoad = loader({ googleapis: { google: fixture.google }, "googleapis/build/src/apis/drive": { drive: fixture.google.drive, auth: fixture.google.auth } }, { GOOGLE_CLIENT_ID: "dummy-client", GOOGLE_CLIENT_SECRET: "dummy-secret", GOOGLE_REFRESH_TOKEN: "dummy-refresh" });
    const api = googleLoad("src/lib/storage/googleDriveStorage.js"); const service = api.createGoogleDriveStorage({ folderStore: fixture.folderStore, rootFolderId: "" });
    assert.equal((await service.testConnection()).connected, true); assert.deepEqual(fixture.calls.oauth[0], ["dummy-client", "dummy-secret"]); assert.equal(fixture.calls.auth.credentials.refresh_token, "dummy-refresh"); assert.equal(fixture.calls.auth.forceRefreshOnFailure, true);
    const unconfigured = load("src/lib/storage/googleDriveStorage.js"); assert.throws(() => unconfigured.getDriveStorage(), (error) => error.code === "STORAGE_NOT_CONFIGURED");
  });
  await check("quota monitoring reports capacity, availability and 80/90/95 percent thresholds", async () => {
    const fixture = driveFixture(), service = serviceFor(fixture);
    for (const [usage, expected] of [[799, []], [800, [80]], [899, [80]], [900, [80, 90]], [950, [80, 90, 95]], [1100, [80, 90, 95]]]) {
      fixture.controls.quota.usage = String(usage); const quota = await service.getStorageQuota(); assert.equal(quota.totalBytes, 1000); assert.equal(quota.availableBytes, Math.max(0, 1000 - usage)); assert.deepEqual(Array.from(quota.warnings), expected); assert.equal(quota.warningThreshold, expected.at(-1) || null);
    }
    fixture.controls.quota = { usage: "500" }; const unknown = await service.getStorageQuota(); assert.equal(unknown.totalBytes, null); assert.equal(unknown.availableBytes, null); assert.equal(unknown.utilizationPercent, null); assert.equal(unknown.warnings.length, 0);
  });
  await check("storage errors redact upstream tokens/session URLs and preserve actionable safe codes", async () => {
    const fixtures = [[401, "invalid_grant", "STORAGE_AUTH_REQUIRED", 503], [403, "storageQuotaExceeded", "STORAGE_QUOTA_EXCEEDED", 507], [429, "rateLimitExceeded", "STORAGE_RATE_LIMITED", 429], [404, "notFound", "STORAGE_NOT_FOUND", 404], [403, "forbidden", "STORAGE_PERMISSION_DENIED", 503], [503, "backendError", "STORAGE_UNAVAILABLE", 503]];
    for (const [status, reason, code, expectedStatus] of fixtures) {
      const unsafe = { message: "secret-token-private-upload-uri", config: { headers: { Authorization: "Bearer invented-secret" } }, response: { status, data: { error: { errors: [{ reason }] } } } };
      const safe = google.safeStorageError(unsafe); assert.equal(safe.code, code); assert.equal(safe.status, expectedStatus); assert.equal(safe.cause, undefined); assert(!JSON.stringify(safe).includes("secret")); assert(!safe.message.includes("private-upload"));
    }
  });
  await check("root setup and concurrent company/client/category folder requests are idempotent", async () => {
    const fixture = driveFixture(), first = serviceFor(fixture), second = serviceFor(fixture);
    const folders = await Promise.all([first.ensureClientFolder({ companyId: ids.company, clientId: ids.client, category: "Identity" }), second.ensureClientFolder({ companyId: ids.company, clientId: ids.client, category: "Identity" }), first.ensureClientFolder({ companyId: ids.company, clientId: ids.client, category: "Identity" })]);
    assert.equal(new Set(folders).size, 1); assert.equal(fixture.files.size, 4); assert.equal(fixture.folders.size, 4); assert([...fixture.folders.values()].every((entry) => entry.ready));
    assert.equal(await first.ensureRootFolder(), await second.ensureRootFolder());
    const category = fixture.files.get(folders[0]), client = fixture.files.get(category.parents[0]), company = fixture.files.get(client.parents[0]), root = fixture.files.get(company.parents[0]);
    assert.equal(category.name, "Identity"); assert.equal(client.name, ids.client); assert.equal(company.name, ids.company); assert.equal(root.name, "Cosmosis Documents");
    assert(fixture.calls.lists.every((call) => call.q.includes("appProperties")), "Root lookup must stay within application-owned folders");
  });
  await check("folder hierarchy separates clients/companies and rejects unapproved category paths", async () => {
    const fixture = driveFixture(), service = serviceFor(fixture);
    const [own, other, tenant] = await Promise.all([service.ensureClientFolder({ companyId: ids.company, clientId: ids.client, category: "Identity" }), service.ensureClientFolder({ companyId: ids.company, clientId: ids.otherClient, category: "Identity" }), service.ensureClientFolder({ companyId: ids.otherCompany, clientId: ids.client, category: "Identity" })]);
    assert.equal(new Set([own, other, tenant]).size, 3);
    for (const input of [{ companyId: "bad", clientId: ids.client }, { companyId: ids.company, clientId: "bad" }, { companyId: ids.company, clientId: ids.client, category: "../Other Documents" }]) await assert.rejects(service.ensureClientFolder(input), (error) => error.status === 400);
  });
  await check("configured root must be an accessible folder and existing app root is reused", async () => {
    const fixture = driveFixture(); fixture.files.set("configured-root", { id: "configured-root", name: "Existing Root", mimeType: "application/vnd.google-apps.folder" });
    assert.equal(await serviceFor(fixture, { rootFolderId: "configured-root" }).ensureRootFolder(), "configured-root"); assert.equal(fixture.calls.creates.length, 0);
    fixture.files.set("wrong-root", { id: "wrong-root", name: "not a folder", mimeType: "text/plain" }); await assert.rejects(serviceFor(fixture, { rootFolderId: "wrong-root" }).ensureRootFolder(), (error) => error.code === "STORAGE_ROOT_INVALID");
    fixture.files.set("adopted-root", { id: "adopted-root", name: "Cosmosis Documents", mimeType: "application/vnd.google-apps.folder", appProperties: { cosmosis: "documents-v1" } });
    assert.equal(await serviceFor(fixture).ensureRootFolder(), "adopted-root"); assert.equal(fixture.calls.creates.length, 0);
  });
  await check("PDF/image uploads preserve bytes and duplicate filenames receive distinct private IDs", async () => {
    const fixture = driveFixture(), service = serviceFor(fixture), pdf = Buffer.from("%PDF-1.7\nDummy"), image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const first = await service.uploadFile({ folderId: "fixture-folder", name: "same-name.pdf", mimeType: "application/pdf", bytes: pdf, appProperties: { companyId: ids.company } });
    const second = await service.uploadFile({ folderId: "fixture-folder", name: "same-name.pdf", mimeType: "application/pdf", bytes: pdf });
    const third = await service.uploadFile({ folderId: "fixture-folder", name: "image.png", mimeType: "image/png", bytes: image });
    assert.notEqual(first.id, second.id); assert.deepEqual(fixture.files.get(first.id).bytes, pdf); assert.deepEqual(fixture.files.get(third.id).bytes, image);
    assert(fixture.calls.creates.every((entry) => !entry.permissions && !entry.webViewLink));
    const stream = await service.getFileStream(first.id, { start: 1, end: 4 }); const chunks = []; for await (const chunk of stream) chunks.push(chunk); assert.deepEqual(Buffer.concat(chunks), pdf.subarray(1, 5));
    assert.equal(fixture.calls.gets.at(-1).transport.headers.Range, "bytes=1-4");
  });
  await check("Drive replacement preserves file identity and deletion is idempotent", async () => {
    const fixture = driveFixture(), service = serviceFor(fixture); const file = await service.uploadFile({ folderId: "fixture-folder", name: "old.txt", mimeType: "text/plain", bytes: Buffer.from("old") });
    const replaced = await service.replaceFile({ fileId: file.id, name: "new.txt", mimeType: "text/plain", bytes: Buffer.from("new dummy content") }); assert.equal(replaced.id, file.id); assert.equal(fixture.files.size, 1); assert.equal(fixture.files.get(file.id).bytes.toString(), "new dummy content");
    await service.deleteFile(file.id); await service.deleteFile(file.id); assert.equal(fixture.files.size, 0);
  });
  await check("resumable uploads keep tokens server-side and validate chunk boundaries/progress", async () => {
    const fixture = driveFixture(), service = serviceFor(fixture), total = 256 * 1024 + 7;
    const started = await service.startResumableUpload({ fileId: "chunk-file", folderId: "fixture-folder", name: "large.txt", mimeType: "text/plain", sizeBytes: total });
    assert.equal(started.fileId, "chunk-file"); assert.equal(fixture.calls.requests[0].headers["X-Upload-Content-Length"], String(total));
    const part = await service.uploadChunk({ sessionUrl: started.sessionUrl, bytes: Buffer.alloc(256 * 1024, 65), start: 0, total }); assert.equal(part.nextOffset, 256 * 1024); assert.equal(part.complete, false);
    assert.equal((await service.getUploadStatus({ sessionUrl: started.sessionUrl, total })).receivedBytes, 256 * 1024);
    const complete = await service.uploadChunk({ sessionUrl: started.sessionUrl, bytes: Buffer.alloc(7, 66), start: 256 * 1024, total }); assert.equal(complete.complete, true); assert.equal(fixture.files.get("chunk-file").bytes.length, total);
    await assert.rejects(service.uploadChunk({ sessionUrl: started.sessionUrl, bytes: Buffer.alloc(10), start: 0, total }), (error) => error.status === 400);
    await assert.rejects(service.getUploadStatus({ sessionUrl: "https://attacker.example/upload?upload_id=x", total }), (error) => error.status === 400);
    fixture.controls.status = { status: 308, headers: { range: "bytes=0-999999999" } }; await assert.rejects(service.getUploadStatus({ sessionUrl: started.sessionUrl, total }), (error) => error.code === "STORAGE_UPLOAD_FAILED");
  });
  await check("expired Drive resumable sessions return a safe restart response", async () => {
    const fixture = driveFixture(), service = serviceFor(fixture);
    await assert.rejects(service.getUploadStatus({ sessionUrl: "https://www.googleapis.com/upload/drive/v3/files?upload_id=expired-fixture", total: 10 }), (error) => error.code === "UPLOAD_SESSION_EXPIRED" && error.status === 410);
  });
  await check("provider adapters preserve GridFS reads and normalize private Drive metadata", async () => {
    const providers = load("src/lib/storage/documentProvider.js"); const fixture = driveFixture(), service = serviceFor(fixture), bytes = Buffer.from("dummy legacy bytes");
    const legacy = { storageId: new mongoose.Types.ObjectId(ids.storage) }; state.files.push({ _id: legacy.storageId, filename: "legacy.txt", length: bytes.length, bytes, metadata: { companyId: ids.company, userId: ids.client, profileId: ids.profile, mimeType: "text/plain" } });
    const adapter = providers.getDocumentProvider(legacy, { bucket: new FakeBucket() }); assert.equal(adapter.name, "gridfs"); assert.equal((await adapter.getMetadata()).sizeBytes, bytes.length);
    const chunks = []; for await (const chunk of adapter.openReadStream({ start: 2, end: 5 })) chunks.push(chunk); assert.equal(Buffer.concat(chunks).toString(), bytes.subarray(2, 6).toString());
    const file = await service.uploadFile({ folderId: "fixture-folder", name: "private.txt", mimeType: "text/plain", bytes, appProperties: { companyId: ids.company, clientId: ids.client, profileId: ids.profile, storageId: ids.storage } });
    const driveAdapter = providers.getDocumentProvider({ storageProvider: "google-drive", driveFileId: file.id }, { driveStorage: service }); const metadata = await driveAdapter.getMetadata(); assert.equal(metadata.clientId, ids.client); assert.equal(metadata.companyId, ids.company); assert.equal(metadata.storageId, ids.storage); assert.equal(metadata.sizeBytes, bytes.length);
    assert.throws(() => providers.getDocumentProvider({ storageProvider: "unknown" }), (error) => error.code === "STORAGE_PROVIDER_UNSUPPORTED");
  });
  const uploadHarness = () => {
    const fixture = driveFixture(), service = serviceFor(fixture);
    const uploadLoad = loader({ "@/lib/storage/googleDriveStorage": { ...google, getDriveStorage: () => service } });
    return { fixture, service, uploadLoad, api: uploadLoad("src/lib/documentUploads.js") };
  };
  const uploadUuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
  const uploadInput = (bytes, changes = {}) => ({ name: "fictional.txt", sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), uploadId: uploadUuid(1), category: "Identity", ...changes });
  await check("upload body/range validation enforces serverless request and total-file limits", async () => {
    const { api } = uploadHarness();
    assert.equal((await api.readUploadBody(request("/api/upload", { method: "PUT", body: "dummy" }), 5)).toString(), "dummy");
    await assert.rejects(api.readUploadBody(request("/api/upload", { method: "PUT", body: "toolarge" }), 3), (error) => error.status === 413);
    await assert.rejects(api.readUploadBody(request("/api/upload", { method: "PUT", headers: { "Content-Length": "999999" }, body: "x" }), 3), (error) => error.status === 413);
    assert.deepEqual(JSON.parse(JSON.stringify(api.parseUploadRange("bytes 0-2/3", 3))), { start: 0, total: 3 });
    for (const [range, length] of [["bytes 1-2/3", 3], ["bytes 0-2/4", 3], ["bytes 0-3145728/4000000", 3145729], ["bytes 0-2/20971521", 3], ["bytes -1-2/3", 4]]) assert.throws(() => api.parseUploadRange(range, length));
  });
  await check("upload initialization rejects invalid role, owner, type, size, category and hash before storage", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy content"), input = uploadInput(bytes);
    for (const identity of [actor("rm"), actor("supervisor"), actor("superadmin"), actor("client", { id: "bad" }), actor("client", { companyId: ids.otherCompany })]) await assert.rejects(api.initializeDocumentUpload(identity, input), (error) => [403, 404].includes(error.status));
    for (const changes of [{ sizeBytes: 0 }, { sizeBytes: 20 * 1024 * 1024 + 1 }, { name: "active.svg" }, { sha256: "wrong" }, { category: "../Other Tenant" }, { uploadId: "invalid" }, { replaceStorageId: "bad" }]) await assert.rejects(api.initializeDocumentUpload(actor(), { ...input, ...changes }));
    assert.equal(fixture.calls.requests.length, 0); assert.equal(state.metadataWrites, 0); assert.equal(state.sessions.length, 0);
  });
  await check("small uploads store Drive metadata atomically and retries do not create duplicate files", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy stored content"), input = uploadInput(bytes);
    const first = await api.uploadSmallDocument(actor(), { bytes, name: input.name, uploadId: input.uploadId, category: input.category });
    assert.equal(first.complete, true); assert.equal(first.documentCount, 1); assert.equal(state.metadataWrites, 1); assert.equal(state.uploads.length, 0);
    const saved = state.profiles[0].documents.uploads[0]; assert.equal(saved.storageProvider, "google-drive"); assert.equal(saved.sha256, input.sha256); assert.equal(saved.version, 1); assert.equal(saved.category, "Identity"); assert.equal(String(saved.companyId), ids.company); assert.equal(String(saved.clientId), ids.client); assert.equal(saved.sizeBytes, bytes.length);
    assert(first.document.url.startsWith("/api/client-documents/file/"));
    const again = await api.initializeDocumentUpload(actor(), input); assert.equal(again.complete, true); assert.equal(state.metadataWrites, 1); assert.equal(fixture.files.size, 5);
    assert(!JSON.stringify(first).includes("upload_id=")); assert(!JSON.stringify(first).includes("sessionUrl")); assert(!JSON.stringify(first).includes("dummy-refresh"));
    await assert.rejects(api.cancelDocumentUpload(actor(), state.sessions[0]._id), (error) => error.code === "UPLOAD_ALREADY_SAVED");
  });
  await check("large files resume across bounded chunks and duplicate chunks do not append twice", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.alloc(3 * 1024 * 1024 + 17, 65), input = uploadInput(bytes);
    const start = await api.initializeDocumentUpload(actor(), input); assert.equal(start.complete, false); assert.equal(start.nextOffset, 0); assert.equal(start.chunkSize, 3 * 1024 * 1024); assert.equal(Object.keys(start).length, 4);
    const first = await api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes: bytes.subarray(0, start.chunkSize), start: 0, total: bytes.length }); assert.equal(first.nextOffset, start.chunkSize);
    const retry = await api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes: bytes.subarray(0, start.chunkSize), start: 0, total: bytes.length }); assert.equal(retry.nextOffset, start.chunkSize);
    const done = await api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes: bytes.subarray(start.chunkSize), start: start.chunkSize, total: bytes.length }); assert.equal(done.complete, true); assert.equal(done.document.sizeBytes, bytes.length); assert.equal(state.metadataWrites, 1);
    const saved = state.profiles[0].documents.uploads[0]; assert.deepEqual(fixture.files.get(saved.driveFileId).bytes, bytes);
    assert.equal((await api.getDocumentUploadStatus(actor(), start.uploadSessionId)).complete, true);
  });
  await check("upload sessions cannot be resumed or cancelled by another client or tenant", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy content"), start = await api.initializeDocumentUpload(actor(), uploadInput(bytes));
    const before = fixture.calls.requests.length;
    for (const identity of [actor("client", { id: ids.otherClient }), actor("client", { companyId: ids.otherCompany }), actor("rm")]) {
      await assert.rejects(api.getDocumentUploadStatus(identity, start.uploadSessionId), (error) => [403, 404].includes(error.status));
      await assert.rejects(api.cancelDocumentUpload(identity, start.uploadSessionId), (error) => [403, 404].includes(error.status));
      await assert.rejects(api.receiveDocumentChunk(identity, start.uploadSessionId, { bytes, start: 0, total: bytes.length }), (error) => [403, 404].includes(error.status));
    }
    assert.equal(fixture.calls.requests.length, before); assert.equal(state.metadataWrites, 0);
  });
  await check("session UUID conflicts, live leases and changed offsets prevent conflicting writes", async () => {
    const { api } = uploadHarness(), bytes = Buffer.alloc(256 * 1024 + 1, 65), input = uploadInput(bytes), start = await api.initializeDocumentUpload(actor(), input);
    await assert.rejects(api.initializeDocumentUpload(actor(), { ...input, sha256: "b".repeat(64) }), (error) => error.code === "UPLOAD_CONFLICT");
    state.sessions[0].leaseUntil = new Date(Date.now() + 60000); state.sessions[0].leaseToken = "another-operation";
    await assert.rejects(api.getDocumentUploadStatus(actor(), start.uploadSessionId), (error) => error.code === "UPLOAD_BUSY");
    state.sessions[0].leaseUntil = new Date(0); delete state.sessions[0].leaseToken;
    await assert.rejects(api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes: bytes.subarray(256 * 1024), start: 256 * 1024, total: bytes.length }), (error) => error.code === "UPLOAD_OFFSET" && error.details.nextOffset === 0);
    assert.equal(state.metadataWrites, 0);
  });
  await check("full-file SHA and magic verification reject spoofed content and remove uploaded bytes", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy content"), start = await api.initializeDocumentUpload(actor(), uploadInput(bytes, { sha256: "a".repeat(64) }));
    await assert.rejects(api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes, start: 0, total: bytes.length }), (error) => error.code === "UPLOAD_CONTENT_INVALID");
    assert.equal(state.metadataWrites, 0); assert.equal(state.sessions[0].status, "failed"); assert.equal(fixture.files.size, 4); assert(fixture.calls.deletes.includes(state.sessions[0].driveFileId));
    await assert.rejects(api.uploadSmallDocument(actor(), { bytes: Buffer.from("not a PDF"), name: "fake.pdf", uploadId: uploadUuid(2) }));
  });
  await check("database failures clean unattached Drive uploads and preserve committed files after lost acknowledgement", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy content"); state.databaseFailure = true;
    await assert.rejects(api.uploadSmallDocument(actor(), { bytes, name: "dummy.txt", uploadId: uploadUuid(1) }), (error) => error.code === "UPLOAD_SAVE_FAILED");
    assert.equal(state.profiles[0].documents.uploads.length, 0); assert.equal(fixture.files.size, 4); assert.equal(state.sessions[0].status, "failed");
    state.databaseFailure = false; state.acknowledgementFailure = true;
    const recovered = await api.uploadSmallDocument(actor(), { bytes, name: "dummy.txt", uploadId: uploadUuid(2) }); assert.equal(recovered.complete, true); assert.equal(state.profiles[0].documents.uploads.length, 1); assert.equal(fixture.files.size, 5);
  });
  await check("expired/cancelled uploads are cleaned while paused clients retain cancellation access", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy content"), start = await api.initializeDocumentUpload(actor(), uploadInput(bytes));
    state.sessions[0].expiresAt = new Date(0); await assert.rejects(api.getDocumentUploadStatus(actor(), start.uploadSessionId), (error) => error.code === "UPLOAD_SESSION_EXPIRED"); assert.equal(state.sessions[0].status, "cancelled"); assert.equal(fixture.calls.deletes.length, 1);
    const other = await api.initializeDocumentUpload(actor(), uploadInput(bytes, { uploadId: uploadUuid(2) })); state.profiles[0].status = "on_hold";
    await assert.rejects(api.getDocumentUploadStatus(actor(), other.uploadSessionId), (error) => error.code === "ONBOARDING_PAUSED");
    assert.equal((await api.cancelDocumentUpload(actor(), other.uploadSessionId)).cancelled, true); assert.equal(state.sessions[1].status, "cancelled");
  });
  await check("replacement saves a new version and preserves prior metadata and compliance notes in history", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.from("Dummy new version");
    const previous = { storageId: new mongoose.Types.ObjectId(ids.storage), url: `/api/client-documents/file/${ids.storage}`, originalName: "old.txt", label: "Old uploaded file", sha256: "0".repeat(64), storageProvider: "gridfs", sizeBytes: 3, mimeType: "text/plain", approvalStatus: "reviewed", complianceRemarks: { text: "Keep this invented note" } }; state.profiles[0].documents.uploads.push(previous);
    const done = await api.uploadSmallDocument(actor(), { bytes, name: "new.txt", uploadId: uploadUuid(1), replaceStorageId: ids.storage }); assert.equal(done.complete, true); assert.equal(done.documentCount, 1);
    assert.equal(state.profiles[0].documents.uploads[0].version, 2); assert.equal(state.profiles[0].documents.history.length, 1); assert.equal(state.profiles[0].documents.history[0].approvalStatus, "reviewed"); assert.equal(state.profiles[0].documents.history[0].complianceRemarks.text, "Keep this invented note"); assert.equal(fixture.calls.deletes.length, 0, "Existing legacy documents must not be deleted");
  });
  await check("remote metadata tampering cannot persist a document with another owner or folder", async () => {
    for (const mutate of [(meta) => { meta.appProperties.companyId = ids.otherCompany; }, (meta) => { meta.appProperties.clientId = ids.otherClient; }, (meta) => { meta.appProperties.profileId = ids.otherProfile; }, (meta) => { meta.appProperties.uploadId = uploadUuid(9); }, (meta) => { meta.appProperties.storageId = ids.storage; }, (meta) => { meta.appProperties.category = "Other Documents"; }, (meta) => { meta.parents = ["wrong-folder"]; }, (meta) => { meta.mimeType = "application/pdf"; }]) {
      reset(); const { api, service, fixture } = uploadHarness(), bytes = Buffer.from("Dummy metadata binding"), original = service.getFileMetadata;
      service.getFileMetadata = async (...args) => { const result = await original(...args); mutate(result); return result; };
      await assert.rejects(api.uploadSmallDocument(actor(), { bytes, name: "dummy.txt", uploadId: uploadUuid(1), category: "Identity" }), (error) => error.status === 400);
      assert.equal(state.profiles[0].documents.uploads.length, 0); assert.equal(fixture.files.size, 4);
    }
  });
  await check("failed remote cleanup retains a durable non-TTL reconciliation record", async () => {
    const { api, service, fixture } = uploadHarness(), bytes = Buffer.from("Dummy hash mismatch"), start = await api.initializeDocumentUpload(actor(), uploadInput(bytes, { sha256: "a".repeat(64) }));
    service.deleteFile = async () => { throw new google.StorageError("STORAGE_UNAVAILABLE", "Invented unavailable storage", 503, true); };
    await assert.rejects(api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes, start: 0, total: bytes.length }), (error) => error.status === 400);
    assert.equal(state.sessions[0].status, "cleanup_pending"); assert.equal(state.sessions[0].purgeAt, undefined); assert.equal(state.profiles[0].documents.uploads.length, 0); assert.equal(fixture.files.size, 5);
  });
  await check("a small multipart retry resumes from authoritative remote bytes", async () => {
    const { api, fixture } = uploadHarness(), bytes = Buffer.alloc(256 * 1024 + 9, 65), input = uploadInput(bytes), start = await api.initializeDocumentUpload(actor(), input);
    await api.receiveDocumentChunk(actor(), start.uploadSessionId, { bytes: bytes.subarray(0, 256 * 1024), start: 0, total: bytes.length });
    const done = await api.uploadSmallDocument(actor(), { bytes, name: input.name, uploadId: input.uploadId, category: input.category }); assert.equal(done.complete, true); assert.equal(state.profiles[0].documents.uploads.length, 1);
    assert.deepEqual(fixture.files.get(state.profiles[0].documents.uploads[0].driveFileId).bytes, bytes);
  });
  await check("protected Drive viewing/downloading validates owner bindings and never exposes capabilities", async () => {
    const { api, uploadLoad, fixture } = uploadHarness(), bytes = Buffer.from("Dummy protected download"), done = await api.uploadSmallDocument(actor(), { bytes, name: "dummy.txt", uploadId: uploadUuid(1) });
    const fileApi = uploadLoad("src/app/api/client-documents/file/[id]/route.js"), id = String(state.profiles[0].documents.uploads[0].storageId), context = { params: { id } };
    const response = await fileApi.GET(request(done.document.url), context); assert.equal(response.status, 200); assert.equal(await response.text(), bytes.toString()); assert.equal(response.headers.get("cache-control"), "private, no-store");
    const download = await fileApi.GET(request(`${done.document.url}?download=1`), context); assert(download.headers.get("content-disposition").startsWith("attachment;")); assert.equal(await download.text(), bytes.toString());
    const file = fixture.files.get(state.profiles[0].documents.uploads[0].driveFileId); file.appProperties.companyId = ids.otherCompany;
    assert.equal((await fileApi.GET(request(done.document.url), context)).status, 404);
  });
  await check("HTTP upload routes preserve multipart compatibility and protect JSON/chunk sessions", async () => {
    const { uploadLoad } = uploadHarness(), api = uploadLoad("src/app/api/client-documents/upload/route.js"), chunks = uploadLoad("src/app/api/client-documents/upload/[id]/route.js"), bytes = Buffer.from("Dummy route content");
    session = null; assert.equal((await api.POST(request("/api/client-documents/upload", { method: "POST" }))).status, 401); session = actor("rm"); assert.equal((await api.POST(request("/api/client-documents/upload", { method: "POST" }))).status, 403);
    session = actor(); const form = new FormData(); form.append("file", new File([bytes], "dummy.txt", { type: "text/plain" })); form.append("uploadId", uploadUuid(1));
    const multipart = await readJson(await api.POST(request("/api/client-documents/upload", { method: "POST", body: form }))); assert.equal(multipart.status, 201); assert.equal(multipart.body.complete, true);
    const initialized = await readJson(await api.POST(request("/api/client-documents/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(uploadInput(bytes, { uploadId: uploadUuid(2) })) }))); assert.equal(initialized.status, 200); assert.equal(initialized.body.complete, false);
    const context = { params: { id: initialized.body.uploadSessionId } }; const chunk = await readJson(await chunks.PUT(request("/api/client-documents/upload/session", { method: "PUT", headers: { "Content-Range": `bytes 0-${bytes.length - 1}/${bytes.length}` }, body: bytes }), context)); assert.equal(chunk.status, 201); assert.equal(chunk.body.complete, true);
    session = actor("client", { id: ids.otherClient }); assert.equal((await chunks.GET(request(), context)).status, 404);
    assert(!JSON.stringify(initialized.body).includes("sessionUrl")); assert(!JSON.stringify(initialized.body).includes("upload_id="));
  });
  await check("delete requires an own ongoing Drive document and retains legacy files", async () => {
    const { api, uploadLoad, fixture } = uploadHarness(), bytes = Buffer.from("Dummy deletable content"), done = await api.uploadSmallDocument(actor(), { bytes, name: "dummy.txt", uploadId: uploadUuid(1) });
    const fileApi = uploadLoad("src/app/api/client-documents/file/[id]/route.js"), id = String(state.profiles[0].documents.uploads[0].storageId), context = { params: { id } };
    session = actor("rm"); assert.equal((await fileApi.DELETE(request(), context)).status, 403); session = actor("client", { id: ids.otherClient }); assert.equal((await fileApi.DELETE(request(), context)).status, 404); session = actor();
    state.profiles[0].status = "on_hold"; assert.equal((await fileApi.DELETE(request(), context)).status, 409); state.profiles[0].status = "ongoing";
    const result = await readJson(await fileApi.DELETE(request(), context)); assert.equal(result.status, 200); assert.equal(result.body.cleanupPending, false); assert.equal(state.profiles[0].documents.uploads.length, 0); assert.equal(state.profiles[0].documents.history.length, 1); assert.equal(state.cleanups[0].status, "completed"); assert.equal(fixture.files.size, 4); assert.equal((await fileApi.GET(request(done.document.url), context)).status, 404);
    seedFile(); assert.equal((await fileApi.DELETE(request(), { params: { id: ids.storage } })).status, 409); assert.equal(state.files.length, 1);
  });
  await check("delete preserves a durable cleanup task when remote removal fails", async () => {
    const { api, uploadLoad, service } = uploadHarness(), bytes = Buffer.from("Dummy pending deletion"); await api.uploadSmallDocument(actor(), { bytes, name: "dummy.txt", uploadId: uploadUuid(1) });
    const fileApi = uploadLoad("src/app/api/client-documents/file/[id]/route.js"), id = String(state.profiles[0].documents.uploads[0].storageId);
    service.deleteFile = async () => { throw new google.StorageError("STORAGE_UNAVAILABLE", "Invented outage", 503, true); };
    const result = await readJson(await fileApi.DELETE(request(), { params: { id } })); assert.equal(result.status, 200); assert.equal(result.body.cleanupPending, true); assert.equal(state.profiles[0].documents.uploads.length, 0); assert.equal(state.cleanups[0].status, "pending"); assert.equal(state.cleanups[0].purgeAt, undefined);
  });
  await check("storage monitoring is restricted to current active superadmins and redacts upstream failures", async () => {
    const { uploadLoad, fixture } = uploadHarness(), api = uploadLoad("src/app/api/storage/status/route.js"); session = null; assert.equal((await api.GET(request())).status, 401);
    for (const identity of [actor(), actor("rm"), actor("supervisor")]) { session = identity; assert.equal((await api.GET(request())).status, 403); }
    state.users.push({ _id: oid(99), role: "superadmin", isActive: true }); session = actor("superadmin", { id: oid(99) });
    const response = await readJson(await api.GET(request())); assert.equal(response.status, 200); assert.equal(response.body.connected, true); assert.deepEqual(response.body.thresholds, [80, 90, 95]); assert.equal(response.headers.get("cache-control"), "private, no-store");
    fixture.controls.fail = { message: "unsafe dummy credential", response: { status: 401, data: { error: "invalid_grant" } } };
    const failure = await readJson(await api.GET(request())); assert.equal(failure.status, 503); assert.equal(failure.body.connectionStatus, "reconnection_required"); assert(!JSON.stringify(failure.body).includes("unsafe"));
    state.users.at(-1).isActive = false; assert.equal((await api.GET(request())).status, 403);
  });
  console.log(`Document storage checks passed: ${checks} offline cases.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
