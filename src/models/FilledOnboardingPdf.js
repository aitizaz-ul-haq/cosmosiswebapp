import mongoose from "mongoose";

const FilledOnboardingPdfSchema = new mongoose.Schema({
  profileId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "ClientProfile", immutable: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "Company", immutable: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User", immutable: true },
  fingerprint: { type: String, required: true, immutable: true },
  submittedAt: { type: Date, required: true, immutable: true },
  name: { type: String, default: "Filled Onboarding Form.pdf", immutable: true },
  mimeType: { type: String, default: "application/pdf", immutable: true },
  bytes: { type: Buffer, required: true, select: false, immutable: true },
  sizeBytes: { type: Number, required: true, min: 1, immutable: true },
  sha256: { type: String, required: true, immutable: true },
  pageCount: { type: Number, required: true, min: 6, immutable: true },
}, { timestamps: true });
FilledOnboardingPdfSchema.index({ profileId: 1, companyId: 1, userId: 1, fingerprint: 1 }, { unique: true });
// A generated row is only readable through the current profile snapshot binding.
// Do not TTL rows blindly: an expired generation must never delete a linked PDF.
export default mongoose.models.FilledOnboardingPdf || mongoose.model("FilledOnboardingPdf", FilledOnboardingPdfSchema);
