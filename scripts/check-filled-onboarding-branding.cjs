// Exercise real private-logo reads and the production WebP codec with invented
// company/Drive metadata only. No database, network or live document is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { createHash } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");

const oid = (n) => n.toString(16).padStart(24, "0");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const profile = { _id: oid(2), companyId: oid(1), userId: oid(3), companyName: "Invented Wealth Company" };
const png = fs.readFileSync(path.resolve(__dirname, "../public/images/login_logo.png"));
let state;
function reset(bytes = png, mimeType = "image/png") {
  const logo = { storageConnectionId: oid(7), driveFileId: "invented-company-logo", driveFolderId: "invented-company-folder",
    revision: "11111111-1111-4111-8111-111111111111", sha256: sha(bytes), mimeType, size: bytes.length, name: "Invented Company Logo" };
  state = { company: { _id: profile.companyId, name: "Invented Wealth Company", logo }, bytes: Buffer.from(bytes),
    metadataQueries: [], storageCalls: [], mediaReads: 0, badTenant: false, badPin: false, corrupt: false, wrongOwner: false };
}
const query = (get) => { const q = { select() { return q; }, lean: async () => get() };return q; };
const companyModel = {
  findOne: (filter) => query(() => { state.metadataQueries.push(filter);return structuredClone(state.company); }),
  findById: (companyId) => query(() => { state.metadataQueries.push({ _id: companyId });return structuredClone(state.company); }),
};
class StorageError extends Error { constructor(code, message, status) { super(message);this.code = code;this.status = status; } }
const storageService = {
  StorageError, safeStorageError: (error) => error,
  async getDriveStorage(scope) {
    state.storageCalls.push(scope);
    return {
      companyId: state.badTenant ? oid(99) : profile.companyId,
      storageConnectionId: state.badPin ? oid(98) : state.company.logo.storageConnectionId,
      async getFileMetadata(fileId) {
        const logo = state.company.logo;
        return { id: fileId, size: String(logo.size), sha256Checksum: logo.sha256, mimeType: logo.mimeType,
          parents: [logo.driveFolderId], appProperties: { companyId: state.wrongOwner ? oid(99) : profile.companyId,
            storageConnectionId: logo.storageConnectionId, generatedKind: "company_logo", revision: logo.revision, sha256: logo.sha256 } };
      },
      async getFileStream() { state.mediaReads++;return Readable.from([state.corrupt ? Buffer.alloc(state.bytes.length) : Buffer.from(state.bytes)]); },
    };
  },
};
const load = createServerModuleLoader({ overrides: {
  "@/models/Company": { __esModule: true, default: companyModel },
  "@/lib/storage/googleDriveStorage": storageService,
  "./drivePdfStorage": {},
} });
const { loadFilledPdfBranding, FilledPdfBrandingError } = load("src/lib/onboarding/pdfBranding.js");
const { filledPdfFingerprint, filledPdfBindingCurrent, FILLED_PDF_RENDERER_VERSION } = load("src/lib/onboarding/pdfDocument.js");
const results = [];
async function check(name, body) { reset();await body();results.push({ name, pass: true });console.log("PASS", name); }

(async () => {
  await check("metadata lookups use the authorized profile tenant and never download cached-logo media", async () => {
    const context = await loadFilledPdfBranding({ profile });
    assert.deepEqual(state.metadataQueries, [{ _id: profile.companyId }]);assert.equal(state.mediaReads, 0);assert.deepEqual(state.storageCalls, []);
    assert.equal(context.companyId, profile.companyId);assert.equal(context.companyLogo, null);
    assert.deepEqual(context.logoIdentity, { revision: state.company.logo.revision, sha256: sha(png), mimeType: "image/png" });
    for (const key of ["driveFileId", "driveFolderId", "storageConnectionId", "url"]) assert(!JSON.stringify(context).includes(key));
  });
  await check("missing optional artwork uses the company name without fabricating Nemesis branding", async () => {
    state.company.logo = null;
    const context = await loadFilledPdfBranding({ profile: { ...profile, companyName: "" }, includeImage: true });
    assert.equal(context.companyName, state.company.name);assert.equal(context.companyLogo, null);assert.equal(context.logoIdentity, null);
    assert.equal(state.mediaReads, 0);assert.deepEqual(state.storageCalls, []);
  });
  await check("invalid tenant or a context from another company is rejected before storage access", async () => {
    await assert.rejects(loadFilledPdfBranding({ profile: { ...profile, companyId: "invalid" } }), FilledPdfBrandingError);
    await assert.rejects(loadFilledPdfBranding({ profile, branding: { companyId: oid(99) }, includeImage: true }), FilledPdfBrandingError);
    assert.deepEqual(state.metadataQueries, []);assert.deepEqual(state.storageCalls, []);
    state.company._id = oid(99);await assert.rejects(loadFilledPdfBranding({ profile }), FilledPdfBrandingError);
    state.company = null;await assert.rejects(loadFilledPdfBranding({ profile }), FilledPdfBrandingError);
  });
  await check("a PNG is retrieved from its original private connection and its bytes remain unchanged", async () => {
    const metadata = await loadFilledPdfBranding({ profile });
    const context = await loadFilledPdfBranding({ profile, branding: metadata, includeImage: true });
    assert(context.companyLogo.equals(png));assert.equal(state.mediaReads, 1);
    assert.deepEqual(state.storageCalls, [{ companyId: profile.companyId, storageConnectionId: oid(7) }]);
    assert.equal(state.metadataQueries.length, 2, "Request metadata should be reused; only the private reader rechecks its exact company binding");
  });
  await check("wrong storage tenant, wrong pin, wrong owner and corrupt bytes fail closed", async () => {
    for (const flag of ["badTenant", "badPin", "wrongOwner", "corrupt"]) {
      reset();state[flag] = true;
      await assert.rejects(loadFilledPdfBranding({ profile, includeImage: true }), FilledPdfBrandingError);
      assert.equal(state.mediaReads, flag === "corrupt" ? 1 : 0);
    }
  });
  await check("a logo replaced during generation cannot be cached under its previous identity", async () => {
    const context = await loadFilledPdfBranding({ profile });
    state.company.logo.revision = "22222222-2222-4222-8222-222222222222";
    await assert.rejects(loadFilledPdfBranding({ profile, branding: context, includeImage: true }), FilledPdfBrandingError);
    state.company.logo = null;
    await assert.rejects(loadFilledPdfBranding({ profile, branding: context, includeImage: true }), FilledPdfBrandingError);
  });
  await check("WebP conversion retains dimensions, alpha and every visible colour channel", async () => {
    const codec = require("next/dist/server/lib/squoosh/impl");
    const original = await codec.decodeBuffer(png), webp = await codec.encodeWebp(original, { quality: 100 });
    reset(webp, "image/webp");
    const before = await codec.decodeBuffer(webp);
    const context = await loadFilledPdfBranding({ profile, includeImage: true });
    assert.equal(context.companyLogo.subarray(1, 4).toString(), "PNG");
    const after = await codec.decodeBuffer(context.companyLogo);
    assert.equal(after.width, before.width);assert.equal(after.height, before.height);
    const sourcePixels = Buffer.from(before.data), outputPixels = Buffer.from(after.data);
    for (let index = 0; index < sourcePixels.length; index += 4) {
      assert.equal(outputPixels[index + 3], sourcePixels[index + 3], `Alpha differs at pixel ${index / 4}`);
      if (sourcePixels[index + 3]) assert(sourcePixels.subarray(index, index + 3).equals(outputPixels.subarray(index, index + 3)), `Colour differs at pixel ${index / 4}`);
    }
  });
  await check("JPEG artwork remains the original uploaded image", async () => {
    const codec = require("next/dist/server/lib/squoosh/impl");
    const jpeg = await codec.encodeJpeg(await codec.decodeBuffer(png), { quality: 95 });
    reset(jpeg, "image/jpeg");
    const context = await loadFilledPdfBranding({ profile, includeImage: true });assert(context.companyLogo.equals(jpeg));
  });
  await check("current PDF identity changes with artwork and preserves immutable old descriptors", async () => {
    const snapshot = { submittedAt: "2026-12-22T10:30:00Z", phases: [{ phase: 1, completedAt: "2026-12-22T10:30:00Z", answers: [{ name: "example", value: 0 }] }], documents: [] };
    const person = { fullName: "Invented Client" }, branding = await loadFilledPdfBranding({ profile });
    const fingerprint = filledPdfFingerprint(snapshot, { profile, person, branding });
    snapshot.filledFormDocument = { id: oid(20), rendererVersion: FILLED_PDF_RENDERER_VERSION, storageProvider: "google-drive", driveBacked: true, fingerprint };
    const immutable = structuredClone(snapshot.filledFormDocument);
    assert(filledPdfBindingCurrent({ profile, snapshot, person, branding }));
    const changed = { ...branding, logoIdentity: { ...branding.logoIdentity, revision: "new-invented-revision" } };
    assert.notEqual(filledPdfFingerprint(snapshot, { profile, person, branding: changed }), fingerprint);
    assert(!filledPdfBindingCurrent({ profile, snapshot, person, branding: changed }));
    assert.notEqual(filledPdfFingerprint(snapshot, { profile, person, branding: { ...branding, logoIdentity: null } }), fingerprint);
    assert.deepEqual(snapshot.filledFormDocument, immutable);
    assert.equal(FILLED_PDF_RENDERER_VERSION, 3);
  });
  await check("all three generation routes trace embedded fonts, Cosmosis artwork and the WebP codec", async () => {
    const { default: config } = await import(pathToFileURL(path.resolve(__dirname, "../next.config.mjs")).href);
    for (const route of ["/api/client-onboarding", "/api/client-onboarding/pdf", "/api/onboarding-verification"]) {
      const included = config.experimental.outputFileTracingIncludes[route];
      assert(included.includes("./public/fonts/onboarding-pdf/**/*"));assert(included.includes("./public/images/login_logo.png"));
      assert(included.includes("./node_modules/next/dist/server/lib/squoosh/**/*"));
    }
    assert(config.experimental.serverComponentsExternalPackages.includes("pdfkit"));
    const webpack = config.webpack({ externals: [] }, { isServer: true });
    assert.equal(webpack.externals[0]["next/dist/server/lib/squoosh/impl"], "commonjs next/dist/server/lib/squoosh/impl");
    assert.deepEqual(config.webpack({ externals: [] }, { isServer: false }).externals, []);
  });
  const output = "/tmp/cosmosis-onboarding-redesign";fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, "branding-results.json"), JSON.stringify({ results, liveRequests: 0 }, null, 2));
  console.log(`Completed ${results.length} private PDF branding checks; zero live requests.`);
})().catch((error) => { console.error(error);process.exitCode = 1; });
