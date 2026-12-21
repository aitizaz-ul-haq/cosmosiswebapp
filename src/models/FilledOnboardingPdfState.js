import mongoose from "mongoose";

// The profile ID is also this row's ID. The lease never expires automatically:
// Drive has no documented compare-and-swap for file replacement, so stealing an
// in-flight lease could let an older worker overwrite a newer current file.
const FilledOnboardingPdfStateSchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: "ClientProfile", required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  currentDriveFileId: { type: String, required: true, immutable: true },
  driveFolderId: { type: String, default: "" },
  publishedArtifactId: { type: mongoose.Schema.Types.ObjectId, default: null },
  lease: { type: new mongoose.Schema({
    token: { type: String, required: true },
    phase: { type: String, enum: ["claimed", "publishing", "published", "committing", "repair_required", "recovering"], required: true },
    targetArtifactId: { type: mongoose.Schema.Types.ObjectId, default: null },
    priorArtifactId: { type: mongoose.Schema.Types.ObjectId, default: null },
    startedAt: { type: Date, required: true },
  }, { _id: false }), default: null },
}, { timestamps: true });

if (process.env.NODE_ENV !== "production" && mongoose.models.FilledOnboardingPdfState) delete mongoose.models.FilledOnboardingPdfState;
export default mongoose.models.FilledOnboardingPdfState || mongoose.model("FilledOnboardingPdfState", FilledOnboardingPdfStateSchema);
