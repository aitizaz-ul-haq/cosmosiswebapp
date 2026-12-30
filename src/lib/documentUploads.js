import mongoose from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { connectToDatabase } from "@/lib/mongodb";
import { documentFilename, documentMime, validDocumentSize } from "@/lib/documentStorage";
import { DOCUMENT_UPLOAD_HELP, MAX_DOCUMENT_BYTES } from "@/lib/documentUploadRules";
import { normalizeClientDocuments } from "@/lib/clientDocuments";
import { clientOnboardingEditable } from "@/lib/clientOnboardingAccess";
import { assertInternalNotificationCapacity, createInternalNotificationEvent } from "@/lib/internalNotificationEvents";
import { normalizeDocumentCategory } from "@/lib/storage/documentCategories";
import { getDriveStorage, StorageError } from "@/lib/storage/googleDriveStorage";
import { resolveDocumentPlacement, synchronizeClientDocumentPlacement } from "@/lib/storage/documentPlacement";
import ClientProfile from "@/models/ClientProfile";
import DocumentUploadSession from "@/models/DocumentUploadSession";
import User from "@/models/User";

// Each request stays below Vercel's default 4.5 MB limit. Drive requires
// non-final chunks to be multiples of 256 KiB; 3 MiB is twelve such blocks.
export const MAX_UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;
const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;
const LEASE_MS = 5 * 60 * 1000;
const PURGE_MS = 7 * 24 * 60 * 60 * 1000;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const SHA256 = /^[a-f\d]{64}$/i;
const MIME_BY_EXTENSION = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", txt: "text/plain" };
const PROFILE_FIELDS = "_id userId companyId companyName assignedToUserId sharedWithUserIds status documents.uploads documents.history documents.driveLayoutPending onboardingForms.completedSnapshot.submittedAt +internalNotificationEvents";

export class DocumentUploadError extends Error {
  constructor(message, status = 400, code = "UPLOAD_INVALID", retryable = false, details = {}) {
    super(message);
    this.name = "DocumentUploadError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export function documentUploadFailure(error) {
  if (error instanceof DocumentUploadError || error instanceof StorageError) {
    return { status: error.status, body: { error: error.message, code: error.code, retryable: error.retryable,
      ...(error instanceof DocumentUploadError ? error.details : {}) } };
  }
  // Driver and upstream error objects can contain credentials or private URLs.
  // Keep the public response and logs independent of their raw contents.
  console.error("Document upload request failed.");
  return { status: 503, body: { error: "Unable to upload the document. Please try again.", code: "UPLOAD_RETRY", retryable: true } };
}

function fail(message, status = 400, code, retryable = false, details) {
  throw new DocumentUploadError(message, status, code, retryable, details);
}

export async function readUploadBody(req, limit = MAX_UPLOAD_CHUNK_BYTES) {
  const declared = Number(req.headers.get("content-length"));
  if (declared > limit) fail("This upload request is too large. Please choose the file again.", 413, "UPLOAD_CHUNK_TOO_LARGE");
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel().catch(() => {});
        fail("This upload request is too large. Please choose the file again.", 413, "UPLOAD_CHUNK_TOO_LARGE");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}

export function parseUploadRange(header, byteLength) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header || "");
  if (!match) fail("Invalid upload range. Please choose the file again.");
  const [start, end, total] = match.slice(1).map(Number);
  if (![start, end, total].every(Number.isSafeInteger) || start < 0 || end < start || end >= total
    || end - start + 1 !== byteLength || !validDocumentSize(total) || byteLength > MAX_UPLOAD_CHUNK_BYTES
    || (end + 1 < total && byteLength % (256 * 1024) !== 0)) {
    fail("Invalid upload range. Please choose the file again.");
  }
  return { start, total };
}

function inputDetails(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("Choose a document to upload.");
  if (typeof input.uploadId !== "string" || !UUID.test(input.uploadId)) fail("Invalid upload request. Choose the file again.");
  if (!validDocumentSize(input.sizeBytes)) fail(input.sizeBytes === 0 ? "Empty files cannot be uploaded." : DOCUMENT_UPLOAD_HELP, input.sizeBytes > MAX_DOCUMENT_BYTES ? 413 : 400);
  if (typeof input.name !== "string" || input.name.length > 1024) fail("Choose a document with a valid filename.");
  const name = documentFilename(input.name);
  const extension = /\.([a-z\d]+)$/i.exec(name)?.[1].toLowerCase();
  const mimeType = MIME_BY_EXTENSION[extension];
  if (!mimeType) fail(`This document type could not be verified. ${DOCUMENT_UPLOAD_HELP}`);
  if (typeof input.sha256 !== "string" || !SHA256.test(input.sha256)) fail("Invalid upload verification. Choose the file again.");
  const category = normalizeDocumentCategory(input.category);
  if (!category) fail("Choose a valid document category.");
  if (input.replaceStorageId != null && (typeof input.replaceStorageId !== "string" || !OBJECT_ID.test(input.replaceStorageId))) fail("Invalid document replacement.");
  return { uploadId: input.uploadId.toLowerCase(), name, sizeBytes: input.sizeBytes,
    expectedSha256: input.sha256.toLowerCase(), mimeType, category,
    replaceStorageId: input.replaceStorageId ? input.replaceStorageId.toLowerCase() : null };
}

async function clientProfile(user, requireOngoing = true) {
  if (user?.role !== "client" || !OBJECT_ID.test(user.id || "") || !OBJECT_ID.test(user.companyId || "")) fail("Forbidden", 403);
  await connectToDatabase();
  const account = await User.findOne({ _id: user.id, companyId: user.companyId, role: "client", isActive: { $ne: false } }).select("_id").lean();
  if (!account) fail("Your client account is unavailable.", 403);
  const profile = await ClientProfile.findOne({ userId: user.id, companyId: user.companyId }).select(PROFILE_FIELDS).lean();
  if (!profile) fail("Client profile not found.", 404);
  if (requireOngoing && !clientOnboardingEditable(profile)) fail("Document uploads are available while your onboarding is in progress.", 409, "ONBOARDING_PAUSED");
  return profile;
}

const uploads = (profile) => profile?.documents?.uploads || [];
const version = (upload) => Number.isSafeInteger(upload?.version) && upload.version >= 1 ? upload.version : 1;
const uploadedById = (profile, uploadId) => uploads(profile).find((upload) => upload.uploadId === uploadId);
const sessionOwner = (user, id) => ({ _id: id, companyId: user.companyId, userId: user.id });
async function storageForSession(session) {
  if (!OBJECT_ID.test(String(session.storageConnectionId || ""))) throw new StorageError("STORAGE_REFERENCE_UNBOUND", "This upload's company storage reference is unavailable. Please select the file again.", 503);
  return getDriveStorage({ companyId: String(session.companyId), storageConnectionId: String(session.storageConnectionId) });
}

async function completedResponse(profile, upload) {
  let current = profile;
  let storageSyncPending = false;
  if (profile.documents?.driveLayoutPending !== false) {
    try {
      const placement = await synchronizeClientDocumentPlacement(String(profile._id));
      storageSyncPending = Boolean(placement?.deferred || placement?.failed);
      current = await ClientProfile.findOne({ _id: profile._id, companyId: profile.companyId, userId: profile.userId }).select(PROFILE_FIELDS).lean() || profile;
    } catch {
      // The upload is already committed. Its pending layout marker is durable;
      // a mirror outage must not turn it into a second upload on the next retry.
      storageSyncPending = true;
    }
  }
  const data = normalizeClientDocuments(current);
  return { complete: true, document: data.documents.find((document) => document.url === upload.url),
    documents: data.documents, documentCount: data.documentCount, totalSizeBytes: data.totalSizeBytes,
    knownSizeBytes: data.knownSizeBytes, unknownSizeCount: data.unknownSizeCount, storageSyncPending };
}

function sessionResponse(session) {
  return { uploadSessionId: String(session._id), complete: false,
    nextOffset: session.receivedBytes || 0, chunkSize: MAX_UPLOAD_CHUNK_BYTES };
}

function assertMatchingUpload(upload, expected) {
  if (upload.sha256 !== expected.expectedSha256 || (upload.sizeBytes != null && upload.sizeBytes !== expected.sizeBytes)) {
    fail("This upload request belongs to another file. Choose your file again.", 409, "UPLOAD_CONFLICT");
  }
}

async function loadSession(user, id, profile) {
  if (!OBJECT_ID.test(id || "")) fail("Invalid upload session.");
  const session = await DocumentUploadSession.findOne(sessionOwner(user, id)).select("+sessionUrl +leaseToken").lean();
  if (!session || String(session.profileId) !== String(profile._id)) fail("Upload session not found.", 404);
  return session;
}

async function setSession(session, changes, unset = {}) {
  const result = await DocumentUploadSession.updateOne({ _id: session._id, leaseToken: session.leaseToken },
    { $set: changes, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  if (result.matchedCount === 0) fail("This upload is already being processed. Please retry shortly.", 409, "UPLOAD_BUSY", true);
  Object.assign(session, changes);
  Object.keys(unset).forEach((key) => { delete session[key]; });
}

async function withLease(user, session, work) {
  const now = new Date();
  const token = randomUUID();
  const leased = await DocumentUploadSession.findOneAndUpdate({ ...sessionOwner(user, session._id),
    $or: [{ leaseUntil: { $lte: now } }, { leaseUntil: null }, { leaseUntil: { $exists: false } }] },
  { $set: { leaseToken: token, leaseUntil: new Date(now.getTime() + LEASE_MS) } }, { new: true }).select("+sessionUrl +leaseToken").lean();
  if (!leased) fail("This upload is already being processed. Please retry shortly.", 409, "UPLOAD_BUSY", true);
  try {
    return await work(leased);
  } finally {
    await DocumentUploadSession.updateOne({ _id: leased._id, leaseToken: token },
      { $unset: { leaseToken: 1, leaseUntil: 1 } }).catch(() => {});
  }
}

async function recordCompleted(session) {
  // If this state write fails, the profile is still authoritative. The durable
  // session retains the preallocated file ID for reconciliation on the next visit.
  await setSession(session, { status: "completed", receivedBytes: session.sizeBytes, completedAt: new Date(), errorCode: "",
    ...(!session.replacedDriveFileId ? { purgeAt: new Date(Date.now() + PURGE_MS) } : {}) }, { sessionUrl: 1 }).catch(() => {});
}

async function latestProfile(user, session) {
  return ClientProfile.findOne({ _id: session.profileId, userId: user.id, companyId: user.companyId }).select(PROFILE_FIELDS).lean();
}

async function cleanupFile(user, session, finalStatus = "failed", errorCode = "UPLOAD_FAILED") {
  // A failed acknowledgement can hide a committed database write. Never delete
  // the Drive file until a fresh authoritative read proves it is unattached.
  try {
    const profile = await latestProfile(user, session);
    const attached = uploads(profile).find((upload) => String(upload.storageId) === String(session.storageId));
    if (attached) {
      await recordCompleted(session);
      return completedResponse(profile, attached);
    }
    if (session.driveFileId) {
      const storage = await storageForSession(session);
      let file;
      try { file = await storage.getFileMetadata(session.driveFileId); }
      catch (error) { if (error.code !== "STORAGE_NOT_FOUND") throw error; }
      if (file) {
        const binding = { companyId: String(session.companyId), clientId: String(session.userId), profileId: String(session.profileId), storageId: String(session.storageId) };
        if (Object.entries(binding).some(([key, value]) => file.appProperties?.[key] !== value)
          || (file.appProperties?.storageConnectionId && file.appProperties.storageConnectionId !== String(session.storageConnectionId))) {
          throw new StorageError("STORAGE_REFERENCE_CONFLICT", "The upload's private storage ownership must be verified before cleanup.", 503);
        }
        await storage.deleteFile(session.driveFileId);
      }
    }
    await setSession(session, { status: finalStatus, errorCode, purgeAt: new Date(Date.now() + PURGE_MS) }, { sessionUrl: 1 });
  } catch {
    await setSession(session, { status: "cleanup_pending", errorCode }, { purgeAt: 1 }).catch(() => {});
  }
  return null;
}

async function assertUsable(user, session) {
  if (session.status === "completed") {
    const profile = await latestProfile(user, session);
    const attached = uploadedById(profile, session.uploadId);
    if (attached) return completedResponse(profile, attached);
    fail("This document has already been replaced or removed. Choose the file again.", 410, "UPLOAD_SESSION_EXPIRED");
  }
  if (["cancelled", "failed", "cleanup_pending"].includes(session.status)) fail("This upload could not be resumed. Choose the file again.", 410, "UPLOAD_SESSION_EXPIRED");
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    const completed = await cleanupFile(user, session, "cancelled", "UPLOAD_SESSION_EXPIRED");
    if (completed) return completed;
    fail("This upload expired. Choose the file again.", 410, "UPLOAD_SESSION_EXPIRED");
  }
  return null;
}

async function startSession(session) {
  if (session.sessionUrl) return;
  const storage = await storageForSession(session);
  const profile = await clientProfile({ id: String(session.userId), companyId: String(session.companyId), role: "client" });
  const placement = await resolveDocumentPlacement(profile, { storageConnectionId: session.storageConnectionId, category: session.category });
  const folderId = session.driveFolderId || placement.primary.folderId || await storage.ensureClientFolder(placement.primary);
  const fileId = session.driveFileId || await storage.generateFileId();
  // Persist both IDs before initiating remote work, so even a lost session URL
  // leaves a durable reconciliation key without any client-visible capability.
  await setSession(session, { driveFolderId: folderId, driveFileId: fileId, driveManagerId: session.driveManagerId || placement.primary.managerId });
  const result = await storage.startResumableUpload({ fileId, folderId, name: session.name, mimeType: session.mimeType,
    sizeBytes: session.sizeBytes, appProperties: { companyId: String(session.companyId), clientId: String(session.userId),
      profileId: String(session.profileId), uploadId: session.uploadId, storageId: String(session.storageId), category: session.category,
      storageConnectionId: String(session.storageConnectionId) } });
  await setSession(session, { sessionUrl: result.sessionUrl, status: "uploading", receivedBytes: 0 });
}

async function verifiedRemoteBytes(session) {
  const storage = await storageForSession(session);
  const metadata = await storage.getFileMetadata(session.driveFileId);
  const binding = { companyId: String(session.companyId), clientId: String(session.userId), profileId: String(session.profileId),
    uploadId: session.uploadId, storageId: String(session.storageId), category: session.category };
  if (metadata.trashed || metadata.id !== session.driveFileId || Number(metadata.size) !== session.sizeBytes
    || metadata.mimeType !== session.mimeType || !Array.isArray(metadata.parents) || !metadata.parents.includes(session.driveFolderId)
    || Object.entries(binding).some(([key, value]) => metadata.appProperties?.[key] !== value)
    || (metadata.appProperties?.storageConnectionId && metadata.appProperties.storageConnectionId !== String(session.storageConnectionId))) fail("The uploaded document could not be verified. Choose the file again.");
  const stream = await storage.getFileStream(session.driveFileId);
  const chunks = [];
  let length = 0;
  try {
    for await (const chunk of stream) {
      length += chunk.length;
      if (length > session.sizeBytes || length > MAX_DOCUMENT_BYTES) fail("The uploaded document is too large.", 413);
      chunks.push(Buffer.from(chunk));
    }
  } finally {
    stream.destroy?.();
  }
  const bytes = Buffer.concat(chunks, length);
  const mimeType = documentMime(bytes, session.name);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (length !== session.sizeBytes || !mimeType || mimeType !== session.mimeType || sha256 !== session.expectedSha256) {
    fail(`This document type or content could not be verified. ${DOCUMENT_UPLOAD_HELP}`, 400, "UPLOAD_CONTENT_INVALID");
  }
  return { mimeType, sha256 };
}

async function finalizeSession(user, session) {
  let profile = await clientProfile(user);
  const already = uploadedById(profile, session.uploadId);
  if (already) {
    assertMatchingUpload(already, session);
    await recordCompleted(session);
    return completedResponse(profile, already);
  }
  await setSession(session, { status: "validating", receivedBytes: session.sizeBytes });
  let verified;
  try {
    verified = await verifiedRemoteBytes(session);
  } catch (error) {
    if (error instanceof DocumentUploadError && !error.retryable) await cleanupFile(user, session, "failed", error.code);
    throw error;
  }
  // Recheck authorization after remote validation; a paused onboarding must not
  // gain a new document while the Drive stream was in flight.
  profile = await clientProfile(user);
  const replacement = session.replaceStorageId
    ? uploads(profile).find((upload) => String(upload.storageId) === String(session.replaceStorageId)) : null;
  if (session.replaceStorageId && (!replacement || version(replacement) !== session.replaceVersion)) {
    await cleanupFile(user, session, "failed", "UPLOAD_CONFLICT");
    fail("This document changed while it was being replaced. Refresh and try again.", 409, "UPLOAD_CONFLICT");
  }
  const upload = { label: session.name, originalName: session.name,
    url: `/api/client-documents/file/${session.storageId}`, storageId: session.storageId,
    storageProvider: "google-drive", storageConnectionId: session.storageConnectionId, driveFileId: session.driveFileId, driveFolderId: session.driveFolderId,
    driveManagerId: session.driveManagerId || null,
    mimeType: verified.mimeType, sizeBytes: session.sizeBytes, uploadedAt: new Date(), uploadId: session.uploadId,
    sha256: verified.sha256, companyId: session.companyId, clientId: session.userId, category: session.category,
    uploadedBy: session.userId, status: "uploaded", version: replacement ? version(replacement) + 1 : 1 };
  const account = await User.findOne({ _id: session.userId, companyId: session.companyId, role: "client" }).select("_id fullName username").lean();
  const activity = createInternalNotificationEvent({ type: "document_uploaded",
    actor: { id: String(session.userId), role: "client", fullName: account?.fullName, username: account?.username },
    recipientId: profile.assignedToUserId, clientName: account?.fullName || account?.username || "",
    details: { documentName: session.name, category: session.category, storageId: String(session.storageId), uploadId: session.uploadId },
  }, upload.uploadedAt);
  try { assertInternalNotificationCapacity(profile.internalNotificationEvents || [], [activity]); }
  catch (error) {
    const recovered = await cleanupFile(user, session, "failed", error.code);
    if (recovered) return recovered;
    fail(error.message, error.status, error.code);
  }
  const query = { _id: session.profileId, userId: user.id, companyId: user.companyId, status: "ongoing", "onboardingForms.completedSnapshot.submittedAt": null, "documents.uploads.uploadId": { $ne: session.uploadId },
    assignedToUserId: profile.assignedToUserId || null };
  // All activity writers append immutable events. Match the observed count so
  // a concurrent append cannot exceed the capacity checked above.
  if (activity) query.$and = [(profile.internalNotificationEvents || []).length
    ? { internalNotificationEvents: { $size: profile.internalNotificationEvents.length } }
    : { $or: [{ internalNotificationEvents: null }, { internalNotificationEvents: { $size: 0 } }] }];
  let update = { $push: { "documents.uploads": upload }, $set: { "documents.driveLayoutPending": true } };
  if (replacement) {
    query["documents.uploads"] = { $elemMatch: { storageId: session.replaceStorageId,
      ...(replacement.version == null ? { $or: [{ version: { $exists: false } }, { version: null }, { version: 1 }] } : { version: session.replaceVersion }) } };
    update = { $set: { "documents.uploads.$": upload, "documents.driveLayoutPending": true }, $push: { "documents.history": replacement } };
    await setSession(session, { replacedDriveFileId: replacement.storageProvider === "google-drive" ? replacement.driveFileId || "" : "",
      replacedStorageConnectionId: replacement.storageProvider === "google-drive" ? replacement.storageConnectionId : null });
  }
  if (activity) update.$push.internalNotificationEvents = activity;
  try {
    const updated = await ClientProfile.findOneAndUpdate(query, update, { new: true, runValidators: true }).select(PROFILE_FIELDS).lean();
    if (!updated) {
      const latest = await latestProfile(user, session);
      const duplicate = uploadedById(latest, session.uploadId);
      if (duplicate) {
        assertMatchingUpload(duplicate, session);
        await recordCompleted(session);
        return completedResponse(latest, duplicate);
      }
      await cleanupFile(user, session, "failed", "UPLOAD_CONFLICT");
      fail("Your onboarding details changed. Refresh and try again.", 409, "UPLOAD_CONFLICT");
    }
    await recordCompleted(session);
    return completedResponse(updated, upload);
  } catch (error) {
    if (error instanceof DocumentUploadError) throw error;
    const recovered = await cleanupFile(user, session, "failed", "DATABASE_WRITE_FAILED");
    if (recovered) return recovered;
    fail("The document could not be saved. Please retry shortly.", 503, "UPLOAD_SAVE_FAILED", true);
  }
}

async function remoteStatus(user, session) {
  await startSession(session);
  const storage = await storageForSession(session);
  let state;
  try {
    state = await storage.getUploadStatus({ sessionUrl: session.sessionUrl, total: session.sizeBytes });
  } catch (error) {
    // The completed file has a preallocated identity even if Drive expires the
    // resumable capability after a successful but unacknowledged final request.
    if (error?.code === "UPLOAD_SESSION_EXPIRED") {
      try {
        const metadata = await storage.getFileMetadata(session.driveFileId);
        if (Number(metadata.size) === session.sizeBytes && !metadata.trashed) return finalizeSession(user, session);
      } catch (lookupError) {
        if (lookupError?.code !== "STORAGE_NOT_FOUND") throw lookupError;
      }
      await cleanupFile(user, session, "cancelled", "UPLOAD_SESSION_EXPIRED");
    }
    throw error;
  }
  if (state.complete) return finalizeSession(user, session);
  if (!Number.isSafeInteger(state.nextOffset) || state.nextOffset < 0 || state.nextOffset >= session.sizeBytes) fail("The upload progress could not be verified. Please retry.", 503, "UPLOAD_RETRY", true);
  await setSession(session, { status: "uploading", receivedBytes: state.nextOffset });
  return sessionResponse(session);
}

export async function initializeDocumentUpload(user, input) {
  const details = inputDetails(input);
  const profile = await clientProfile(user);
  const already = uploadedById(profile, details.uploadId);
  if (already) { assertMatchingUpload(already, details); return completedResponse(profile, already); }
  const replacement = details.replaceStorageId ? uploads(profile).find((upload) => String(upload.storageId) === details.replaceStorageId) : null;
  if (details.replaceStorageId && !replacement) fail("Document to replace not found.", 404);
  const identity = { companyId: user.companyId, userId: user.id, uploadId: details.uploadId };
  await DocumentUploadSession.init();
  let session = await DocumentUploadSession.findOne(identity).select("+sessionUrl +leaseToken").lean();
  if (!session) {
    const storage = await getDriveStorage({ companyId: user.companyId });
    if (replacement?.storageProvider === "google-drive" && String(replacement.storageConnectionId || "") !== storage.storageConnectionId) {
      throw new StorageError("STORAGE_MIGRATION_REQUIRED", "This document belongs to a different storage connection. An explicit storage migration is required before replacement.", 409);
    }
    try {
      session = await DocumentUploadSession.findOneAndUpdate(identity, { $setOnInsert: { ...identity, ...details,
      storageConnectionId: storage.storageConnectionId,
      profileId: profile._id, storageId: new mongoose.Types.ObjectId(), replaceVersion: replacement ? version(replacement) : null,
      status: "initializing", receivedBytes: 0, expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS) } },
      { upsert: true, new: true, runValidators: true }).select("+sessionUrl +leaseToken").lean();
    } catch (error) {
      if (error?.code !== 11000) throw error;
      session = await DocumentUploadSession.findOne(identity).select("+sessionUrl +leaseToken").lean();
    }
  }
  if (!session || String(session.profileId) !== String(profile._id)) fail("Upload session unavailable. Please retry.", 503, "UPLOAD_RETRY", true);
  if (session.name !== details.name || session.sizeBytes !== details.sizeBytes || session.expectedSha256 !== details.expectedSha256
    || session.category !== details.category || String(session.replaceStorageId || "") !== String(details.replaceStorageId || "")) {
    fail("This upload request belongs to another file. Choose your file again.", 409, "UPLOAD_CONFLICT");
  }
  return withLease(user, session, async (current) => {
    const done = await assertUsable(user, current);
    return done || remoteStatus(user, current);
  });
}

export async function getDocumentUploadStatus(user, id) {
  const profile = await clientProfile(user);
  const session = await loadSession(user, id, profile);
  const already = uploadedById(profile, session.uploadId);
  if (already) { assertMatchingUpload(already, session); return completedResponse(profile, already); }
  return withLease(user, session, async (current) => {
    const done = await assertUsable(user, current);
    return done || remoteStatus(user, current);
  });
}

export async function receiveDocumentChunk(user, id, { bytes, start, total }) {
  const profile = await clientProfile(user);
  const session = await loadSession(user, id, profile);
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_UPLOAD_CHUNK_BYTES || total !== session.sizeBytes
    || !Number.isSafeInteger(start) || start < 0 || start + bytes.length > total
    || (start + bytes.length < total && bytes.length % (256 * 1024) !== 0)) fail("Invalid upload range. Please choose the file again.");
  const already = uploadedById(profile, session.uploadId);
  if (already) { assertMatchingUpload(already, session); return completedResponse(profile, already); }
  return withLease(user, session, async (current) => {
    const done = await assertUsable(user, current);
    if (done) return done;
    const status = await remoteStatus(user, current);
    if (status.complete) return status;
    if (start !== current.receivedBytes) {
      if (start + bytes.length <= current.receivedBytes) return sessionResponse(current);
      fail("Upload progress changed. Resuming from the saved position.", 409, "UPLOAD_OFFSET", true, { nextOffset: current.receivedBytes });
    }
    if (start === 0 && current.mimeType !== "text/plain" && documentMime(bytes, current.name) !== current.mimeType) {
      await cleanupFile(user, current, "failed", "UPLOAD_CONTENT_INVALID");
      fail(`This document type could not be verified. ${DOCUMENT_UPLOAD_HELP}`, 400, "UPLOAD_CONTENT_INVALID");
    }
    let state;
    try {
      state = await (await storageForSession(current)).uploadChunk({ sessionUrl: current.sessionUrl, bytes, start, total });
    } catch (error) {
      if (error?.retryable) return remoteStatus(user, current);
      throw error;
    }
    if (state.complete) return finalizeSession(user, current);
    if (!Number.isSafeInteger(state.nextOffset) || state.nextOffset <= start || state.nextOffset > start + bytes.length || state.nextOffset >= total) fail("The upload progress could not be verified. Please retry.", 503, "UPLOAD_RETRY", true);
    await setSession(current, { status: "uploading", receivedBytes: state.nextOffset });
    return sessionResponse(current);
  });
}

export async function cancelDocumentUpload(user, id) {
  const profile = await clientProfile(user, false);
  const session = await loadSession(user, id, profile);
  if (session.status === "completed" || uploadedById(profile, session.uploadId)) fail("This document has already been saved.", 409, "UPLOAD_ALREADY_SAVED");
  return withLease(user, session, async (current) => {
    const completed = await cleanupFile(user, current, "cancelled", "UPLOAD_CANCELLED");
    if (completed) fail("This document has already been saved.", 409, "UPLOAD_ALREADY_SAVED");
    if (current.status === "cleanup_pending") fail("The upload could not be cancelled yet. Please retry.", 503, "UPLOAD_RETRY", true);
    return { cancelled: true };
  });
}

export async function uploadSmallDocument(user, { bytes, name, uploadId, category, replaceStorageId }) {
  if (!Buffer.isBuffer(bytes) || !validDocumentSize(bytes.length) || bytes.length > MAX_UPLOAD_CHUNK_BYTES) fail(DOCUMENT_UPLOAD_HELP, bytes?.length > MAX_UPLOAD_CHUNK_BYTES ? 413 : 400);
  const filename = documentFilename(name);
  if (!documentMime(bytes, filename)) fail(`This document type could not be verified. ${DOCUMENT_UPLOAD_HELP}`);
  const body = await initializeDocumentUpload(user, { name: filename, sizeBytes: bytes.length,
    uploadId: uploadId ?? randomUUID(), sha256: createHash("sha256").update(bytes).digest("hex"), category, replaceStorageId });
  if (body.complete) return body;
  return receiveDocumentChunk(user, body.uploadSessionId, { bytes: bytes.subarray(body.nextOffset), start: body.nextOffset, total: bytes.length });
}
