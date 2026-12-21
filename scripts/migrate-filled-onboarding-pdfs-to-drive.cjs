// Default: read-only inventory, without reading PDF binaries or contacting Drive.
// --apply: migrate only generated PDF artifacts, verify their exact private Drive
// versions, sync the currently bound canonical file, then remove Mongo binaries.
// Immutable metadata, form answers, report history and upload records are retained.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const id = (value) => String(value?._id || value || "");
const validId = (value) => /^[a-f\d]{24}$/i.test(id(value));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const scope = (artifact) => ({ _id: artifact._id, profileId: artifact.profileId, companyId: artifact.companyId, userId: artifact.userId });
function binaryBytes(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value?._bsontype === "Binary" && typeof value.value === "function") return Buffer.from(value.value(true));
  if (value instanceof Uint8Array) return Buffer.from(value);
  return null;
}
function assertIdentity(before, after) {
  for (const key of ["_id", "profileId", "companyId", "userId", "fingerprint", "rendererVersion", "submittedAt", "name", "mimeType", "sizeBytes", "sha256", "pageCount", "createdAt"]) {
    assert.equal(String(after[key] ?? ""), String(before[key] ?? ""), `Generated PDF identity changed: ${key}`);
  }
}
function assertDriveArtifact(artifact) {
  assert.equal(artifact.storageProvider, "google-drive");
  assert(validId(artifact.storageConnectionId), "A private storage connection is required");
  assert(typeof artifact.driveFileId === "string" && artifact.driveFileId.length, "A pinned Drive version is required");
  assert(typeof artifact.driveFolderId === "string" && artifact.driveFolderId.length, "A pinned Drive folder is required");
  assert.equal(artifact.uploadStatus, "ready");
}

function inventory(artifacts, profiles, users = []) {
  const people = new Map(users.map((person) => [id(person._id), person]));
  const result = { artifacts: artifacts.length, rowsWithMongoBytes: 0, driveBacked: 0, currentBindings: 0, reportReferences: 0, unreferenced: 0, metadataBytes: 0, clients: {} };
  for (const artifact of artifacts) {
    const person = people.get(id(artifact.userId)), name = person?.username || person?.fullName || "Missing client account";
    const client = result.clients[name] ||= { artifacts: 0, currentBindings: 0, reportReferences: 0, unreferenced: 0, rowsWithMongoBytes: 0, driveBacked: 0 };
    const profile = profiles.find((row) => id(row._id) === id(artifact.profileId));
    const current = id(profile?.onboardingForms?.completedSnapshot?.filledFormDocument?.id) === id(artifact._id);
    const reports = [profile?.onboardingVerification, ...(profile?.onboardingVerificationHistory || [])].filter(Boolean);
    const references = reports.reduce((total, report) => total + (report.documents || []).filter((document) => document.kind === "filled_onboarding_form" && id(document.id) === id(artifact._id)).length, 0);
    client.artifacts += 1;result.metadataBytes += artifact.sizeBytes || 0;
    if (artifact.hasMongoBytes) { client.rowsWithMongoBytes += 1;result.rowsWithMongoBytes += 1; }
    if (artifact.storageProvider === "google-drive") { client.driveBacked += 1;result.driveBacked += 1; }
    if (current) { client.currentBindings += 1;result.currentBindings += 1; }
    client.reportReferences += references;result.reportReferences += references;
    if (!current && !references) { client.unreferenced += 1;result.unreferenced += 1; }
  }
  return result;
}

// Dependency injection keeps regression checks offline. Only the CLI below owns
// database/provider access; all mutating callbacks are skipped in read-only mode.
async function migrateArtifacts({ artifacts, profiles, apply = false, loadArtifact, ensureOnDrive, readDriveBytes, synchronizeCurrent, removeMongoBytes }) {
  const result = { mode: apply ? "apply" : "read-only", planned: artifacts.length, verified: 0, migrated: 0, alreadyExternal: 0, currentSynchronized: 0, failed: 0, failures: [] };
  if (!apply) return result;
  for (const candidate of artifacts) {
    let stage = "load";
    try {
      const artifact = await loadArtifact(scope(candidate));
      stage = "identity";
      assert(artifact, "Generated artifact disappeared during migration");assertIdentity(candidate, artifact);
      stage = "scope";
      const profile = profiles.find((row) => id(row._id) === id(artifact.profileId));
      assert(profile && [artifact._id, artifact.profileId, artifact.companyId, artifact.userId].every(validId), "Generated PDF scope is unavailable");
      assert.equal(id(profile.companyId), id(artifact.companyId), "Generated PDF company scope mismatch");
      assert.equal(id(profile.userId), id(artifact.userId), "Generated PDF client scope mismatch");
      stage = "legacy-bytes";
      const bytes = binaryBytes(artifact.bytes);
      if (bytes) { assert.equal(bytes.length, artifact.sizeBytes);assert.equal(hash(bytes), artifact.sha256, "Legacy generated PDF hash mismatch"); }
      stage = "upload";
      const ensured = await ensureOnDrive({ artifact: { ...artifact, ...(bytes ? { bytes } : {}) }, profile, removeMongoBytes: false });
      stage = "persisted-references";
      const staged = await loadArtifact(scope(candidate));
      assert(staged, "The staged generated artifact disappeared");
      assert.equal(staged.driveFileId, ensured.driveFileId, "Persisted Drive binding differs from the staged version");
      assertIdentity(artifact, staged);assertDriveArtifact(staged);
      if (artifact.driveFileId) assert.equal(staged.driveFileId, artifact.driveFileId, "Retries must retain their claimed Drive version ID");
      if (artifact.storageConnectionId) assert.equal(id(staged.storageConnectionId), id(artifact.storageConnectionId));
      stage = "readback";
      const verified = await readDriveBytes({ artifact: staged, profile });
      assert(Buffer.isBuffer(verified), "Drive verification must return the actual stored bytes");
      assert.equal(verified.length, artifact.sizeBytes);assert.equal(hash(verified), artifact.sha256, "Drive generated PDF hash mismatch");
      if (bytes) assert(verified.equals(bytes), "Drive readback differs from the original generated PDF");
      stage = "current-file";
      const current = id(profile.onboardingForms?.completedSnapshot?.filledFormDocument?.id) === id(artifact._id);
      if (current) { await synchronizeCurrent({ profile, artifact: staged, removeMongoBytes: false });result.currentSynchronized += 1; }
      stage = "remove-mongo-bytes";
      // This callback must be a native scoped update against FilledOnboardingPdf,
      // after the exact remote version and current-file synchronization succeed.
      const after = await removeMongoBytes({ before: artifact, artifact: staged });
      stage = "final-check";
      assertIdentity(artifact, after);assertDriveArtifact(after);
      assert.equal(after.driveFileId, staged.driveFileId);assert(!Object.hasOwn(after, "bytes"), "Mongo binary removal was not committed");
      result.verified += 1;
      if (bytes) result.migrated += 1;else result.alreadyExternal += 1;
    } catch (error) {
      result.failed += 1;
      // Do not print account credentials, private URLs, file bytes or raw errors.
      result.failures.push({ artifact: id(candidate._id), stage, code: /^[A-Z_\d]+$/.test(error.code || "") ? error.code : "MIGRATION_VERIFICATION_FAILED" });
    }
  }
  return result;
}

async function loadApplyHelpers(loadServerModule) {
  // The native inventory connection is independent of Mongoose. Connect before
  // importing/calling model-backed helpers, otherwise their first query buffers.
  await loadServerModule("src/lib/mongodb.js").connectToDatabase();
  return loadServerModule("src/lib/onboarding/pdfDocument.js");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply") || args.length > 1) throw new Error("Use no arguments for a read-only inventory or --apply to migrate.");
  const apply = args.includes("--apply");
  require("@next/env").loadEnvConfig(require("node:path").resolve(__dirname, ".."), false, { info() {}, error() {} });
  const { MongoClient } = require("mongoose").mongo;
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    await client.connect();const db = client.db();
    const collection = db.collection("filledonboardingpdfs");
    const [artifacts, binaryRows] = await Promise.all([
      collection.find({}, { projection: { bytes: 0 } }).sort({ createdAt: 1, _id: 1 }).toArray(),
      collection.find({ bytes: { $exists: true } }, { projection: { _id: 1 } }).toArray(),
    ]);
    const binaryIds = new Set(binaryRows.map((row) => id(row._id)));
    for (const artifact of artifacts) artifact.hasMongoBytes = binaryIds.has(id(artifact._id));
    const profiles = await db.collection("clientprofiles").find({ _id: { $in: artifacts.map((artifact) => artifact.profileId) } }, { projection: {
      _id: 1, companyId: 1, companyName: 1, userId: 1, assignedToUserId: 1, sharedWithUserIds: 1, status: 1,
      "onboardingForms.completedSnapshot.filledFormDocument": 1,
      "onboardingVerification.reportId": 1, "onboardingVerification.documents": 1,
      "onboardingVerificationHistory.reportId": 1, "onboardingVerificationHistory.documents": 1,
    } }).toArray();
    const users = await db.collection("users").find({ _id: { $in: artifacts.map((artifact) => artifact.userId) } }, { projection: { username: 1, fullName: 1 } }).toArray();
    const before = inventory(artifacts, profiles, users);
    if (!apply) { console.log(JSON.stringify({ mode: "read-only", ...before }, null, 2));return; }
    // Publication compares the exact submitted snapshot. Read it only in apply
    // mode, retain it in request memory, and never include answers in the report.
    const applyProfiles = await db.collection("clientprofiles").find({ _id: { $in: artifacts.map((artifact) => artifact.profileId) } }, { projection: {
      _id: 1, companyId: 1, companyName: 1, userId: 1, assignedToUserId: 1, sharedWithUserIds: 1, status: 1,
      "onboardingForms.revision": 1, "onboardingForms.completedSnapshot": 1,
    } }).toArray();
    const { loadServerModule } = require("./lib/load-server-module.cjs");
    const helpers = await loadApplyHelpers(loadServerModule);
    const result = await migrateArtifacts({ artifacts, profiles: applyProfiles, apply,
      loadArtifact: (filter) => collection.findOne(filter),
      ensureOnDrive: helpers.ensureFilledOnboardingPdfOnDrive,
      readDriveBytes: helpers.readFilledOnboardingPdfArtifactBytes,
      synchronizeCurrent: helpers.synchronizeFilledOnboardingPdfCurrent,
      removeMongoBytes: async ({ artifact }) => {
        const filter = { ...scope(artifact), fingerprint: artifact.fingerprint, sha256: artifact.sha256, sizeBytes: artifact.sizeBytes,
          storageProvider: "google-drive", storageConnectionId: artifact.storageConnectionId, driveFileId: artifact.driveFileId,
          driveFolderId: artifact.driveFolderId, uploadStatus: "ready" };
        const changed = await collection.updateOne(filter, { $unset: { bytes: "" } });
        assert.equal(changed.matchedCount, 1, "Generated PDF changed before verified binary removal");
        return collection.findOne(scope(artifact));
      },
    });
    console.log(JSON.stringify({ before, ...result }, null, 2));
    if (result.failed) process.exitCode = 1;
  } finally {
    await client.close();
    // The backend helpers may use their own Mongoose metadata connection.
    const mongoose = require("mongoose");if (mongoose.connection.readyState) await mongoose.disconnect();
  }
}

module.exports = { inventory, migrateArtifacts, binaryBytes, loadApplyHelpers };
if (require.main === module) main().catch((error) => {
  console.error("Generated PDF migration did not complete:", /^[A-Z_\d]+$/.test(error.code || "") ? error.code : "MIGRATION_FAILED");
  process.exitCode = 1;
});
