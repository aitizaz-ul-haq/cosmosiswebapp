// Explicitly authorized live integration: create invented test data only, then
// delete only its tracked files, invented manager folders, users and profile.
// Nemesis's existing company/account/root and original documents are retained.
// Never enumerate existing clients or read existing client document content.
const assert = require("node:assert/strict");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const ROOT = path.resolve(__dirname, "..");

function dummyPdf(text) {
  const stream = `BT /F1 12 Tf 20 50 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
  let body = "%PDF-1.4\n"; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(body)); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
}
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function content(stream) { const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return Buffer.concat(chunks); }

async function main() {
  loadEnvConfig(ROOT, false, { info() {}, error() {} });
  // Prove application operations no longer use either legacy global value.
  delete process.env.GOOGLE_REFRESH_TOKEN;
  delete process.env.GOOGLE_DRIVE_FOLDER_ID;
  const mongoose = require("mongoose");
  const runId = randomUUID();
  let companyId, companyName, storageConnectionId;
  const clientId = new mongoose.Types.ObjectId();
  const profileId = new mongoose.Types.ObjectId(), managerId = new mongoose.Types.ObjectId(), sharedManagerId = new mongoose.Types.ObjectId();
  const clientName = `Invented Client ${runId}`, managerName = `Invented Manager ${runId}`, sharedManagerName = `Invented Shared Manager ${runId}`;
  const ownedFileIds = new Set(), cleanupFailures = [];
  const result = { runId, success: false, checks: {}, cleanup: {} };
  let storage, safeStorageError, StorageFolder, ClientProfile, StorageReplica, DocumentUploadSession, StorageCleanup, Company, User;
  const profileFilter = { _id: profileId, companyId, userId: clientId };
  const collectOwnedFiles = async () => {
    if (DocumentUploadSession) for (const row of await DocumentUploadSession.find({ companyId, profileId }).select("driveFileId").lean()) if (row.driveFileId) ownedFileIds.add(row.driveFileId);
    if (StorageReplica) for (const row of await StorageReplica.find({ companyId, profileId }).lean()) {
      if (row.driveFileId) ownedFileIds.add(row.driveFileId);
      if (row.sourceDriveFileId) ownedFileIds.add(row.sourceDriveFileId);
    }
    if (ClientProfile) {
      const profile = await ClientProfile.findOne(profileFilter).select("documents").lean();
      for (const upload of [...profile?.documents?.uploads || [], ...profile?.documents?.history || []]) if (upload.driveFileId) ownedFileIds.add(upload.driveFileId);
    }
  };
  try {
    const service = loadServerModule("src/lib/storage/googleDriveStorage.js");
    safeStorageError = service.safeStorageError;
    const { getDocumentProvider } = loadServerModule("src/lib/storage/documentProvider.js");
    const { connectToDatabase } = loadServerModule("src/lib/mongodb.js");
    const uploads = loadServerModule("src/lib/documentUploads.js");
    const placement = loadServerModule("src/lib/storage/documentPlacement.js");
    const fileApi = loadServerModule("src/app/api/client-documents/file/[id]/route.js");
    StorageFolder = loadServerModule("src/models/StorageFolder.js").default;
    ClientProfile = loadServerModule("src/models/ClientProfile.js").default;
    StorageReplica = loadServerModule("src/models/StorageReplica.js").default;
    DocumentUploadSession = loadServerModule("src/models/DocumentUploadSession.js").default;
    StorageCleanup = loadServerModule("src/models/StorageCleanup.js").default;
    Company = loadServerModule("src/models/Company.js").default;
    User = loadServerModule("src/models/User.js").default;
    await connectToDatabase();
    const company = await Company.findOne({ tenantKey: "nsam", legalName: /^Nemesis Asset Management$/i }).lean();
    assert(company?.documentStorage?.storageConnectionId, "Nemesis must have a migrated company storage connection.");
    companyId = company._id; companyName = company.name;
    profileFilter.companyId = companyId;
    storageConnectionId = String(company.documentStorage.storageConnectionId);
    storage = await service.getDriveStorage({ companyId: String(companyId), storageConnectionId });
    assert.equal(storage.layoutVersion, "manager-client-v2");
    assert.equal((await storage.getAccountInfo()).accountEmail, "alternativeemailfortesting438@gmail.com");
    assert((await storage.testConnection()).connected);
    const quota = await storage.getStorageQuota();
    result.quota = { totalBytes: quota.totalBytes, usedBytes: quota.usedBytes, availableBytes: quota.availableBytes };
    result.rootFolderId = await storage.ensureRootFolder();
    result.checks.authenticationAndQuota = true;
    const passwordHash = require("bcryptjs").hashSync(randomUUID(), 4);
    await User.create([
      { _id: managerId, username: `drive-live-manager-${runId}`, passwordHash, role: "rm", companyId, companyName, fullName: managerName, isActive: true },
      { _id: sharedManagerId, username: `drive-live-shared-${runId}`, passwordHash, role: "rm", companyId, companyName, fullName: sharedManagerName, isActive: true },
      { _id: clientId, username: `drive-live-client-${runId}`, passwordHash, role: "client", companyId, companyName, fullName: clientName, isActive: true },
    ]);
    await ClientProfile.create({ ...profileFilter, companyName, createdByUserId: managerId, assignedToUserId: managerId,
      sharedWithUserIds: [sharedManagerId], isShared: true, createdByNameSnapshot: managerName, status: "ongoing", onboardingType: "individual" });
    const identity = { id: String(clientId), companyId: String(companyId), role: "client" };
    const binding = { companyId: String(companyId), clientId: String(clientId), profileId: String(profileId), cosmosisTestRun: runId };
    const requestFolder = (category, shared = false) => ({ companyId: String(companyId), companyName,
      managerId: String(shared ? sharedManagerId : managerId), managerName: shared ? sharedManagerName : managerName,
      clientId: String(clientId), clientName, category });
    const credentials = await loadServerModule("src/lib/storage/storageConnections.js").resolveDriveConnectionCredentials({ companyId, storageConnectionId });
    const second = service.createGoogleDriveStorage({ ...credentials, connectionId: storageConnectionId, rootFolderId: result.rootFolderId });
    const concurrent = await Promise.all([
      storage.ensureClientFolder(requestFolder("Identity")), second.ensureClientFolder(requestFolder("Identity")), storage.ensureClientFolder(requestFolder("Proof of Address")),
    ]);
    assert.equal(new Set(concurrent).size, 1);
    const clientFolderId = concurrent[0];
    for (const category of service.DOCUMENT_CATEGORIES) assert.equal(await second.ensureClientFolder(requestFolder(category)), clientFolderId);
    const sharedFolderId = await storage.ensureClientFolder(requestFolder("Identity", true));
    assert.notEqual(clientFolderId, sharedFolderId);
    const rows = await StorageFolder.find({ companyId, managerId: { $in: [managerId, sharedManagerId] } }).lean();
    assert.equal(rows.length, 4); assert.equal(new Set(rows.map((row) => row.driveFolderId)).size, 4);
    assert(rows.every((row) => String(row.storageConnectionId) === storageConnectionId));
    const clientFolder = await storage.getFileMetadata(clientFolderId), managerFolder = await storage.getFileMetadata(clientFolder.parents[0]);
    const companyFolder = await storage.getFileMetadata(managerFolder.parents[0]);
    assert.equal(clientFolder.name, `${clientName} [${clientId}]`); assert.equal(managerFolder.name, `${managerName} [${managerId}]`); assert.equal(companyFolder.name, `${companyName} [${companyId}]`);
    result.checks.namedCompanyManagerClientHierarchy = true;
    result.checks.categoriesDoNotCreateSubfolders = true;
    result.checks.concurrentFolderIdempotence = true;
    const pdf = dummyPdf(`Invented Cosmosis storage test ${runId}`);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=", "base64");
    const upload = async (name, bytes, category, replaceStorageId) => {
      const done = await uploads.uploadSmallDocument(identity, { name, bytes, category, uploadId: randomUUID(), replaceStorageId });
      await collectOwnedFiles();
      assert.equal(done.complete, true); assert.notEqual(done.storageSyncPending, true);
      const profile = await ClientProfile.findOne(profileFilter).lean();
      const document = profile.documents.uploads.find((row) => String(row.storageId) === done.document.url.split("/").at(-1));
      assert(document); assert.equal(document.driveFolderId, clientFolderId); assert.equal(String(document.driveManagerId), String(managerId));
      assert.equal(String(document.storageConnectionId), storageConnectionId);
      return document;
    };
    const firstPdf = await upload("cosmosis-dummy.pdf", pdf, "Identity");
    const sameName = await upload("cosmosis-dummy.pdf", pdf, "Identity");
    const image = await upload("cosmosis-dummy.png", png, "Proof of Address");
    assert.notEqual(firstPdf.driveFileId, sameName.driveFileId);
    result.checks.applicationPdfAndPngUploads = true;
    result.checks.duplicateFilenameIsolation = true;
    const saved = await ClientProfile.findOne(profileFilter).lean();
    assert.equal(saved.documents.uploads.length, 3); assert.equal(saved.documents.uploads[0].storageProvider, "google-drive");
    const readyReplicas = async () => StorageReplica.find({ companyId, profileId, status: "ready" }).lean();
    const copies = await readyReplicas(); assert.equal(copies.length, 3);
    for (const replica of copies) {
      const file = await storage.getFileMetadata(replica.driveFileId), source = saved.documents.uploads.find((entry) => entry.driveFileId === replica.sourceDriveFileId);
      assert(source); assert(file.parents.includes(sharedFolderId)); assert.equal(file.appProperties.companyId, String(companyId)); assert.equal(file.appProperties.clientId, String(clientId));
      assert.deepEqual(await content(await storage.getFileStream(replica.driveFileId)), source.mimeType === "image/png" ? png : pdf);
    }
    const beforeRetryIds = copies.map((row) => row.driveFileId).sort();
    await placement.synchronizeClientDocumentPlacement(String(profileId));
    assert.deepEqual((await readyReplicas()).map((row) => row.driveFileId).sort(), beforeRetryIds);
    result.checks.sharedManagerPhysicalCopiesAndRetryIdempotence = true;
    result.checks.mongoMetadataRoundtrip = true;
    const provider = getDocumentProvider(firstPdf), normalized = await provider.getMetadata();
    assert.equal(normalized.companyId, String(companyId)); assert.equal(normalized.storageId, String(firstPdf.storageId)); assert.equal(normalized.sizeBytes, pdf.length);
    assert.deepEqual(await content(await provider.openReadStream({ start: 0, end: 4 })), Buffer.from("%PDF-"));
    assert.deepEqual(await content(await provider.openReadStream()), pdf);
    const jwt = require("jsonwebtoken");
    const requestFor = (actor, storageId, options = {}) => new Request(`https://storage-live.example.test/api/client-documents/file/${storageId}${options.download ? "?download=1" : ""}`, {
      headers: { ...(actor ? { Authorization: `Bearer ${jwt.sign(actor, process.env.JWT_SECRET, { expiresIn: "5m" })}` } : {}), ...(options.range ? { Range: options.range } : {}) },
    });
    const contextFor = (id) => ({ params: { id: String(id) } });
    const managers = [managerId, sharedManagerId].map((id) => ({ id: String(id), companyId: String(companyId), role: "rm" }));
    for (const actor of [identity, ...managers]) {
      const response = await fileApi.GET(requestFor(actor, firstPdf.storageId), contextFor(firstPdf.storageId)); assert.equal(response.status, 200); assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdf);
    }
    const range = await fileApi.GET(requestFor(identity, firstPdf.storageId, { range: "bytes=0-4" }), contextFor(firstPdf.storageId)); assert.equal(range.status, 206); assert.equal(await range.text(), "%PDF-");
    const head = await fileApi.HEAD(requestFor(identity, firstPdf.storageId), contextFor(firstPdf.storageId)); assert.equal(head.status, 200); assert.equal(head.body, null);
    const download = await fileApi.GET(requestFor(identity, image.storageId, { download: true }), contextFor(image.storageId)); assert(download.headers.get("content-disposition").startsWith("attachment;")); assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
    assert.equal((await fileApi.GET(requestFor(null, firstPdf.storageId), contextFor(firstPdf.storageId))).status, 401);
    assert.equal((await fileApi.GET(requestFor({ ...managers[0], companyId: String(new mongoose.Types.ObjectId()) }, firstPdf.storageId), contextFor(firstPdf.storageId))).status, 403);
    result.checks.protectedApplicationViewingDownloadingAndSecurity = true;
    await ClientProfile.updateOne(profileFilter, { $set: { assignedToUserId: sharedManagerId, sharedWithUserIds: [managerId], "documents.driveLayoutPending": true } });
    await placement.synchronizeClientDocumentPlacement(String(profileId)); await collectOwnedFiles();
    const reassigned = await ClientProfile.findOne(profileFilter).lean(); assert(reassigned.documents.uploads.every((entry) => entry.driveFolderId === sharedFolderId));
    assert.equal((await readyReplicas()).length, 3); assert((await readyReplicas()).every((entry) => String(entry.managerId) === String(managerId)));
    assert.equal(reassigned.documents.uploads[0].driveFileId, firstPdf.driveFileId);
    await ClientProfile.updateOne(profileFilter, { $set: { sharedWithUserIds: [], isShared: false, "documents.driveLayoutPending": true } });
    await placement.synchronizeClientDocumentPlacement(String(profileId));
    assert.equal((await readyReplicas()).length, 0); assert.equal((await fileApi.GET(requestFor(managers[0], firstPdf.storageId), contextFor(firstPdf.storageId))).status, 404);
    await ClientProfile.updateOne(profileFilter, { $set: { assignedToUserId: managerId, sharedWithUserIds: [sharedManagerId], isShared: true, "documents.driveLayoutPending": true } });
    await placement.synchronizeClientDocumentPlacement(String(profileId)); await collectOwnedFiles();
    assert.equal((await readyReplicas()).length, 3);
    result.checks.assignmentSharingChangesAndResharing = true;
    const replacementBytes = dummyPdf(`Replacement for invented test ${runId}`);
    const replaced = await upload("cosmosis-replacement.pdf", replacementBytes, "Identity", String(firstPdf.storageId));
    assert.equal(replaced.version, 2); assert.notEqual(replaced.driveFileId, firstPdf.driveFileId);
    assert(!(await readyReplicas()).some((row) => row.sourceDriveFileId === firstPdf.driveFileId));
    const replacementCopy = (await readyReplicas()).find((row) => row.sourceDriveFileId === replaced.driveFileId); assert(replacementCopy);
    assert.deepEqual(await content(await storage.getFileStream(replacementCopy.driveFileId)), replacementBytes);
    // The global reconciler also visits real profiles. This live test only
    // removes the explicitly tracked synthetic superseded source instead.
    await storage.deleteFile(firstPdf.driveFileId);
    await assert.rejects(storage.getFileMetadata(firstPdf.driveFileId), (error) => error.code === "STORAGE_NOT_FOUND");
    result.checks.applicationReplacementUpdatesAllCopies = true;
    const deletion = await fileApi.DELETE(requestFor(identity, image.storageId), contextFor(image.storageId)); assert.equal(deletion.status, 200);
    await placement.synchronizeClientDocumentPlacement(String(profileId));
    assert(!(await readyReplicas()).some((row) => row.sourceDriveFileId === image.driveFileId));
    await assert.rejects(storage.getFileMetadata(image.driveFileId), (error) => error.code === "STORAGE_NOT_FOUND");
    result.checks.applicationDeletionRemovesAllCopies = true;
    const legacyFolderId = await storage.generateFileId();
    await storage.createFolder({ fileId: legacyFolderId, name: "Invented old category folder", parentId: clientFolderId, appProperties: binding });
    await storage.moveFile({ fileId: sameName.driveFileId, folderId: legacyFolderId });
    await ClientProfile.updateOne({ ...profileFilter, "documents.uploads.storageId": sameName.storageId }, { $set: { "documents.uploads.$.driveFolderId": legacyFolderId, "documents.driveLayoutPending": true } });
    await placement.synchronizeClientDocumentPlacement(String(profileId));
    const organized = (await ClientProfile.findOne(profileFilter).lean()).documents.uploads.find((entry) => String(entry.storageId) === String(sameName.storageId));
    assert.equal(organized.driveFileId, sameName.driveFileId); assert.equal(organized.driveFolderId, clientFolderId); assert((await storage.getFileMetadata(sameName.driveFileId)).parents.includes(clientFolderId));
    result.checks.existingDocumentOrganizationPreservesIdentity = true;
    const large = Buffer.alloc(3 * 1024 * 1024 + 8192, 65), largeUploadId = randomUUID();
    const started = await uploads.initializeDocumentUpload(identity, { name: "cosmosis-chunked-dummy.txt", sizeBytes: large.length, sha256: hash(large), uploadId: largeUploadId, category: "Other Documents" });
    const chunk = 3 * 1024 * 1024;
    const partial = await uploads.receiveDocumentChunk(identity, started.uploadSessionId, { bytes: large.subarray(0, chunk), start: 0, total: large.length });
    assert.equal(partial.complete, false); assert.equal(partial.nextOffset, chunk);
    assert.equal((await uploads.getDocumentUploadStatus(identity, started.uploadSessionId)).nextOffset, chunk);
    const complete = await uploads.receiveDocumentChunk(identity, started.uploadSessionId, { bytes: large.subarray(chunk), start: chunk, total: large.length });
    assert.equal(complete.complete, true); assert.notEqual(complete.storageSyncPending, true); await collectOwnedFiles();
    const largeSaved = (await ClientProfile.findOne(profileFilter).lean()).documents.uploads.find((entry) => entry.uploadId === largeUploadId);
    const largeCopy = (await readyReplicas()).find((entry) => entry.sourceDriveFileId === largeSaved.driveFileId); assert(largeCopy);
    assert.equal(hash(await content(await storage.getFileStream(largeCopy.driveFileId))), hash(large));
    result.checks.applicationResumableChunksAndSharedCopy = true;
    result.checks.companyConnectionWithoutGlobalTokenOrRoot = true;
    result.success = true;
  } catch (error) {
    const safe = safeStorageError?.(error);
    result.error = { code: error?.name === "AssertionError" ? "LIVE_TEST_ASSERTION" : safe?.code || "LIVE_TEST_FAILED",
      message: error?.name === "AssertionError" ? "A dummy-document integration check did not pass." : safe?.message || "The live dummy-document checks could not complete." };
    process.exitCode = 1;
  } finally {
    try { await collectOwnedFiles(); } catch { cleanupFailures.push({ type: "dummy-file-records", id: String(profileId) }); }
    if (storage) {
      for (const id of ownedFileIds) {
        try { await storage.deleteFile(id); } catch { cleanupFailures.push({ type: "dummy-file", id }); }
      }
      if (StorageFolder) {
        try {
          const rows = await StorageFolder.find({ companyId, managerId: { $in: [managerId, sharedManagerId] } }).lean();
          const managerFolders = rows.filter((row) => !row.clientId && [String(managerId), String(sharedManagerId)].includes(String(row.managerId)));
          for (const folder of managerFolders) {
            const metadata = await storage.getFileMetadata(folder.driveFolderId);
            if (metadata.appProperties?.companyId !== String(companyId) || metadata.appProperties?.managerId !== String(folder.managerId)) throw new Error("Unconfirmed test folder ownership");
            await storage.deleteFile(folder.driveFolderId);
          }
          result.cleanup.syntheticManagerFoldersRemoved = managerFolders.length;
          if (!cleanupFailures.length) {
            await StorageFolder.deleteMany({ companyId, managerId: { $in: [managerId, sharedManagerId] } });
            await StorageReplica?.deleteMany({ companyId, profileId });
            await DocumentUploadSession?.deleteMany({ companyId, profileId });
            await StorageCleanup?.deleteMany({ companyId, profileId });
            result.cleanup.syntheticStorageRecordsRemoved = true;
          }
        } catch { cleanupFailures.push({ type: "dummy-company-folders", id: String(companyId) }); }
      }
    }
    if (ClientProfile) {
      try { await ClientProfile.deleteOne(profileFilter); result.cleanup.dummyProfileRemoved = true; }
      catch { cleanupFailures.push({ type: "dummy-profile", id: String(profileId) }); }
    }
    if (User) {
      try { await User.deleteMany({ _id: { $in: [clientId, managerId, sharedManagerId] }, companyId }); result.cleanup.syntheticAccountsRemoved = true; }
      catch { cleanupFailures.push({ type: "dummy-accounts", id: String(companyId) }); }
    }
    result.cleanup.existingCompanyAndConnectionRetained = true;
    result.cleanup.trackedDummyFiles = ownedFileIds.size;
    result.cleanup.rootFolderRetained = true;
    result.cleanup.failures = cleanupFailures;
    if (cleanupFailures.length) { result.success = false; process.exitCode = 1; }
    await mongoose.disconnect().catch(() => {});
    console.log(JSON.stringify(result));
  }
}

if (require.main === module) main().catch(() => { console.error(JSON.stringify({ success: false, error: "Live storage checks could not be started." })); process.exitCode = 1; });
module.exports = { dummyPdf };
