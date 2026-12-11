// Explicitly authorized live integration: create invented test data only, then
// delete its tracked files, fresh company hierarchy, cache rows and dummy profile.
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
  const mongoose = require("mongoose");
  const runId = randomUUID();
  const companyId = new mongoose.Types.ObjectId(), clientId = new mongoose.Types.ObjectId();
  const profileId = new mongoose.Types.ObjectId(), actorId = new mongoose.Types.ObjectId();
  const ownedFileIds = new Set();
  const cleanupFailures = [];
  const result = { runId, success: false, checks: {}, cleanup: {} };
  let storage, StorageFolder, ClientProfile, safeStorageError;
  try {
    const service = loadServerModule("src/lib/storage/googleDriveStorage.js");
    safeStorageError = service.safeStorageError;
    const { getDocumentProvider } = loadServerModule("src/lib/storage/documentProvider.js");
    const { connectToDatabase } = loadServerModule("src/lib/mongodb.js");
    StorageFolder = loadServerModule("src/models/StorageFolder.js").default;
    ClientProfile = loadServerModule("src/models/ClientProfile.js").default;
    storage = service.getDriveStorage();
    assert((await storage.testConnection()).connected);
    const quota = await storage.getStorageQuota();
    result.quota = { totalBytes: quota.totalBytes, usedBytes: quota.usedBytes, availableBytes: quota.availableBytes };
    result.rootFolderId = await storage.ensureRootFolder();
    result.checks.authenticationAndQuota = true;
    const binding = { companyId: String(companyId), clientId: String(clientId), profileId: String(profileId), cosmosisTestRun: runId };
    const requestFolder = (category) => ({ companyId: String(companyId), clientId: String(clientId), category });
    // Different service instances exercise MongoDB's unique-key claim, rather
    // than relying on an in-process promise to prevent duplicate folders.
    const second = service.createGoogleDriveStorage({ rootFolderId: result.rootFolderId });
    const concurrent = await Promise.all([
      storage.ensureClientFolder(requestFolder("Identity")), second.ensureClientFolder(requestFolder("Identity")),
      storage.ensureClientFolder(requestFolder("Identity")),
    ]);
    assert.equal(new Set(concurrent).size, 1);
    const folders = new Map([["Identity", concurrent[0]]]);
    for (const category of service.DOCUMENT_CATEGORIES) folders.set(category, await storage.ensureClientFolder(requestFolder(category)));
    for (const [category, id] of folders) assert.equal(await second.ensureClientFolder(requestFolder(category)), id);
    const rows = await StorageFolder.find({ companyId }).lean();
    assert.equal(rows.length, 10); assert.equal(new Set(rows.map((row) => row.driveFolderId)).size, 10);
    result.checks.folderHierarchyAndAllCategories = true;
    result.checks.concurrentFolderIdempotence = true;
    await connectToDatabase();
    await ClientProfile.create({ _id: profileId, userId: clientId, companyId,
      companyName: `Cosmosis integration test ${runId}`, createdByUserId: actorId, assignedToUserId: actorId,
      createdByNameSnapshot: `Invented integration ${runId}`, status: "ongoing", onboardingType: "individual" });
    const pdf = dummyPdf(`Invented Cosmosis storage test ${runId}`);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=", "base64");
    const upload = async (name, mimeType, bytes, category) => {
      const fileId = await storage.generateFileId(); ownedFileIds.add(fileId);
      const storageId = new mongoose.Types.ObjectId(), uploadId = randomUUID();
      const folderId = folders.get(category);
      const file = await storage.uploadFile({ fileId, folderId, name, mimeType, bytes,
        appProperties: { ...binding, storageId: String(storageId), uploadId, category } });
      assert.equal(file.id, fileId);
      return { uploadId, storageId, storageProvider: "google-drive", driveFileId: fileId, driveFolderId: folderId,
        companyId, clientId, uploadedBy: actorId, category, status: "uploaded", version: 1,
        originalName: name, label: name, url: `/api/client-documents/file/${storageId}`, mimeType,
        sizeBytes: bytes.length, sha256: hash(bytes), uploadedAt: new Date() };
    };
    const firstPdf = await upload("cosmosis-dummy.pdf", "application/pdf", pdf, "Identity");
    const sameName = await upload("cosmosis-dummy.pdf", "application/pdf", pdf, "Identity");
    const image = await upload("cosmosis-dummy.png", "image/png", png, "Proof of Address");
    assert.notEqual(firstPdf.driveFileId, sameName.driveFileId);
    result.checks.pdfAndPngUploads = true;
    result.checks.duplicateFilenameIsolation = true;
    const metadata = await storage.getFileMetadata(firstPdf.driveFileId);
    assert.equal(metadata.appProperties.companyId, String(companyId));
    assert.equal(metadata.appProperties.clientId, String(clientId));
    assert.equal(metadata.appProperties.profileId, String(profileId));
    const saved = await ClientProfile.findOneAndUpdate({ _id: profileId, companyId, userId: clientId },
      { $push: { "documents.uploads": { $each: [firstPdf, sameName, image] } } }, { new: true, runValidators: true }).lean();
    assert.equal(saved.documents.uploads.length, 3);
    assert.equal(saved.documents.uploads[0].driveFileId, firstPdf.driveFileId);
    assert.equal(saved.documents.uploads[0].storageProvider, "google-drive");
    result.checks.mongoMetadataRoundtrip = true;
    const provider = getDocumentProvider(saved.documents.uploads[0]);
    const normalized = await provider.getMetadata();
    assert.equal(normalized.companyId, String(companyId)); assert.equal(normalized.storageId, String(firstPdf.storageId));
    assert.equal(normalized.sizeBytes, pdf.length);
    assert.deepEqual(await content(await provider.openReadStream({ start: 0, end: 4 })), Buffer.from("%PDF-"));
    assert.deepEqual(await content(await provider.openReadStream()), pdf);
    assert.deepEqual(await content(await storage.getFileStream(image.driveFileId)), png);
    result.checks.protectedProviderMetadataAndRangedRead = true;
    result.checks.fullPdfAndImageDownload = true;
    const replacement = dummyPdf(`Replacement for invented test ${runId}`);
    const replaced = await storage.replaceFile({ fileId: firstPdf.driveFileId, name: "cosmosis-replacement.pdf", mimeType: "application/pdf", bytes: replacement });
    assert.equal(replaced.id, firstPdf.driveFileId);
    assert.deepEqual(await content(await storage.getFileStream(firstPdf.driveFileId)), replacement);
    const resaved = await ClientProfile.findOneAndUpdate({ _id: profileId, companyId }, { $set: {
      "documents.uploads.0.originalName": "cosmosis-replacement.pdf", "documents.uploads.0.sizeBytes": replacement.length,
      "documents.uploads.0.sha256": hash(replacement), "documents.uploads.0.version": 2,
    } }, { new: true, runValidators: true }).lean();
    assert.equal(resaved.documents.uploads[0].version, 2);
    result.checks.serviceReplacementAndVersionMetadata = true;
    await storage.deleteFile(image.driveFileId);
    await assert.rejects(storage.getFileMetadata(image.driveFileId), (error) => error.code === "STORAGE_NOT_FOUND");
    result.checks.documentDeletion = true;
    const large = Buffer.alloc(3 * 1024 * 1024 + 8192, 32); pdf.copy(large);
    const largeId = await storage.generateFileId(); ownedFileIds.add(largeId);
    const session = await storage.startResumableUpload({ fileId: largeId, folderId: folders.get("Other Documents"),
      name: "cosmosis-chunked-dummy.pdf", mimeType: "application/pdf", sizeBytes: large.length,
      appProperties: { ...binding, storageId: String(new mongoose.Types.ObjectId()), uploadId: randomUUID() } });
    const chunk = 3 * 1024 * 1024;
    const partial = await storage.uploadChunk({ sessionUrl: session.sessionUrl, bytes: large.subarray(0, chunk), start: 0, total: large.length });
    assert.equal(partial.complete, false); assert.equal(partial.nextOffset, chunk);
    const progress = await storage.getUploadStatus({ sessionUrl: session.sessionUrl, total: large.length });
    assert.equal(progress.nextOffset, chunk);
    const complete = await storage.uploadChunk({ sessionUrl: session.sessionUrl, bytes: large.subarray(chunk), start: chunk, total: large.length });
    assert.equal(complete.complete, true);
    assert.equal(hash(await content(await storage.getFileStream(largeId))), hash(large));
    result.checks.resumableThreeMiBChunksAndRecoveryStatus = true;
    const orphan = await upload("cosmosis-cleanup-dummy.txt", "text/plain", Buffer.from("Invented failed database write cleanup"), "Other Documents");
    // Simulate a rejected metadata write only for this tracked dummy upload.
    await storage.deleteFile(orphan.driveFileId);
    await assert.rejects(storage.getFileMetadata(orphan.driveFileId), (error) => error.code === "STORAGE_NOT_FOUND");
    result.checks.failedMetadataWriteCleanup = true;
    result.success = true;
  } catch (error) {
    const safe = safeStorageError?.(error);
    result.error = { code: error?.name === "AssertionError" ? "LIVE_TEST_ASSERTION" : safe?.code || "LIVE_TEST_FAILED",
      message: error?.name === "AssertionError" ? "A dummy-document integration check did not pass." : safe?.message || "The live dummy-document checks could not complete." };
    process.exitCode = 1;
  } finally {
    if (storage) {
      for (const id of ownedFileIds) {
        try { await storage.deleteFile(id); } catch { cleanupFailures.push({ type: "dummy-file", id }); }
      }
      if (StorageFolder) {
        try {
          const rows = await StorageFolder.find({ companyId }).lean();
          const companyFolder = rows.find((row) => !row.clientId && row.name === String(companyId));
          if (companyFolder) {
            const metadata = await storage.getFileMetadata(companyFolder.driveFolderId);
            if (metadata.appProperties?.companyId !== String(companyId)) throw new Error("Unconfirmed test folder ownership");
            await storage.deleteFile(companyFolder.driveFolderId);
          }
          if (!cleanupFailures.length) await StorageFolder.deleteMany({ companyId });
          result.cleanup.syntheticFolderHierarchyRemoved = Boolean(companyFolder);
        } catch { cleanupFailures.push({ type: "dummy-company-folders", id: String(companyId) }); }
      }
    }
    if (ClientProfile) {
      try { await ClientProfile.deleteOne({ _id: profileId, companyId, userId: clientId }); result.cleanup.dummyProfileRemoved = true; }
      catch { cleanupFailures.push({ type: "dummy-profile", id: String(profileId) }); }
    }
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
