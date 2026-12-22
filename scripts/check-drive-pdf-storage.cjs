// Generated PDF Drive adapter checks: invented in-memory files, no DB/network.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
class StorageError extends Error {
  constructor(code, message, status = 503, retryable = false) { super(message);Object.assign(this, { name: "StorageError", code, status, retryable }); }
}
const load = createServerModuleLoader({ overrides: {
  "@/lib/storage/googleDriveStorage": { StorageError, safeStorageError: error => error instanceof StorageError ? error : new StorageError("STORAGE_UNAVAILABLE", "Unavailable", 503, true) },
  "@/lib/storage/documentPlacement": { resolveDocumentPlacement: async () => { throw new Error("Unexpected default placement"); } },
} });
const { createDrivePdfStorage } = load("src/lib/onboarding/drivePdfStorage.js");
const adapterLoad = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  "@/models/StorageFolder": { __esModule: true, default: {} },
  "@/lib/storage/storageConnections": { CompanyStorageError: class CompanyStorageError extends Error {},
    recordDriveConnectionFailure: async () => {}, resolveDriveConnectionCredentials: async () => { throw new Error("Unexpected credentials"); } },
} });
const { createGoogleDriveStorage } = adapterLoad("src/lib/storage/googleDriveStorage.js");
const oid = n => n.toString(16).padStart(24, "0");
const hash = (value, algorithm = "sha256") => createHash(algorithm).update(value).digest("hex");
const profile = { _id: oid(1), companyId: oid(2), userId: oid(3), assignedToUserId: oid(4) };
const connection = oid(5);
const content = name => Buffer.from(`%PDF-1.3\nInvented ${name} document\n%%EOF`);
const artifactFor = (n = 10) => {
  const bytes = content(String(n));
  return { _id: oid(n), profileId: profile._id, companyId: profile.companyId, userId: profile.userId,
    fingerprint: hash(`snapshot-${n}`), sha256: hash(bytes), sizeBytes: bytes.length, bytes };
};
function fixture() {
  const state = { files: new Map(), counters: { create: 0, replace: 0, stream: 0, move: 0, delete: 0 },
    destination: "client-folder", lostCreate: false, lostReplace: false, corruptRead: false, pins: [], ranges: [] };
  const metadata = row => ({ ...row.metadata, parents: [...row.metadata.parents], appProperties: { ...row.metadata.appProperties } });
  const put = input => {
    const row = { bytes: Buffer.from(input.bytes), metadata: { id: input.fileId, name: input.name, mimeType: input.mimeType,
      size: String(input.bytes.length), parents: [input.folderId], appProperties: { ...input.appProperties },
      md5Checksum: hash(input.bytes, "md5"), sha256Checksum: hash(input.bytes) } };
    state.files.set(input.fileId, row);return metadata(row);
  };
  const storage = {
    companyId: profile.companyId, storageConnectionId: connection, generated: 0,
    generateFileId: async () => `allocated-${++storage.generated}`,
    ensureGeneratedPdfHistoryFolder: async input => { assert.equal(input.parentId, state.destination);return `${state.destination}-history`; },
    getFileMetadata: async fileId => { const row = state.files.get(fileId);if (!row) throw new StorageError("STORAGE_NOT_FOUND", "Missing", 404);return metadata(row); },
    uploadFile: async input => { state.counters.create++;const result = put(input);if (state.lostCreate) { state.lostCreate = false;throw new StorageError("STORAGE_UNAVAILABLE", "Lost acknowledgement"); } return result; },
    replaceFile: async input => { state.counters.replace++;const folderId = state.files.get(input.fileId).metadata.parents[0];const result = put({ ...input, folderId });if (state.lostReplace) { state.lostReplace = false;throw new StorageError("STORAGE_UNAVAILABLE", "Lost acknowledgement"); }return result; },
    moveFile: async ({ fileId, folderId, name }) => { state.counters.move++;const row = state.files.get(fileId);row.metadata.parents = [folderId];row.metadata.name = name;return metadata(row); },
    getFileStream: async (fileId, range) => { state.counters.stream++;state.ranges.push(range);const bytes = state.corruptRead ? Buffer.alloc(state.files.get(fileId).bytes.length, 0) : state.files.get(fileId).bytes;return Readable.from([range ? bytes.subarray(range.start, range.end + 1) : bytes]); },
    deleteFile: async fileId => { state.counters.delete++;state.files.delete(fileId);return { deleted: true }; },
  };
  const helper = createDrivePdfStorage({ getStorage: async pin => { state.pins.push(pin);return storage; }, resolvePlacement: async () => ({
    companyId: profile.companyId, clientId: profile.userId, profileId: profile._id, storageConnectionId: connection,
    primary: { folderId: state.destination },
  }) });
  const stage = async (artifact = artifactFor(), fileId = `version-${artifact._id}`) => ({ ...artifact,
    ...await helper.stageDrivePdfVersion({ profile, artifact, bytes: artifact.bytes, driveFileId: fileId, storageConnectionId: connection }) });
  const publish = artifact => helper.publishDrivePdfCurrent({ profile, artifact, currentDriveFileId: "stable-current", storageConnectionId: connection });
  return { helper, stage, publish, storage, state };
}
let checks = 0;
async function check(name, work) { await work(fixture());checks++;console.log(`PASS ${name}`); }
(async () => {
  await check("real adapter claims one app-owned history folder and validates its parent on reuse", async () => {
    const records = new Map(), files = new Map();let generated = 0, created = 0;
    const folderStore = { init: async () => {}, findOne: async ({ key }) => records.get(key),
      findOneAndUpdate: async ({ key }, update) => { if (!records.has(key)) records.set(key, { ...update.$setOnInsert });return records.get(key); },
      updateOne: async ({ key }, update) => { Object.assign(records.get(key), update.$set);return { matchedCount: 1 }; },
    };
    const storage = createGoogleDriveStorage({ companyId: profile.companyId, storageConnectionId: connection, folderStore,
      drive: { files: {
        generateIds: async () => ({ data: { ids: [`folder-${++generated}`] } }),
        create: async input => { created++;files.set(input.requestBody.id, { ...input.requestBody });return { data: files.get(input.requestBody.id) }; },
        get: async input => { assert(input.fields.includes("sha256Checksum"));return { data: files.get(input.fileId) }; },
      } },
    });
    const input = { companyId: profile.companyId, clientId: profile.userId, profileId: profile._id, parentId: "client-folder" };
    const folderId = await storage.ensureGeneratedPdfHistoryFolder(input);assert.equal(await storage.ensureGeneratedPdfHistoryFolder(input), folderId);
    assert.equal(created, 1);assert.equal(files.get(folderId).appProperties.category, "filled-onboarding-history");
    files.get(folderId).parents = ["unrelated-client-folder"];
    await assert.rejects(storage.ensureGeneratedPdfHistoryFolder(input), error => error.code === "STORAGE_FOLDER_CONFLICT");
  });
  await check("allocated IDs pin a verified company connection before any remote create", async ({ helper, state }) => {
    const ids = await helper.allocateDrivePdfIds({ profile, storageConnectionId: connection });assert.equal(ids.storageConnectionId, connection);
    assert.notEqual(ids.driveFileId, ids.currentDriveFileId);assert.equal(state.counters.create, 0);
    assert.deepEqual(state.pins[0], { companyId: profile.companyId, storageConnectionId: connection });
  });
  await check("version upload uses the client's private history folder and verifies exact bytes", async ({ stage, state }) => {
    const artifact = await stage();assert.equal(artifact.driveFolderId, "client-folder-history");assert.equal(state.counters.stream, 1);
    const stored = state.files.get(artifact.driveFileId);assert.equal(stored.metadata.appProperties.generatedKind, "filled_onboarding_form");
    assert.equal(stored.metadata.appProperties.profileId, profile._id);assert.equal(artifact.md5Checksum, hash(artifact.bytes, "md5"));
  });
  await check("retry reuses the persisted version ID without creating a duplicate", async ({ stage, state }) => {
    const artifact = await stage();await stage(artifact, artifact.driveFileId);assert.equal(state.counters.create, 1);
  });
  await check("lost create acknowledgement is confirmed by scoped checksum and full readback", async ({ stage, state }) => {
    state.lostCreate = true;await stage();assert.equal(state.counters.create, 1);assert.equal(state.counters.stream, 1);
  });
  await check("existing wrong-owner version is never adopted or overwritten", async ({ stage, state }) => {
    const artifact = await stage();state.files.get(artifact.driveFileId).metadata.appProperties.companyId = oid(100);
    await assert.rejects(stage(artifact, artifact.driveFileId), error => error.code === "STORAGE_REFERENCE_CONFLICT");assert.equal(state.counters.create, 1);
  });
  await check("migration fails when readback bytes differ even if metadata claims the expected checksum", async ({ stage, state }) => {
    state.corruptRead = true;await assert.rejects(stage(), error => error.code === "STORAGE_CONTENT_CONFLICT");
  });
  await check("HEAD metadata validation uses the pinned provider checksum without opening media", async ({ helper, stage, state }) => {
    const artifact = await stage();state.counters.stream = 0;delete state.files.get(artifact.driveFileId).metadata.sha256Checksum;
    const metadata = await helper.getDrivePdfVersionMetadata({ profile, artifact });assert.equal(metadata.id, artifact.driveFileId);assert.equal(state.counters.stream, 0);
  });
  await check("range streams retain their requested inclusive byte boundaries", async ({ helper, stage, state }) => {
    const artifact = await stage();const stream = await helper.openDrivePdfVersion({ profile, artifact, range: { start: 0, end: 4 } });
    const chunks = [];for await (const chunk of stream) chunks.push(chunk);assert.equal(Buffer.concat(chunks).toString(), "%PDF-");assert.deepEqual(state.ranges.at(-1), { start: 0, end: 4 });
  });
  await check("same-sized external edits are rejected by provider checksum before streaming", async ({ helper, stage, state }) => {
    const artifact = await stage();state.files.get(artifact.driveFileId).metadata.md5Checksum = "bad-checksum";
    const before = state.counters.stream;await assert.rejects(helper.openDrivePdfVersion({ profile, artifact }), error => error.code === "STORAGE_CONTENT_CONFLICT");assert.equal(state.counters.stream, before);
  });
  await check("wrong folder and connection bindings reject private reads", async ({ helper, stage, state, storage }) => {
    const artifact = await stage();state.files.get(artifact.driveFileId).metadata.parents = ["other-client-folder"];
    await assert.rejects(helper.getDrivePdfVersionMetadata({ profile, artifact }), error => error.code === "STORAGE_REFERENCE_CONFLICT");
    storage.storageConnectionId = oid(55);await assert.rejects(helper.getDrivePdfVersionMetadata({ profile, artifact }), error => error.code === "STORAGE_REFERENCE_UNBOUND");
  });
  await check("new editions replace one stable current file and leave historical versions unchanged", async ({ stage, publish, state }) => {
    const first = await stage();await publish(first);const next = await stage(artifactFor(11));await publish(next);
    assert.equal(state.counters.replace, 1);assert.deepEqual(state.files.get("stable-current").bytes, next.bytes);
    assert.deepEqual(state.files.get(first.driveFileId).bytes, first.bytes);assert.equal(state.files.size, 3);
  });
  await check("unchanged current publication uses metadata only and repairs an external checksum change", async ({ stage, publish, state }) => {
    const artifact = await stage();await publish(artifact);
    const before = { ...state.counters };await publish(artifact);
    assert.deepEqual(state.counters, before, "Cached HEAD/current synchronization must not read media or rewrite a file");
    state.files.get("stable-current").metadata.sha256Checksum = "f".repeat(64);
    await publish(artifact);assert.equal(state.counters.replace, before.replace + 1);
    assert.equal(state.files.get("stable-current").metadata.sha256Checksum, artifact.sha256);
  });
  await check("healthy current-file probes validate both scope and content without media reads or writes", async ({ helper, stage, publish, state }) => {
    const artifact = await stage();await publish(artifact);const before = { ...state.counters };
    const metadata = await helper.getDrivePdfCurrentMetadata({ profile, artifact, currentDriveFileId: "stable-current", storageConnectionId: connection, driveFolderId: state.destination });
    assert.equal(metadata.id, "stable-current");assert.deepEqual(state.counters, before);
  });
  await check("own current-file changes request serialized repair without the probe mutating anything", async ({ helper, stage, publish, state }) => {
    const artifact = await stage();await publish(artifact);const request = { profile, artifact, currentDriveFileId: "stable-current", storageConnectionId: connection, driveFolderId: state.destination };
    const original = structuredClone(state.files.get("stable-current"));const before = { ...state.counters };
    for (const change of [file => { file.metadata.name = "Moved name.pdf"; }, file => { file.metadata.parents = ["moved-folder"]; },
      file => { file.metadata.sha256Checksum = "f".repeat(64); }, file => { file.metadata.md5Checksum = "e".repeat(32); },
      file => { file.metadata.appProperties.artifactId = oid(99); }]) {
      const file = structuredClone(original);change(file);state.files.set("stable-current", file);
      assert.equal(await helper.getDrivePdfCurrentMetadata(request), null);assert.deepEqual(state.counters, before);
    }
    state.files.delete("stable-current");assert.equal(await helper.getDrivePdfCurrentMetadata(request), null);assert.deepEqual(state.counters, before);
  });
  await check("wrong-owner current-file probes fail closed before a repair can acquire publication rights", async ({ helper, stage, publish, state }) => {
    const artifact = await stage();await publish(artifact);const original = structuredClone(state.files.get("stable-current"));
    const request = { profile, artifact, currentDriveFileId: "stable-current", storageConnectionId: connection, driveFolderId: state.destination };
    const before = { ...state.counters };
    for (const key of ["companyId", "clientId", "profileId", "storageConnectionId", "generatedKind", "pdfRole"]) {
      const file = structuredClone(original);file.metadata.appProperties[key] = "wrong-owner";state.files.set("stable-current", file);
      await assert.rejects(helper.getDrivePdfCurrentMetadata(request), error => error.code === "STORAGE_REFERENCE_CONFLICT");assert.deepEqual(state.counters, before);
    }
    await assert.rejects(helper.getDrivePdfCurrentMetadata({ ...request, storageConnectionId: oid(99) }), error => error.code === "STORAGE_REFERENCE_UNBOUND");
  });
  await check("lost update acknowledgement is confirmed without another current file", async ({ stage, publish, state }) => {
    await publish(await stage());state.lostReplace = true;const next = await stage(artifactFor(11));await publish(next);
    assert.deepEqual(state.files.get("stable-current").bytes, next.bytes);assert.equal(state.counters.replace, 1);
  });
  await check("current publication verifies its complete stored bytes", async ({ helper, stage, state }) => {
    const artifact = await stage();state.corruptRead = true;
    await assert.rejects(helper.publishDrivePdfCurrent({ profile, artifact, bytes: artifact.bytes,
      currentDriveFileId: "stable-current", storageConnectionId: connection }), error => error.code === "STORAGE_CONTENT_CONFLICT");
    assert(state.files.has("stable-current"));
  });
  await check("a lost backend publication claim prevents remote writes", async ({ helper, stage, state }) => {
    const artifact = await stage();const created = state.counters.create;
    await assert.rejects(helper.publishDrivePdfCurrent({ profile, artifact, currentDriveFileId: "stable-current", storageConnectionId: connection,
      assertCurrent: async () => { throw new Error("Lease lost"); } }), /Lease lost/);assert.equal(state.counters.create, created);
  });
  await check("canonical placement follows the persisted assigned client's folder with a stable ID", async ({ stage, publish, state }) => {
    const artifact = await stage();await publish(artifact);state.destination = "reassigned-client-folder";await publish(artifact);
    assert.deepEqual(state.files.get("stable-current").metadata.parents, [state.destination]);assert.equal(state.counters.move, 1);
  });
  await check("rollback republishes the prior immutable version at the same current ID", async ({ stage, publish, state }) => {
    const previous = await stage();await publish(previous);await publish(await stage(artifactFor(11)));await publish(previous);
    assert.deepEqual(state.files.get("stable-current").bytes, previous.bytes);assert.equal(state.counters.replace, 2);
  });
  await check("first-publication rollback deletes only the scoped current file and accepts retry", async ({ helper, stage, publish, state }) => {
    await publish(await stage());const request = { profile, currentDriveFileId: "stable-current", storageConnectionId: connection };
    await helper.deleteDrivePdfCurrent(request);await helper.deleteDrivePdfCurrent(request);assert(!state.files.has("stable-current"));assert.equal(state.counters.delete, 1);
  });
  await check("wrong-owner current file is never updated or deleted", async ({ helper, stage, publish, state }) => {
    const artifact = await stage();await publish(artifact);state.files.get("stable-current").metadata.appProperties.clientId = oid(99);
    await assert.rejects(publish(artifact), error => error.code === "STORAGE_REFERENCE_CONFLICT");
    await assert.rejects(helper.deleteDrivePdfCurrent({ profile, currentDriveFileId: "stable-current", storageConnectionId: connection }), error => error.code === "STORAGE_REFERENCE_CONFLICT");
    assert.equal(state.counters.replace, 0);assert.equal(state.counters.delete, 0);
  });
  console.log(`Passed ${checks} generated-PDF Drive adapter groups; no live requests.`);
})().catch(error => { console.error(error);process.exitCode = 1; });
