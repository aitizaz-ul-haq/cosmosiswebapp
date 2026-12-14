import mongoose from "mongoose";

// A mirror ID is persisted before Drive is called. Retrying a lost response uses
// that same ID; unsettled copies never lose their reconciliation record to TTL.
const StorageReplicaSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  sourceDriveFileId: { type: String, required: true, index: true },
  driveFileId: { type: String, required: true, unique: true },
  driveFolderId: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null, index: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, required: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  storageId: { type: mongoose.Schema.Types.ObjectId, required: true },
  managerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  sourceVersion: { type: Number, min: 1, default: 1 },
  status: { type: String, enum: ["planned", "ready", "cleanup_pending", "completed"], default: "planned", index: true },
  leaseToken: { type: String, default: "" },
  leaseUntil: { type: Date, default: null },
  attempts: { type: Number, default: 0 },
  errorCode: { type: String, default: "" },
  completedAt: { type: Date, default: null },
  purgeAt: { type: Date, default: undefined },
}, { timestamps: true });

StorageReplicaSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
export default mongoose.models.StorageReplica || mongoose.model("StorageReplica", StorageReplicaSchema);
