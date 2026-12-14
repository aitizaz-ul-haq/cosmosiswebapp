import mongoose from "mongoose";
import { DOCUMENT_CATEGORIES } from "@/lib/storage/documentCategories";
import { MAX_DOCUMENT_BYTES } from "@/lib/documentUploadRules";

const DocumentUploadSessionSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  uploadId: { type: String, required: true },
  storageId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  name: { type: String, required: true },
  sizeBytes: { type: Number, required: true, min: 1, max: MAX_DOCUMENT_BYTES },
  expectedSha256: { type: String, required: true, match: /^[a-f\d]{64}$/ },
  category: { type: String, enum: DOCUMENT_CATEGORIES, default: "Other Documents" },
  mimeType: { type: String, default: "" },
  driveFolderId: { type: String, default: "" },
  driveFileId: { type: String, default: "", index: true },
  driveManagerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  sessionUrl: { type: String, default: "", select: false },
  receivedBytes: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ["initializing", "uploading", "validating", "completed", "cleanup_pending", "cancelled", "failed"], default: "initializing", index: true },
  leaseToken: { type: String, default: "", select: false },
  leaseUntil: { type: Date, default: null },
  expiresAt: { type: Date, required: true, index: true },
  completedAt: { type: Date, default: null },
  errorCode: { type: String, default: "" },
  replaceStorageId: { type: mongoose.Schema.Types.ObjectId, default: null },
  replaceVersion: { type: Number, default: null },
  replacedDriveFileId: { type: String, default: "" },
  replacedStorageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null },
  // Only set after remote cleanup or successful metadata persistence. TTL must
  // never erase the reconciliation record for a possibly orphaned Drive file.
  purgeAt: { type: Date, default: undefined },
}, { timestamps: true });

DocumentUploadSessionSchema.index({ companyId: 1, userId: 1, uploadId: 1 }, { unique: true });
DocumentUploadSessionSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
export default mongoose.models.DocumentUploadSession || mongoose.model("DocumentUploadSession", DocumentUploadSessionSchema);
