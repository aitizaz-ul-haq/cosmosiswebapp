import mongoose from "mongoose";

// Append-only lifecycle evidence. Phase completion obligations live beside the
// answers they describe, so the same document CAS commits both or neither.
export const OnboardingReportEventSchema = new mongoose.Schema({
  id: { type: String, required: true, immutable: true, maxlength: 36 },
  type: { type: String, required: true, immutable: true, enum: ["initial_submission", "compliance_under_review", "compliance_approval", "phase_completed", "phase_report"] },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  authorName: { type: String, required: true, immutable: true, maxlength: 500 },
  authorRole: { type: String, required: true, immutable: true, enum: ["client", "rm", "supervisor", "superadmin"] },
  remarks: { type: String, default: "", maxlength: 10000, immutable: true },
  phase: { type: Number, default: null, min: 1, max: 6, immutable: true },
  phaseName: { type: String, default: "", maxlength: 120, immutable: true },
  completionId: { type: String, default: "", maxlength: 36, immutable: true },
  revision: { type: Number, default: null, min: 0, immutable: true },
  requestId: { type: String, default: "", maxlength: 36, immutable: true },
  createdAt: { type: Date, required: true, immutable: true },
  completedAt: { type: Date, default: null, immutable: true },
  managerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, immutable: true },
  managerName: { type: String, default: "", maxlength: 500, immutable: true },
}, { _id: false });
