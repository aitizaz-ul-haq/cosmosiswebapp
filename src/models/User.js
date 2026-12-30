import mongoose from "mongoose";
import { FONT_SIZE_STEPS, LANGUAGE_CODES, THEME_MODES } from "@/lib/userPreferences";
import { InternalNotificationEventSchema } from "@/lib/internalNotificationEvents";

const UserSchema = new mongoose.Schema(
  {
    username: { type: String, unique: true, required: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true },

    role: {
      type: String,
      enum: ["superadmin", "supervisor", "rm", "client"],
      required: true,
      index: true,
    },

    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      default: null,
      index: true,
    },
    companyName: { type: String, trim: true, default: null },
    // Explicit extra document-read assignments. Other workflows retain companyId.
    documentCompanyIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Company" }],
      default: [],
      select: false,
      validate: {
        validator(value) {
          const role = this instanceof mongoose.Query ? this.get("role") : this.role;
          return value.length <= 20 && (!value.length || role === "supervisor");
        },
        message: "Additional document access is limited to Compliance Officers and 20 companies.",
      },
    },

    // contact
    fullName: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },

    isActive: { type: Boolean, default: true, index: true },
    imPermissions: {
      submittedInformation: { type: Boolean, default: true },
      submittedDocuments: { type: Boolean, default: true },
      downloadData: { type: Boolean, default: true },
      addClients: { type: Boolean, default: true },
    },
    imAccessRevision: { type: Number, default: 0, min: 0, select: false },
    internalNotificationEvents: { type: [InternalNotificationEventSchema], default: [], select: false },
    preferences: {
      language: { type: String, enum: LANGUAGE_CODES, default: "en" },
      theme: { type: String, enum: THEME_MODES, default: "light" },
      headingSize: { type: String, enum: FONT_SIZE_STEPS, default: "default" },
      textSize: { type: String, enum: FONT_SIZE_STEPS, default: "default" },
    },
    // Hashed 4-digit section pass keys; absent = default "0000". Never returned by default.
    passKeyHashes: {
      information: { type: String, select: false, default: null },
      documents: { type: String, select: false, default: null },
    },
    passKeyGuard: {
      failures: { type: Number, select: false, default: 0 },
      lockedUntil: { type: Date, select: false, default: null },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// ✅ enforce companyId only for non-superadmin
UserSchema.pre("validate", function (next) {
  if (this.role !== "supervisor") this.documentCompanyIds = [];
  if (this.role === "superadmin") {
    this.companyId = null;
    this.companyName = null;
    return next();
  }
  if (!this.companyId) {
    return next(new Error("companyId is required for non-superadmin users"));
  }
  next();
});

UserSchema.index({ companyId: 1, role: 1, companyName: 1 });

export default mongoose.models.User || mongoose.model("User", UserSchema);
