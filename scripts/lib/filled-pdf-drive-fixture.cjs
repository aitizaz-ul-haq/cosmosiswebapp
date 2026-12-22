// In-memory persistence/Drive doubles for the real generated-PDF services and
// publication journal. No external provider, credentials, database or network.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const oid = (number) => number.toString(16).padStart(24, "0");
const id = (value) => String(value?._id || value || "");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
function copy(value) {
  if (value == null || typeof value !== "object") return value;
  if (typeof value.toHexString === "function") return value.toHexString();
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(copy);
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, copy(entry)]));
}
const valueAt = (row, key) => key.split(".").reduce((value, part) => value?.[part], row);
function matches(row, filter) {
  if (!row) return false;
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$and") return expected.every((part) => matches(row, part));
    if (key === "$or") return expected.some((part) => matches(row, part));
    const actual = valueAt(row, key);
    if (expected == null) return actual == null;
    if (expected && typeof expected === "object" && !Array.isArray(expected) && !(expected instanceof Date) && typeof expected.toHexString !== "function") {
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
      if ("$ne" in expected) return id(actual) !== id(expected.$ne);
      if ("$in" in expected) return expected.$in.some((entry) => id(actual) === id(entry));
    }
    if (Array.isArray(actual) && !Array.isArray(expected)) return actual.some((entry) => id(entry) === id(expected));
    return JSON.stringify(copy(actual)) === JSON.stringify(copy(expected));
  });
}
function setPath(row, key, value) {
  const parts = key.split(".");let parent = row;
  for (const part of parts.slice(0, -1)) parent = parent[part] ||= {};
  parent[parts.at(-1)] = copy(value);
}
function applyUpdate(row, update, inserted = false) {
  if (inserted) for (const [key, value] of Object.entries(update.$setOnInsert || {})) setPath(row, key, value);
  for (const [key, value] of Object.entries(update.$set || {})) setPath(row, key, value);
  for (const key of Object.keys(update.$unset || {})) {
    const parts = key.split(".");let parent = row;
    for (const part of parts.slice(0, -1)) parent = parent?.[part];
    if (parent) delete parent[parts.at(-1)];
  }
  for (const [key, value] of Object.entries(update.$inc || {})) setPath(row, key, (valueAt(row, key) || 0) + value);
  return row;
}
const query = (get) => {
  const q = { select() { return q; }, sort() { return q; }, lean: async () => copy(await get()), then: (yes, no) => q.lean().then(yes, no) };
  return q;
};

function createFilledPdfDriveFixture({ getState, artifactsKey = "pdfs" }) {
  const state = () => {
    const current = getState();
    current[artifactsKey] ||= [];current.filledPdfStates ||= [];current.drivePdfFiles ||= new Map();current.drivePdfEvents ||= [];current.drivePdfTombstones ||= new Set();
    return current;
  };
  const store = (key) => ({
    init: async () => {},
    findOne: (filter) => query(() => state()[key].find((row) => matches(row, filter)) || null),
    find: (filter) => query(() => state()[key].filter((row) => matches(row, filter))),
    findOneAndUpdate: (filter, update, options = {}) => query(() => {
      const rows = state()[key];let row = rows.find((entry) => matches(entry, filter));const inserted = !row;
      if (!row && !options.upsert) return null;
      if (!row) {
        row = Object.fromEntries(Object.entries(filter).filter(([name, value]) => !name.startsWith("$") && (value == null || typeof value !== "object" || typeof value.toHexString === "function")).map(([name, value]) => [name, copy(value)]));
        row._id ||= oid(700 + rows.length);rows.push(row);
      }
      return applyUpdate(row, update, inserted);
    }),
    updateOne: async (filter, update) => {
      const row = state()[key].find((entry) => matches(entry, filter));
      if (!row) return { matchedCount: 0, modifiedCount: 0 };
      applyUpdate(row, update);return { matchedCount: 1, modifiedCount: 1 };
    },
    deleteOne: async (filter) => {
      const rows = state()[key], index = rows.findIndex((row) => matches(row, filter));
      if (index === -1) return { deletedCount: 0 };
      rows.splice(index, 1);return { deletedCount: 1 };
    },
  });
  const hooks = async (name, input) => {
    const hook = state().drivePdfHooks?.[name];if (hook) await hook(input);
  };
  const unavailable = () => Object.assign(new Error("Invented Drive PDF service unavailable"), { code: "STORAGE_UNAVAILABLE", status: 503 });
  const checkScope = (profile, artifact) => {
    assert.equal(id(artifact.profileId), id(profile._id));assert.equal(id(artifact.companyId), id(profile.companyId));assert.equal(id(artifact.userId), id(profile.userId));
  };
  const ownedFile = (profile, artifact) => {
    checkScope(profile, artifact);const file = state().drivePdfFiles.get(artifact.driveFileId);
    assert(file, "An exact staged Drive version is required");
    assert.equal(file.artifactId, id(artifact._id));assert.equal(file.profileId, id(profile._id));
    assert.equal(file.companyId, id(profile.companyId));assert.equal(file.userId, id(profile.userId));
    assert.equal(file.storageConnectionId, id(artifact.storageConnectionId));assert.equal(file.fingerprint, artifact.fingerprint);
    assert.equal(file.bytes.length, artifact.sizeBytes);assert.equal(sha(file.bytes), artifact.sha256);
    return file;
  };
  const drive = {
    async allocateDrivePdfIds({ profile, storageConnectionId }) {
      const n = state().drivePdfAllocations = (state().drivePdfAllocations || 0) + 1;
      state().drivePdfEvents.push("allocate");
      return { storageConnectionId: storageConnectionId || oid(900), driveFileId: `invented-version-${id(profile._id)}-${n}`, currentDriveFileId: `invented-current-${id(profile._id)}-${n}` };
    },
    async stageDrivePdfVersion(input) {
      await hooks("beforeStage", input);if (state().driveStageFailure) throw unavailable();
      const { profile, artifact, bytes, driveFileId, storageConnectionId } = input;checkScope(profile, artifact);
      assert(Buffer.isBuffer(bytes));assert.equal(bytes.length, artifact.sizeBytes);assert.equal(sha(bytes), artifact.sha256);
      const existing = state().drivePdfFiles.get(driveFileId);if (existing) assert(existing.bytes.equals(bytes), "Staged immutable versions cannot change content");
      const driveFolderId = `invented-client-${id(profile._id)}-history`;
      const file = { artifactId: id(artifact._id), profileId: id(profile._id), companyId: id(profile.companyId), userId: id(profile.userId),
        fingerprint: artifact.fingerprint, storageConnectionId: id(storageConnectionId), driveFolderId, bytes: Buffer.from(bytes), immutable: true };
      state().drivePdfFiles.set(driveFileId, file);state().drivePdfEvents.push("stage");await hooks("afterStage", input);
      return { storageProvider: "google-drive", storageConnectionId: id(storageConnectionId), driveFileId, driveFolderId, md5Checksum: createHash("md5").update(bytes).digest("hex") };
    },
    async verifyDrivePdfVersion(input) {
      await hooks("beforeVerify", input);if (state().driveReadFailure) throw unavailable();
      const file = ownedFile(input.profile, input.artifact);state().drivePdfEvents.push("verify");
      return { bytes: Buffer.from(file.bytes), metadata: { id: input.artifact.driveFileId, size: String(file.bytes.length), mimeType: "application/pdf", parents: [file.driveFolderId] } };
    },
    async getDrivePdfVersionMetadata(input) {
      await hooks("beforeMetadata", input);if (state().driveReadFailure) throw unavailable();
      const file = ownedFile(input.profile, input.artifact);state().drivePdfEvents.push("metadata");
      return { id: input.artifact.driveFileId, size: String(file.bytes.length), mimeType: "application/pdf", parents: [file.driveFolderId] };
    },
    async getDrivePdfCurrentMetadata(input) {
      await hooks("beforeCurrentMetadata", input);if (state().driveReadFailure) throw unavailable();
      const { profile, artifact, currentDriveFileId, storageConnectionId, driveFolderId } = input;
      checkScope(profile, artifact);state().drivePdfEvents.push("current-metadata");
      const file = state().drivePdfFiles.get(currentDriveFileId);if (!file) return null;
      assert.equal(file.companyId, id(profile.companyId));assert.equal(file.profileId, id(profile._id));assert.equal(file.userId, id(profile.userId));
      assert.equal(file.storageConnectionId, id(storageConnectionId));assert.equal(file.immutable, false);
      return file.artifactId === id(artifact._id) && file.fingerprint === artifact.fingerprint && file.driveFolderId === driveFolderId
        && file.bytes.length === artifact.sizeBytes && sha(file.bytes) === artifact.sha256
        ? { id: currentDriveFileId, size: String(file.bytes.length), mimeType: "application/pdf", parents: [file.driveFolderId] } : null;
    },
    async publishDrivePdfCurrent(input) {
      await input.assertCurrent?.();await hooks("beforePublish", input);if (state().drivePublishFailure) throw unavailable();
      const { profile, artifact, currentDriveFileId, storageConnectionId } = input;
      assert(!state().drivePdfTombstones.has(currentDriveFileId), "A deleted Drive current ID cannot be reused");
      const file = ownedFile(profile, artifact);await input.assertCurrent?.();
      const driveFolderId = `invented-client-${id(profile._id)}`;
      state().drivePdfFiles.set(currentDriveFileId, { ...file, bytes: Buffer.from(file.bytes), immutable: false, driveFolderId });
      state().drivePdfEvents.push("publish");await hooks("afterPublish", input);
      return { storageProvider: "google-drive", storageConnectionId: id(storageConnectionId), driveFileId: currentDriveFileId, driveFolderId, md5Checksum: createHash("md5").update(file.bytes).digest("hex") };
    },
    async deleteDrivePdfCurrent(input) {
      await input.assertCurrent?.();await hooks("beforeDelete", input);if (state().driveDeleteFailure) throw unavailable();
      state().drivePdfFiles.delete(input.currentDriveFileId);state().drivePdfTombstones.add(input.currentDriveFileId);state().drivePdfEvents.push("delete");
      return { deleted: true };
    },
  };
  const pdfModel = store(artifactsKey), stateModel = store("filledPdfStates");
  class FilledPdfBrandingError extends Error {
    constructor() { super("Invented company branding unavailable");this.status = 503;this.code = "ONBOARDING_PDF_BRANDING_UNAVAILABLE"; }
  }
  const branding = { FilledPdfBrandingError,
    loadFilledPdfBranding: async ({ profile, branding: supplied }) => {
      if (supplied) return supplied;
      const current = state();current.pdfBrandingReads = (current.pdfBrandingReads || 0) + 1;
      if (current.pdfBrandingFailure) throw new FilledPdfBrandingError();
      return { companyId: id(profile.companyId), companyName: profile.companyName || "", logoIdentity: current.pdfLogoIdentity || null, companyLogo: current.pdfCompanyLogo || null };
    } };
  return { pdfModel, stateModel, drive,
    overrides: { "@/models/FilledOnboardingPdf": { __esModule: true, default: pdfModel }, "@/models/FilledOnboardingPdfState": { __esModule: true, default: stateModel }, "./drivePdfStorage": drive, "@/lib/onboarding/drivePdfStorage": drive,
      "./pdfBranding": branding, "@/lib/onboarding/pdfBranding": branding },
    artifactBytes: (artifact) => Buffer.from(state().drivePdfFiles.get(artifact.driveFileId)?.bytes || artifact.bytes || []),
    currentBytes: (profileId) => {
      const row = state().filledPdfStates.find((entry) => id(entry._id) === id(profileId));return Buffer.from(state().drivePdfFiles.get(row?.currentDriveFileId)?.bytes || []);
    },
  };
}
module.exports = { createFilledPdfDriveFixture, copy, matches, setPath, query };
