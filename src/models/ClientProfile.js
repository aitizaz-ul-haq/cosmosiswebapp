import mongoose from "mongoose";
import { DOCUMENT_CATEGORIES } from "@/lib/storage/documentCategories";
import { OnboardingVerificationSchema, OnboardingImVerificationSchema } from "./OnboardingVerificationReport";
import { OnboardingReportEventSchema } from "./OnboardingReportEvent";
import { InternalNotificationEventSchema } from "@/lib/internalNotificationEvents";

/** ------------------------------
 * Reusable embedded schemas
 * ------------------------------ */

const MoneySchema = new mongoose.Schema(
  {
    amount: { type: Number, default: 0 },
    currency: { type: String, trim: true, default: "GBP" },
  },
  { _id: false }
);

const AddressSchema = new mongoose.Schema(
  {
    line1: { type: String, trim: true, default: "" },
    line2: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "" },
    stateOrProvince: { type: String, trim: true, default: "" },
    postalCode: { type: String, trim: true, default: "" },
    country: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const NationalClientIdentifierSchema = new mongoose.Schema(
  {
    nationality: { type: String, trim: true, default: "" },
    identifier: { type: String, trim: true, default: "" },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false }
);

const NonUSDeclarationSchema = new mongoose.Schema(
  {
    isUSPerson: { type: Boolean, default: false },
    bornInUS: { type: Boolean, default: false },
    isGreenCardHolder: { type: Boolean, default: false },
    stillResidentInUS: { type: Boolean, default: false },
  },
  { _id: false }
);

const PersonSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, default: "" },
    forenames: { type: String, trim: true, default: "" },
    surname: { type: String, trim: true, default: "" },

    dateOfBirth: { type: Date, default: null },

    residentialAddress: { type: AddressSchema, default: () => ({}) },

    nationality: { type: String, trim: true, default: "" },
    domiciledIn: { type: String, trim: true, default: "" },

    homeTelephone: { type: String, trim: true, default: "" },
    mobile: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },

    nationalInsuranceNumber: { type: String, trim: true, default: "" },

    civilStatus: {
      type: String,
      enum: ["single", "married", "separated", "widowed", "civil_partnership", ""],
      default: "",
    },
    spouseName: { type: String, trim: true, default: "" },
    spouseTel: { type: String, trim: true, default: "" },

    nationalClientIdentifiers: { type: [NationalClientIdentifierSchema], default: [] },

    nonUSDeclaration: { type: NonUSDeclarationSchema, default: () => ({}) },
  },
  { _id: false }
);

const AdviserSchema = new mongoose.Schema(
  {
    fullName: { type: String, trim: true, default: "" },
    company: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    telephone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },

    canDiscussWithCalyx: { type: Boolean, default: false },
    canReceiveReports: { type: Boolean, default: false },
    receiveReportsNotes: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const UploadSchema = new mongoose.Schema(
  {
    uploadId: { type: String, trim: true, default: "" },
    sha256: { type: String, trim: true, default: "" },
    label: { type: String, trim: true, default: "" },
    url: { type: String, trim: true, default: "" },
    originalName: { type: String, trim: true, default: "" },
    mimeType: { type: String, trim: true, lowercase: true, default: "" },
    sizeBytes: {
      type: Number,
      default: null,
      min: 0,
      validate: { validator: (value) => value === null || Number.isSafeInteger(value), message: "Document size must be a nonnegative whole number of bytes." },
    },
    storageId: { type: mongoose.Schema.Types.ObjectId, default: null },
    storageProvider: { type: String, enum: ["gridfs", "google-drive"], default: "gridfs" },
    storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null },
    driveFileId: { type: String, trim: true, default: "" },
    driveFolderId: { type: String, trim: true, default: "" },
    pendingDriveFolderId: { type: String, trim: true, default: "" },
    driveManagerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    category: { type: String, enum: DOCUMENT_CATEGORIES, default: "Other Documents" },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, trim: true, default: "uploaded" },
    version: { type: Number, min: 1, default: 1 },
    approvalStatus: { type: String, trim: true, default: undefined },
    complianceRemarks: { type: mongoose.Schema.Types.Mixed, default: undefined },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Form answer names contain dots. Store them as entry values rather than MongoDB
// property names; the protected onboarding API exposes a validated answer map.
const SavedOnboardingSchema = new mongoose.Schema({
  schemaVersion: { type: Number, default: 1 },
  revision: { type: Number, default: 0, min: 0 },
  phases: { type: [new mongoose.Schema({
    phase: { type: Number, required: true, min: 1, max: 6 },
    answers: { type: [new mongoose.Schema({ name: { type: String, required: true }, value: { type: mongoose.Schema.Types.Mixed } }, { _id: false })], default: [] },
    sections: { type: [new mongoose.Schema({ index: { type: Number, required: true }, savedAt: { type: Date, default: null }, completedAt: { type: Date, default: null } }, { _id: false })], default: [] },
    savedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  }, { _id: false })], default: [] },
  updatedAt: { type: Date, default: null },
  completedSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
}, { _id: false });

/** ------------------------------
 * MAIN ClientProfile schema
 * ------------------------------ */

const ClientProfileSchema = new mongoose.Schema(
  {
    /**
     * ✅ Link to existing User (must be role="client")
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    /**
     * ✅ Company binding (tenant isolation)
     */
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },
    companyName: { type: String, trim: true, required: true },

    /**
     * ✅ Ownership + Responsibility
     * - createdByUserId: who created the client record (RM or Supervisor)
     * - assignedToUserId: which RM owns the client
     * - createdByNameSnapshot: stored name/username at creation time (display only)
     */
    createdByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    assignedToUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    createdByNameSnapshot: { type: String, trim: true, default: "" },
    createdByRoleSnapshot: { type: String, enum: ["rm", "supervisor", "superadmin", ""], default: "" },

    /**
     * ✅ Shared assignment
     * - isShared: true when the client is assigned to more than one RM
     * - sharedWithUserIds: additional RMs (besides assignedToUserId) who can
     *   view this client's onboarding data
     */
    isShared: { type: Boolean, default: false, index: true },
    sharedWithUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
      index: true,
    },

    /**
     * ✅ Client status + onboarding type
     * - status: high level lifecycle state of the client record
     * - onboardingType: the kind of onboarding workflow (individual for now)
     */
    status: {
      type: String,
      enum: [
        "approval_pending",
        "under_review",
        "register",
        "scheduled",
        "ongoing",
        "awaiting_verification", // legacy IM stage
        "im_verification",
        "compliance_verification",
        "completed",
        "on_hold",
        "cancelled",
      ],
      default: "ongoing",
      index: true,
    },

    /**
     * ✅ Approval / registry workflow
     * approval_pending -> (supervisor approves) -> register -> (RM registers) -> ongoing
     */
    rmRemarks: { type: String, trim: true, default: "" },
    approvedAt: { type: Date, default: null },
    approvedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    registeredAt: { type: Date, default: null },
    scheduledRegistrationAt: { type: Date, default: null },
    scheduledCountry: { type: String, trim: true, default: "" },
    scheduledCity: { type: String, trim: true, default: "" },
    scheduledTimeZone: { type: String, trim: true, default: "" },
    // AES-GCM encrypted password, kept only until the scheduled email is sent
    scheduledCredentialsEnc: { type: String, default: "", select: false },
    onboardingType: {
      type: String,
      enum: ["individual", "joint", "corporate", "trust"],
      default: "individual",
      index: true,
    },

    /**
     * ✅ Onboarding workflow
     */
    onboarding: {
      status: {
        type: String,
        enum: ["not_started", "in_progress", "submitted", "approved", "rejected"],
        default: "not_started",
        index: true,
      },
      currentStep: { type: Number, default: 1 },
      completedSteps: { type: [Number], default: [] },
      // Completion percentage derived from the current phase (0-100)
      progress: { type: Number, default: 0, min: 0, max: 100 },
      submittedAt: { type: Date, default: null },
      approvedAt: { type: Date, default: null },
      rejectedAt: { type: Date, default: null },
      rejectionReason: { type: String, trim: true, default: "" },
      sectionStatuses: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
      sections: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
      phaseProgress: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    },

    onboardingForms: { type: SavedOnboardingSchema, default: () => ({}), select: false },
    onboardingReportEvents: { type: [OnboardingReportEventSchema], default: [], select: false },
    internalNotificationEvents: { type: [InternalNotificationEventSchema], default: [], select: false },
    onboardingReportRequestKeys: { type: [{ type: String, maxlength: 64 }], default: undefined, select: false },
    onboardingImVerification: { type: OnboardingImVerificationSchema, default: null, select: false },
    onboardingImVerificationHistory: { type: [OnboardingImVerificationSchema], default: [], select: false },
    onboardingVerification: { type: OnboardingVerificationSchema, default: null, select: false },
    onboardingVerificationHistory: { type: [OnboardingVerificationSchema], default: [], select: false },

    /**
     * ✅ Account holders (single/joint)
     */
    accountHolders: {
      isJoint: { type: Boolean, default: false },
      holder1: { type: PersonSchema, default: () => ({}) },
      holder2: { type: PersonSchema, default: () => ({}) },
    },

    /**
     * ✅ Investment services
     */
    investmentServices: {
      baseCurrency: { type: String, trim: true, default: "" },
      serviceType: { type: String, enum: ["discretionary", "execution_only", ""], default: "" },
      hasIncomeRequirement: { type: Boolean, default: false },
      withdrawalFrequency: { type: String, trim: true, default: "" },
      additionalSubAccountsNotes: { type: String, trim: true, default: "" },
    },

    /**
     * ✅ External advisers
     */
    externalAdvisers: {
      advisers: { type: [AdviserSchema], default: [] },
      dailyNewsWrapUp: { type: Boolean, default: false },
    },

    /**
     * ✅ Source of wealth
     */
    sourceOfWealth: {
      employment: { holder1: MoneySchema, holder2: MoneySchema, joint: MoneySchema },
      inheritanceGift: { holder1: MoneySchema, holder2: MoneySchema, joint: MoneySchema },
      saleOfBusiness: { holder1: MoneySchema, holder2: MoneySchema, joint: MoneySchema },
      saleOfProperty: { holder1: MoneySchema, holder2: MoneySchema, joint: MoneySchema },
      other: {
        holder1: MoneySchema,
        holder2: MoneySchema,
        joint: MoneySchema,
        notes: { type: String, trim: true, default: "" },
      },
    },

    /**
     * ✅ Financial profile (expand later as you build steps)
     */
    financialProfile: {
      purposeOfPortfolio: { type: String, trim: true, default: "" },

      employmentStatus: {
        holder1: { type: String, trim: true, default: "" },
        holder2: { type: String, trim: true, default: "" },
      },

      regulatedOrLicensed: {
        holder1: { type: Boolean, default: false },
        holder2: { type: Boolean, default: false },
        details: { type: String, trim: true, default: "" },
      },

      netWorth: MoneySchema,

      proposedInvestment: {
        value: MoneySchema,
        percentOfNetWorthBand: { type: String, enum: ["<25", "25-50", "50-75", ">75", ""], default: "" },
      },

      investmentRestrictions: { type: String, trim: true, default: "" },
    },

    /**
     * ✅ Risk profile
     */
    riskProfile: {
      questionnaire: {
        q1ExperienceYears: { type: String, trim: true, default: "" },
        q2TimeHorizon: { type: String, trim: true, default: "" },
        q3ReturnRange: { type: String, trim: true, default: "" },
        q4IfFalls20: { type: String, trim: true, default: "" },
        q5ImpactIfDown: { type: String, trim: true, default: "" },
        q6LiquidityPreference: { type: String, trim: true, default: "" },
      },

      calculatedScore: { type: Number, default: 0 },
      calculatedProfile: { type: String, enum: ["conservative", "balanced", "steady_growth", "equity", ""], default: "" },

      proceedWithRecommended: { type: Boolean, default: true },

      overrideProfile: {
        wantsOverride: { type: Boolean, default: false },
        chosenProfile: { type: String, trim: true, default: "" },
        reason: { type: String, trim: true, default: "" },
      },
    },

    /**
     * ✅ Documents / uploads
     */
    documents: {
      passportUploaded: { type: Boolean, default: false },
      utilityBillUploaded: { type: Boolean, default: false },
      otherDocsNotes: { type: String, trim: true, default: "" },
      uploads: { type: [UploadSchema], default: [] },
      history: { type: [UploadSchema], default: [] },
      driveLayoutPending: { type: Boolean, default: true, index: true },
      driveLayoutCheckedAt: { type: Date, default: null, index: true },
      driveLayoutErrorCode: { type: String, default: "" },
    },

    storagePlacement: {
      leaseToken: { type: String, default: "" },
      leaseUntil: { type: Date, default: null },
      lastSyncedAt: { type: Date, default: null },
      errorCode: { type: String, default: "" },
    },

    /**
     * ✅ PDF tracking
     */
    pdf: {
      lastGeneratedAt: { type: Date, default: null },
      lastGeneratedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      pdfUrl: { type: String, trim: true, default: "" },
    },

    notes: { type: String, trim: true, default: "" },

    /**
     * ✅ Audit updates (optional but useful)
     */
    updatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    updatedByNameSnapshot: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

/** ------------------------------
 * Indexes for dashboards
 * ------------------------------ */
ClientProfileSchema.index({ companyId: 1, assignedToUserId: 1 });
ClientProfileSchema.index({ companyId: 1, onboardingReportRequestKeys: 1 }, {
  unique: true, partialFilterExpression: { onboardingReportRequestKeys: { $type: "string" } },
});
ClientProfileSchema.index({ companyId: 1, "onboardingImVerification.authorId": 1, "onboardingImVerification.requestId": 1 }, {
  unique: true, partialFilterExpression: { "onboardingImVerification.requestId": { $type: "string" } },
});
ClientProfileSchema.index({ companyId: 1, "onboardingVerification.authorId": 1, "onboardingVerification.requestId": 1 }, {
  unique: true, partialFilterExpression: { "onboardingVerification.requestId": { $type: "string" } },
});
ClientProfileSchema.index({ companyId: 1, "onboarding.status": 1 });
ClientProfileSchema.index({ companyId: 1, createdByUserId: 1 });

// Drop the cached model in dev so schema edits apply without restarting
if (process.env.NODE_ENV !== "production" && mongoose.models.ClientProfile) {
  delete mongoose.models.ClientProfile;
}

export default mongoose.models.ClientProfile ||
  mongoose.model("ClientProfile", ClientProfileSchema);
