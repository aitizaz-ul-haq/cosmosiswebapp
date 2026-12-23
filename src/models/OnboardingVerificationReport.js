import mongoose from "mongoose";

const VerifiedPhaseSchema = new mongoose.Schema({
  id: { type: Number, required: true, min: 1, max: 6, immutable: true },
  title: { type: String, required: true, maxlength: 120, immutable: true },
  completed: { type: Boolean, required: true, immutable: true },
  completedAt: { type: Date, required: true, immutable: true },
}, { _id: false });

const VerifiedDocumentSchema = new mongoose.Schema({
  id: { type: String, required: true, immutable: true },
  name: { type: String, required: true, maxlength: 1000, immutable: true },
  category: { type: String, required: true, maxlength: 120, immutable: true },
  kind: { type: String, default: "uploaded_document", immutable: true },
  storageProvider: { type: String, enum: ["gridfs", "google-drive", "generated"], required: true, immutable: true },
  mimeType: { type: String, maxlength: 200, default: "", immutable: true },
  sizeBytes: { type: Number, default: null, min: 0, immutable: true },
  uploadedAt: { type: Date, default: null, immutable: true },
  url: { type: String, required: true, maxlength: 2000, immutable: true },
}, { _id: false });

// First-stage approval is bound to the submitted revision and archived when answers change.
export const OnboardingImVerificationSchema = new mongoose.Schema({
  requestId: { type: String, required: true, maxlength: 36, immutable: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  authorName: { type: String, required: true, maxlength: 500, immutable: true },
  remarks: { type: String, required: true, maxlength: 10000, immutable: true },
  revision: { type: Number, required: true, min: 0, immutable: true },
  submittedAt: { type: Date, required: true, immutable: true },
  verifiedAt: { type: Date, required: true, immutable: true },
}, { _id: false });

// Embedded in ClientProfile so recording the report and completing verification
// are one atomic write. Protected API routes expose no report edit/delete action.
export const OnboardingVerificationSchema = new mongoose.Schema({
  imVerification: { type: OnboardingImVerificationSchema, default: null, immutable: true },
  reportId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  requestId: { type: String, required: true, maxlength: 36, immutable: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  authorName: { type: String, required: true, maxlength: 500, immutable: true },
  clientName: { type: String, required: true, maxlength: 500, immutable: true },
  remarks: { type: String, required: true, maxlength: 10000, immutable: true },
  revision: { type: Number, required: true, min: 0, immutable: true },
  submittedAt: { type: Date, required: true, immutable: true },
  completedAt: { type: Date, required: true, immutable: true },
  phases: { type: [VerifiedPhaseSchema], required: true, immutable: true },
  documents: { type: [VerifiedDocumentSchema], required: true, immutable: true },
}, { _id: false });

export default OnboardingVerificationSchema;
