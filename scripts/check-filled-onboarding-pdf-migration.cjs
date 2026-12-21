// Offline migration checks: invented binaries and metadata only. Provider scope,
// interrupted retries, current/historical bindings and byte-removal order matter.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { Binary } = require("mongoose").mongo;
const { inventory, migrateArtifacts, binaryBytes, loadApplyHelpers } = require("./migrate-filled-onboarding-pdfs-to-drive.cjs");
const oid = (value) => value.toString(16).padStart(24, "0");
const clone = (value) => structuredClone(value);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
let checks = 0;
async function check(name, body) { await body();checks += 1;console.log(`PASS ${name}`); }

function fixture() {
  const bytes = Buffer.from("%PDF-1.7\nInvented generated form for migration checks only.\n%%EOF");
  const artifact = { _id: oid(1), profileId: oid(2), companyId: oid(3), userId: oid(4), fingerprint: "f".repeat(64), rendererVersion: 2,
    submittedAt: "2026-12-21T10:00:00Z", name: "Filled Onboarding Form.pdf", mimeType: "application/pdf", sizeBytes: bytes.length, sha256: sha(bytes), pageCount: 26,
    createdAt: "2026-12-21T10:00:00Z", bytes };
  const metadata = { ...artifact, hasMongoBytes: true };delete metadata.bytes;
  const profile = { _id: oid(2), companyId: oid(3), userId: oid(4), companyName: "Invented Company", assignedToUserId: oid(5),
    onboardingForms: { phases: [{ answers: [{ name: "docs.notes", value: "Must remain unchanged" }] }], completedSnapshot: { filledFormDocument: { id: oid(1) } } },
    onboardingVerificationHistory: [{ reportId: oid(6), documents: [{ id: oid(1), kind: "filled_onboarding_form" }], remarks: "Must remain immutable" }],
    documents: { uploads: [{ storageId: oid(7), driveFileId: "existing-upload-must-not-change" }] } };
  const state = { row: { ...artifact }, profile, metadata, remote: new Map(), events: [], allocations: 0, corruptRead: false, scopeFailure: false, syncFailure: false, commitFailure: false };
  state.run = (apply = true) => migrateArtifacts({ artifacts: [state.metadata], profiles: [state.profile], apply,
    async loadArtifact() { state.events.push("load");return { ...state.row }; },
    async ensureOnDrive({ artifact: source, removeMongoBytes }) {
      state.events.push("ensure");assert.equal(removeMongoBytes, false);
      const driveFileId = state.row.driveFileId || `invented-version-${++state.allocations}`;
      const refs = { storageProvider: "google-drive", storageConnectionId: oid(8), driveFileId, driveFolderId: "invented-private-history", md5Checksum: "fixture-md5", uploadStatus: "ready" };
      if (!state.remote.has(driveFileId)) state.remote.set(driveFileId, { bytes: Buffer.from(source.bytes), companyId: source.companyId, userId: source.userId, profileId: source.profileId });
      Object.assign(state.row, refs);
      return { ...state.row };
    },
    async readDriveBytes({ artifact: stored }) {
      state.events.push("read");const file = state.remote.get(stored.driveFileId);
      if (state.scopeFailure) throw Object.assign(new Error("Invented remote scope failure"), { code: "STORAGE_REFERENCE_CONFLICT" });
      assert.equal(file.companyId, stored.companyId);assert.equal(file.userId, stored.userId);assert.equal(file.profileId, stored.profileId);
      return state.corruptRead ? Buffer.from("Wrong remote bytes") : Buffer.from(file.bytes);
    },
    async synchronizeCurrent() {
      state.events.push("sync");if (state.syncFailure) throw new Error("Invented publication failure");
      state.canonicalId ||= "invented-stable-current-file";
    },
    async removeMongoBytes({ artifact: stored }) {
      state.events.push("unset");assert(state.events.includes("read"));assert.equal(stored.driveFileId, state.row.driveFileId);
      if (state.commitFailure) throw new Error("Invented compare-and-swap failure");
      delete state.row.bytes;return { ...state.row };
    },
  });
  return state;
}

(async () => {
  await check("default read-only inventory never loads binary data or contacts/mutates Drive", async () => {
    const state = fixture(), result = await state.run(false);
    assert.equal(result.mode, "read-only");assert.equal(result.planned, 1);assert.deepEqual(state.events, []);assert(state.row.bytes);
    const summary = inventory([state.metadata], [state.profile], [{ _id: oid(4), username: "invented.client" }]);
    assert.equal(summary.currentBindings, 1);assert.equal(summary.reportReferences, 1);assert.equal(summary.rowsWithMongoBytes, 1);
    assert(!JSON.stringify(summary).includes("Must remain"));assert(!JSON.stringify(summary).includes("%PDF"));
    const connectionOrder = [];
    const helpers = await loadApplyHelpers((file) => {
      if (file === "src/lib/mongodb.js") return { async connectToDatabase() { connectionOrder.push("mongoose-connected"); } };
      assert.equal(file, "src/lib/onboarding/pdfDocument.js");
      assert.deepEqual(connectionOrder, ["mongoose-connected"], "Apply helpers must never issue a model query on an unconnected Mongoose client");
      connectionOrder.push("model-helpers-loaded");return { inventedHelpers: true };
    });
    assert.equal(helpers.inventedHelpers, true);assert.deepEqual(connectionOrder, ["mongoose-connected", "model-helpers-loaded"]);
  });
  await check("successful migration verifies bytes and canonical publication before removing only the Mongo binary", async () => {
    const state = fixture(), beforeProfile = clone(state.profile), before = { ...state.row };delete before.bytes;
    const result = await state.run();assert.equal(result.migrated, 1);assert.equal(result.failed, 0);
    assert.deepEqual(state.events, ["load", "ensure", "load", "read", "sync", "unset"]);assert(!Object.hasOwn(state.row, "bytes"));
    assert.deepEqual(state.profile, beforeProfile);
    for (const key of Object.keys(before)) assert.deepEqual(state.row[key], before[key]);
    assert.equal(sha(state.remote.get(state.row.driveFileId).bytes), before.sha256);
  });
  await check("a wrong tenant/client scope fails before any Drive or Mongo write", async () => {
    const state = fixture();state.profile.companyId = oid(99);
    const result = await state.run();assert.equal(result.failed, 1);assert.deepEqual(state.events, ["load"]);assert(state.row.bytes);
  });
  await check("a corrupt legacy PDF hash fails before an upload or binary removal", async () => {
    const state = fixture();state.row.bytes = Buffer.from("Corrupt legacy bytes");
    const result = await state.run();assert.equal(result.failed, 1);assert.deepEqual(state.events, ["load"]);assert(state.row.bytes);
  });
  await check("wrong Drive readback bytes or ownership never remove Mongo bytes", async () => {
    for (const flag of ["corruptRead", "scopeFailure"]) {
      const state = fixture();state[flag] = true;const result = await state.run();
      assert.equal(result.failed, 1);assert(!state.events.includes("unset"));assert(state.row.bytes);
    }
  });
  await check("current-file publication failure preserves the legacy binary and stable staged version ID", async () => {
    const state = fixture();state.syncFailure = true;const failed = await state.run();
    assert.equal(failed.failed, 1);assert(state.row.bytes);const driveFileId = state.row.driveFileId;
    state.syncFailure = false;state.events = [];const retried = await state.run();
    assert.equal(retried.migrated, 1);assert.equal(state.allocations, 1);assert.equal(state.row.driveFileId, driveFileId);
  });
  await check("a failed final Mongo compare-and-swap is safely retried without creating another Drive file", async () => {
    const state = fixture();state.commitFailure = true;assert.equal((await state.run()).failed, 1);assert(state.row.bytes);
    const driveFileId = state.row.driveFileId;state.commitFailure = false;
    assert.equal((await state.run()).migrated, 1);assert.equal(state.row.driveFileId, driveFileId);assert.equal(state.allocations, 1);
  });
  await check("rerunning an already external artifact verifies the same file and leaves immutable metadata intact", async () => {
    const state = fixture();await state.run();const once = { ...state.row };
    state.metadata = { ...state.row, hasMongoBytes: false };const result = await state.run();
    assert.equal(result.alreadyExternal, 1);assert.equal(result.migrated, 0);assert.equal(state.allocations, 1);assert.deepEqual(state.row, once);
  });
  await check("unreferenced and historical artifacts migrate without replacing the current canonical file", async () => {
    const state = fixture();state.profile.onboardingForms.completedSnapshot.filledFormDocument.id = oid(99);
    const result = await state.run();assert.equal(result.migrated, 1);assert(!state.events.includes("sync"));assert.equal(result.currentSynchronized, 0);
    const summary = inventory([state.metadata], [state.profile]);assert.equal(summary.reportReferences, 1);assert.equal(summary.currentBindings, 0);
    state.profile.onboardingVerificationHistory = [];assert.equal(inventory([state.metadata], [state.profile]).unreferenced, 1);
  });
  await check("BSON Binary conversion preserves exact original bytes and verified remote bytes can reverse the removal", async () => {
    const state = fixture(), original = Buffer.from(state.row.bytes);
    assert(binaryBytes(new Binary(original)).equals(original));await state.run();
    const restored = Buffer.from(state.remote.get(state.row.driveFileId).bytes);
    assert.equal(sha(restored), state.row.sha256);assert(restored.equals(original));
  });
  console.log(`Passed ${checks} generated-PDF migration groups; invented data only.`);
})().catch((error) => { console.error(error);process.exitCode = 1; });
