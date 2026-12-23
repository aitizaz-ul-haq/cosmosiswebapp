import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import FilledOnboardingPdf from "@/models/FilledOnboardingPdf";
import FilledOnboardingPdfState from "@/models/FilledOnboardingPdfState";
import ClientProfile from "@/models/ClientProfile";
import { renderFilledOnboardingPdf } from "./filledPdf";
import { loadFilledPdfBranding } from "./pdfBranding";
import { FILLED_ONBOARDING_DOCUMENT_KIND } from "./filledFormDocument";
import { allocateDrivePdfIds, stageDrivePdfVersion, verifyDrivePdfVersion, getDrivePdfVersionMetadata, getDrivePdfCurrentMetadata, publishDrivePdfCurrent, deleteDrivePdfCurrent } from "./drivePdfStorage";

const validId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));
const id = (value) => String(value?._id || value || "");
const ARTIFACT_FIELDS = "_id profileId companyId userId fingerprint submittedAt sizeBytes sha256 pageCount rendererVersion storageProvider storageConnectionId driveFileId driveFolderId md5Checksum uploadStatus";
const scopeFor = (profile) => ({ profileId: id(profile?._id), companyId: id(profile?.companyId), userId: id(profile?.userId) });
const artifactScope = (artifact) => ({ _id: artifact._id, profileId: artifact.profileId, companyId: artifact.companyId, userId: artifact.userId, fingerprint: artifact.fingerprint, sha256: artifact.sha256, sizeBytes: artifact.sizeBytes });
const stateScope = (profile) => ({ _id: profile._id, companyId: profile.companyId, userId: profile.userId });
const currentArtifactId = (profile) => id(profile?.onboardingForms?.completedSnapshot?.filledFormDocument?.id);
export class FilledPdfError extends Error {
  constructor(message = "The filled onboarding form could not be synchronized. Please refresh and try again.", status = 503, code = "ONBOARDING_PDF_UNAVAILABLE") {
    super(message);this.status = status;this.code = code;
  }
}
const conflict = () => new FilledPdfError("The submitted form changed. Refresh and try again.", 409, "ONBOARDING_CONFLICT");
const busy = () => new FilledPdfError("The filled onboarding form is being synchronized. Please try again shortly.", 409, "ONBOARDING_PDF_SYNC_BUSY");
const driveReady = (artifact) => artifact?.storageProvider === "google-drive" && artifact.uploadStatus === "ready" && validId(id(artifact.storageConnectionId)) && Boolean(artifact.driveFileId);
const metadataOnly = (artifact) => { const { bytes, ...metadata } = artifact;return metadata; };
// Bump when the printed layout, explanatory copy or font behavior changes.
// Existing immutable rows remain private; authorized reads bind the new edition.
export const FILLED_PDF_RENDERER_VERSION = 3;
export function filledPdfRenderContext({ profile = {}, person = {}, branding } = {}) {
  const clean = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  return { clientName: clean(person.fullName || person.username || "Client"), companyName: clean(branding?.companyName ?? profile.companyName ?? ""),
    logoIdentity: branding?.logoIdentity ? { revision: branding.logoIdentity.revision, sha256: branding.logoIdentity.sha256, mimeType: branding.logoIdentity.mimeType } : null };
}
function stable(value) {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value.toHexString === "function") return value.toHexString();
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  return value;
}
export function filledPdfFingerprint(snapshot, context = {}) {
  const content = { version: 2, rendererVersion: FILLED_PDF_RENDERER_VERSION, context: filledPdfRenderContext(context), submittedAt: new Date(snapshot.submittedAt).toISOString(),
    phases: [...snapshot.phases].sort((a, b) => Number(a.phase) - Number(b.phase)).map((phase) => ({ phase: phase.phase, name: phase.name, completedAt: phase.completedAt,
      answers: [...phase.answers].sort((a, b) => a.name.localeCompare(b.name)) })),
    documents: [...(snapshot.documents || [])].sort((a, b) => id(a.storageId).localeCompare(id(b.storageId))),
  };
  return createHash("sha256").update(JSON.stringify(stable(content))).digest("hex");
}
export function filledPdfBindingCurrent({ profile, snapshot = profile?.onboardingForms?.completedSnapshot, person, branding }) {
  const binding = snapshot?.filledFormDocument;
  return validId(binding?.id) && binding.rendererVersion === FILLED_PDF_RENDERER_VERSION
    && binding.storageProvider === "google-drive" && binding.driveBacked === true
    && binding.fingerprint === filledPdfFingerprint(snapshot, { profile, person, branding });
}
export function filledPdfDescriptor(artifact) {
  return { id: id(artifact._id), name: "Filled Onboarding Form.pdf", kind: FILLED_ONBOARDING_DOCUMENT_KIND,
    category: "Filled Onboarding Form", storageProvider: "google-drive", driveBacked: driveReady(artifact), mimeType: "application/pdf", previewType: "pdf",
    sizeBytes: artifact.sizeBytes, uploadedAt: new Date(artifact.submittedAt).toISOString(),
    sha256: artifact.sha256, pageCount: artifact.pageCount, fingerprint: artifact.fingerprint,
    rendererVersion: artifact.rendererVersion || 1,
    url: `/api/client-onboarding/pdf?profileId=${id(artifact.profileId)}` };
}

// Immutable Drive versions are staged before the profile commit. MongoDB retains
// identity, bindings and checksums only; bytes live in Drive and in request memory.
export async function prepareFilledOnboardingPdf({ profile, snapshot, person = {}, branding }) {
  const scope = scopeFor(profile);
  if (!Object.values(scope).every(validId)) throw new Error("A valid client profile is required to generate the filled form.");
  branding ||= await loadFilledPdfBranding({ profile });
  const fingerprint = filledPdfFingerprint(snapshot, { profile, person, branding });
  const filter = { ...scope, fingerprint };
  let artifact = await FilledOnboardingPdf.findOne(filter).select(`${ARTIFACT_FIELDS} +bytes`).lean();
  if (artifact && (driveReady(artifact) || artifact.bytes)) return filledPdfDescriptor(await ensureFilledOnboardingPdfOnDrive({ artifact, profile, removeMongoBytes: false }));
  const renderBranding = await loadFilledPdfBranding({ profile, branding, includeImage: true });
  const { bytes, pageCount } = await renderFilledOnboardingPdf({ profile, snapshot, person, branding: renderBranding });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (artifact) {
    if (artifact.sha256 !== sha256 || artifact.sizeBytes !== bytes.length) throw new FilledPdfError();
    return filledPdfDescriptor(await ensureFilledOnboardingPdfOnDrive({ artifact, profile, bytes, removeMongoBytes: false }));
  }
  const state = await FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
  const allocated = await allocateDrivePdfIds({ profile, storageConnectionId: state?.storageConnectionId });
  await FilledOnboardingPdf.init();
  try {
    artifact = await FilledOnboardingPdf.findOneAndUpdate(filter, { $setOnInsert: { ...filter, _id: new mongoose.Types.ObjectId(), pageCount, sha256, rendererVersion: FILLED_PDF_RENDERER_VERSION,
      storageProvider: "google-drive", storageConnectionId: allocated.storageConnectionId, driveFileId: allocated.driveFileId, uploadStatus: "pending",
      name: "Filled Onboarding Form.pdf", mimeType: "application/pdf", sizeBytes: bytes.length, submittedAt: new Date(snapshot.submittedAt) } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).select(ARTIFACT_FIELDS).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    artifact = await FilledOnboardingPdf.findOne(filter).select(ARTIFACT_FIELDS).lean();
    if (!artifact) throw error;
  }
  return filledPdfDescriptor(await ensureFilledOnboardingPdfOnDrive({ artifact, profile, bytes, removeMongoBytes: false }));
}

function bufferFromLegacy(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value && typeof value.value === "function") return Buffer.from(value.value(true));
  if (value?.buffer) return Buffer.from(value.buffer);
  return null;
}

export async function ensureFilledOnboardingPdfOnDrive({ artifact, profile, bytes, removeMongoBytes = false }) {
  if (!artifact || Object.entries(scopeFor(profile)).some(([key, value]) => value !== id(artifact[key]))) throw new FilledPdfError(undefined, 404);
  let current = await FilledOnboardingPdf.findOne(artifactScope(artifact)).select(`${ARTIFACT_FIELDS} +bytes`).lean();
  if (!current) throw new FilledPdfError(undefined, 404);
  if (driveReady(current)) {
    if (removeMongoBytes && current.bytes) {
      await verifyDrivePdfVersion({ profile, artifact: current });
      await FilledOnboardingPdf.updateOne(artifactScope(current), { $unset: { bytes: "" } });
    }
    return metadataOnly(current);
  }
  const body = bytes || bufferFromLegacy(current.bytes);
  if (!body || body.length !== current.sizeBytes || createHash("sha256").update(body).digest("hex") !== current.sha256) throw new FilledPdfError();
  if (!current.driveFileId || !current.storageConnectionId) {
    const state = await FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
    const allocated = await allocateDrivePdfIds({ profile, storageConnectionId: state?.storageConnectionId });
    current = await FilledOnboardingPdf.findOneAndUpdate({ ...artifactScope(current), $or: [{ driveFileId: { $exists: false } }, { driveFileId: null }] }, {
      $set: { storageProvider: "google-drive", storageConnectionId: allocated.storageConnectionId, driveFileId: allocated.driveFileId, uploadStatus: "pending" },
    }, { new: true, runValidators: true }).select(ARTIFACT_FIELDS).lean()
      || await FilledOnboardingPdf.findOne(artifactScope(current)).select(ARTIFACT_FIELDS).lean();
  }
  if (!driveReady(current)) {
    const references = await stageDrivePdfVersion({ profile, artifact: current, bytes: body,
      driveFileId: current.driveFileId, storageConnectionId: current.storageConnectionId });
    current = await FilledOnboardingPdf.findOneAndUpdate({ ...artifactScope(current), driveFileId: current.driveFileId, storageConnectionId: current.storageConnectionId }, {
      $set: { ...references, uploadStatus: "ready" }, ...(removeMongoBytes ? { $unset: { bytes: "" } } : {}),
    }, { new: true, runValidators: true }).select(ARTIFACT_FIELDS).lean();
    if (!current) throw new FilledPdfError();
  }
  return metadataOnly(current);
}

export async function readFilledOnboardingPdfArtifactBytes({ artifact, profile }) {
  const current = await ensureFilledOnboardingPdfOnDrive({ artifact, profile });
  return (await verifyDrivePdfVersion({ profile, artifact: current })).bytes;
}

async function ensurePublicationState(profile, artifact) {
  let state = await FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
  if (state) return state;
  const allocated = await allocateDrivePdfIds({ profile, storageConnectionId: artifact.storageConnectionId });
  await FilledOnboardingPdfState.init();
  try {
    state = await FilledOnboardingPdfState.findOneAndUpdate(stateScope(profile), { $setOnInsert: {
      ...stateScope(profile), storageConnectionId: allocated.storageConnectionId, currentDriveFileId: allocated.currentDriveFileId,
      publishedArtifactId: null, lease: null,
    } }, { upsert: true, new: true, runValidators: true }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    state = await FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
  }
  if (!state) throw new FilledPdfError();
  return state;
}
const latestProfile = (profile) => ClientProfile.findOne({ _id: profile._id, companyId: profile.companyId, userId: profile.userId })
  .select("+onboardingForms +onboardingVerification +onboardingVerificationHistory +onboardingImVerification +onboardingImVerificationHistory").lean();
const artifactFor = (profile, artifactId) => FilledOnboardingPdf.findOne({ _id: artifactId, ...scopeFor(profile) }).select(ARTIFACT_FIELDS).lean();

async function ownedLease(profile, token) {
  const state = await FilledOnboardingPdfState.findOne({ ...stateScope(profile), "lease.token": token }).lean();
  if (!state) throw busy();
  return state;
}
async function phase(profile, token, value) {
  const state = await FilledOnboardingPdfState.findOneAndUpdate({ ...stateScope(profile), "lease.token": token }, { $set: { "lease.phase": value } }, { new: true }).lean();
  if (!state) throw busy();
  return state;
}
async function finish(profile, token, artifact, published) {
  const result = await FilledOnboardingPdfState.findOneAndUpdate({ ...stateScope(profile), "lease.token": token }, {
    $set: { lease: null, publishedArtifactId: artifact?._id || null, ...(published ? { driveFolderId: published.driveFolderId } : {}) },
  }, { new: true, runValidators: true }).lean();
  if (!result) throw busy();
  return result;
}
async function repairOwnedPublication(profile, state, token, removeMongoBytes = false) {
  const current = await latestProfile(profile);
  if (!current) throw new FilledPdfError(undefined, 404);
  const binding = currentArtifactId(current), assertCurrent = () => ownedLease(profile, token);
  if (validId(binding)) {
    let artifact = await artifactFor(current, binding);
    artifact = await ensureFilledOnboardingPdfOnDrive({ artifact, profile: current, removeMongoBytes });
    const published = await publishDrivePdfCurrent({ profile: current, artifact,
      currentDriveFileId: state.currentDriveFileId, storageConnectionId: state.storageConnectionId, assertCurrent });
    await finish(profile, token, artifact, published);
  } else {
    await deleteDrivePdfCurrent({ profile: current, currentDriveFileId: state.currentDriveFileId,
      storageConnectionId: state.storageConnectionId, assertCurrent });
    // A created-and-deleted Drive ID is a tombstone. Retire the uncommitted
    // state claim so the next first publication allocates a fresh current ID.
    const retired = await FilledOnboardingPdfState.deleteOne({ ...stateScope(profile), "lease.token": token });
    if (retired.deletedCount !== 1) throw busy();
  }
  return current;
}

// force is reserved for an administrator after all previous source workers have
// been stopped. Normal requests recover only a journal explicitly marked failed,
// never a possibly in-flight process's lease.
export async function recoverFilledOnboardingPdfCurrent({ profile, force = false, removeMongoBytes = false }) {
  const state = await FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
  if (!state?.lease) return state;
  if (!force && state.lease.phase !== "repair_required") throw busy();
  const token = randomUUID();
  const claimed = await FilledOnboardingPdfState.findOneAndUpdate({ ...stateScope(profile), "lease.token": state.lease.token,
    ...(force ? {} : { "lease.phase": "repair_required" }) }, { $set: { "lease.token": token, "lease.phase": "recovering" } }, { new: true }).lean();
  if (!claimed) throw busy();
  try { await repairOwnedPublication(profile, claimed, token, removeMongoBytes); }
  catch (error) { await phase(profile, token, "repair_required").catch(() => {});throw error; }
  return FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
}

export async function commitFilledOnboardingPdf({ profile, document, commit, isCommitted, removeMongoBytes = false }) {
  let artifact = await artifactFor(profile, document.id);
  artifact = await ensureFilledOnboardingPdfOnDrive({ artifact, profile, removeMongoBytes });
  let state = await ensurePublicationState(profile, artifact);
  if (state.lease?.phase === "repair_required") state = await recoverFilledOnboardingPdfCurrent({ profile, removeMongoBytes });
  const token = randomUUID();
  state = await FilledOnboardingPdfState.findOneAndUpdate({ ...stateScope(profile), lease: null }, { $set: { lease: {
    token, phase: "claimed", targetArtifactId: artifact._id, priorArtifactId: validId(currentArtifactId(profile)) ? currentArtifactId(profile) : null, startedAt: new Date(),
  } } }, { new: true, runValidators: true }).lean();
  if (!state) throw busy();
  try {
    const before = await latestProfile(profile);
    if (!before || (profile.onboardingForms?.revision !== undefined && before.onboardingForms?.revision !== profile.onboardingForms.revision)
      || (profile.status && before.status !== profile.status) || currentArtifactId(before) !== currentArtifactId(profile)) throw conflict();
    await phase(profile, token, "publishing");
    const published = await publishDrivePdfCurrent({ profile: before, artifact, currentDriveFileId: state.currentDriveFileId,
      storageConnectionId: state.storageConnectionId, assertCurrent: () => ownedLease(profile, token) });
    await phase(profile, token, "published");await phase(profile, token, "committing");
    const result = await commit();
    if (!result) throw conflict();
    await finish(profile, token, artifact, published);
    return result;
  } catch (error) {
    // A lost DB acknowledgement may already have committed the profile. Inspect
    // the authoritative saved binding before restoring or reporting an error.
    try {
      const current = await latestProfile(profile);
      if (current && isCommitted?.(current)) {
        const published = await publishDrivePdfCurrent({ profile: current, artifact, currentDriveFileId: state.currentDriveFileId,
          storageConnectionId: state.storageConnectionId, assertCurrent: () => ownedLease(profile, token) });
        await finish(profile, token, artifact, published);return current;
      }
      await repairOwnedPublication(profile, state, token, removeMongoBytes);
    } catch {
      await phase(profile, token, "repair_required").catch(() => {});
      throw new FilledPdfError("The form's Drive publication needs recovery. Refresh and retry before making more changes.", 503, "ONBOARDING_PDF_RECOVERY_REQUIRED");
    }
    throw error;
  }
}

export async function synchronizeFilledOnboardingPdfCurrent({ profile, artifact, removeMongoBytes = false }) {
  artifact ||= await artifactFor(profile, currentArtifactId(profile));
  artifact = await ensureFilledOnboardingPdfOnDrive({ artifact, profile, removeMongoBytes });
  const document = filledPdfDescriptor(artifact);
  if (currentArtifactId(profile) !== document.id) throw conflict();
  const state = await FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
  if (state && !state.lease && id(state.publishedArtifactId) === document.id
    && id(state.storageConnectionId) === id(artifact.storageConnectionId)
    && /^[a-z\d_-]{1,200}$/i.test(state.currentDriveFileId || "")
    && /^[a-z\d_-]{1,200}$/i.test(state.driveFolderId || "")) {
    const latest = await latestProfile(profile);
    const binding = latest?.onboardingForms?.completedSnapshot?.filledFormDocument;
    if (!latest || currentArtifactId(latest) !== document.id || binding?.driveBacked !== true
      || binding.storageProvider !== "google-drive" || binding.fingerprint !== document.fingerprint
      || binding.sha256 !== document.sha256 || binding.sizeBytes !== document.sizeBytes) throw conflict();
    // An already committed publication is a read. Native PDF viewers issue
    // simultaneous HEAD/full/range requests; acquiring a writer lease for each
    // unchanged read makes the others fail with ONBOARDING_PDF_SYNC_BUSY.
    // Keep the fresh binding and private Drive ownership/content checks, while
    // reserving publication leases for first publication, changes and recovery.
    await getDrivePdfVersionMetadata({ profile: latest, artifact });
    if (await getDrivePdfCurrentMetadata({ profile: latest, artifact, currentDriveFileId: state.currentDriveFileId,
      storageConnectionId: state.storageConnectionId, driveFolderId: state.driveFolderId })) return state;
  }
  await commitFilledOnboardingPdf({ profile, document, removeMongoBytes,
    commit: async () => {
      const latest = await latestProfile(profile);
      if (latest && currentArtifactId(latest) === document.id && latest.onboardingForms.completedSnapshot.filledFormDocument?.driveBacked === true
        && latest.onboardingForms.completedSnapshot.filledFormDocument.fingerprint === document.fingerprint) return latest;
      return ClientProfile.findOneAndUpdate({ _id: profile._id, companyId: profile.companyId, userId: profile.userId,
        "onboardingForms.completedSnapshot": profile.onboardingForms.completedSnapshot,
      }, { $set: { "onboardingForms.completedSnapshot.filledFormDocument": document } }, { new: true, runValidators: true }).select("+onboardingForms").lean();
    },
    isCommitted: (current) => currentArtifactId(current) === document.id && current.onboardingForms?.completedSnapshot?.filledFormDocument?.driveBacked === true,
  });
  return FilledOnboardingPdfState.findOne(stateScope(profile)).lean();
}
