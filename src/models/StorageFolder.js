import mongoose from "mongoose";

// Claim a generated Drive ID before creating the folder. A unique key makes
// concurrent requests retry the same Drive ID instead of creating duplicates.
const StorageFolderSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  driveFolderId: { type: String, required: true, unique: true },
  parentId: { type: String, default: "" },
  name: { type: String, required: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  storageConnectionId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageConnection", default: null, index: true },
  managerId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  clientId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  category: { type: String, default: "" },
  ready: { type: Boolean, default: false },
}, { timestamps: true });

export default mongoose.models.StorageFolder || mongoose.model("StorageFolder", StorageFolderSchema);
