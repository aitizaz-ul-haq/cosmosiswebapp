import mongoose from "mongoose";

const ComplianceRemarkSchema = new mongoose.Schema({
  requestKey: { type: String, required: true, maxlength: 61, immutable: true },
  officerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  officerName: { type: String, required: true, maxlength: 500, immutable: true },
  remarks: { type: String, required: true, maxlength: 5000, immutable: true },
  createdAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { _id: false });

// An assessment is an immutable member record. Officers append dated remarks separately.
const TeamAssessmentSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, immutable: true },
  teamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true, immutable: true },
  teamName: { type: String, required: true, maxlength: 120, immutable: true },
  memberId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  memberName: { type: String, required: true, maxlength: 500, immutable: true },
  leaderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  leaderName: { type: String, required: true, maxlength: 500, immutable: true },
  requestId: { type: String, required: true, maxlength: 36, immutable: true },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger, immutable: true },
  remarks: { type: String, required: true, maxlength: 5000, immutable: true },
  createdAt: { type: Date, required: true, default: Date.now, immutable: true },
  complianceRemarks: { type: [ComplianceRemarkSchema], default: [] },
}, { versionKey: false });

TeamAssessmentSchema.index({ companyId: 1, leaderId: 1, requestId: 1 }, { unique: true });
TeamAssessmentSchema.index({ companyId: 1, memberId: 1, createdAt: -1, _id: -1 });
TeamAssessmentSchema.index({ companyId: 1, leaderId: 1, teamId: 1, createdAt: -1, _id: -1 });

export default mongoose.models.TeamAssessment || mongoose.model("TeamAssessment", TeamAssessmentSchema);
