import mongoose from "mongoose";

// Images remain private in the company's pinned Drive account. Only metadata is
// retained here; ordinary company detail updates cannot change this binding.
const CompanyLogoSchema = new mongoose.Schema({
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", required: true },
  driveFileId: { type: String, required: true },
  driveFolderId: { type: String, required: true },
  revision: { type: String, required: true },
  sha256: { type: String, required: true },
  mimeType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"], required: true },
  size: { type: Number, required: true, min: 1, max: 2 * 1024 * 1024 },
  name: { type: String, required: true },
  updatedAt: { type: Date, required: true },
}, { _id: false });

const DocumentStorageSchema = new mongoose.Schema({
  provider: { type: String, enum: ["google_drive"], default: "google_drive" },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null },
  configurationRevision: { type: String, default: "", select: false },
  accountEmail: { type: String, trim: true, lowercase: true, default: "" },
  googleAccountId: { type: String, default: "" },
  rootFolderId: { type: String, default: "" },
  rootFolderName: { type: String, default: "Cosmosis Documents" },
  connectionStatus: { type: String, enum: ["not_configured", "connected", "disconnected", "authentication_expired", "storage_full", "connection_error"], default: "not_configured" },
  totalStorage: { type: Number, default: null },
  usedStorage: { type: Number, default: null },
  availableStorage: { type: Number, default: null },
  utilizationPercent: { type: Number, default: null },
  warningThreshold: { type: Number, default: null },
  warnings: { type: [Number], default: [] },
  cosmosisStorageBytes: { type: Number, default: 0 },
  cosmosisLogicalStorageBytes: { type: Number, default: 0 },
  cosmosisUnknownSizeCount: { type: Number, default: 0 },
  connectedAt: { type: Date, default: null },
  lastConnectionCheck: { type: Date, default: null },
  lastSuccessfulConnectionCheck: { type: Date, default: null },
  lastError: { type: String, default: null },
}, { _id: false });

const CompanySchema = new mongoose.Schema(
  {
    // Identity
    name: { type: String, required: true, trim: true },
    legalName: { type: String, trim: true },

    // Tenant key (short code / slug)
    tenantKey: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "tenantKey must be like 'fgk' or 'alpha-capital'"],
      index: true,
    },

    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
      index: true,
    },

    // Contact (optional)
    primaryContact: {
      fullName: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      phone: { type: String, trim: true },
    },

    // Address (optional)
    address: {
      line1: { type: String, trim: true },
      line2: { type: String, trim: true },
      city: { type: String, trim: true },
      stateOrProvince: { type: String, trim: true },
      postalCode: { type: String, trim: true },
      country: { type: String, trim: true },
    },

    // Registration (optional)
    registrationNumber: { type: String, trim: true },
    taxId: { type: String, trim: true },
    website: { type: String, trim: true },

    // Branding (optional)
    logoUrl: { type: String, trim: true },
    logo: { type: CompanyLogoSchema, default: null },

    // Audit
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    notes: { type: String, trim: true },
    documentStorage: { type: DocumentStorageSchema, default: () => ({}) },
  },
  { timestamps: true }
);

// If you still want company name unique globally, keep this.
// If you want duplicates allowed later, remove this index.
CompanySchema.index({ name: 1 }, { unique: true });

export default mongoose.models.Company || mongoose.model("Company", CompanySchema);
