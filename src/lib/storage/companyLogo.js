import { createHash, randomUUID } from "node:crypto";
import imageSize from "next/dist/compiled/image-size";
import Company from "@/models/Company";
import { getDriveStorage, StorageError, safeStorageError } from "@/lib/storage/googleDriveStorage";
import { safeCompanyLogo } from "./companyLogoMetadata";

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const ID = /^[a-f\d]{24}$/i;
const DRIVE_ID = /^[a-z\d_-]{1,200}$/i;
const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const id = (value) => String(value?._id || value || "");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = (message, status = 409, code = "STORAGE_LOGO_CONFLICT") => {
  throw new StorageError(code, message, status, status >= 500);
};

function hasImageEnvelope(bytes, type) {
  // The dimension reader accepts some header-only files. Require the image's
  // actual container and terminal chunks as well, before publishing a logo.
  if (type === "jpg") return bytes.length > 4 && bytes.readUInt16BE(0) === 0xffd8
    && bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
  if (type === "png") {
    let offset = 8, hasPixels = false;
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset), kind = bytes.toString("ascii", offset + 4, offset + 8);
      if (length > bytes.length - offset - 12 || (offset === 8 && (kind !== "IHDR" || length !== 13))) return false;
      if (kind === "IDAT" && length) hasPixels = true;
      offset += length + 12;
      if (kind === "IEND") return length === 0 && hasPixels && offset === bytes.length;
    }
  }
  if (type === "webp") {
    if (bytes.length < 20 || bytes.readUInt32LE(4) + 8 !== bytes.length) return false;
    let offset = 12, hasPixels = false;
    while (offset + 8 <= bytes.length) {
      const length = bytes.readUInt32LE(offset + 4), kind = bytes.toString("ascii", offset, offset + 4);
      if (length > bytes.length - offset - 8) return false;
      if (["VP8 ", "VP8L", "ANMF"].includes(kind) && length) hasPixels = true;
      offset += 8 + length + (length % 2);
    }
    return hasPixels && offset === bytes.length;
  }
  return false;
}

export function validateCompanyLogo({ bytes, mimeType, name }) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) fail("Choose a company logo to upload.", 400, "STORAGE_LOGO_INVALID");
  if (bytes.length > LOGO_MAX_BYTES) fail("Choose a company logo no larger than 2 MB.", 413, "STORAGE_LOGO_TOO_LARGE");
  let dimensions;
  try { dimensions = imageSize(bytes); } catch { /* Invalid images are rejected below. */ }
  const detected = TYPES[dimensions?.type];
  if (!detected || (mimeType && mimeType !== detected) || !hasImageEnvelope(bytes, dimensions.type)) {
    fail("Choose a valid PNG, JPEG or WebP company logo.", 415, "STORAGE_LOGO_INVALID");
  }
  if (!Number.isInteger(dimensions.width) || !Number.isInteger(dimensions.height)
    || dimensions.width < 1 || dimensions.height < 1 || dimensions.width > 4096 || dimensions.height > 4096) {
    fail("Choose a company logo no larger than 4096 by 4096 pixels.", 400, "STORAGE_LOGO_INVALID");
  }
  const cleanName = String(name || "Company Logo").split(/[\\/]/).pop().normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 160) || "Company Logo";
  return { bytes, mimeType: detected, name: cleanName, size: bytes.length,
    extension: dimensions.type === "jpg" ? "jpg" : dimensions.type, sha256: hash(bytes) };
}

async function storageFor(companyId, storageConnectionId) {
  if (!ID.test(id(companyId)) || (storageConnectionId && !ID.test(id(storageConnectionId)))) {
    fail("The company's private logo storage could not be confirmed.");
  }
  const storage = await getDriveStorage({ companyId: id(companyId), ...(storageConnectionId ? { storageConnectionId: id(storageConnectionId) } : {}) });
  if (id(storage.companyId) !== id(companyId) || !ID.test(id(storage.storageConnectionId))
    || (storageConnectionId && id(storage.storageConnectionId) !== id(storageConnectionId))) {
    fail("The company's private logo storage could not be confirmed.");
  }
  return storage;
}

function assertOwnership(file, companyId, logo) {
  const properties = { companyId: id(companyId), storageConnectionId: id(logo.storageConnectionId),
    generatedKind: "company_logo", revision: logo.revision, sha256: logo.sha256 };
  if (!file || file.id !== logo.driveFileId || file.trashed || file.mimeType !== logo.mimeType
    || !file.parents?.includes(logo.driveFolderId)
    || Object.entries(properties).some(([key, value]) => file.appProperties?.[key] !== value)) {
    fail("The company's private logo could not be confirmed.", 404);
  }
  if (Number(file.size) !== logo.size || (file.sha256Checksum && file.sha256Checksum !== logo.sha256)) {
    fail("The company logo could not be verified.");
  }
}

async function verifiedBytes(storage, companyId, logo) {
  assertOwnership(await storage.getFileMetadata(logo.driveFileId), companyId, logo);
  const stream = await storage.getFileStream(logo.driveFileId);
  const chunks = []; let length = 0;
  try {
    for await (const chunk of stream) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      length += bytes.length;
      if (length > logo.size || length > LOGO_MAX_BYTES) {
        stream.destroy?.();
        fail("The company logo could not be verified.");
      }
      chunks.push(bytes);
    }
  } catch (error) { throw safeStorageError(error); }
  const bytes = Buffer.concat(chunks);
  if (bytes.length !== logo.size || hash(bytes) !== logo.sha256) fail("The company logo could not be verified.");
  return bytes;
}

// Delete only app-owned, unreferenced images. A provider/DB outage keeps the
// private old file rather than risking removal of the currently saved logo.
async function removeInactiveLogo(companyId, logo) {
  if (!logo?.driveFileId) return;
  try {
    const company = await Company.findById(companyId).lean();
    if (!company || company.logo?.driveFileId === logo.driveFileId) return;
    const storage = await storageFor(companyId, logo.storageConnectionId);
    assertOwnership(await storage.getFileMetadata(logo.driveFileId), companyId, logo);
    await storage.deleteFile(logo.driveFileId);
  } catch { console.warn("An inactive company logo could not be removed from private storage."); }
}

export async function saveCompanyLogo(companyId, input, { assertAuthorized } = {}) {
  const image = validateCompanyLogo(input);
  const company = await Company.findById(companyId).select("+documentStorage.configurationRevision").lean();
  if (!company) fail("Company not found.", 404, "STORAGE_COMPANY_NOT_FOUND");
  const storage = await storageFor(companyId);
  const driveFolderId = await storage.ensureCompanyFolder({ companyId: id(companyId), companyName: company.name });
  const driveFileId = await storage.generateFileId();
  if (!DRIVE_ID.test(driveFileId) || !DRIVE_ID.test(driveFolderId)) fail("The company's private logo storage could not be confirmed.");
  const logo = { storageConnectionId: id(storage.storageConnectionId), driveFileId, driveFolderId,
    revision: randomUUID(), sha256: image.sha256, mimeType: image.mimeType, size: image.size, name: image.name, updatedAt: new Date() };
  let saved;
  try {
    await assertAuthorized?.();
    try {
      await storage.uploadFile({ fileId: driveFileId, folderId: driveFolderId, name: `Company Logo.${image.extension}`,
        mimeType: image.mimeType, bytes: image.bytes, appProperties: { companyId: id(companyId),
          storageConnectionId: id(storage.storageConnectionId), generatedKind: "company_logo", revision: logo.revision, sha256: logo.sha256 } });
    } catch (error) {
      // A timed-out upload can already exist at its allocated ID. Verify the
      // same image before committing instead of creating a duplicate.
      try { await verifiedBytes(storage, companyId, logo); } catch { throw safeStorageError(error); }
    }
    await verifiedBytes(storage, companyId, logo);
    await assertAuthorized?.();
    // Re-resolve the pin after external work so a disconnected account cannot
    // publish a logo through an OAuth client obtained before disconnection.
    await storageFor(companyId, logo.storageConnectionId);
    const filter = { _id: companyId,
      "logo.revision": company.logo?.revision || { $exists: false },
      "documentStorage.storageConnectionId": storage.storageConnectionId,
      "documentStorage.configurationRevision": typeof company.documentStorage?.configurationRevision === "string"
        ? company.documentStorage.configurationRevision : { $exists: false },
      "documentStorage.connectionStatus": company.documentStorage?.connectionStatus || { $exists: false } };
    const logoUrl = safeCompanyLogo({ _id: companyId, logo }).url;
    try {
      saved = await Company.findOneAndUpdate(filter, { $set: { logo, logoUrl } }, { new: true, runValidators: true }).lean();
    } catch (error) {
      // Resolve an ambiguous DB acknowledgement before deciding to discard an
      // upload. An unreadable DB never authorizes cleanup of a committed image.
      const current = await Company.findById(companyId).lean();
      if (current?.logo?.revision === logo.revision) saved = current;
      else throw error;
    }
    if (!saved) fail("The company logo or storage connection changed. Reload the company and try again.");
  } catch (error) {
    await removeInactiveLogo(companyId, logo);
    throw error;
  }
  await removeInactiveLogo(companyId, company.logo);
  return saved;
}

export async function getCompanyLogo(companyId, { head = false, assertAuthorized } = {}) {
  const company = await Company.findById(companyId).lean();
  const logo = company?.logo;
  if (!logo) fail("Company logo not found.", 404, "STORAGE_LOGO_NOT_FOUND");
  if (!DRIVE_ID.test(logo.driveFileId || "") || !DRIVE_ID.test(logo.driveFolderId || "")
    || !Number.isSafeInteger(logo.size) || logo.size < 1 || logo.size > LOGO_MAX_BYTES
    || !Object.values(TYPES).includes(logo.mimeType) || !/^[a-f\d]{64}$/i.test(logo.sha256 || "")) {
    fail("The company's private logo could not be confirmed.", 404);
  }
  const storage = await storageFor(companyId, logo.storageConnectionId);
  let bytes = null;
  if (head) assertOwnership(await storage.getFileMetadata(logo.driveFileId), companyId, logo);
  else bytes = await verifiedBytes(storage, companyId, logo);
  await assertAuthorized?.();
  return { bytes, logo };
}
