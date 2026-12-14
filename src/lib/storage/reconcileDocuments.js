import { randomUUID } from "node:crypto";
import { connectToDatabase } from "@/lib/mongodb";
import { getDriveStorage, safeStorageError } from "./googleDriveStorage";
import ClientProfile from "@/models/ClientProfile";
import DocumentUploadSession from "@/models/DocumentUploadSession";
import StorageCleanup from "@/models/StorageCleanup";
import { isReplicaFileReferenced, reconcileDocumentPlacements } from "./documentPlacement";

const leaseAvailable = (now) => ({ $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] });
const expiry = () => new Date(Date.now() + 7 * 86400000);

// Always prove an object is unreferenced before removing it. If MongoDB is
// unavailable, leave the durable intent in place rather than guess at a commit.
async function activeReference(driveFileId) {
  const primary = await ClientProfile.findOne({ "documents.uploads.driveFileId": driveFileId }).select("_id companyId userId").lean();
  return primary || await isReplicaFileReferenced(driveFileId);
}

export async function reconcileDocumentStorage({ limit = 25, now = new Date() } = {}) {
  await connectToDatabase();
  const maximum = Math.min(100, Math.max(1, Number.isSafeInteger(limit) ? limit : 25));
  const storage = getDriveStorage();
  const result = { inspected: 0, removed: 0, recovered: 0, deferred: 0, failed: 0 };
  // Finish named-folder moves and shared-manager mirrors before retiring old
  // versions. Replica records protect their own durable cleanup/retry lifecycle.
  result.placements = await reconcileDocumentPlacements({ limit: maximum, now });
  for (const key of ["inspected", "removed", "deferred", "failed"]) result[key] += result.placements[key] || 0;
  const sessions = await DocumentUploadSession.find({
    $and: [leaseAvailable(now), { $or: [
      { status: "cleanup_pending" },
      { status: { $in: ["initializing", "uploading", "validating"] }, expiresAt: { $lte: now } },
      { status: "completed", replacedDriveFileId: { $ne: "" } },
    ] }],
  }).sort({ createdAt: 1 }).limit(maximum).lean();
  for (const candidate of sessions) {
    const leaseToken = randomUUID();
    const session = await DocumentUploadSession.findOneAndUpdate({ _id: candidate._id, status: candidate.status, ...leaseAvailable(now) }, {
      $set: { leaseToken, leaseUntil: new Date(now.getTime() + 5 * 60000) },
    }, { new: true }).lean();
    if (!session) continue;
    result.inspected += 1;
    const filter = { _id: session._id, leaseToken };
    try {
      const reference = session.driveFileId ? await activeReference(session.driveFileId) : null;
      if (reference && (String(reference._id) !== String(session.profileId) || String(reference.companyId) !== String(session.companyId) || String(reference.userId) !== String(session.userId))) {
        result.deferred += 1;
        await DocumentUploadSession.updateOne(filter, { $set: { errorCode: "STORAGE_REFERENCE_CONFLICT", leaseToken: "", leaseUntil: null } });
        continue;
      }
      if (!reference && session.driveFileId) { await storage.deleteFile(session.driveFileId); result.removed += 1; }
      const historical = !reference && session.driveFileId ? await ClientProfile.findOne({
        _id: session.profileId, companyId: session.companyId, userId: session.userId,
        "documents.history.driveFileId": session.driveFileId,
      }).select("_id").lean() : null;
      const committed = Boolean(reference || historical);
      if (committed && session.status !== "completed") result.recovered += 1;
      // A failed replacement must never delete the old file. Historical proof
      // also covers a successfully committed version that was later deleted.
      let replacedDriveFileId = committed ? session.replacedDriveFileId || "" : "";
      if (committed && replacedDriveFileId && replacedDriveFileId !== session.driveFileId) {
        if (await activeReference(replacedDriveFileId)) { result.deferred += 1; }
        else { await storage.deleteFile(replacedDriveFileId); replacedDriveFileId = ""; result.removed += 1; }
      }
      await DocumentUploadSession.updateOne(filter, { $set: {
        status: committed ? "completed" : "cancelled", completedAt: committed ? session.completedAt || now : null,
        replacedDriveFileId, sessionUrl: "", leaseToken: "", leaseUntil: null, errorCode: "",
        ...(!replacedDriveFileId ? { purgeAt: expiry() } : {}),
      } });
    } catch (error) {
      result.failed += 1;
      await DocumentUploadSession.updateOne(filter, { $set: { status: "cleanup_pending", errorCode: safeStorageError(error).code, leaseToken: "", leaseUntil: null } }).catch(() => {});
    }
  }
  const tasks = await StorageCleanup.find({ status: "pending" }).sort({ createdAt: 1 }).limit(maximum).lean();
  for (const task of tasks) {
    result.inspected += 1;
    try {
      if (await activeReference(task.driveFileId)) { result.deferred += 1; continue; }
      await storage.deleteFile(task.driveFileId);
      await StorageCleanup.updateOne({ _id: task._id, status: "pending" }, { $set: { status: "completed", completedAt: now, purgeAt: expiry(), errorCode: "" }, $inc: { attempts: 1 } });
      result.removed += 1;
    } catch (error) {
      result.failed += 1;
      await StorageCleanup.updateOne({ _id: task._id }, { $set: { errorCode: safeStorageError(error).code }, $inc: { attempts: 1 } }).catch(() => {});
    }
  }
  return result;
}
