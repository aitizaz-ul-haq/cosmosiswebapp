// Publication journal regressions for real runtime helpers with in-memory Drive
// and MongoDB doubles. No credentials, network, live data or real files are used.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { createFilledPdfDriveFixture, copy, matches, query } = require("./lib/filled-pdf-drive-fixture.cjs");
const oid = number => number.toString(16).padStart(24, "0");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
let state, groups = 0;
const fixture = createFilledPdfDriveFixture({ getState: () => state });
const load = createServerModuleLoader({ overrides: {
  ...fixture.overrides,
  "@/models/ClientProfile": { __esModule: true, default: { findOne: filter => query(() => matches(state.profile, filter) ? state.profile : null) } },
  "./filledPdf": { renderFilledOnboardingPdf: async ({ snapshot, person, profile }) => ({ pageCount: 6,
    bytes: Buffer.from(`%PDF-fixture\n${JSON.stringify({ phases: snapshot.phases, submittedAt: snapshot.submittedAt, name: person.fullName, company: profile.companyName })}`) }) },
} });
const service = load("src/lib/onboarding/pdfDocument.js");
const person = { fullName: "Invented Client" };
function reset() {
  state = { profile: { _id: oid(1), companyId: oid(2), userId: oid(3), assignedToUserId: oid(4), companyName: "Invented Company", status: "awaiting_verification",
    onboardingForms: { revision: 1, completedSnapshot: snapshot("Original", 0) } }, pdfs: [] };
}
function snapshot(value, second) {
  return { submittedAt: `2026-12-21T10:00:${String(second).padStart(2, "0")}.000Z`,
    phases: [1, 2, 3, 4, 5, 6].map(phase => ({ phase, name: `Phase ${phase}`, completedAt: "2026-12-21T10:00:00.000Z", answers: [{ name: "fixture.answer", value }] })), documents: [] };
}
async function target(value = "Changed", second = 1) {
  const profile = copy(state.profile), submitted = snapshot(value, second);
  const document = await service.prepareFilledOnboardingPdf({ profile, snapshot: submitted, person });
  return { profile, submitted, document };
}
async function commit(target, custom) {
  const revision = target.profile.onboardingForms.revision + 1;
  const apply = () => {
    state.profile.onboardingForms = { revision, completedSnapshot: { ...copy(target.submitted), filledFormDocument: copy(target.document) } };
    return copy(state.profile);
  };
  return service.commitFilledOnboardingPdf({ profile: target.profile, document: target.document,
    commit: custom ? () => custom(apply) : apply,
    isCommitted: current => current.onboardingForms.revision === revision && current.onboardingForms.completedSnapshot.filledFormDocument?.id === target.document.id,
  });
}
async function initial() { const first = await target("Original", 0);await commit(first);return first; }
const publication = () => state.filledPdfStates[0];
async function check(name, run) { reset();await run();groups++;console.log(`ok ${groups} - ${name}`); }

(async () => {
  await check("Generation stores metadata only, and edits publish to the same current Drive file while preserving old versions", async () => {
    const first = await initial(), currentId = publication().currentDriveFileId;
    const firstArtifact = copy(state.pdfs[0]), firstBytes = fixture.artifactBytes(firstArtifact);
    const changed = await target();await commit(changed);
    assert.equal(publication().currentDriveFileId, currentId);assert.equal(publication().publishedArtifactId, changed.document.id);assert.equal(publication().lease, null);
    assert.equal(state.pdfs.length, 2);assert(state.pdfs.every(row => !Object.hasOwn(row, "bytes")));
    assert.deepEqual(fixture.artifactBytes(firstArtifact), firstBytes);
    assert.deepEqual(fixture.currentBytes(oid(1)), fixture.artifactBytes(state.pdfs[1]));
    assert.notDeepEqual(fixture.currentBytes(oid(1)), firstBytes);
    assert.equal(first.document.storageProvider, "google-drive");assert.equal(changed.document.driveBacked, true);
  });
  await check("Pending staging failures and lost stage acknowledgements retry at the persisted immutable Drive ID", async () => {
    for (const lostAcknowledgement of [false, true]) {
      reset();
      if (lostAcknowledgement) state.drivePdfHooks = { afterStage: () => { delete state.drivePdfHooks.afterStage;throw new Error("Invented lost acknowledgement"); } };
      else state.driveStageFailure = true;
      await assert.rejects(() => target());assert.equal(state.pdfs.length, 1);assert.equal(state.pdfs[0].uploadStatus, "pending");
      const persistedId = state.pdfs[0].driveFileId;state.driveStageFailure = false;
      const retry = await target();assert.equal(state.pdfs.length, 1);assert.equal(state.pdfs[0].driveFileId, persistedId);
      assert.equal(state.pdfs[0].uploadStatus, "ready");assert.equal(retry.document.driveBacked, true);assert(!Object.hasOwn(state.pdfs[0], "bytes"));
    }
  });
  await check("A failed profile compare-and-swap restores the prior committed PDF in the same current file", async () => {
    await initial();const before = copy(state.profile), currentId = publication().currentDriveFileId, bytes = fixture.currentBytes(oid(1));
    const changed = await target();await assert.rejects(() => commit(changed, () => null), error => error.code === "ONBOARDING_CONFLICT");
    assert.deepEqual(state.profile, before);assert.equal(publication().currentDriveFileId, currentId);assert.equal(publication().lease, null);
    assert.deepEqual(fixture.currentBytes(oid(1)), bytes);
  });
  await check("Failed first publication retires the deleted Drive ID and allocates a fresh current ID on retry", async () => {
    const first = await target();let failedId;
    state.drivePdfHooks = { afterPublish: input => { failedId = input.currentDriveFileId; } };
    await assert.rejects(() => commit(first, () => null), error => error.code === "ONBOARDING_CONFLICT");
    assert(failedId);assert.equal(state.filledPdfStates.length, 0);assert.equal(state.drivePdfFiles.has(failedId), false);
    delete state.drivePdfHooks.afterPublish;
    await commit(first);assert.notEqual(publication().currentDriveFileId, failedId);assert.equal(publication().lease, null);
  });
  await check("A lost MongoDB commit acknowledgement confirms the actual binding and completes current publication", async () => {
    await initial();const changed = await target();
    const result = await commit(changed, apply => { apply();throw new Error("Invented lost database acknowledgement"); });
    assert.equal(result.onboardingForms.completedSnapshot.filledFormDocument.id, changed.document.id);
    assert.equal(publication().publishedArtifactId, changed.document.id);assert.equal(publication().lease, null);
    assert.deepEqual(fixture.currentBytes(oid(1)), fixture.artifactBytes(state.pdfs[1]));
  });
  await check("Concurrent publication cannot steal an active lease even when its timestamp is old", async () => {
    await initial();const first = await target("First writer", 1), second = await target("Second writer", 2);
    let started, release;
    const ready = new Promise(resolve => { started = resolve; });const held = new Promise(resolve => { release = resolve; });
    state.drivePdfHooks = { beforePublish: async () => { delete state.drivePdfHooks.beforePublish;publication().lease.startedAt = new Date("2000-01-01");started();await held; } };
    const pending = commit(first);await ready;const token = publication().lease.token;
    await assert.rejects(() => commit(second), error => error.code === "ONBOARDING_PDF_SYNC_BUSY");
    await assert.rejects(() => service.recoverFilledOnboardingPdfCurrent({ profile: copy(state.profile) }), error => error.code === "ONBOARDING_PDF_SYNC_BUSY");
    assert.equal(publication().lease.token, token);release();await pending;
    assert.equal(state.profile.onboardingForms.completedSnapshot.filledFormDocument.id, first.document.id);assert.equal(publication().lease, null);
  });
  await check("Uncertain publication or rollback keeps a repair journal until the committed version is restored", async () => {
    await initial();const original = copy(state.profile), originalBytes = fixture.currentBytes(oid(1));
    const changed = await target();state.drivePublishFailure = true;
    await assert.rejects(() => commit(changed), error => error.code === "ONBOARDING_PDF_RECOVERY_REQUIRED");
    assert.deepEqual(state.profile, original);assert.equal(publication().lease.phase, "repair_required");
    assert.deepEqual(await service.readFilledOnboardingPdfArtifactBytes({ profile: state.profile, artifact: state.pdfs[0] }), originalBytes);
    state.drivePublishFailure = false;await service.recoverFilledOnboardingPdfCurrent({ profile: copy(state.profile) });
    assert.equal(publication().lease, null);assert.deepEqual(fixture.currentBytes(oid(1)), originalBytes);
    await commit(changed);assert.equal(state.profile.onboardingForms.completedSnapshot.filledFormDocument.id, changed.document.id);
  });
  await check("Explicit stopped-worker recovery restores the authoritative saved version without trusting a stale target", async () => {
    await initial();const changed = await target();const originalBytes = fixture.currentBytes(oid(1));
    publication().lease = { token: "invented-dead-worker", phase: "publishing", targetArtifactId: changed.document.id,
      priorArtifactId: state.profile.onboardingForms.completedSnapshot.filledFormDocument.id, startedAt: new Date("2000-01-01") };
    state.drivePdfFiles.get(publication().currentDriveFileId).bytes = Buffer.from("%PDF-invented-incomplete-target");
    await service.recoverFilledOnboardingPdfCurrent({ profile: copy(state.profile), force: true });
    assert.equal(publication().lease, null);assert.deepEqual(fixture.currentBytes(oid(1)), originalBytes);
  });
  await check("Legacy migration retains Mongo bytes until explicit verified cleanup and new schemas need no binary field", async () => {
    const bytes = Buffer.from("%PDF-invented-legacy-version");
    const legacy = { _id: oid(55), profileId: oid(1), companyId: oid(2), userId: oid(3), fingerprint: "f".repeat(64), submittedAt: new Date(),
      name: "Filled Onboarding Form.pdf", mimeType: "application/pdf", pageCount: 6, sizeBytes: bytes.length, sha256: hash(bytes), bytes };
    state.pdfs.push(copy(legacy));const artifact = await service.ensureFilledOnboardingPdfOnDrive({ artifact: legacy, profile: state.profile, removeMongoBytes: false });
    assert.deepEqual(state.pdfs[0].bytes, bytes);assert.equal(artifact.storageProvider, "google-drive");
    assert.deepEqual(await service.readFilledOnboardingPdfArtifactBytes({ artifact, profile: state.profile }), bytes);
    await service.ensureFilledOnboardingPdfOnDrive({ artifact, profile: state.profile, removeMongoBytes: true });assert(!Object.hasOwn(state.pdfs[0], "bytes"));
    const Model = createServerModuleLoader()("src/models/FilledOnboardingPdf.js").default;
    const document = new Model(state.pdfs[0]);await document.validate();assert.equal(Model.schema.path("bytes").options.select, false);
  });
  console.log(`Passed ${groups} generated-PDF publication journal groups; no network or live data.`);
})().catch(error => { console.error(error);process.exitCode = 1; });
