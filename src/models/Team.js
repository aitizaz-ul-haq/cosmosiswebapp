import mongoose from "mongoose";
import { normalizeTeamName } from "@/lib/teamValidation";
import { InternalNotificationEventSchema } from "@/lib/internalNotificationEvents";

const TeamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameKey: { type: String, required: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    leaderUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    memberUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      validate: {
        validator(members) {
          if (!Array.isArray(members) || members.length === 0) return false;
          const ids = members.map(String);
          return new Set(ids).size === ids.length && !ids.includes(String(this.leaderUserId));
        },
        message: "Choose at least one distinct team member, excluding the team leader.",
      },
    },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    deletedAt: { type: Date, default: null, index: true },
    teamRevision: { type: Number, default: 0, min: 0, select: false },
    internalNotificationEvents: { type: [InternalNotificationEventSchema], default: [], select: false },
  },
  { timestamps: true }
);

TeamSchema.pre("validate", function (next) {
  if (!this.deletedAt && typeof this.name === "string") this.nameKey = normalizeTeamName(this.name);
  next();
});

TeamSchema.index({ companyId: 1, nameKey: 1 }, { unique: true });
TeamSchema.index({ companyId: 1, createdAt: -1 });

export default mongoose.models.Team || mongoose.model("Team", TeamSchema);
