import mongoose from "mongoose";

const FilledOnboardingPdfSchema = new mongoose.Schema({
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "ClientProfile", immutable: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "Company", immutable: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
  fingerprint: { type: String, required: true, immutable: true },
  rendererVersion: { type: Number, default: 1, min: 1, immutable: true },
  submittedAt: { type: Date, required: true, immutable: true },
  name: { type: String, default: "Filled Onboarding Form.pdf", immutable: true },
  mimeType: { type: String, default: "application/pdf", immutable: true },
  // Legacy migration source only. New generation never writes binary data here.
  // Remove this optional value only after a verified Drive copy is persisted.
  bytes: { type: Buffer, select: false },
  storageProvider: { type: String, enum: ["google-drive"], default: undefined },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, default: undefined },
  driveFileId: { type: String, default: undefined },
  driveFolderId: { type: String, default: undefined },
  md5Checksum: { type: String, default: undefined },
  uploadStatus: { type: String, enum: ["pending", "ready"], default: "pending" },
  sizeBytes: { type: Number, required: true, min: 1, immutable: true },
  sha256: { type: String, required: true, immutable: true },
  pageCount: { type: Number, required: true, min: 6, immutable: true },
}, { timestamps: true });
FilledOnboardingPdfSchema.index({ profileId: 1, companyId: 1, userId: 1, fingerprint: 1 }, { unique: true });
// A generated row is only readable through the current profile snapshot binding.
// Do not TTL rows blindly: an expired generation must never delete a linked PDF.
if (process.env.NODE_ENV !== "production" && mongoose.models.FilledOnboardingPdf) delete mongoose.models.FilledOnboardingPdf;
export default mongoose.models.FilledOnboardingPdf || mongoose.model("FilledOnboardingPdf", FilledOnboardingPdfSchema);
