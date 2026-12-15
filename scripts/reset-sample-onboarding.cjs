// Explicitly authorized sample cleanup. Plans by default; --apply resets only
// the six known Nemesis sample profiles and the four inventoried test PDFs.
// Accounts, assignments, lifecycle statuses, company roots and other files stay.
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const COMPANY = "6989cd6585f3277b00e85b89";
const SAMPLE_NAMES = ["One", "Two", "Three", "Four", "Five", "Six"].map((word) => `Nemesis Test Client ${word}`);
const SAMPLE_IDS = ["6b1f75cc9bf3b75931f4e853", "6b1f75e49bf3b75931f4e8a3", "6b1f7083f2f17a727a68aa89", "6b1f7091f2f17a727a68aab0"];
const id = (value) => String(value?._id || value || "");

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--apply")) throw new Error("Use no arguments to plan, or --apply.");
  const apply = process.argv.includes("--apply");
  loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const mongoose = require("mongoose");
  const { connectToDatabase } = loadServerModule("src/lib/mongodb.js");
  const Profile = loadServerModule("src/models/ClientProfile.js").default;
  const User = loadServerModule("src/models/User.js").default;
  const Replica = loadServerModule("src/models/StorageReplica.js").default;
  const Cleanup = loadServerModule("src/models/StorageCleanup.js").default;
  const Report = loadServerModule("src/models/ClientReport.js").default;
  const { getDriveStorage } = loadServerModule("src/lib/storage/googleDriveStorage.js");
  const { deriveOnboardingState } = loadServerModule("src/lib/onboarding/contract.js");
  const result = { mode: apply ? "apply" : "plan", success: false, sampleProfiles: 0, sampleDocuments: 0, sampleCopies: 0, removedFiles: 0, resetProfiles: 0, resetReports: 0, normalizedLegacyProfiles: 0 };
  try {
    await connectToDatabase();
    const companyId = new mongoose.Types.ObjectId(COMPANY);
    const users = await User.find({ companyId, role: "client", fullName: { $in: SAMPLE_NAMES } }).select("_id fullName").lean();
    const profiles = await Profile.find({ companyId, userId: { $in: users.map((user) => user._id) } })
      .select("_id userId companyId status assignedToUserId sharedWithUserIds onboarding +onboardingForms accountHolders investmentServices externalAdvisers sourceOfWealth financialProfile riskProfile documents").lean();
    result.sampleProfiles = profiles.length;
    const storageIds = SAMPLE_IDS.map((value) => new mongoose.Types.ObjectId(value));
    const copies = await Replica.find({ companyId, profileId: { $in: profiles.map((profile) => profile._id) }, storageId: { $in: storageIds } }).lean();
    const reports = await Report.find({ companyId, profileId: { $in: profiles.filter((profile) => !(profile.onboardingForms?.revision > 0)).map((profile) => profile._id) } }).lean();
    const files = [];
    for (const profile of profiles) for (const upload of profile.documents?.uploads || []) {
      if (!SAMPLE_IDS.includes(id(upload.storageId))) continue;
      if (!["pdf-test.pdf", "test.pdf"].includes(upload.originalName) || upload.storageProvider !== "google-drive") throw new Error("An inventoried sample binding changed.");
      files.push({ ...upload, profileId: profile._id, clientId: profile.userId, companyId, copy: false });
      result.sampleDocuments += 1;
    }
    for (const copy of copies) { files.push({ ...copy, copy: true }); result.sampleCopies += 1; }
    // Verify every remote ownership binding before changing any record or file.
    for (const file of files) {
      const storage = await getDriveStorage({ companyId: COMPANY, storageConnectionId: id(file.storageConnectionId) });
      let metadata;
      try { metadata = await storage.getFileMetadata(file.driveFileId); }
      catch (error) { if (error.code === "STORAGE_NOT_FOUND") { file.missing = true; continue; } throw error; }
      const expected = { companyId: COMPANY, clientId: id(file.clientId), profileId: id(file.profileId), storageId: id(file.storageId),
        ...(file.copy ? { managerId: id(file.managerId), sourceDriveFileId: file.sourceDriveFileId } : {}) };
      if (Object.entries(expected).some(([key, value]) => metadata.appProperties?.[key] !== value)
        || (metadata.appProperties?.storageConnectionId && metadata.appProperties.storageConnectionId !== id(file.storageConnectionId))) throw new Error("Sample document ownership could not be verified.");
    }
    if (!apply) { result.success = true; console.log(JSON.stringify(result)); return; }
    const backup = `/tmp/cosmosis-onboarding-work/sample-reset-before-${randomUUID()}.json`;
    await fs.mkdir("/tmp/cosmosis-onboarding-work", { recursive: true });
    await fs.writeFile(backup, JSON.stringify({ profiles, copies, reports }, null, 2), { mode: 0o600, flag: "wx" });
    result.privateMetadataBackup = backup;
    await Cleanup.init();
    for (const file of files) {
      const key = `google-drive:${id(file.storageConnectionId)}:${file.driveFileId}`;
      await Cleanup.findOneAndUpdate({ key }, { $setOnInsert: { key, driveFileId: file.driveFileId, companyId, storageConnectionId: file.storageConnectionId,
        clientId: file.clientId, profileId: file.profileId, storageId: file.storageId, reason: "deleted", status: "pending" } }, { upsert: true });
    }
    for (const profile of profiles) {
      await Profile.updateOne({ _id: profile._id, companyId, userId: profile.userId }, {
        $pull: { "documents.uploads": { storageId: { $in: storageIds } }, "documents.history": { storageId: { $in: storageIds } } },
        $set: { "documents.driveLayoutPending": true },
      });
      const reset = await Profile.updateOne({ _id: profile._id, companyId, $or: [{ "onboardingForms.revision": { $exists: false } }, { "onboardingForms.revision": 0 }] }, {
        $set: { onboarding: deriveOnboardingState({}), "documents.passportUploaded": false, "documents.utilityBillUploaded": false, "documents.otherDocsNotes": "" },
        $unset: { onboardingForms: "", accountHolders: "", investmentServices: "", externalAdvisers: "", sourceOfWealth: "", financialProfile: "", riskProfile: "" },
      });
      result.resetProfiles += reset.matchedCount;
    }
    for (const file of files) {
      const stillActive = await Profile.exists({ companyId, "documents.uploads": { $elemMatch: { driveFileId: file.driveFileId, storageConnectionId: file.storageConnectionId } } });
      if (stillActive) throw new Error("A sample file became actively referenced; cleanup was deferred.");
      if (!file.missing) {
        await (await getDriveStorage({ companyId: COMPANY, storageConnectionId: id(file.storageConnectionId) })).deleteFile(file.driveFileId);
        result.removedFiles += 1;
      }
      await Cleanup.updateOne({ key: `google-drive:${id(file.storageConnectionId)}:${file.driveFileId}` }, { $set: { status: "completed", completedAt: new Date(), purgeAt: new Date(Date.now() + 7 * 86400000) } });
    }
    await Replica.deleteMany({ _id: { $in: copies.map((copy) => copy._id) }, companyId });
    if (reports.length) result.resetReports = (await Report.deleteMany({ _id: { $in: reports.map((report) => report._id) }, companyId })).deletedCount;
    // Old active accounts used the schema's implicit ongoing default. Persist it
    // only after verifying the current client and assigned manager memberships.
    const legacy = await Profile.find({ status: { $exists: false } }).select("_id userId companyId assignedToUserId").lean();
    for (const profile of legacy) {
      const [client, manager] = await Promise.all([
        User.exists({ _id: profile.userId, companyId: profile.companyId, role: "client", isActive: { $ne: false } }),
        User.exists({ _id: profile.assignedToUserId, companyId: profile.companyId, role: "rm", isActive: { $ne: false } }),
      ]);
      if (client && manager) result.normalizedLegacyProfiles += (await Profile.updateOne({ _id: profile._id, status: { $exists: false } }, { $set: { status: "ongoing" } })).modifiedCount;
    }
    await Profile.updateMany({ "onboarding.status": "not_started", "onboarding.completedSteps": { $size: 0 }, "onboarding.progress": { $gt: 0 },
      $or: [{ "onboardingForms.revision": { $exists: false } }, { "onboardingForms.revision": 0 }] }, { $set: { "onboarding.progress": 0 } });
    result.success = true;
    console.log(JSON.stringify(result));
  } catch { console.error(JSON.stringify({ ...result, error: "Sample reset did not finish. Retry the read-only plan; pending deletions retain protected cleanup records." })); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
if (require.main === module) main().catch(() => { console.error("Sample reset could not start. No credentials were printed."); process.exitCode = 1; });
