// Reorganize only persisted application-owned Drive documents. The default is
// a read-only plan; --apply moves their existing IDs and creates manager copies.
// Document bytes and private credentials are never read into this script/logged.
const path = require("node:path");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const ROOT = path.resolve(__dirname, "..");

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply")) throw new Error("Use no arguments to plan or --apply to reorganize.");
  const apply = args.includes("--apply");
  loadEnvConfig(ROOT, false, { info() {}, error() {} });
  const mongoose = require("mongoose");
  const summary = { mode: apply ? "apply" : "plan", profiles: 0, documents: 0, sharedProfiles: 0, managerCopies: 0,
    synchronized: 0, moved: 0, copied: 0, removed: 0, deferred: 0, failed: 0, errorCodes: [] };
  try {
    const { connectToDatabase } = loadServerModule("src/lib/mongodb.js");
    const ClientProfile = loadServerModule("src/models/ClientProfile.js").default;
    const { resolveDocumentPlacement, synchronizeClientDocumentPlacement } = loadServerModule("src/lib/storage/documentPlacement.js");
    const { safeStorageError } = loadServerModule("src/lib/storage/googleDriveStorage.js");
    await connectToDatabase();
    const cursor = ClientProfile.find({ "documents.uploads.storageProvider": "google-drive" }).select("_id companyId userId companyName assignedToUserId sharedWithUserIds documents.uploads").cursor();
    for await (const profile of cursor) {
      summary.profiles += 1;
      const uploads = profile.documents.uploads.filter((upload) => upload.storageProvider === "google-drive");
      summary.documents += uploads.length;
      try {
        let shared = false;
        for (const upload of uploads) {
          if (!upload.storageConnectionId) throw new Error("UNVERIFIED_STORAGE_REFERENCE");
          const placement = await resolveDocumentPlacement(profile.toObject(), { ensureFolders: false,
            storageConnectionId: upload.storageConnectionId, category: upload.category });
          const additional = Math.max(0, placement.targets.length - 1);
          shared = shared || additional > 0;
          summary.managerCopies += additional;
        }
        if (shared) summary.sharedProfiles += 1;
        if (apply) {
          const result = await synchronizeClientDocumentPlacement(String(profile._id));
          for (const key of ["moved", "copied", "removed"]) summary[key] += result?.[key] || 0;
          if (result?.failed) summary.failed += 1;
          else if (result?.deferred) summary.deferred += 1;
          else summary.synchronized += 1;
          if (result?.code && !summary.errorCodes.includes(result.code)) summary.errorCodes.push(result.code);
        }
      } catch (error) {
        summary.failed += 1;
        const code = safeStorageError(error).code;
        if (!summary.errorCodes.includes(code)) summary.errorCodes.push(code);
      }
    }
    summary.success = summary.failed === 0 && summary.deferred === 0;
    if (!summary.success) process.exitCode = 1;
    console.log(JSON.stringify(summary));
  } finally { await mongoose.disconnect().catch(() => {}); }
}

if (require.main === module) main().catch(() => {
  console.error(JSON.stringify({ success: false, error: "Drive folder reorganization could not complete. Check the private server configuration and retry the read-only plan." }));
  process.exitCode = 1;
});
