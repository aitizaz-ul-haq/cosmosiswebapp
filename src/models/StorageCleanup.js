import mongoose from "mongoose";

// Durable cleanup intent is written before removing a document reference. A
// reconciler must confirm no active upload references the file before deletion.
const StorageCleanupSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  driveFileId: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, required: true },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null, index: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, required: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  storageId: { type: mongoose.Schema.Types.ObjectId, required: true },
  reason: { type: String, enum: ["deleted", "replaced", "orphan"], required: true },
  status: { type: String, enum: ["pending", "completed"], default: "pending", index: true },
  attempts: { type: Number, default: 0 },
  errorCode: { type: String, default: "" },
  completedAt: { type: Date, default: null },
  purgeAt: { type: Date, default: undefined },
}, { timestamps: true });
StorageCleanupSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
export default mongoose.models.StorageCleanup || mongoose.model("StorageCleanup", StorageCleanupSchema);
