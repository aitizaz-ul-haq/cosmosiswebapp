import { randomUUID } from "node:crypto";
import { connectToDatabase } from "@/lib/mongodb";
import ClientProfile from "@/models/ClientProfile";
import Company from "@/models/Company";
import User from "@/models/User";
import StorageReplica from "@/models/StorageReplica";
import { getDriveStorage, StorageError, safeStorageError } from "./googleDriveStorage";

const ID = /^[a-f\d]{24}$/i;
const LEASE_MS = 5 * 60000;
const PROFILE_FIELDS = "_id companyId companyName userId assignedToUserId sharedWithUserIds documents.uploads storagePlacement documents.driveLayoutPending documents.driveLayoutCheckedAt";
const idOf = (value) => String(value?._id || value || "");
const activeUploads = (profile) => profile?.documents?.uploads || [];
const driveUploads = (profile) => activeUploads(profile).filter((upload) => upload.storageProvider === "google-drive" && upload.driveFileId);
const availableLease = (field, now = new Date()) => ({ $or: [{ [field]: null }, { [field]: { $exists: false } }, { [field]: { $lte: now } }] });
const boundedLimit = (value) => Math.min(100, Math.max(1, Number.isSafeInteger(value) ? value : 25));
const pendingError = (code = "STORAGE_PLACEMENT_CHANGED") => new StorageError(code, "Document folder organization is pending. Please try again shortly.", 503, true);

function scopeOf(profile) {
  return { _id: profile._id, companyId: profile.companyId, userId: profile.userId,
    assignedToUserId: profile.assignedToUserId, sharedWithUserIds: profile.sharedWithUserIds || [] };
}

function uploadFilter(profile, upload) {
  return { ...scopeOf(profile),
    ...(profile.storagePlacement?.leaseToken ? { "storagePlacement.leaseToken": profile.storagePlacement.leaseToken } : {}),
    "documents.uploads": { $elemMatch: {
    storageId: upload.storageId, driveFileId: upload.driveFileId,
    storageConnectionId: upload.storageConnectionId,
    ...(upload.version == null ? {} : { version: upload.version }),
  } } };
}

function sameAssignments(left, right) {
  return idOf(left?.companyId) === idOf(right?.companyId) && idOf(left?.userId) === idOf(right?.userId)
    && idOf(left?.assignedToUserId) === idOf(right?.assignedToUserId)
    && (left?.sharedWithUserIds || []).map(idOf).sort().join(":") === (right?.sharedWithUserIds || []).map(idOf).sort().join(":");
}

function sourceBinding(profile, upload) {
  return { companyId: idOf(profile.companyId), clientId: idOf(profile.userId), profileId: idOf(profile._id), storageId: idOf(upload.storageId) };
}

function assertSource(file, profile, upload) {
  const binding = sourceBinding(profile, upload);
  if (file?.id !== upload.driveFileId || file.trashed
    || Object.entries(binding).some(([key, value]) => file.appProperties?.[key] !== value)
    || (file.appProperties?.storageConnectionId && file.appProperties.storageConnectionId !== idOf(upload.storageConnectionId))) {
    throw new StorageError("STORAGE_REFERENCE_CONFLICT", "The document's private storage ownership could not be confirmed.", 503);
  }
}

function replicaBinding(row) {
  return { companyId: idOf(row.companyId), clientId: idOf(row.clientId), profileId: idOf(row.profileId), storageId: idOf(row.storageId),
    sourceDriveFileId: row.sourceDriveFileId, managerId: idOf(row.managerId), cosmosisReplica: "documents-v2", storageConnectionId: idOf(row.storageConnectionId) };
}

function assertReplica(file, row) {
  if (file?.id !== row.driveFileId || file.trashed
    || Object.entries(replicaBinding(row)).some(([key, value]) => key === "storageConnectionId" && !file.appProperties?.storageConnectionId ? false : file.appProperties?.[key] !== value)) {
    throw new StorageError("STORAGE_REFERENCE_CONFLICT", "The document copy's private storage ownership could not be confirmed.", 503);
  }
}

async function loadProfile(profileId) {
  return ClientProfile.findOne({ _id: profileId }).select(PROFILE_FIELDS).lean();
}

// Only persisted tenant/assignment/account data supplies folder names or target
// managers. Browser-provided category, names or folder IDs never choose a path.
export async function resolveDocumentPlacement(profile, { ensureFolders = true, storageConnectionId, category = "Other Documents" } = {}) {
  await connectToDatabase();
  const companyId = idOf(profile?.companyId), clientId = idOf(profile?.userId), profileId = idOf(profile?._id);
  const primaryId = idOf(profile?.assignedToUserId);
  if (![companyId, clientId, profileId, primaryId].every((id) => ID.test(id))) throw pendingError("STORAGE_ASSIGNMENT_REQUIRED");
  const managerIds = [...new Set([primaryId, ...(profile.sharedWithUserIds || []).map(idOf)].filter((id) => ID.test(id)))];
  const [company, client, managers] = await Promise.all([
    Company.findById(companyId).select("name").lean(),
    User.findOne({ _id: clientId, companyId, role: "client" }).select("_id fullName username").lean(),
    User.find({ _id: { $in: managerIds }, companyId, role: "rm", isActive: { $ne: false } }).select("_id fullName username").lean(),
  ]);
  const primary = managers.find((manager) => idOf(manager._id) === primaryId);
  if (!company || !client || !primary) throw pendingError("STORAGE_ASSIGNMENT_REQUIRED");
  const shared = managers.filter((manager) => idOf(manager._id) !== primaryId).sort((a, b) => idOf(a._id).localeCompare(idOf(b._id)));
  const companyName = company.name || profile.companyName || "Company";
  const clientName = client.fullName || client.username || "Client";
  const storage = await getDriveStorage({ companyId, storageConnectionId });
  const targets = [];
  for (const manager of storage.layoutVersion === "client-category-v1" ? [primary] : [primary, ...shared]) {
    const target = { companyId, companyName, clientId, clientName, managerId: idOf(manager._id), managerName: manager.fullName || manager.username || "Investment Manager", category };
    if (ensureFolders) target.folderId = await storage.ensureClientFolder(target);
    targets.push(target);
  }
  return { companyId, companyName, clientId, clientName, profileId, primary: targets[0], targets,
    storageConnectionId: storage.storageConnectionId, layoutVersion: storage.layoutVersion };
}

async function currentSource(profile, upload) {
  const fresh = await loadProfile(profile._id);
  if (!fresh || !sameAssignments(profile, fresh)
    || (profile.storagePlacement?.leaseToken && fresh.storagePlacement?.leaseToken !== profile.storagePlacement.leaseToken)
    || !driveUploads(fresh).some((entry) => entry.driveFileId === upload.driveFileId && idOf(entry.storageId) === idOf(upload.storageId)
      && idOf(entry.storageConnectionId) === idOf(upload.storageConnectionId))) throw pendingError();
  return fresh;
}

async function placeCanonical(profile, upload, target, storage) {
  let metadata = await storage.getFileMetadata(upload.driveFileId);
  assertSource(metadata, profile, upload);
  const observedFolderId = metadata.parents?.[0];
  if (typeof observedFolderId !== "string" || !/^[a-z\d_-]{1,200}$/i.test(observedFolderId)) throw pendingError("STORAGE_FOLDER_CONFLICT");
  const needsMove = !metadata.parents?.includes(target.folderId);
  if (needsMove || upload.driveFolderId !== target.folderId || upload.pendingDriveFolderId || idOf(upload.driveManagerId) !== target.managerId) {
    const pending = await ClientProfile.updateOne(uploadFilter(profile, upload), { $set: {
      // A prior move can succeed before its database acknowledgement is lost.
      // Keep the observed, ownership-verified source parent readable while a
      // newer assignment replaces the pending destination and moves it again.
      "documents.uploads.$.driveFolderId": observedFolderId,
      "documents.uploads.$.pendingDriveFolderId": target.folderId, "documents.driveLayoutPending": true,
    } });
    if (pending.matchedCount === 0) throw pendingError();
    if (needsMove) metadata = await storage.moveFile({ fileId: upload.driveFileId, folderId: target.folderId });
    assertSource(metadata, profile, upload);
    if (!metadata.parents?.includes(target.folderId)) throw pendingError("STORAGE_FOLDER_CONFLICT");
    const saved = await ClientProfile.updateOne(uploadFilter(profile, upload), { $set: {
      "documents.uploads.$.driveFolderId": target.folderId, "documents.uploads.$.driveManagerId": target.managerId,
    }, $unset: { "documents.uploads.$.pendingDriveFolderId": 1 } });
    if (saved.matchedCount === 0) throw pendingError();
    upload.driveFolderId = target.folderId;
    upload.driveManagerId = target.managerId;
    delete upload.pendingDriveFolderId;
  }
  return { metadata, moved: needsMove ? 1 : 0 };
}

async function claimReplica(profile, upload, target, storage) {
  const key = `${idOf(upload.storageConnectionId)}:${upload.driveFileId}:${target.managerId}`;
  await StorageReplica.init();
  let row = await StorageReplica.findOne({ sourceDriveFileId: upload.driveFileId, managerId: target.managerId, storageConnectionId: upload.storageConnectionId }).lean();
  const values = { key, sourceDriveFileId: upload.driveFileId, driveFolderId: target.folderId,
    companyId: profile.companyId, clientId: profile.userId, profileId: profile._id, storageId: upload.storageId,
    managerId: target.managerId, sourceVersion: upload.version || 1, storageConnectionId: upload.storageConnectionId };
  if (!row) {
    const driveFileId = await storage.generateFileId();
    try {
      row = await StorageReplica.findOneAndUpdate({ key }, { $setOnInsert: { ...values, driveFileId, status: "planned" } }, { upsert: true, new: true }).lean();
    } catch (error) {
      if (error?.code !== 11000) throw error;
      row = await StorageReplica.findOne({ key }).lean();
    }
  }
  if (!row) throw pendingError();
  if (idOf(row.companyId) !== idOf(profile.companyId) || idOf(row.clientId) !== idOf(profile.userId)
    || idOf(row.profileId) !== idOf(profile._id) || idOf(row.storageId) !== idOf(upload.storageId)
    || idOf(row.storageConnectionId) !== idOf(upload.storageConnectionId)) throw pendingError("STORAGE_REFERENCE_CONFLICT");
  if (row.status === "completed") {
    const driveFileId = await storage.generateFileId();
    row = await StorageReplica.findOneAndUpdate({ _id: row._id, status: "completed" }, { $set: {
      ...values, driveFileId, status: "planned", completedAt: null, errorCode: "", leaseToken: "", leaseUntil: null,
    }, $unset: { purgeAt: 1 } }, { new: true }).lean();
    if (!row) throw pendingError();
  }
  const leaseToken = randomUUID(), now = new Date();
  const leased = await StorageReplica.findOneAndUpdate({ _id: row._id, status: { $ne: "completed" }, ...availableLease("leaseUntil", now) }, {
    $set: { leaseToken, leaseUntil: new Date(now.getTime() + LEASE_MS), driveFolderId: target.folderId },
  }, { new: true }).lean();
  if (!leased) throw pendingError("STORAGE_PLACEMENT_BUSY");
  return leased;
}

async function ensureReplica(profile, upload, target, source, storage) {
  const row = await claimReplica(profile, upload, target, storage);
  const filter = { _id: row._id, leaseToken: row.leaseToken };
  let copied = false;
  try {
    await currentSource(profile, upload);
    let file;
    try { file = await storage.getFileMetadata(row.driveFileId); }
    catch (error) { if (error?.code !== "STORAGE_NOT_FOUND") throw error; }
    if (!file && row.status !== "planned") {
      // A deletion may have succeeded before its database acknowledgement was
      // lost. Settle that allocated ID before reviving a required mirror with a
      // fresh one; a permanently deleted Drive ID cannot safely be reused.
      await storage.deleteFile(row.driveFileId);
      const settled = await StorageReplica.updateOne(filter, { $set: { status: "completed", completedAt: new Date(),
        purgeAt: new Date(Date.now() + 7 * 86400000), leaseToken: "", leaseUntil: null, errorCode: "" } });
      if (settled.matchedCount === 0) throw pendingError();
      return ensureReplica(profile, upload, target, source, storage);
    }
    if (!file) {
      file = await storage.copyFile({ fileId: row.driveFileId, sourceFileId: upload.driveFileId,
        folderId: target.folderId, name: source.name, appProperties: { ...source.appProperties, ...replicaBinding(row) } });
      copied = true;
    }
    assertReplica(file, row);
    if (Number(file.size) !== Number(source.size) || file.mimeType !== source.mimeType
      || (file.md5Checksum && source.md5Checksum && file.md5Checksum !== source.md5Checksum)) throw pendingError("STORAGE_REFERENCE_CONFLICT");
    if (!file.parents?.includes(target.folderId)) {
      file = await storage.moveFile({ fileId: row.driveFileId, folderId: target.folderId });
      assertReplica(file, row);
      if (!file.parents?.includes(target.folderId)) throw pendingError("STORAGE_FOLDER_CONFLICT");
    }
    await currentSource(profile, upload);
    const updated = await StorageReplica.updateOne(filter, { $set: { status: "ready", errorCode: "", leaseToken: "", leaseUntil: null }, $inc: { attempts: 1 }, $unset: { purgeAt: 1 } });
    if (updated.matchedCount === 0) throw pendingError();
    return copied ? 1 : 0;
  } catch (error) {
    await StorageReplica.updateOne(filter, { $set: { status: "planned", errorCode: safeStorageError(error).code, leaseToken: "", leaseUntil: null }, $inc: { attempts: 1 }, $unset: { purgeAt: 1 } }).catch(() => {});
    throw error;
  }
}

async function replicaRequired(row) {
  const profile = await loadProfile(row.profileId);
  if (!profile) return false;
  if (idOf(profile.companyId) !== idOf(row.companyId) || idOf(profile.userId) !== idOf(row.clientId)) throw pendingError("STORAGE_REFERENCE_CONFLICT");
  const source = driveUploads(profile).find((upload) => upload.driveFileId === row.sourceDriveFileId && idOf(upload.storageId) === idOf(row.storageId)
    && idOf(upload.storageConnectionId) === idOf(row.storageConnectionId));
  if (!source) return false;
  // Missing/disabled primary accounts should defer deletion of otherwise valid
  // mirrors until an administrator fixes the assignment, rather than guess.
  const placement = await resolveDocumentPlacement(profile, { ensureFolders: false, storageConnectionId: row.storageConnectionId, category: source.category });
  return placement.primary.managerId !== idOf(row.managerId) && placement.targets.some((target) => target.managerId === idOf(row.managerId));
}

async function retireReplica(candidate) {
  const leaseToken = randomUUID(), now = new Date();
  const row = await StorageReplica.findOneAndUpdate({ _id: candidate._id, status: { $ne: "completed" }, ...availableLease("leaseUntil", now) }, {
    $set: { leaseToken, leaseUntil: new Date(now.getTime() + LEASE_MS) },
  }, { new: true }).lean();
  if (!row) return { removed: 0, deferred: 1, failed: 0 };
  const filter = { _id: row._id, leaseToken };
  try {
    if (!ID.test(idOf(row.storageConnectionId))) throw pendingError("STORAGE_REFERENCE_UNBOUND");
    const storage = await getDriveStorage({ companyId: idOf(row.companyId), storageConnectionId: idOf(row.storageConnectionId) });
    if (await replicaRequired(row)) {
      await StorageReplica.updateOne(filter, { $set: { leaseToken: "", leaseUntil: null } });
      return { removed: 0, deferred: 0, failed: 0 };
    }
    let file;
    try { file = await storage.getFileMetadata(row.driveFileId); }
    catch (error) { if (error?.code !== "STORAGE_NOT_FOUND") throw error; }
    if (file) {
      assertReplica(file, row);
      // Repeat the fresh profile check after remote metadata I/O.
      if (await replicaRequired(row)) {
        await StorageReplica.updateOne(filter, { $set: { leaseToken: "", leaseUntil: null } });
        return { removed: 0, deferred: 1, failed: 0 };
      }
      await storage.deleteFile(row.driveFileId);
    }
    await StorageReplica.updateOne(filter, { $set: { status: "completed", completedAt: now, purgeAt: new Date(now.getTime() + 7 * 86400000),
      errorCode: "", leaseToken: "", leaseUntil: null }, $inc: { attempts: 1 } });
    return { removed: file ? 1 : 0, deferred: 0, failed: 0 };
  } catch (error) {
    await StorageReplica.updateOne(filter, { $set: { status: "cleanup_pending", errorCode: safeStorageError(error).code, leaseToken: "", leaseUntil: null }, $inc: { attempts: 1 }, $unset: { purgeAt: 1 } }).catch(() => {});
    return { removed: 0, deferred: 0, failed: 1 };
  }
}

export async function isReplicaFileReferenced(driveFileId, { companyId, storageConnectionId } = {}) {
  await connectToDatabase();
  if (!ID.test(idOf(companyId)) || !ID.test(idOf(storageConnectionId))) throw pendingError("STORAGE_REFERENCE_UNBOUND");
  return Boolean(await StorageReplica.findOne({ driveFileId, companyId, storageConnectionId, status: { $in: ["planned", "ready", "cleanup_pending"] } }).select("_id").lean());
}

export async function queueDocumentPlacement(profileId) {
  if (!ID.test(idOf(profileId))) throw pendingError("STORAGE_INVALID_REQUEST");
  await connectToDatabase();
  return ClientProfile.updateOne({ _id: profileId }, { $set: { "documents.driveLayoutPending": true } });
}

export async function synchronizeClientDocumentPlacement(profileId) {
  await connectToDatabase();
  const result = { profileId: idOf(profileId), synced: false, pending: true, moved: 0, copied: 0, removed: 0, deferred: 0, failed: 0 };
  if (!ID.test(result.profileId)) return { ...result, failed: 1, code: "STORAGE_INVALID_REQUEST" };
  const leaseToken = randomUUID(), now = new Date();
  const profile = await ClientProfile.findOneAndUpdate({ _id: profileId, ...availableLease("storagePlacement.leaseUntil", now) }, {
    $set: { "storagePlacement.leaseToken": leaseToken, "storagePlacement.leaseUntil": new Date(now.getTime() + LEASE_MS) },
  }, { new: true }).select(PROFILE_FIELDS).lean();
  if (!profile) return { ...result, deferred: 1, code: "STORAGE_PLACEMENT_BUSY" };
  const leaseFilter = { _id: profile._id, "storagePlacement.leaseToken": leaseToken };
  try {
    const originals = driveUploads(profile);
    if (originals.length) {
      for (const upload of originals) {
        if (!ID.test(idOf(upload.storageConnectionId))) throw pendingError("STORAGE_REFERENCE_UNBOUND");
        const storage = await getDriveStorage({ companyId: idOf(profile.companyId), storageConnectionId: idOf(upload.storageConnectionId) });
        const placement = await resolveDocumentPlacement(profile, { storageConnectionId: upload.storageConnectionId, category: upload.category });
        const placed = await placeCanonical(profile, upload, placement.primary, storage);
        result.moved += placed.moved;
        for (const target of placement.targets.slice(1)) result.copied += await ensureReplica(profile, upload, target, placed.metadata, storage);
      }
    }
    const rows = await StorageReplica.find({ profileId: profile._id, status: { $ne: "completed" } }).lean();
    for (const row of rows) {
      const retired = await retireReplica(row);
      result.removed += retired.removed; result.deferred += retired.deferred; result.failed += retired.failed;
    }
    if (result.failed || result.deferred) throw pendingError();
    const stable = { ...leaseFilter, ...scopeOf(profile), "documents.uploads": { $size: activeUploads(profile).length },
      ...(originals.length ? { $and: originals.map((upload) => ({ "documents.uploads": { $elemMatch: { storageId: upload.storageId, driveFileId: upload.driveFileId, storageConnectionId: upload.storageConnectionId } } })) } : {}) };
    const completed = await ClientProfile.updateOne(stable, { $set: { "documents.driveLayoutPending": false, "documents.driveLayoutCheckedAt": new Date(),
      "documents.driveLayoutErrorCode": "", "storagePlacement.lastSyncedAt": new Date(), "storagePlacement.errorCode": "" } });
    if (completed.matchedCount === 0) throw pendingError();
    return { ...result, synced: true, pending: false };
  } catch (error) {
    const code = safeStorageError(error).code;
    await ClientProfile.updateOne(leaseFilter, { $set: { "documents.driveLayoutPending": true, "documents.driveLayoutErrorCode": code,
      "documents.driveLayoutCheckedAt": new Date(), "storagePlacement.errorCode": code } }).catch(() => {});
    return { ...result, failed: Math.max(1, result.failed), code };
  } finally {
    await ClientProfile.updateOne(leaseFilter, { $set: { "storagePlacement.leaseToken": "", "storagePlacement.leaseUntil": null } }).catch(() => {});
  }
}

// Round-robin inspection also discovers renamed managers/clients and missed
// assignment changes. Orphan replica rows survive deleted profiles for cleanup.
export async function reconcileDocumentPlacements({ limit = 25 } = {}) {
  await connectToDatabase();
  const maximum = boundedLimit(limit);
  const result = { inspected: 0, synced: 0, moved: 0, copied: 0, removed: 0, deferred: 0, failed: 0 };
  const profiles = await ClientProfile.find({ $or: [{ "documents.uploads.storageProvider": "google-drive" }, { "documents.driveLayoutPending": true }] })
    .select("_id").sort({ "documents.driveLayoutCheckedAt": 1, _id: 1 }).limit(maximum).lean();
  const visited = new Set();
  for (const profile of profiles) {
    visited.add(idOf(profile._id)); result.inspected += 1;
    const synced = await synchronizeClientDocumentPlacement(profile._id);
    if (synced.synced) result.synced += 1;
    for (const key of ["moved", "copied", "removed", "deferred", "failed"]) result[key] += synced[key] || 0;
  }
  const rows = await StorageReplica.find({ status: { $ne: "completed" } }).sort({ updatedAt: 1, _id: 1 }).limit(maximum).lean();
  for (const row of rows) {
    if (visited.has(idOf(row.profileId))) continue;
    result.inspected += 1;
    const retired = await retireReplica(row);
    for (const key of ["removed", "deferred", "failed"]) result[key] += retired[key];
  }
  return result;
}
