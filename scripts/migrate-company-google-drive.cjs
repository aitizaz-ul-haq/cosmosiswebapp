// Defaults to read-only verification. --apply assigns the existing account/root
// to Nemesis and pins only ownership-verified application records. No file bytes
// are read and no Drive folder/file is moved, copied, deleted or re-uploaded.
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID, createHash } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const ROOT = path.resolve(__dirname, "..");
const EXPECTED_ACCOUNT = "alternativeemailfortesting438@gmail.com";
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const id = (value) => String(value?._id || value || "");

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--apply")) throw new Error("Use no arguments to verify or --apply to migrate.");
  const apply = process.argv.includes("--apply");
  loadEnvConfig(ROOT, false, { info() {}, error() {} });
  const mongoose = require("mongoose");
  const result = { mode: apply ? "apply" : "verify", success: false, verifiedDocuments: 0, verifiedCopies: 0,
    pinnedDocuments: 0, pinnedCopies: 0, missingHistoricalFiles: 0, foreignCompanyDocuments: 0, ownershipConflicts: 0 };
  try {
    const { connectToDatabase } = loadServerModule("src/lib/mongodb.js");
    const Company = loadServerModule("src/models/Company.js").default;
    const Profile = loadServerModule("src/models/ClientProfile.js").default;
    const Folder = loadServerModule("src/models/StorageFolder.js").default;
    const Replica = loadServerModule("src/models/StorageReplica.js").default;
    const Session = loadServerModule("src/models/DocumentUploadSession.js").default;
    const Cleanup = loadServerModule("src/models/StorageCleanup.js").default;
    const Connection = loadServerModule("src/models/StorageConnection.js").default;
    const { createGoogleDriveStorage } = loadServerModule("src/lib/storage/googleDriveStorage.js");
    const { configureCompanyStorage, refreshCompanyStorage } = loadServerModule("src/lib/storage/companyStorage.js");
    const { decryptStorageRefreshToken } = loadServerModule("src/lib/storage/credentialEncryption.js");
    await connectToDatabase();
    const candidates = await Company.find({ $or: [{ legalName: /^Nemesis Asset Management$/i }, { tenantKey: "nsam", name: /^Nemesis$/i }] }).lean();
    if (candidates.length !== 1) throw new Error("Nemesis company lookup is ambiguous.");
    const company = candidates[0], companyId = id(company._id);
    const previous = await Connection.findOne({ companyId, isCurrent: true }).select("+encryptedRefreshToken").lean();
    const refreshToken = process.env.GOOGLE_REFRESH_TOKEN || (previous && decryptStorageRefreshToken(previous.encryptedRefreshToken, { companyId, storageConnectionId: previous._id }));
    const rootFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID || previous?.rootFolderId;
    if (!refreshToken || !rootFolderId || !process.env.STORAGE_ENCRYPTION_KEY) throw new Error("Private migration configuration is incomplete.");
    const storage = createGoogleDriveStorage({ refreshToken, rootFolderId, companyId, layoutVersion: "manager-client-v2" });
    const account = await storage.getAccountInfo(), quota = await storage.getStorageQuota();
    if (account.accountEmail !== EXPECTED_ACCOUNT || (previous && previous.googleAccountId !== account.googleAccountId)) throw new Error("The existing account does not match Nemesis.");
    const root = await storage.getFileMetadata(rootFolderId);
    if (root.mimeType !== "application/vnd.google-apps.folder") throw new Error("The existing root is unavailable.");
    const profiles = await Profile.find({ $or: [{ "documents.uploads.storageProvider": "google-drive" }, { "documents.history.storageProvider": "google-drive" }] })
      .select("_id companyId userId documents.uploads documents.history").lean();
    const own = [], before = [];
    const metadata = new Map();
    const read = async (fileId) => {
      if (!metadata.has(fileId)) metadata.set(fileId, storage.getFileMetadata(fileId).catch((error) => {
        if (error.code === "STORAGE_NOT_FOUND") return null;
        throw error;
      }));
      return metadata.get(fileId);
    };
    for (const profile of profiles) for (const collection of ["uploads", "history"]) {
      const uploads = profile.documents?.[collection] || [];
      for (let index = 0; index < uploads.length; index += 1) {
        const upload = uploads[index];
        if (upload.storageProvider !== "google-drive" || !upload.driveFileId) continue;
        if (id(profile.companyId) !== companyId) { if (collection === "uploads") result.foreignCompanyDocuments += 1; continue; }
        before.push({ profileId: id(profile._id), collection, index, storageId: id(upload.storageId), driveFileId: upload.driveFileId, driveFolderId: upload.driveFolderId, url: upload.url });
        const file = await read(upload.driveFileId);
        if (!file) {
          if (collection === "history") { result.missingHistoricalFiles += 1; continue; }
          result.ownershipConflicts += 1; continue;
        }
        const props = file.appProperties || {};
        if (props.companyId !== companyId || props.clientId !== id(profile.userId) || props.profileId !== id(profile._id)
          || props.storageId !== id(upload.storageId) || !file.parents?.includes(upload.driveFolderId)) { result.ownershipConflicts += 1; continue; }
        own.push({ profile, collection, index, upload });
        if (collection === "uploads") result.verifiedDocuments += 1;
      }
    }
    const replicas = await Replica.find({ companyId }).lean();
    const ownCopies = [];
    for (const replica of replicas) {
      const file = await read(replica.driveFileId);
      if (!file && replica.status === "completed") continue;
      if (!file) { result.ownershipConflicts += 1; continue; }
      const props = file.appProperties || {};
      if (props.companyId !== companyId || props.profileId !== id(replica.profileId) || props.clientId !== id(replica.clientId)
        || props.storageId !== id(replica.storageId) || props.sourceDriveFileId !== replica.sourceDriveFileId
        || props.managerId !== id(replica.managerId)) { result.ownershipConflicts += 1; continue; }
      ownCopies.push(replica); result.verifiedCopies += 1;
    }
    if (result.ownershipConflicts) throw new Error("Existing document ownership verification requires attention.");
    result.companyId = companyId; result.accountEmail = account.accountEmail;
    result.rootPreserved = true; result.totalStorage = quota.totalBytes; result.availableStorage = quota.availableBytes;
    if (apply) {
      const backup = path.join("/tmp", `cosmosis-company-storage-before-${randomUUID()}.json`);
      await fs.writeFile(backup, JSON.stringify({ companyId, rootFolderId, references: before }, null, 2), { mode: 0o600, flag: "wx" });
      result.metadataBackup = backup;
      const summary = await configureCompanyStorage(companyId, { provider: "google_drive", accountEmail: EXPECTED_ACCOUNT, refreshToken,
        rootFolderId, rootFolderName: root.name }, { layoutVersion: "manager-client-v2" });
      const connectionId = summary.storageConnectionId;
      if (!connectionId || summary.rootFolderId !== rootFolderId) throw new Error("The migration changed the root reference.");
      const connection = await Connection.findOne({ _id: connectionId, companyId }).select("+encryptedRefreshToken").lean();
      if (!connection || connection.layoutVersion !== "manager-client-v2" || connection.encryptedRefreshToken === refreshToken
        || decryptStorageRefreshToken(connection.encryptedRefreshToken, { companyId, storageConnectionId: connectionId }) !== refreshToken) throw new Error("Protected credential verification failed.");
      for (const item of own) {
        const field = `documents.${item.collection}.${item.index}`;
        const changed = await Profile.updateOne({ _id: item.profile._id, companyId, [`${field}.driveFileId`]: item.upload.driveFileId,
          [`${field}.storageId`]: item.upload.storageId, $or: [{ [`${field}.storageConnectionId`]: null }, { [`${field}.storageConnectionId`]: connectionId }] },
        { $set: { [`${field}.storageConnectionId`]: connectionId } });
        if (changed.matchedCount !== 1) throw new Error("A document changed during migration. Retry verification.");
        if (item.collection === "uploads") result.pinnedDocuments += 1;
      }
      for (const replica of ownCopies) {
        await Replica.updateOne({ _id: replica._id, companyId, driveFileId: replica.driveFileId }, { $set: { storageConnectionId: connectionId } });
        result.pinnedCopies += 1;
      }
      // These records were created by the old, single-account application for
      // this exact company. Settled/missing remote files need no byte migration.
      for (const Model of [Folder, Session, Cleanup]) await Model.updateMany({ companyId,
        $or: [{ storageConnectionId: null }, { storageConnectionId: connectionId }] }, { $set: { storageConnectionId: connectionId } });
      await Replica.updateMany({ companyId, status: "completed", storageConnectionId: null }, { $set: { storageConnectionId: connectionId } });
      const afterProfiles = await Profile.find({ companyId }).select("_id documents.uploads documents.history").lean();
      const current = new Map(afterProfiles.map((profile) => [id(profile._id), profile]));
      const after = before.map((item) => {
        const upload = current.get(item.profileId)?.documents?.[item.collection]?.[item.index];
        return { ...item, storageId: id(upload?.storageId), driveFileId: upload?.driveFileId, driveFolderId: upload?.driveFolderId, url: upload?.url };
      });
      if (hash(before) !== hash(after)) throw new Error("Existing document references changed during migration.");
      await refreshCompanyStorage(companyId);
      result.storageConnectionId = connectionId; result.referencesPreserved = true; result.encryptedCredentialVerified = true;
      result.connectionReused = previous ? id(previous._id) === connectionId : false;
    }
    result.success = true;
    console.log(JSON.stringify(result));
  } catch {
    console.error(JSON.stringify({ ...result, error: "Nemesis storage migration did not complete. Existing documents were not moved or deleted; check the private configuration and ownership report before retrying." }));
    process.exitCode = 1;
  } finally { await mongoose.disconnect().catch(() => {}); }
}
if (require.main === module) main();
