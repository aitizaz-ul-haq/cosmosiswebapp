import { createHash } from "node:crypto";
import { getDriveStorage, StorageError, safeStorageError } from "@/lib/storage/googleDriveStorage";
import { resolveDocumentPlacement } from "@/lib/storage/documentPlacement";

const MONGO_ID = /^[a-f\d]{24}$/i;
const DRIVE_ID = /^[a-z\d_-]{1,200}$/i;
const HASH = /^[a-f\d]{64}$/i;
const PDF_MIME = "application/pdf";
const MAX_BYTES = 12 * 1024 * 1024;
const KIND = "filled_onboarding_form";
const id = (value) => String(value?._id || value || "");
const fail = (code = "STORAGE_REFERENCE_CONFLICT", status = 409) => {
  throw new StorageError(code, "The filled onboarding form's private storage could not be confirmed. Please refresh and try again.", status, status >= 500);
};
const digest = (bytes, algorithm = "sha256") => createHash(algorithm).update(bytes).digest("hex");

function scopeFor(profile, artifact) {
  const scope = { companyId: id(profile?.companyId), clientId: id(profile?.userId), profileId: id(profile?._id) };
  if (!Object.values(scope).every((value) => MONGO_ID.test(value))) fail("STORAGE_INVALID_REQUEST", 400);
  if (artifact && (id(artifact.companyId) !== scope.companyId || id(artifact.userId) !== scope.clientId
    || id(artifact.profileId) !== scope.profileId || !MONGO_ID.test(id(artifact._id || artifact.id))
    || !HASH.test(artifact.fingerprint || "") || !HASH.test(artifact.sha256 || "")
    || !Number.isSafeInteger(artifact.sizeBytes) || artifact.sizeBytes <= 0 || artifact.sizeBytes > MAX_BYTES)) fail("STORAGE_REFERENCE_CONFLICT", 404);
  return scope;
}
function validateBytes(bytes, artifact) {
  if (!Buffer.isBuffer(bytes) || bytes.length !== artifact.sizeBytes || bytes.subarray(0, 5).toString() !== "%PDF-"
    || digest(bytes) !== artifact.sha256) fail("STORAGE_CONTENT_CONFLICT", 409);
  return digest(bytes, "md5");
}
function fileProperties(scope, artifact, storageConnectionId, role) {
  return { ...scope, storageConnectionId, generatedKind: KIND, pdfRole: role,
    artifactId: id(artifact._id || artifact.id), fingerprint: artifact.fingerprint, sha256: artifact.sha256 };
}
function assertOwnership(file, expected, { exactVersion = true, folderId, fileId } = {}) {
  const required = exactVersion ? expected : Object.fromEntries(Object.entries(expected).filter(([key]) => !["artifactId", "fingerprint", "sha256"].includes(key)));
  if (!file?.id || (fileId && file.id !== fileId) || file.trashed || file.mimeType !== PDF_MIME
    || Object.entries(required).some(([key, value]) => file.appProperties?.[key] !== value)
    || (folderId && !file.parents?.includes(folderId))) fail("STORAGE_REFERENCE_CONFLICT", 404);
}
function assertContent(file, artifact, md5Checksum) {
  if (Number(file.size) !== artifact.sizeBytes || (file.sha256Checksum && file.sha256Checksum !== artifact.sha256)
    || (md5Checksum && file.md5Checksum && file.md5Checksum !== md5Checksum)) fail("STORAGE_CONTENT_CONFLICT", 409);
  if (!file.sha256Checksum && (!md5Checksum || !file.md5Checksum)) fail("STORAGE_CONTENT_UNVERIFIED", 503);
}
async function readVerifiedBytes(storage, fileId, artifact) {
  const stream = await storage.getFileStream(fileId);
  const chunks = [];let size = 0;
  try {
    for await (const chunk of stream) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > artifact.sizeBytes || size > MAX_BYTES) { stream.destroy?.();fail("STORAGE_CONTENT_CONFLICT", 409); }
      chunks.push(bytes);
    }
  } catch (error) { throw safeStorageError(error); }
  const bytes = Buffer.concat(chunks);
  validateBytes(bytes, artifact);
  return bytes;
}

// Dependency injection keeps provider regressions offline. The caller owns the
// durable claim/journal and persists allocated IDs before any external create.
// This helper never changes form answers, artifact rows or a profile binding.
export function createDrivePdfStorage(options = {}) {
  const getStorage = options.getStorage || getDriveStorage;
  const resolvePlacement = options.resolvePlacement || resolveDocumentPlacement;
  const storageFor = async (profile, storageConnectionId) => {
    const { companyId } = scopeFor(profile);
    if (storageConnectionId && !MONGO_ID.test(id(storageConnectionId))) fail("STORAGE_REFERENCE_UNBOUND", 503);
    const storage = await getStorage({ companyId, ...(storageConnectionId ? { storageConnectionId: id(storageConnectionId) } : {}) });
    if (id(storage.companyId) !== companyId || !MONGO_ID.test(id(storage.storageConnectionId))
      || (storageConnectionId && id(storage.storageConnectionId) !== id(storageConnectionId))) fail("STORAGE_REFERENCE_UNBOUND", 503);
    return storage;
  };
  const placementFor = async (profile, storage) => {
    const scope = scopeFor(profile);
    const placement = await resolvePlacement(profile, { ensureFolders: true, category: "Other Documents", storageConnectionId: id(storage.storageConnectionId) });
    if (placement.companyId !== scope.companyId || placement.clientId !== scope.clientId || placement.profileId !== scope.profileId
      || id(placement.storageConnectionId) !== id(storage.storageConnectionId) || !DRIVE_ID.test(placement.primary?.folderId || "")) fail("STORAGE_FOLDER_CONFLICT", 409);
    return placement;
  };
  const allocateDrivePdfIds = async ({ profile, storageConnectionId }) => {
    const storage = await storageFor(profile, storageConnectionId);
    return { storageConnectionId: id(storage.storageConnectionId), driveFileId: await storage.generateFileId(), currentDriveFileId: await storage.generateFileId() };
  };
  const getDrivePdfVersionMetadata = async ({ profile, artifact }) => {
    const scope = scopeFor(profile, artifact);
    if (!MONGO_ID.test(id(artifact.storageConnectionId)) || !DRIVE_ID.test(artifact.driveFileId || "")
      || !DRIVE_ID.test(artifact.driveFolderId || "")) fail("STORAGE_REFERENCE_UNBOUND", 503);
    const storage = await storageFor(profile, artifact.storageConnectionId);
    const metadata = await storage.getFileMetadata(artifact.driveFileId);
    assertOwnership(metadata, fileProperties(scope, artifact, id(storage.storageConnectionId), "version"),
      { fileId: artifact.driveFileId, folderId: artifact.driveFolderId });
    assertContent(metadata, artifact, artifact.md5Checksum);
    return metadata;
  };
  const getDrivePdfCurrentMetadata = async ({ profile, artifact, currentDriveFileId, storageConnectionId, driveFolderId }) => {
    const scope = scopeFor(profile, artifact);
    if (!DRIVE_ID.test(currentDriveFileId || "") || !DRIVE_ID.test(driveFolderId || "")
      || id(storageConnectionId) !== id(artifact.storageConnectionId)) fail("STORAGE_REFERENCE_UNBOUND", 503);
    const storage = await storageFor(profile, storageConnectionId);
    let file;
    try { file = await storage.getFileMetadata(currentDriveFileId); }
    catch (error) { if (error?.code === "STORAGE_NOT_FOUND") return null;throw error; }
    const expected = fileProperties(scope, artifact, id(storage.storageConnectionId), "current");
    // A misplaced or outdated file can be repaired, but another owner's file
    // must never become a repair target. This is the same boundary as publish.
    assertOwnership(file, expected, { exactVersion: false, fileId: currentDriveFileId });
    if (file.name !== "Filled Onboarding Form.pdf" || !file.parents?.includes(driveFolderId)
      || Object.entries(expected).some(([key, value]) => file.appProperties?.[key] !== value)) return null;
    try { assertContent(file, artifact, artifact.md5Checksum); }
    catch (error) { if (["STORAGE_CONTENT_CONFLICT", "STORAGE_CONTENT_UNVERIFIED"].includes(error.code)) return null;throw error; }
    return file;
  };
  const verifyDrivePdfVersion = async ({ profile, artifact }) => {
    const metadata = await getDrivePdfVersionMetadata({ profile, artifact });
    const storage = await storageFor(profile, artifact.storageConnectionId);
    const bytes = await readVerifiedBytes(storage, artifact.driveFileId, artifact);
    return { bytes, metadata };
  };
  const stageDrivePdfVersion = async ({ profile, artifact, bytes, driveFileId, storageConnectionId }) => {
    const scope = scopeFor(profile, artifact), md5Checksum = validateBytes(bytes, artifact);
    if (!DRIVE_ID.test(driveFileId || "")) fail("STORAGE_REFERENCE_UNBOUND", 503);
    const storage = await storageFor(profile, storageConnectionId || artifact.storageConnectionId);
    const placement = await placementFor(profile, storage);
    const folderId = await storage.ensureGeneratedPdfHistoryFolder({ ...scope, parentId: placement.primary.folderId });
    const expected = fileProperties(scope, artifact, id(storage.storageConnectionId), "version");
    let file;
    try { file = await storage.getFileMetadata(driveFileId); }
    catch (error) { if (error?.code !== "STORAGE_NOT_FOUND") throw error; }
    if (!file) {
      try {
        await storage.uploadFile({ fileId: driveFileId, folderId, name: `Filled Onboarding Form - ${id(artifact._id || artifact.id)}.pdf`,
          mimeType: PDF_MIME, bytes, appProperties: expected });
      } catch (error) {
        // Confirm an ambiguous timeout/create conflict at the persisted ID.
        // A missing/mismatched item retains the caller's migration bytes.
        const failure = safeStorageError(error);
        try { file = await storage.getFileMetadata(driveFileId); } catch { throw failure; }
      }
      file ||= await storage.getFileMetadata(driveFileId);
    }
    assertOwnership(file, expected, { folderId, fileId: driveFileId });assertContent(file, artifact, md5Checksum);
    await readVerifiedBytes(storage, driveFileId, artifact);
    return { storageProvider: "google-drive", storageConnectionId: id(storage.storageConnectionId), driveFileId,
      driveFolderId: folderId, md5Checksum };
  };
  const openDrivePdfVersion = async ({ profile, artifact, range }) => {
    await getDrivePdfVersionMetadata({ profile, artifact });
    const storage = await storageFor(profile, artifact.storageConnectionId);
    return storage.getFileStream(artifact.driveFileId, range);
  };
  const publishDrivePdfCurrent = async ({ profile, artifact, currentDriveFileId, storageConnectionId, bytes, assertCurrent }) => {
    const scope = scopeFor(profile, artifact);
    if (!DRIVE_ID.test(currentDriveFileId || "")) fail("STORAGE_REFERENCE_UNBOUND", 503);
    if (assertCurrent) await assertCurrent();
    const storage = await storageFor(profile, storageConnectionId || artifact.storageConnectionId);
    const placement = await placementFor(profile, storage);
    const expected = fileProperties(scope, artifact, id(storage.storageConnectionId), "current");
    let file;
    try { file = await storage.getFileMetadata(currentDriveFileId); }
    catch (error) { if (error?.code !== "STORAGE_NOT_FOUND") throw error; }
    if (file) assertOwnership(file, expected, { exactVersion: false, fileId: currentDriveFileId });
    if (file && file.name === "Filled Onboarding Form.pdf" && file.parents?.includes(placement.primary.folderId)
      && Object.entries(expected).every(([key, value]) => file.appProperties?.[key] === value)) {
      let contentMatches = false;
      try { assertContent(file, artifact, artifact.md5Checksum);contentMatches = true; }
      catch (error) { if (!["STORAGE_CONTENT_CONFLICT", "STORAGE_CONTENT_UNVERIFIED"].includes(error.code)) throw error; }
      if (contentMatches) {
        // A previously verified edition needs provider metadata only. In
        // particular, ordinary HEAD requests must not download either PDF.
        await getDrivePdfVersionMetadata({ profile, artifact });
        if (assertCurrent) await assertCurrent();
        return { storageProvider: "google-drive", storageConnectionId: id(storage.storageConnectionId),
          driveFileId: currentDriveFileId, driveFolderId: placement.primary.folderId, md5Checksum: file.md5Checksum || artifact.md5Checksum };
      }
    }
    const body = bytes || (await verifyDrivePdfVersion({ profile, artifact })).bytes;
    const md5Checksum = validateBytes(body, artifact);
    if (assertCurrent) await assertCurrent();
    try {
      if (!file) await storage.uploadFile({ fileId: currentDriveFileId, folderId: placement.primary.folderId,
        name: "Filled Onboarding Form.pdf", mimeType: PDF_MIME, bytes: body, appProperties: expected });
      else if (file.appProperties?.artifactId !== id(artifact._id || artifact.id)
        || file.appProperties?.fingerprint !== artifact.fingerprint || file.appProperties?.sha256 !== artifact.sha256
        || Number(file.size) !== artifact.sizeBytes || (file.md5Checksum && file.md5Checksum !== md5Checksum)
        || (file.sha256Checksum && file.sha256Checksum !== artifact.sha256)) {
        await storage.replaceFile({ fileId: currentDriveFileId, name: "Filled Onboarding Form.pdf", mimeType: PDF_MIME,
          bytes: body, appProperties: expected });
      }
    } catch (error) {
      const failure = safeStorageError(error);
      try {
        file = await storage.getFileMetadata(currentDriveFileId);
        if (assertCurrent) await assertCurrent();
        assertOwnership(file, expected, { fileId: currentDriveFileId });assertContent(file, artifact, md5Checksum);
      } catch { throw failure; }
    }
    file = await storage.getFileMetadata(currentDriveFileId);
    assertOwnership(file, expected, { fileId: currentDriveFileId });assertContent(file, artifact, md5Checksum);
    if (!file.parents?.includes(placement.primary.folderId) || file.name !== "Filled Onboarding Form.pdf") {
      if (assertCurrent) await assertCurrent();
      file = await storage.moveFile({ fileId: currentDriveFileId, folderId: placement.primary.folderId, name: "Filled Onboarding Form.pdf" });
      assertOwnership(file, expected, { folderId: placement.primary.folderId, fileId: currentDriveFileId });
    }
    await readVerifiedBytes(storage, currentDriveFileId, artifact);
    if (assertCurrent) await assertCurrent();
    return { storageProvider: "google-drive", storageConnectionId: id(storage.storageConnectionId),
      driveFileId: currentDriveFileId, driveFolderId: placement.primary.folderId, md5Checksum };
  };
  const deleteDrivePdfCurrent = async ({ profile, currentDriveFileId, storageConnectionId, assertCurrent }) => {
    const scope = scopeFor(profile);
    if (!DRIVE_ID.test(currentDriveFileId || "")) fail("STORAGE_REFERENCE_UNBOUND", 503);
    if (assertCurrent) await assertCurrent();
    const storage = await storageFor(profile, storageConnectionId);
    let file;
    try { file = await storage.getFileMetadata(currentDriveFileId); }
    catch (error) {
      if (error?.code !== "STORAGE_NOT_FOUND") throw error;
      if (assertCurrent) await assertCurrent();
      return { deleted: true };
    }
    assertOwnership(file, { ...scope, storageConnectionId: id(storage.storageConnectionId), generatedKind: KIND, pdfRole: "current" },
      { fileId: currentDriveFileId });
    if (assertCurrent) await assertCurrent();
    await storage.deleteFile(currentDriveFileId);
    if (assertCurrent) await assertCurrent();
    return { deleted: true };
  };
  return { allocateDrivePdfIds, stageDrivePdfVersion, verifyDrivePdfVersion, getDrivePdfVersionMetadata, getDrivePdfCurrentMetadata,
    openDrivePdfVersion, publishDrivePdfCurrent, deleteDrivePdfCurrent };
}

const storage = createDrivePdfStorage();
export const allocateDrivePdfIds = (input) => storage.allocateDrivePdfIds(input);
export const stageDrivePdfVersion = (input) => storage.stageDrivePdfVersion(input);
export const verifyDrivePdfVersion = (input) => storage.verifyDrivePdfVersion(input);
export const getDrivePdfVersionMetadata = (input) => storage.getDrivePdfVersionMetadata(input);
export const getDrivePdfCurrentMetadata = (input) => storage.getDrivePdfCurrentMetadata(input);
export const openDrivePdfVersion = (input) => storage.openDrivePdfVersion(input);
export const publishDrivePdfCurrent = (input) => storage.publishDrivePdfCurrent(input);
export const deleteDrivePdfCurrent = (input) => storage.deleteDrivePdfCurrent(input);
