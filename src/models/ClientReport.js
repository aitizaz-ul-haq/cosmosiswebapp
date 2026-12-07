import mongoose from "mongoose";

const PhaseSnapshotSchema = new mongoose.Schema({
  id: { type: Number, enum: [1, 2, 3, 4, 5, 6], required: true, immutable: true },
  title: { type: String, required: true, maxlength: 120, immutable: true },
  completed: { type: Boolean, required: true, immutable: true },
}, { _id: false });

// Reports are append-only snapshots. There is no update or delete endpoint.
const ClientReportSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, immutable: true },
  profileId: { type: mongoose.Schema.Types.ObjectId, ref: "ClientProfile", required: true, immutable: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  requestId: { type: String, required: true, maxlength: 36, immutable: true },
  authorName: { type: String, required: true, maxlength: 500, immutable: true },
  clientName: { type: String, required: true, maxlength: 500, immutable: true },
  remarks: { type: String, required: true, maxlength: 10000, immutable: true },
  onboardingType: { type: String, enum: ["individual", "joint", "corporate", "trust"], required: true, immutable: true },
  progress: { type: Number, required: true, min: 0, max: 100, immutable: true },
  phases: { type: [PhaseSnapshotSchema], required: true, default: [], immutable: true },
  createdAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { versionKey: false });

ClientReportSchema.index({ companyId: 1, authorId: 1, requestId: 1 }, { unique: true });
ClientReportSchema.index({ companyId: 1, profileId: 1, createdAt: -1, _id: -1 });

export default mongoose.models.ClientReport || mongoose.model("ClientReport", ClientReportSchema);
