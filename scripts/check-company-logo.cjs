// Company logo handlers and storage regressions: invented in-memory files only.
// No database, Google API, credentials, or application data are accessed.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const { deflateSync } = require("node:zlib");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");

const oid = (n) => n.toString(16).padStart(24, "0");
const ids = { company: oid(1), other: oid(2), connection: oid(3), otherConnection: oid(4), oldConnection: oid(5),
  admin: oid(10), officer: oid(11), manager: oid(12), client: oid(13), inactive: oid(14), missing: oid(15) };
const digest = (bytes, algorithm = "sha256") => createHash(algorithm).update(bytes).digest("hex");
function copy(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(copy);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]));
  return value;
}
function at(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function matches(row, filter = {}) {
  if (!row) return false;
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((part) => matches(row, part));
    if (key === "$and") return expected.every((part) => matches(row, part));
    const actual = at(row, key);
    if (expected && typeof expected === "object" && !Array.isArray(expected) && !(expected instanceof Date)) {
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
      if ("$ne" in expected) return String(actual) !== String(expected.$ne);
      if ("$eq" in expected) return String(actual) === String(expected.$eq);
      if ("$in" in expected) return expected.$in.some((value) => String(value) === String(actual));
    }
    if (expected === null) return actual == null;
    return String(actual) === String(expected);
  });
}
function apply(row, update) {
  const set = update.$set || Object.fromEntries(Object.entries(update).filter(([key]) => !key.startsWith("$")));
  for (const [key, value] of Object.entries(set)) {
    const parts = key.split("."); let target = row;
    for (const part of parts.slice(0, -1)) target = target[part] ||= {};
    target[parts.at(-1)] = copy(value);
  }
  for (const key of Object.keys(update.$unset || {})) {
    const parts = key.split("."); const target = parts.slice(0, -1).reduce((value, part) => value?.[part], row);
    if (target) delete target[parts.at(-1)];
  }
}
function query(getter) {
  const result = { select() { return result; }, sort() { return result; }, lean: async () => copy(await getter()),
    then(resolve, reject) { return result.lean().then(resolve, reject); } };
  return result;
}
class StorageError extends Error {
  constructor(code, message, status = 503, retryable = false) { super(message); Object.assign(this, { name: "StorageError", code, status, retryable }); }
}
function png(color = [25, 120, 180, 255]) {
  function crc(bytes) {
    let value = 0xffffffff;
    for (const byte of bytes) {
      value ^= byte;
      for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    return (value ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const bytes = Buffer.from(type), size = Buffer.alloc(4), checksum = Buffer.alloc(4);
    size.writeUInt32BE(data.length); checksum.writeUInt32BE(crc(Buffer.concat([bytes, data])));
    return Buffer.concat([size, bytes, data, checksum]);
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(1, 0); header.writeUInt32BE(1, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, ...color]))), chunk("IEND", Buffer.alloc(0))]);
}
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDBooor6k+RP//Z", "base64");
const WEBP = Buffer.from("UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoBAAEAAUAmJaACdLoB+AADsAD+7nZ//nEsdTu6D//ow/jSPGkfDmAA", "base64");
function fixture() {
  const state = {
    companies: [
      { _id: ids.company, name: "Invented Alpha", tenantKey: "invented-alpha", documentStorage: { storageConnectionId: ids.connection, rootFolderId: "invented-company-root", connectionStatus: "connected" } },
      { _id: ids.other, name: "Invented Beta", tenantKey: "invented-beta", documentStorage: { storageConnectionId: ids.otherConnection, rootFolderId: "invented-other-root", connectionStatus: "connected" } },
    ],
    users: [
      { _id: ids.admin, role: "superadmin", isActive: true },
      { _id: ids.officer, role: "supervisor", companyId: ids.company, isActive: true, documentCompanyIds: [ids.other] },
      { _id: ids.manager, role: "rm", companyId: ids.company, isActive: true },
      { _id: ids.client, role: "client", companyId: ids.company, isActive: true },
      { _id: ids.inactive, role: "supervisor", companyId: ids.company, isActive: false },
    ],
    files: new Map(), pins: [], uploads: [], deletes: [], reads: [], logs: [], updates: [], generated: 0,
  };
  const company = () => state.companies.find((row) => row._id === ids.company);
  const actors = {
    admin: { id: ids.admin, role: "superadmin" }, officer: { id: ids.officer, role: "supervisor", companyId: ids.other },
    manager: { id: ids.manager, role: "rm", companyId: ids.other }, client: { id: ids.client, role: "client", companyId: ids.other },
    inactive: { id: ids.inactive, role: "supervisor", companyId: ids.company },
    forged: { id: ids.manager, role: "superadmin", companyId: ids.company },
    deleted: { id: ids.missing, role: "supervisor", companyId: ids.company },
  };
  const model = (source) => ({
    init: async () => {},
    findById: (id) => query(() => state[source].find((row) => String(row._id) === String(id)) || null),
    findOne: (filter) => query(() => state[source].find((row) => matches(row, filter)) || null),
    find: (filter) => query(() => state[source].filter((row) => matches(row, filter))),
    exists: async (filter) => { const row = state[source].find((row) => matches(row, filter)); return row ? { _id: row._id } : null; },
    updateOne: async (filter, update) => {
      if (state.failCommit && source === "companies") throw new Error("Invented sensitive database failure");
      if (state.beforeCommit && source === "companies") await state.beforeCommit(filter, update);
      state.updates.push(copy({ source, filter, update }));
      const row = state[source].find((row) => matches(row, filter)); if (row) apply(row, update);
      return { matchedCount: row ? 1 : 0, modifiedCount: row ? 1 : 0 };
    },
    findOneAndUpdate: (filter, update) => query(async () => {
      if (state.failCommit && source === "companies") throw new Error("Invented sensitive database failure");
      if (state.beforeCommit && source === "companies") await state.beforeCommit(filter, update);
      state.updates.push(copy({ source, filter, update }));
      const row = state[source].find((row) => matches(row, filter)); if (row) apply(row, update);
      if (state.loseCommitAck && source === "companies") { state.loseCommitAck = false; throw new Error("Invented lost database acknowledgement"); }
      return row || null;
    }),
    findByIdAndUpdate: (id, update) => query(() => {
      const row = state[source].find((row) => String(row._id) === String(id)); if (row) apply(row, update); return row || null;
    }),
    create: async (input) => { const row = { _id: oid(100 + state[source].length), ...copy(input) }; state[source].push(row); return copy(row); },
  });
  const metadata = (fileId) => {
    const row = state.files.get(fileId);
    if (!row) throw new StorageError("STORAGE_NOT_FOUND", "Logo file not found.", 404);
    return copy(row.metadata);
  };
  const getStorage = async (pin) => {
    state.pins.push(copy(pin));
    const target = state.companies.find((row) => row._id === String(pin.companyId));
    if (!target || !target.documentStorage?.storageConnectionId) throw new StorageError("STORAGE_NOT_CONFIGURED", "Connect Google Drive before uploading a logo.", 503);
    if (state.storageFailure) throw new StorageError("STORAGE_DISCONNECTED", "Reconnect company Google Drive.", 503);
    const connection = String(pin.storageConnectionId || target.documentStorage.storageConnectionId);
    if (![String(target.documentStorage.storageConnectionId), ...(target._id === ids.company ? [ids.connection, ids.oldConnection] : [ids.otherConnection])].includes(connection)) throw new StorageError("STORAGE_REFERENCE_UNBOUND", "Storage binding unavailable.", 503);
    return {
      companyId: pin.companyId, storageConnectionId: connection, rootFolderId: target.documentStorage.rootFolderId,
      ensureCompanyFolder: async ({ companyId, companyName }) => {
        assert.equal(String(companyId), String(target._id)); assert.equal(companyName, target.name);
        return target._id === ids.company ? "invented-company-folder" : "invented-other-folder";
      },
      generateFileId: async () => `invented-logo-${++state.generated}`,
      ensureRootFolder: async () => target.documentStorage.rootFolderId,
      getFileMetadata: async (fileId) => metadata(fileId),
      uploadFile: async (input) => {
        state.uploads.push(copy({ ...input, storageConnectionId: connection }));
        if (state.beforeUpload) await state.beforeUpload(input);
        if (state.failUpload) throw new StorageError("STORAGE_UNAVAILABLE", "Logo upload failed.", 503, true);
        const fileId = input.fileId || `invented-logo-${++state.generated}`;
        const bytes = Buffer.from(input.bytes);
        state.files.set(fileId, { bytes, metadata: { id: fileId, name: input.name, mimeType: input.mimeType,
          size: String(bytes.length), parents: [input.folderId], appProperties: copy(input.appProperties),
          sha256Checksum: digest(bytes), md5Checksum: digest(bytes, "md5") }, connection });
        if (state.afterUpload) await state.afterUpload(input, fileId);
        return metadata(fileId);
      },
      getFileStream: async (fileId) => {
        state.reads.push({ fileId, connection });
        if (state.beforeStream) await state.beforeStream(fileId);
        const row = state.files.get(fileId); if (!row) throw new StorageError("STORAGE_NOT_FOUND", "Logo file not found.", 404);
        return Readable.from([state.corruptMedia ? Buffer.alloc(row.bytes.length) : row.bytes]);
      },
      deleteFile: async (fileId) => {
        state.deletes.push({ fileId, connection });
        if (state.failDelete) throw new StorageError("STORAGE_UNAVAILABLE", "Temporary cleanup failure.", 503, true);
        state.files.delete(fileId); return { deleted: true };
      },
    };
  };
  const disabledNetwork = () => { throw new Error("Network disabled in company logo checks"); };
  const drive = { getDriveStorage: getStorage, StorageError,
    safeStorageError: (error) => error instanceof StorageError ? error : new StorageError("STORAGE_UNAVAILABLE", "Storage unavailable.", 503, true),
    createGoogleDriveStorage: disabledNetwork,
  };
  const emptyModel = { init: async () => {}, find: () => query(() => []), findOne: () => query(() => null), create: async () => {}, updateOne: async () => ({ matchedCount: 0 }) };
  const overrides = {
    "@/lib/mongodb": { connectToDatabase: async () => {} },
    "@/lib/auth": { verifyToken: (request) => actors[request.headers.get("x-actor")] || null },
    "@/models/Company": { __esModule: true, default: model("companies") },
    "@/models/User": { __esModule: true, default: model("users") },
    "@/models/Log": { __esModule: true, default: model("logs") },
    "@/models/StorageConnection": { __esModule: true, default: emptyModel },
    "@/models/StorageFolder": { __esModule: true, default: emptyModel },
    "@/models/StorageCleanup": { __esModule: true, default: emptyModel },
    "@/models/ClientProfile": { __esModule: true, default: emptyModel },
    "@/models/StorageReplica": { __esModule: true, default: emptyModel },
    "@/lib/storage/googleDriveStorage": drive, "./googleDriveStorage": drive,
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) } },
    googleapis: { google: disabledNetwork },
    "googleapis/build/src/apis/drive": { drive: disabledNetwork, auth: { OAuth2: disabledNetwork } },
  };
  const load = createServerModuleLoader({ overrides });
  return { state, company, load, getStorage, route: load("src/app/api/companies/[id]/logo/route.js"),
    serialize: load("src/lib/storage/companyStorage.js").serializeCompany };
}
function adapterFixture() {
  const records = new Map(), files = new Map([["invented-root", { id: "invented-root", name: "Invented documents", mimeType: "application/vnd.google-apps.folder" }]]);
  const state = { records, files, generated: 0, creates: 0, updates: 0 };
  const folderStore = { init: async () => {}, findOne: ({ key }) => query(() => records.get(key) || null),
    findOneAndUpdate: ({ key }, update) => query(() => { if (!records.has(key)) records.set(key, copy(update.$setOnInsert)); return records.get(key); }),
    updateOne: async (filter, update) => { const row = [...records.values()].find((value) => matches(value, filter)); if (row) apply(row, update); return { matchedCount: row ? 1 : 0 }; },
  };
  const disabledNetwork = () => { throw new Error("Network disabled in company folder checks"); };
  const load = createServerModuleLoader({ overrides: {
    "@/lib/mongodb": { connectToDatabase: async () => {} }, "@/models/StorageFolder": { __esModule: true, default: folderStore },
    "./storageConnections": { CompanyStorageError: class extends Error {}, resolveDriveConnectionCredentials: disabledNetwork, recordDriveConnectionFailure: async () => {} },
    "googleapis/build/src/apis/drive": { drive: disabledNetwork, auth: { OAuth2: disabledNetwork } },
  } });
  const { createGoogleDriveStorage } = load("src/lib/storage/googleDriveStorage.js");
  const drive = { files: {
    generateIds: async () => ({ data: { ids: [`invented-folder-${++state.generated}`] } }),
    get: async ({ fileId }) => { if (!files.has(fileId)) { const error = new Error("Invented missing file"); error.status = 404; throw error; } return { data: copy(files.get(fileId)) }; },
    create: async ({ requestBody }) => {
      state.creates++;
      if (files.has(requestBody.id)) { const error = new Error("Invented duplicate ID"); error.status = 409; throw error; }
      files.set(requestBody.id, copy(requestBody)); return { data: copy(requestBody) };
    },
    update: async ({ fileId, requestBody }) => { state.updates++; Object.assign(files.get(fileId), copy(requestBody)); return { data: copy(files.get(fileId)) }; },
  } };
  const options = { companyId: ids.company, storageConnectionId: ids.connection, rootFolderId: "invented-root", folderStore, drive };
  return { state, storage: createGoogleDriveStorage(options), factory: createGoogleDriveStorage, options };
}
function request(method = "PUT", { actor = "officer", companyId = ids.company, bytes = png(), type = "image/png", name = "invented-logo.png", headers = {}, omitFile = false, extra = false } = {}) {
  const options = { method, headers: { "x-actor": actor, ...headers } };
  if (method === "PUT") {
    const form = new FormData();
    if (!omitFile) form.append("file", new Blob([bytes], { type }), name);
    if (extra) form.append("file", new Blob([bytes], { type }), "extra.png");
    options.body = form;
  }
  return new Request(`http://localhost/api/companies/${companyId}/logo`, options);
}
async function invoke(f, method = "PUT", options = {}) {
  return f.route[method](request(method, options), { params: { id: options.companyId || ids.company } });
}
let checks = 0;
async function check(name, work) {
  await work(fixture()); checks++; console.log(`ok ${checks} - ${name}`);
}
async function main() {
  // Cases below call the actual route and service, while only the persistence,
  // authentication and Google transport dependencies are replaced.
  await check("Active primary-company Compliance Officer uploads a verified private Drive logo", async (f) => {
    const response = await invoke(f); assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
    const body = await response.json(); assert.equal(body.success, true); assert(body.company.logo?.url);
    assert.equal(f.state.files.size, 1); assert.equal(f.state.uploads.length, 1);
    assert.deepEqual(f.state.uploads[0].bytes, png()); assert.equal(f.state.uploads[0].folderId, "invented-company-folder");
    assert.equal(f.state.uploads[0].storageConnectionId, ids.connection);
    assert.equal(f.company().logoUrl, body.company.logoUrl);
    assert(!JSON.stringify(f.company()).includes(png().toString("base64")), "Mongo record must not retain image bytes");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  });
  await check("The schema's default null logo allows the first compare-and-swap upload", async (f) => {
    f.company().logo = null;
    const response = await invoke(f); assert.equal(response.status, 200); assert(f.company().logo?.revision); assert.equal(f.state.files.size, 1);
  });
  await check("Super Admin may upload for a company outside ordinary membership", async (f) => {
    const response = await invoke(f, "PUT", { actor: "admin", companyId: ids.other }); assert.equal(response.status, 200);
    assert.equal(f.state.uploads[0].folderId, "invented-other-folder"); assert.equal(f.state.uploads[0].storageConnectionId, ids.otherConnection);
  });
  for (const actor of ["missing-token", "inactive", "forged", "deleted", "manager", "client"]) {
    await check(`Unauthorized logo upload actor ${actor} cannot create a Drive file`, async (f) => {
      const response = await invoke(f, "PUT", { actor }); assert([401, 403].includes(response.status), `Unexpected status ${response.status}`);
      assert.equal(f.state.uploads.length, 0); assert.equal(f.state.pins.length, 0); assert(!f.company().logo);
    });
  }
  await check("An officer's additional document-read grant does not grant logo access", async (f) => {
    const write = await invoke(f, "PUT", { companyId: ids.other }); assert.equal(write.status, 403);
    const read = await invoke(f, "GET", { companyId: ids.other }); assert.equal(read.status, 403);
    assert.equal(f.state.pins.length, 0); assert.equal(f.state.uploads.length, 0);
  });
  await check("Persisted company membership overrides stale JWT claims on logo writes", async (f) => {
    f.state.users.find((row) => row._id === ids.officer).companyId = ids.other;
    const response = await invoke(f); assert.equal(response.status, 403); assert.equal(f.state.uploads.length, 0);
  });
  await check("Malformed company IDs and nonexistent companies do not touch Drive", async (f) => {
    assert.equal((await invoke(f, "PUT", { actor: "admin", companyId: "bad-id" })).status, 400);
    assert.equal((await invoke(f, "PUT", { actor: "admin", companyId: ids.missing })).status, 404);
    assert.equal(f.state.uploads.length, 0);
  });
  await check("Multipart uploads require exactly one actual file", async (f) => {
    assert.equal((await invoke(f, "PUT", { omitFile: true })).status, 400);
    assert.equal((await invoke(f, "PUT", { extra: true })).status, 400);
    assert.equal(f.state.uploads.length, 0);
  });
  await check("Unsupported formats, spoofed MIME types, empty and truncated images fail before upload", async (f) => {
    const badFiles = [
      { bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), type: "image/svg+xml", name: "logo.svg" },
      { bytes: Buffer.from("invented arbitrary bytes"), type: "image/png" },
      { bytes: Buffer.alloc(0) }, { bytes: png().subarray(0, 12) }, { bytes: png().subarray(0, 33) },
      { bytes: png(), type: "image/jpeg", name: "logo.jpg" },
      { bytes: JPEG.subarray(0, JPEG.length - 2), type: "image/jpeg", name: "missing-end.jpg" },
      { bytes: Buffer.concat([WEBP, Buffer.from([0, 0])]), type: "image/webp", name: "wrong-length.webp" },
    ];
    for (const file of badFiles) {
      const response = await invoke(f, "PUT", file); assert([400, 413, 415, 422].includes(response.status), `Unexpected validation status ${response.status}`);
    }
    assert.equal(f.state.uploads.length, 0); assert(!f.company().logo);
  });
  await check("Oversized logos are rejected without provider writes", async (f) => {
    const bytes = Buffer.alloc(2 * 1024 * 1024 + 1); png().copy(bytes);
    assert.equal((await invoke(f, "PUT", { bytes })).status, 413); assert.equal(f.state.uploads.length, 0);
  });
  await check("Unreasonable image dimensions are rejected even for a small image body", async (f) => {
    const bytes = png(); bytes.writeUInt32BE(50000, 16);
    const response = await invoke(f, "PUT", { bytes }); assert([400, 413, 415, 422].includes(response.status)); assert.equal(f.state.uploads.length, 0);
  });
  await check("PNG, JPEG and WebP are stored with their actual supported MIME types", async (f) => {
    // Both encoded fixtures are invented 1x1 RGB images, generated once with Pillow.


    for (const [bytes, type, name] of [[png(), "image/png", "logo.png"], [JPEG, "image/jpeg", "logo.jpg"], [WEBP, "image/webp", "logo.webp"]]) {
      const response = await invoke(f, "PUT", { bytes, type, name }); assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
      assert.equal(f.state.uploads.at(-1).mimeType, type);
    }
    assert.equal(f.state.files.size, 1, "Replaced logos should not remain as active files");
  });
  await check("Logo metadata returned by the API excludes private Drive references and image bytes", async (f) => {
    const response = await invoke(f); assert.equal(response.status, 200); const body = await response.json();
    const logo = body.company.logo; assert(logo?.url.startsWith(`/api/companies/${ids.company}/logo?v=`));
    assert.equal(body.company.logoUrl, logo.url); assert.equal(logo.size, png().length);
    for (const key of ["driveFileId", "driveFolderId", "storageConnectionId", "sha256", "bytes"]) assert(!Object.hasOwn(logo, key), key);
    assert.deepEqual(JSON.parse(JSON.stringify(f.serialize(f.company(), { includeStorage: false }).logo)), logo);
  });
  await check("GET returns exact private image bytes and HEAD reads metadata without media", async (f) => {
    assert.equal((await invoke(f)).status, 200); f.state.reads.length = 0;
    const head = await invoke(f, "HEAD"); assert.equal(head.status, 200); assert.equal((await head.arrayBuffer()).byteLength, 0);
    assert.equal(f.state.reads.length, 0); assert.equal(head.headers.get("content-type"), "image/png");
    assert.equal(Number(head.headers.get("content-length")), png().length); assert.equal(head.headers.get("cache-control"), "private, no-store");
    const image = await invoke(f, "GET"); assert.equal(image.status, 200); assert.deepEqual(Buffer.from(await image.arrayBuffer()), png());
    assert.equal(image.headers.get("x-content-type-options"), "nosniff"); assert.equal(image.headers.get("cache-control"), "private, no-store");
  });
  await check("Current primary-company members can retrieve the logo; foreign companies remain inaccessible", async (f) => {
    assert.equal((await invoke(f)).status, 200);
    for (const actor of ["officer", "manager", "client", "admin"]) assert.equal((await invoke(f, "HEAD", { actor })).status, 200);
    for (const actor of ["inactive", "forged", "deleted", "missing-token"]) assert([401, 403].includes((await invoke(f, "GET", { actor })).status));
    assert.equal((await invoke(f, "GET", { companyId: ids.other })).status, 403);
  });
  await check("Companies without a managed logo return 404 without calling Drive", async (f) => {
    assert.equal((await invoke(f, "GET")).status, 404); assert.equal((await invoke(f, "HEAD")).status, 404); assert.equal(f.state.pins.length, 0);
  });
  await check("Saved logos read through their original connection after the active connection changes", async (f) => {
    assert.equal((await invoke(f)).status, 200); f.company().documentStorage.storageConnectionId = ids.oldConnection;
    f.state.pins.length = 0; assert.equal((await invoke(f, "GET")).status, 200);
    assert(f.state.pins.every((pin) => String(pin.storageConnectionId) === ids.connection));
    assert.equal((await invoke(f)).status, 200);
    assert.equal(f.state.uploads.at(-1).storageConnectionId, ids.oldConnection);
    assert.equal(f.state.deletes.at(-1).connection, ids.connection, "Old file cleanup must use its original pin");
  });
  await check("A missing or disconnected company Drive configuration preserves the saved logo", async (f) => {
    assert.equal((await invoke(f)).status, 200); const before = copy(f.company().logo); f.state.storageFailure = true;
    const response = await invoke(f, "PUT", { bytes: png([220, 30, 40, 255]) }); assert.equal(response.status, 503);
    assert.deepEqual(f.company().logo, before); assert.equal(f.state.files.size, 1); assert.equal(f.state.deletes.length, 0);
  });
  await check("Drive upload and database commit failures preserve the previous logo binding", async (f) => {
    assert.equal((await invoke(f)).status, 200); const before = copy(f.company()); const file = f.company().logo.driveFileId;
    f.state.failUpload = true;
    assert.equal((await invoke(f, "PUT", { bytes: png([200, 30, 40, 255]) })).status, 503); assert.deepEqual(f.company(), before);
    f.state.failUpload = false; f.state.failCommit = true;
    const failed = await invoke(f, "PUT", { bytes: png([30, 200, 40, 255]) }); assert.equal(failed.status, 503);
    assert(!JSON.stringify(await failed.json()).includes("Invented sensitive")); assert.deepEqual(f.company(), before); assert(f.state.files.has(file));
    assert(!f.state.deletes.some((entry) => entry.fileId === file));
  });
  await check("Concurrent logo replacements atomically retain the winning upload and remove the loser", async (f) => {
    let pause, release; const paused = new Promise((resolve) => { pause = resolve; });
    const resumed = new Promise((resolve) => { release = resolve; }); let first = true;
    f.state.beforeUpload = async () => { if (first) { first = false; pause(); await resumed; } };
    const pending = invoke(f, "PUT", { bytes: png([200, 30, 40, 255]) }); await paused;
    try {
      const winner = await invoke(f, "PUT", { bytes: png([30, 200, 40, 255]) }); assert.equal(winner.status, 200);
      const winningLogo = copy(f.company().logo); release(); assert.equal((await pending).status, 409);
      assert.deepEqual(f.company().logo, winningLogo); assert.equal(f.state.files.size, 1); assert(f.state.files.has(winningLogo.driveFileId));
      assert(!f.state.deletes.some((entry) => entry.fileId === winningLogo.driveFileId));
    } finally { release(); }
  });
  await check("Read authorization is rechecked after a slow provider operation", async (f) => {
    assert.equal((await invoke(f)).status, 200);
    f.state.beforeStream = async () => { f.state.users.find((row) => row._id === ids.officer).isActive = false; };
    const response = await invoke(f, "GET"); assert.equal(response.status, 403);
    assert(!JSON.stringify(await response.json()).includes(png().toString("base64")));
  });
  await check("External Drive ownership, folder and version tampering blocks logo reads", async (f) => {
    assert.equal((await invoke(f)).status, 200); const row = f.state.files.get(f.company().logo.driveFileId), original = copy(row.metadata);
    const alterations = [
      (meta) => { meta.appProperties.companyId = ids.other; },
      (meta) => { meta.appProperties.storageConnectionId = ids.otherConnection; },
      (meta) => { meta.appProperties.generatedKind = "unrelated"; },
      (meta) => { meta.appProperties.revision = "different"; },
      (meta) => { meta.parents = ["invented-unrelated-folder"]; },
      (meta) => { meta.mimeType = "text/html"; },
      (meta) => { meta.trashed = true; },
    ];
    for (const alter of alterations) {
      row.metadata = copy(original); alter(row.metadata); const response = await invoke(f, "GET");
      assert([404, 409, 503].includes(response.status), `Tampered logo was accepted: ${response.status}`);
    }
  });
  await check("Checksum and media corruption never return unverified image bytes", async (f) => {
    assert.equal((await invoke(f)).status, 200); const row = f.state.files.get(f.company().logo.driveFileId);
    const original = copy(row.metadata); row.metadata.sha256Checksum = "f".repeat(64);
    assert([404, 409, 503].includes((await invoke(f, "GET")).status)); row.metadata = original;
    f.state.corruptMedia = true; const response = await invoke(f, "GET"); assert([404, 409, 503].includes(response.status));
  });
  await check("Replacement cleanup never deletes a previous file with foreign ownership", async (f) => {
    assert.equal((await invoke(f)).status, 200); const previous = f.company().logo.driveFileId;
    f.state.files.get(previous).metadata.appProperties.companyId = ids.other;
    const response = await invoke(f, "PUT", { bytes: png([220, 100, 10, 255]) }); assert.equal(response.status, 200);
    assert(f.state.files.has(previous)); assert(!f.state.deletes.some((entry) => entry.fileId === previous));
    assert.notEqual(f.company().logo.driveFileId, previous);
  });
  await check("A cleanup failure retains the successful new binding for later use", async (f) => {
    assert.equal((await invoke(f)).status, 200); const previous = f.company().logo.driveFileId; f.state.failDelete = true;
    assert.equal((await invoke(f, "PUT", { bytes: png([10, 100, 220, 255]) })).status, 200);
    assert.notEqual(f.company().logo.driveFileId, previous); assert(f.state.files.has(f.company().logo.driveFileId));
    assert.equal((await invoke(f, "GET")).status, 200);
  });
  await check("Lost Drive upload acknowledgement verifies and commits the allocated file without duplicates", async (f) => {
    f.state.afterUpload = async () => { f.state.afterUpload = null; throw new StorageError("STORAGE_UNAVAILABLE", "Lost acknowledgement", 503, true); };
    const response = await invoke(f); assert.equal(response.status, 200); assert.equal(f.state.uploads.length, 1); assert.equal(f.state.files.size, 1);
    assert.equal((await invoke(f, "GET")).status, 200);
  });
  await check("Lost database acknowledgement keeps a successfully committed logo", async (f) => {
    f.state.loseCommitAck = true;
    const response = await invoke(f); assert.equal(response.status, 200); assert.equal(f.state.files.size, 1); assert.equal(f.state.deletes.length, 0);
    assert.equal((await invoke(f, "GET")).status, 200);
  });
  await check("Revoked officer access during an upload rejects publication and preserves the old logo", async (f) => {
    assert.equal((await invoke(f)).status, 200); const previous = copy(f.company().logo);
    f.state.afterUpload = async () => { f.state.users.find((row) => row._id === ids.officer).companyId = ids.other; };
    const response = await invoke(f, "PUT", { bytes: png([40, 80, 120, 255]) }); assert.equal(response.status, 403);
    assert.deepEqual(f.company().logo, previous); assert.equal(f.state.files.size, 1); assert(f.state.files.has(previous.driveFileId));
  });
  await check("An active connection change during upload rejects stale publication", async (f) => {
    assert.equal((await invoke(f)).status, 200); const previous = copy(f.company().logo);
    f.state.afterUpload = async () => { f.company().documentStorage.storageConnectionId = ids.oldConnection; };
    const response = await invoke(f, "PUT", { bytes: png([40, 80, 120, 255]) }); assert.equal(response.status, 409);
    assert.deepEqual(f.company().logo, previous); assert.equal(f.state.files.size, 1);
  });
  await check("Declared and actual request body limits both reject oversized multipart payloads", async (f) => {
    const response = await invoke(f, "PUT", { headers: { "content-length": String(2 * 1024 * 1024 + 64 * 1024 + 1) } });
    assert.equal(response.status, 413);
    const bytes = Buffer.alloc(3 * 1024 * 1024); png().copy(bytes);
    const undeclared = await invoke(f, "PUT", { bytes, headers: { "content-length": "0" } }); assert.equal(undeclared.status, 413);
    assert.equal(f.state.uploads.length, 0);
  });
  await check("Ordinary company details updates preserve the managed logo and ignore forged provider bindings", async (f) => {
    assert.equal((await invoke(f)).status, 200); const previous = copy(f.company().logo), logoUrl = f.company().logoUrl;
    const api = f.load("src/app/api/companies/route.js");
    const req = new Request(`http://localhost/api/companies?id=${ids.company}`, { method: "PATCH", headers: { "x-actor": "officer", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Invented renamed company", logoUrl: "https://foreign.example.test/image.png", logo: { driveFileId: "foreign-file", storageConnectionId: ids.otherConnection } }) });
    const response = await api.PATCH(req); assert.equal(response.status, 200);
    assert.deepEqual(f.company().logo, previous); assert.equal(f.company().logoUrl, logoUrl); assert.equal(f.state.uploads.length, 1);
  });
  await check("Registration ignores forged logo URL or provider metadata and keeps company creation restricted", async (f) => {
    const api = f.load("src/app/api/companies/route.js");
    const req = (actor) => new Request("http://localhost/api/companies", { method: "POST", headers: { "x-actor": actor, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Invented registered company", tenantKey: "invented-registered", logoUrl: "https://foreign.example.test/image.png", logo: { driveFileId: "foreign-file" } }) });
    assert.equal((await api.POST(req("officer"))).status, 403);
    const response = await api.POST(req("admin")); assert.equal(response.status, 201);
    const registered = f.state.companies.find((row) => row.tenantKey === "invented-registered");
    assert(registered); assert(!registered.logo && !registered.logoUrl); assert.equal(f.state.uploads.length, 0);
  });
  for (const change of ["disconnect", "configuration revision"]) {
    await check(`Final compare-and-swap rejects concurrent company storage ${change}`, async (f) => {
      assert.equal((await invoke(f)).status, 200); const previous = copy(f.company().logo);
      f.state.beforeCommit = async () => {
        if (change === "disconnect") f.company().documentStorage.connectionStatus = "disconnected";
        else f.company().documentStorage.configurationRevision = "invented-new-credential-revision";
      };
      const response = await invoke(f, "PUT", { bytes: png([80, 150, 220, 255]) }); assert.equal(response.status, 409);
      assert.deepEqual(f.company().logo, previous); assert(f.state.files.has(previous.driveFileId));
    });
  }
  await check("A stored empty storage configuration revision remains distinct from an absent revision", async (f) => {
    f.company().documentStorage.configurationRevision = "";
    assert.equal((await invoke(f)).status, 200); const previous = copy(f.company().logo);
    f.state.beforeCommit = async () => { f.company().documentStorage.configurationRevision = "invented-reconnected-revision"; };
    assert.equal((await invoke(f, "PUT", { bytes: png([150, 100, 50, 255]) })).status, 409);
    assert.deepEqual(f.company().logo, previous);
  });
  await check("Actual Company schema defaults to no logo and validates bounded metadata without image bytes", async () => {
    const load = createServerModuleLoader(); const Company = load("src/models/Company.js").default;
    const record = new Company({ name: "Invented schema company", tenantKey: "invented-schema-company", createdBy: ids.admin });
    assert.equal(record.logo, null); assert.equal(record.validateSync(), undefined);
    record.logo = { storageConnectionId: ids.connection, driveFileId: "invented-logo", driveFolderId: "invented-folder", revision: "invented-revision",
      sha256: digest(png()), mimeType: "image/png", size: png().length, name: "Invented logo.png", updatedAt: new Date(), bytes: png() };
    assert.equal(record.validateSync(), undefined); assert(!Object.hasOwn(record.logo.toObject(), "bytes"));
    for (const invalid of [{ size: 0 }, { size: 2 * 1024 * 1024 + 1 }, { mimeType: "image/svg+xml" }, { storageConnectionId: null }]) {
      const original = record.logo.toObject(); record.logo = { ...original, ...invalid };
      assert(record.validateSync(), `Invalid logo schema entry accepted: ${JSON.stringify(invalid)}`); record.logo = original;
    }
  });
  await check("Actual Drive adapter creates one readable company folder and preserves its ID on rename", async () => {
    const { storage, state } = adapterFixture();
    const input = { companyId: ids.company, companyName: "Invented / Alpha" };
    const fileId = await storage.ensureCompanyFolder(input); assert.equal(await storage.ensureCompanyFolder(input), fileId);
    assert.equal(state.creates, 1); assert.equal(state.records.size, 1);
    const file = state.files.get(fileId); assert.equal(file.name, `Invented Alpha [${ids.company}]`); assert.deepEqual(file.parents, ["invented-root"]);
    assert.equal(file.appProperties.companyId, ids.company);
    assert.equal(await storage.ensureCompanyFolder({ ...input, companyName: "Invented renamed" }), fileId);
    assert.equal(state.files.get(fileId).name, `Invented renamed [${ids.company}]`); assert.equal(state.creates, 1);
  });
  await check("Actual logo folder reuses the existing manager/client company folder", async () => {
    const { storage, state } = adapterFixture();
    await storage.ensureClientFolder({ companyId: ids.company, companyName: "Invented Alpha", managerId: ids.manager, managerName: "Invented manager",
      clientId: ids.client, clientName: "Invented client", category: "Other Documents" });
    const companyFolder = state.records.get(`invented-root:company:${ids.company}`).driveFolderId;
    const created = state.creates;
    assert.equal(await storage.ensureCompanyFolder({ companyId: ids.company, companyName: "Invented Alpha" }), companyFolder);
    assert.equal(state.creates, created);
  });
  await check("Actual folder adapter rejects foreign companies and missing storage pins before creation", async () => {
    const { storage, state, factory, options } = adapterFixture();
    await assert.rejects(storage.ensureCompanyFolder({ companyId: ids.other, companyName: "Invented Beta" }), { status: 400 });
    const unbound = factory({ ...options, storageConnectionId: "" });
    await assert.rejects(unbound.ensureCompanyFolder({ companyId: ids.company, companyName: "Invented Alpha" }), { status: 400 });
    assert.equal(state.creates, 0); assert.equal(state.records.size, 0);
  });
  await check("Actual folder adapter verifies company ownership, claim marker and root on every reuse", async () => {
    const { storage, state } = adapterFixture(); const input = { companyId: ids.company, companyName: "Invented Alpha" };
    const fileId = await storage.ensureCompanyFolder(input); const saved = copy(state.files.get(fileId));
    for (const alter of [
      (file) => { file.appProperties.companyId = ids.other; },
      (file) => { file.appProperties.cosmosisKey = "invented-foreign-claim"; },
      (file) => { file.parents = ["invented-foreign-root"]; },
    ]) {
      const file = copy(saved); alter(file); state.files.set(fileId, file);
      await assert.rejects(storage.ensureCompanyFolder(input), { code: "STORAGE_FOLDER_CONFLICT" });
    }
    assert.equal(state.creates, 1);
  });
  await check("Concurrent actual folder requests share the database claim and one Drive folder ID", async () => {
    const { storage, state } = adapterFixture(); const input = { companyId: ids.company, companyName: "Invented Alpha" };
    const files = await Promise.all([storage.ensureCompanyFolder(input), storage.ensureCompanyFolder(input)]);
    assert.equal(files[0], files[1]); assert.equal(state.records.size, 1); assert.equal(state.files.size, 2);
  });
  console.log(`Passed ${checks} company logo groups; no live requests.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
