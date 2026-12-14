import mongoose from "mongoose";

export const STORAGE_CONNECTION_STATUSES = ["not_configured", "connected", "disconnected", "authentication_expired", "storage_full", "connection_error"];

const StorageConnectionSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, immutable: true },
  provider: { type: String, enum: ["google_drive"], default: "google_drive", immutable: true },
  googleAccountId: { type: String, required: true, unique: true, immutable: true },
  accountEmail: { type: String, required: true, trim: true, lowercase: true },
  encryptedRefreshToken: { type: String, required: true, select: false },
  credentialVersion: { type: String, required: true, select: false },
  rootFolderId: { type: String, required: true, immutable: true },
  rootFolderName: { type: String, default: "Cosmosis Documents" },
  layoutVersion: { type: String, enum: ["client-category-v1", "manager-client-v2"], default: "client-category-v1", immutable: true },
  isCurrent: { type: Boolean, default: true, index: true },
  connectionStatus: { type: String, enum: STORAGE_CONNECTION_STATUSES, default: "not_configured", index: true },
  totalStorage: { type: Number, default: null, min: 0 },
  usedStorage: { type: Number, default: null, min: 0 },
  availableStorage: { type: Number, default: null, min: 0 },
  utilizationPercent: { type: Number, default: null, min: 0 },
  warningThreshold: { type: Number, default: null },
  warnings: { type: [Number], default: [] },
  cosmosisStorageBytes: { type: Number, default: 0, min: 0 },
  cosmosisLogicalStorageBytes: { type: Number, default: 0, min: 0 },
  cosmosisUnknownSizeCount: { type: Number, default: 0, min: 0 },
  connectedAt: { type: Date, default: null },
  lastConnectionCheck: { type: Date, default: null },
  lastSuccessfulConnectionCheck: { type: Date, default: null },
  lastError: { type: String, default: null },
}, { timestamps: true });

// A company has one current account. Historical connections stay addressable by
// their immutable ID during an explicit future migration, never a token update.
StorageConnectionSchema.index({ companyId: 1 }, { name: "one_current_storage_per_company", unique: true, partialFilterExpression: { isCurrent: true } });
export default mongoose.models.StorageConnection || mongoose.model("StorageConnection", StorageConnectionSchema);
