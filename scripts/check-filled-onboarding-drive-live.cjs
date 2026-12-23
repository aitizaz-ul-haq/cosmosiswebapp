// Explicit live integration using invented records/files only. Requires --apply.
// Existing client forms, documents, account settings and credentials are never changed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule: load } = require("./lib/load-server-module.cjs");

const ROOT = path.resolve(__dirname, "..");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const id = value => String(value?._id || value || "");
const read = async stream => { const chunks = [];for await (const chunk of stream) chunks.push(Buffer.from(chunk));return Buffer.concat(chunks); };

async function main() {
  if (!process.argv.includes("--apply")) {
    console.log("Read-only: use --apply to create, verify and remove invented Drive onboarding fixtures.");
    return;
  }
  loadEnvConfig(ROOT, false, { info() {}, error() {} });
  const mongoose = require("mongoose"), jwt = require("jsonwebtoken");
  const runId = randomUUID(), clientId = new mongoose.Types.ObjectId(), managerId = new mongoose.Types.ObjectId(), officerId = new mongoose.Types.ObjectId(), profileId = new mongoose.Types.ObjectId();
  const result = { runId, success: false, checks: {}, cleanup: { failures: [] } };
  const fileIds = new Set(), folderIds = new Set();
  let companyId, storageConnectionId, storage, User, Profile, Pdf, State, Folder;
  const scope = () => ({ companyId, profileId });
  const publicationScope = () => ({ _id: profileId, companyId, userId: clientId });
  const request = (route, actor, body, method = body ? "POST" : "GET", range) => new Request(`http://fixture.example.test/api/${route}`, {
    method, headers: { Authorization: `Bearer ${jwt.sign(actor, process.env.JWT_SECRET, { expiresIn: "10m" })}`,
      ...(body ? { "Content-Type": "application/json" } : {}), ...(range ? { Range: range } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const collect = value => {
    if (!value || typeof value !== "object") return;
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "string" && /(?:driveFileId|currentDriveFileId)$/i.test(key)) fileIds.add(entry);
      else if (typeof entry === "string" && /(?:driveFolderId|historyFolderId|currentFolderId)$/i.test(key)) folderIds.add(entry);
      else if (entry && typeof entry === "object" && !Buffer.isBuffer(entry) && !entry._bsontype) collect(entry);
    }
  };
  const check = (name, condition = true) => { assert(condition, name);result.checks[name] = true;console.log(`PASS ${name}`); };
  try {
    await load("src/lib/mongodb.js").connectToDatabase();
    User = load("src/models/User.js").default;Profile = load("src/models/ClientProfile.js").default;
    Pdf = load("src/models/FilledOnboardingPdf.js").default;State = load("src/models/FilledOnboardingPdfState.js").default;
    Folder = load("src/models/StorageFolder.js").default;
    const Company = load("src/models/Company.js").default;
    const company = await Company.findOne({ name: /^Nemesis$/i }).lean();
    assert(company?.documentStorage?.storageConnectionId, "The configured Nemesis Drive connection is required.");
    companyId = company._id;storageConnectionId = id(company.documentStorage.storageConnectionId);
    storage = await load("src/lib/storage/googleDriveStorage.js").getDriveStorage({ companyId: id(companyId), storageConnectionId });
    const passwordHash = require("bcryptjs").hashSync(randomUUID(), 4);
    await User.create([
      { _id: managerId, username: `filled-pdf-drive-live-manager-${runId}`, fullName: `Invented PDF Manager ${runId}`, passwordHash, role: "rm", companyId, companyName: company.name, isActive: true },
      { _id: officerId, username: `filled-pdf-drive-live-officer-${runId}`, fullName: `Invented PDF Officer ${runId}`, passwordHash, role: "supervisor", companyId, companyName: company.name, isActive: true },
      { _id: clientId, username: `filled-pdf-drive-live-client-${runId}`, fullName: `Invented PDF Client ${runId}`, passwordHash, role: "client", companyId, companyName: company.name, isActive: true },
    ]);
    await Profile.create({ _id: profileId, userId: clientId, companyId, companyName: company.name,
      assignedToUserId: managerId, createdByUserId: managerId, status: "ongoing", onboardingType: "individual" });
    const initial = await Profile.findOne({ _id: profileId, companyId }).lean();
    const placement = await load("src/lib/storage/documentPlacement.js").resolveDocumentPlacement(initial, { storageConnectionId });
    const folderId = placement.primary.folderId;folderIds.add(folderId);
    const uploads = [];
    for (const [index, category] of ["Identity", "Proof of Address"].entries()) {
      const storageId = new mongoose.Types.ObjectId(), driveFileId = await storage.generateFileId();fileIds.add(driveFileId);
      const bytes = Buffer.from(`Invented ${category} evidence for generated PDF integration ${runId}.`);
      const originalName = `invented-${index ? "address" : "identity"}.txt`;
      await storage.uploadFile({ fileId: driveFileId, folderId, name: originalName, mimeType: "text/plain", bytes,
        appProperties: { companyId: id(companyId), clientId: id(clientId), profileId: id(profileId), storageId: id(storageId), storageConnectionId, cosmosisTestRun: runId } });
      uploads.push({ storageId, storageProvider: "google-drive", storageConnectionId, driveFileId, driveFolderId: folderId,
        driveManagerId: managerId, originalName, label: originalName, category, mimeType: "text/plain", sizeBytes: bytes.length,
        sha256: hash(bytes), uploadedAt: new Date(), version: 1, url: `/api/client-documents/file/${storageId}` });
    }
    const completed = require("./check-onboarding-persistence.cjs").completeProfile();
    const snapshot = completed.onboardingForms.completedSnapshot;
    delete snapshot.filledFormDocument;
    snapshot.documents = uploads.map(upload => ({ storageId: id(upload.storageId), storageProvider: upload.storageProvider,
      storageConnectionId, driveFileId: upload.driveFileId, name: upload.originalName, category: upload.category,
      mimeType: upload.mimeType, sizeBytes: upload.sizeBytes, uploadedAt: upload.uploadedAt.toISOString() }));
    await Profile.updateOne({ _id: profileId, companyId, userId: clientId }, { $set: { status: "im_verification",
      onboarding: completed.onboarding, onboardingForms: completed.onboardingForms, "documents.uploads": uploads } });
    const actor = { id: id(clientId), companyId: id(companyId), role: "client" };
    const manager = { id: id(managerId), companyId: id(companyId), role: "rm" };
    const officer = { id: id(officerId), companyId: id(companyId), role: "supervisor" };
    const api = load("src/app/api/client-onboarding/route.js"), pdfApi = load("src/app/api/client-onboarding/pdf/route.js");
    const verification = load("src/app/api/onboarding-verification/route.js");
    const readProfile = () => Profile.findOne({ _id: profileId, companyId, userId: clientId }).select("+onboardingForms +onboardingVerification +onboardingVerificationHistory +onboardingImVerification +onboardingImVerificationHistory").lean();
    const currentState = () => State.findOne(publicationScope()).lean();
    const binding = row => row.onboardingForms.completedSnapshot.filledFormDocument;
    const canonical = async () => {
      const state = await currentState();assert(state?.currentDriveFileId, "A stable current Drive file must be recorded.");
      const metadata = await storage.getFileMetadata(state.currentDriveFileId);
      assert.equal(metadata.name, "Filled Onboarding Form.pdf");assert(metadata.parents.includes(folderId));
      assert.equal(metadata.appProperties.profileId, id(profileId));
      fileIds.add(state.currentDriveFileId);collect(state);
      return { state, metadata, bytes: await read(await storage.getFileStream(state.currentDriveFileId)) };
    };
    const first = await pdfApi.GET(request(`client-onboarding/pdf?profileId=${profileId}`, actor));
    assert.equal(first.status, 200, await first.clone().text().then(text => text.startsWith("%PDF-") ? "" : text));
    const originalBytes = Buffer.from(await first.arrayBuffer()), firstProfile = await readProfile(), firstBinding = binding(firstProfile);
    assert.equal(originalBytes.subarray(0, 5).toString(), "%PDF-");
    const firstCanonical = await canonical();assert.deepEqual(firstCanonical.bytes, originalBytes);
    check("currentPdfLivesAlongsideSupportingDriveDocuments");
    const stableId = firstCanonical.state.currentDriveFileId;
    const head = await pdfApi.HEAD(request(`client-onboarding/pdf?profileId=${profileId}`, actor, null, "HEAD"));assert.equal(head.status, 200);assert.equal(head.body, null);
    const ranged = await pdfApi.GET(request(`client-onboarding/pdf?profileId=${profileId}`, actor, null, "GET", "bytes=0-4"));assert.equal(ranged.status, 206);assert.equal(await ranged.text(), "%PDF-");
    check("privateHeadAndByteRangesReadFromDrive");
    const marker = `Drive saved answer ${runId}`;
    const amended = await api.PATCH(request("client-onboarding", actor, { phase: 6, section: 0, revision: firstProfile.onboardingForms.revision,
      answers: { "docs.notes": marker } }, "PATCH"));
    assert.equal(amended.status, 200, await amended.clone().text());
    const amendedProfile = await readProfile(), changedBinding = binding(amendedProfile);
    assert.notEqual(changedBinding.id, firstBinding.id);
    const changed = await canonical();assert.equal(changed.state.currentDriveFileId, stableId);assert.notDeepEqual(changed.bytes, originalBytes);
    const extracted = execFileSync("pdftotext", ["-", "-"], { input: changed.bytes, encoding: "utf8" });
    assert(extracted.replace(/\s/g, "").includes(marker.replace(/\s/g, "")));
    check("clientSaveUpdatesTheSameDriveFileWithNewFormData");
    const verified = await verification.POST(request("onboarding-verification", manager, { profileId: id(profileId), revision: amendedProfile.onboardingForms.revision,
      remarks: "Invented Drive integration report.", requestId: randomUUID() }));
    assert.equal(verified.status, 201, await verified.clone().text());const imResult = await verified.json();
    assert.equal(imResult.client.status, "compliance_verification");assert.equal(imResult.report, null);
    const compliance = await verification.POST(request("onboarding-verification", officer, { profileId: id(profileId), revision: amendedProfile.onboardingForms.revision,
      remarks: "Invented Drive integration compliance report.", requestId: randomUUID() }));
    assert.equal(compliance.status, 201, await compliance.clone().text());const finalResult = await compliance.json(), report = finalResult.report;
    assert.equal(finalResult.client.status, "completed");assert.equal(report.imVerification.authorId, id(managerId));assert.equal(report.complianceVerification.authorId, id(officerId));
    check("imAndComplianceReviewRetainBothRemarksBeforeCompletion");
    const historicalDocument = report.documents.find(document => document.kind === "filled_onboarding_form");assert(historicalDocument);
    const second = await api.PATCH(request("client-onboarding", actor, { phase: 6, section: 0, revision: amendedProfile.onboardingForms.revision,
      answers: { "docs.notes": `${marker} revised again` } }, "PATCH"));assert.equal(second.status, 200, await second.clone().text());
    const latest = await canonical();assert.equal(latest.state.currentDriveFileId, stableId);
    const oldReport = await pdfApi.GET(request(historicalDocument.url.replace(/^\/api\//, ""), actor));
    assert.equal(oldReport.status, 200);assert.deepEqual(Buffer.from(await oldReport.arrayBuffer()), changed.bytes);
    check("earlierReportPdfRemainsOriginalWhileCurrentDriveFileChanges");
    const rows = await Pdf.collection.find(scope()).toArray();assert(rows.length >= 3);rows.forEach(collect);
    assert(rows.every(row => row.bytes === undefined));check("mongodbStoresOnlyGeneratedPdfReferencesAndMetadata");
    const final = await readProfile();assert.equal(final.status, "im_verification");assert.equal(final.onboardingVerificationHistory.length, 1);
    assert.equal(final.onboardingImVerification, null);assert.equal(final.onboardingImVerificationHistory.length, 1);
    assert.deepEqual(final.documents.uploads.map(upload => id(upload.driveFileId)), uploads.map(upload => upload.driveFileId));
    check("supportingDocumentsAndVerificationHistoryRemainIntact");
    result.success = true;
  } catch (error) {
    result.error = { name: error.name, code: error.code || null, message: error.name === "AssertionError" ? error.message.slice(0, 400) : "Live Drive onboarding verification did not finish." };
    process.exitCode = 1;
  } finally {
    if (companyId && storage) {
      try {
        if (Pdf) for (const row of await Pdf.collection.find(scope()).toArray()) collect(row);
        if (State) for (const row of await State.collection.find(publicationScope()).toArray()) collect(row);
        if (Folder) for (const row of await Folder.find({ companyId, $or: [{ clientId }, { managerId }] }).lean()) folderIds.add(row.driveFolderId);
      } catch { result.cleanup.failures.push("fixture-reference-inventory"); }
      for (const fileId of fileIds) {
        try {
          const metadata = await storage.getFileMetadata(fileId), props = metadata.appProperties || {};
          assert.equal(props.companyId, id(companyId));assert.equal(props.profileId, id(profileId));
          await storage.deleteFile(fileId);
        } catch (error) { if (error.code !== "STORAGE_NOT_FOUND") result.cleanup.failures.push("fixture-file"); }
      }
      const folders = [];
      for (const folderId of folderIds) {
        try { folders.push(await storage.getFileMetadata(folderId)); }
        catch (error) { if (error.code !== "STORAGE_NOT_FOUND") result.cleanup.failures.push("fixture-folder-inventory"); }
      }
      const depth = (folder, visited = new Set()) => {
        if (visited.has(folder.id)) return 0;
        const next = new Set([...visited, folder.id]);
        const parents = folders.filter(parent => (folder.parents || []).includes(parent.id));
        return parents.length ? 1 + Math.max(...parents.map(parent => depth(parent, next))) : 0;
      };
      folders.sort((left, right) => depth(right) - depth(left));
      for (const folder of folders) {
        try {
          const props = folder.appProperties || {};
          assert.equal(props.companyId, id(companyId));
          assert(props.clientId === id(clientId) || props.profileId === id(profileId) || props.managerId === id(managerId));
          await storage.deleteFile(folder.id);
        } catch (error) { if (error.code !== "STORAGE_NOT_FOUND") result.cleanup.failures.push("fixture-folder"); }
      }
      if (!result.cleanup.failures.length) {
        if (Pdf) await Pdf.collection.deleteMany(scope());
        if (State) await State.collection.deleteMany(publicationScope());
        if (Folder) await Folder.deleteMany({ companyId, $or: [{ clientId }, { managerId }] });
        if (Profile) await Profile.deleteOne({ _id: profileId, userId: clientId, companyId });
        if (User) await User.deleteMany({ _id: { $in: [clientId, managerId, officerId] }, companyId, username: /^filled-pdf-drive-live-/ });
        result.cleanup.complete = true;
      } else { result.success = false;process.exitCode = 1; }
    }
    const output = path.join("/tmp", "cosmosis-pdf-drive");fs.mkdirSync(output, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(output, `live-${runId}.json`), JSON.stringify(result, null, 2), { mode: 0o600 });
    console.log(JSON.stringify(result));
    await require("mongoose").disconnect().catch(() => {});
  }
}

if (require.main === module) main().catch(error => { console.error(error.name, "Live fixture setup did not finish.");process.exitCode = 1; });
