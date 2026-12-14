import mongoose from "mongoose";
import { getDriveStorage, StorageError, safeStorageError } from "./googleDriveStorage";

function legacyBucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "onboardingDocuments" });
}

// New writes always use the configured primary provider. A Drive failure must
// not silently write a second copy to GridFS or change the upload's provider.
export function getPrimaryDocumentStorage(companyId) { return getDriveStorage({ companyId }); }

// Authorization belongs to the protected document routes, before choosing a
// provider. Each adapter captures an already-authorized persisted upload record.
export function getDocumentProvider(upload, options = {}) {
  const provider = upload?.storageProvider || "gridfs";
  if (provider === "google-drive") {
    const companyId = String(options.companyId || upload.companyId || "");
    const storageConnectionId = String(upload.storageConnectionId || "");
    const storage = async () => {
      if (!/^[a-f\d]{24}$/i.test(companyId) || !/^[a-f\d]{24}$/i.test(storageConnectionId)
        || (upload.companyId && String(upload.companyId) !== companyId)) {
        throw new StorageError("STORAGE_REFERENCE_UNBOUND", "This document's company storage reference is unavailable. Please contact your administrator.", 503);
      }
      return options.driveStorage || await getDriveStorage({ companyId, storageConnectionId });
    };
    const ownedMetadata = async () => {
      const file = await (await storage()).getFileMetadata(id);
      const properties = file.appProperties || {};
      if (properties.companyId !== companyId || properties.storageId !== String(upload.storageId)
        || (upload.clientId && (properties.clientId || properties.userId) !== String(upload.clientId))
        || (properties.storageConnectionId && properties.storageConnectionId !== storageConnectionId)) {
        throw new StorageError("STORAGE_REFERENCE_CONFLICT", "This document's private storage ownership could not be confirmed.", 404);
      }
      return file;
    };
    const id = upload.driveFileId;
    return {
      name: "google-drive",
      getMetadata: async () => {
        const file = await ownedMetadata();
        const properties = file.appProperties || {};
        const size = Number(file.size);
        return { name: file.name, mimeType: file.mimeType, sizeBytes: Number.isSafeInteger(size) && size >= 0 ? size : null,
          companyId: properties.companyId, clientId: properties.clientId || properties.userId, profileId: properties.profileId,
          storageId: properties.storageId, folderId: file.parents?.[0], driveFileId: file.id,
          storageConnectionId: properties.storageConnectionId || storageConnectionId };
      },
      openReadStream: async (range) => (await storage()).getFileStream(id, range),
      delete: async () => {
        try { await ownedMetadata(); } catch (error) { if (error.code !== "STORAGE_NOT_FOUND") throw error; }
        return (await storage()).deleteFile(id);
      },
      replace: async (replacement) => { await ownedMetadata(); return (await storage()).replaceFile({ ...replacement, fileId: id }); },
    };
  }
  if (provider !== "gridfs") throw new StorageError("STORAGE_PROVIDER_UNSUPPORTED", "This document's storage provider is unavailable.", 503);
  const bucket = options.bucket || legacyBucket();
  let id;
  try { id = new mongoose.Types.ObjectId(upload.storageId); }
  catch { throw new StorageError("STORAGE_NOT_FOUND", "The document could not be found.", 404); }
  return {
    name: "gridfs",
    getMetadata: async () => {
      try {
        const file = await bucket.find({ _id: id }).next();
        if (!file) throw new StorageError("STORAGE_NOT_FOUND", "The document could not be found.", 404);
        return { name: file.filename, mimeType: file.metadata?.mimeType || file.contentType, sizeBytes: file.length,
          companyId: file.metadata?.companyId, clientId: file.metadata?.userId, profileId: file.metadata?.profileId,
          storageId: String(file._id), uploadedAt: file.uploadDate };
      } catch (error) { throw safeStorageError(error); }
    },
    openReadStream: (range) => bucket.openDownloadStream(id, range ? { start: range.start, end: range.end + 1 } : {}),
    delete: async () => {
      try { await bucket.delete(id); } catch (error) { if (error?.code !== "ENOENT") throw safeStorageError(error); }
      return { deleted: true };
    },
    // Legacy content is never overwritten or deleted here. A replacement must
    // upload through the primary provider and preserve the original metadata.
    replace: async ({ bytes, name, mimeType, folderId, fileId, appProperties }) => {
      if (!Buffer.isBuffer(bytes) || !bytes.length) throw new StorageError("STORAGE_INVALID_REQUEST", "Choose a nonempty replacement document.", 400);
      const storage = options.driveStorage || await getPrimaryDocumentStorage(options.companyId || upload.companyId);
      const result = await storage.uploadFile({ bytes, name, mimeType, folderId, fileId, appProperties });
      return { ...result, storageProvider: "google-drive" };
    },
  };
}
