import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { connectToDatabase } from "@/lib/mongodb";
import Company from "@/models/Company";
import StorageConnection from "@/models/StorageConnection";
import ClientProfile from "@/models/ClientProfile";
import StorageReplica from "@/models/StorageReplica";
import User from "@/models/User";
import Log from "@/models/Log";
import { verifyToken } from "@/lib/auth";
import { createGoogleDriveStorage, StorageError, safeStorageError } from "./googleDriveStorage";
import { encryptStorageRefreshToken, decryptStorageRefreshToken } from "./credentialEncryption";
import { CompanyStorageError, recordDriveConnectionFailure } from "./storageConnections";
import { safeCompanyLogo } from "./companyLogoMetadata";
export { resolveDriveConnectionCredentials, recordDriveConnectionFailure } from "./storageConnections";
export { CompanyStorageError } from "./storageConnections";

const isId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));
const idOf = (value) => value?._id ? String(value._id) : value ? String(value) : null;
const number = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
const fail = (code, message, status = 400) => { throw new CompanyStorageError(code, message, status); };
const safeText = (value, limit = 320) => typeof value === "string" ? value.slice(0, limit) : "";
const safeCode = (value) => typeof value === "string" && /^STORAGE_[A-Z_]+$/.test(value) ? value : null;

export function storageConfigurationFailure(error) {
  const failure = error instanceof CompanyStorageError || error instanceof StorageError ? error : safeStorageError(error);
  return { error: failure.message, code: failure.code, status: failure.status || 503, retryable: failure.retryable === true };
}

export function safeStorageSummary(value = {}) {
  const source = value?.toObject ? value.toObject() : value || {};
  return { provider: "google_drive", storageConnectionId: idOf(source.storageConnectionId || source._id),
    accountEmail: safeText(source.accountEmail).toLowerCase(), googleAccountId: safeText(source.googleAccountId, 200),
    rootFolderId: safeText(source.rootFolderId, 200), rootFolderName: safeText(source.rootFolderName, 160) || "Cosmosis Documents",
    connectionStatus: ["not_configured", "connected", "disconnected", "authentication_expired", "storage_full", "connection_error"].includes(source.connectionStatus) ? source.connectionStatus : "not_configured",
    totalStorage: number(source.totalStorage), usedStorage: number(source.usedStorage), availableStorage: number(source.availableStorage),
    utilizationPercent: Number.isFinite(source.utilizationPercent) && source.utilizationPercent >= 0 ? source.utilizationPercent : null,
    warningThreshold: [80, 90, 95].includes(source.warningThreshold) ? source.warningThreshold : null,
    warnings: (Array.isArray(source.warnings) ? source.warnings : []).filter((value) => [80, 90, 95].includes(value)),
    cosmosisStorageBytes: number(source.cosmosisStorageBytes), cosmosisLogicalStorageBytes: number(source.cosmosisLogicalStorageBytes),
    cosmosisUnknownSizeCount: number(source.cosmosisUnknownSizeCount) || 0,
    connectedAt: source.connectedAt || null, lastConnectionCheck: source.lastConnectionCheck || null,
    lastSuccessfulConnectionCheck: source.lastSuccessfulConnectionCheck || null, lastError: safeCode(source.lastError) };
}

export function serializeCompany(value, { includeStorage = true } = {}) {
  if (!value) return null;
  const source = value.toObject ? value.toObject() : value;
  const output = {};
  for (const key of ["_id", "name", "legalName", "tenantKey", "status", "registrationNumber", "taxId", "website", "logoUrl", "notes", "createdAt", "updatedAt"]) {
    if (source[key] !== undefined) output[key] = source[key];
  }
  output.createdBy = idOf(source.createdBy);
  output.logo = safeCompanyLogo(source);
  if (output.logo) output.logoUrl = output.logo.url;
  output.primaryContact = Object.fromEntries(["fullName", "email", "phone"].map((key) => [key, source.primaryContact?.[key] || ""]));
  output.address = Object.fromEntries(["line1", "line2", "city", "stateOrProvince", "postalCode", "country"].map((key) => [key, source.address?.[key] || ""]));
  if (includeStorage) output.documentStorage = safeStorageSummary(source.documentStorage);
  return output;
}

export async function requireStorageAdministrator(req) {
  const actor = await verifyToken(req);
  if (!actor) fail("STORAGE_UNAUTHORIZED", "Unauthorized", 401);
  if (actor.role !== "superadmin" || !isId(actor.id)) fail("STORAGE_FORBIDDEN", "Forbidden", 403);
  await connectToDatabase();
  const account = await User.findOne({ _id: actor.id, role: "superadmin", isActive: { $ne: false } }).select("_id fullName username").lean();
  if (!account) fail("STORAGE_FORBIDDEN", "Forbidden", 403);
  return { ...actor, fullName: account.fullName, username: account.username };
}

async function audit(action, companyId, connectionId, options = {}) {
  const actor = options.actor;
  await Log.create({ userId: isId(actor?.id) ? actor.id : null, role: actor?.role || "system",
    name: actor?.fullName || actor?.username || "Storage maintenance", username: actor?.username || null,
    companyId, action, actionTitle: action.replace(/_/g, " "),
    metadata: { storageConnectionId: idOf(connectionId), provider: "google_drive" },
    ip: options.request?.headers?.get("x-forwarded-for") || "unknown", userAgent: options.request?.headers?.get("user-agent") || "unknown" });
}

async function companyAndConnection(companyId) {
  if (!isId(companyId)) fail("STORAGE_INVALID_REQUEST", "Invalid company ID.");
  await connectToDatabase();
  const company = await Company.findById(companyId).lean();
  if (!company) fail("STORAGE_COMPANY_NOT_FOUND", "Company not found.", 404);
  const connection = await StorageConnection.findOne({ companyId, isCurrent: true }).select("+encryptedRefreshToken +credentialVersion").lean();
  return { company, connection };
}

async function measuredUsage(companyId, connectionId) {
  const profiles = await ClientProfile.find({ companyId, "documents.uploads.storageProvider": "google-drive" }).select("documents.uploads").lean();
  const sizes = new Map(); let logical = 0, unknown = 0;
  for (const profile of profiles) for (const upload of profile.documents?.uploads || []) {
    if (upload.storageProvider !== "google-drive" || idOf(upload.storageConnectionId) !== idOf(connectionId)) continue;
    if (number(upload.sizeBytes) === null) { unknown += 1; continue; }
    logical += upload.sizeBytes; sizes.set(upload.driveFileId, upload.sizeBytes);
  }
  const replicas = await StorageReplica.find({ companyId, storageConnectionId: connectionId, status: "ready" }).select("sourceDriveFileId").lean();
  const physical = logical + replicas.reduce((sum, row) => sum + (sizes.get(row.sourceDriveFileId) || 0), 0);
  return { cosmosisStorageBytes: Number.isSafeInteger(physical) ? physical : null,
    cosmosisLogicalStorageBytes: Number.isSafeInteger(logical) ? logical : null, cosmosisUnknownSizeCount: unknown };
}

function inputDetails(input, connection) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("STORAGE_INVALID_REQUEST", "Choose a valid document storage configuration.");
  if (input.provider && input.provider !== "google_drive") fail("STORAGE_INVALID_REQUEST", "Choose Google Drive as the storage provider.");
  const accountEmail = String(input.accountEmail || connection?.accountEmail || "").trim().toLowerCase();
  if (accountEmail.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountEmail)) fail("STORAGE_INVALID_REQUEST", "Enter the company's Google account email.");
  const token = input.refreshToken;
  if (token !== undefined && typeof token !== "string") fail("STORAGE_INVALID_REQUEST", "Enter a valid Google refresh token.");
  if (typeof token === "string" && token.length > 16384) fail("STORAGE_INVALID_REQUEST", "Enter a valid Google refresh token.");
  const rootFolderId = String(input.rootFolderId || connection?.rootFolderId || "").trim();
  if (rootFolderId && !/^[a-z\d_-]{1,200}$/i.test(rootFolderId)) fail("STORAGE_INVALID_REQUEST", "Invalid document root folder.");
  if (connection && rootFolderId !== connection.rootFolderId) fail("STORAGE_MIGRATION_REQUIRED", "Changing the document root requires an explicit storage migration.", 409);
  const rootFolderName = String(input.rootFolderName || connection?.rootFolderName || "Cosmosis Documents").normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!rootFolderName || Array.from(rootFolderName).length > 160) fail("STORAGE_INVALID_REQUEST", "Enter a root folder name of at most 160 characters.");
  return { accountEmail, refreshToken: typeof token === "string" ? token.trim() : "", rootFolderId, rootFolderName };
}

async function verifyConfiguration(input, { companyId, connection, layoutVersion } = {}) {
  const details = inputDetails(input, connection);
  let refreshToken = details.refreshToken;
  const usingExistingToken = !refreshToken;
  if (!refreshToken && connection) {
    try { refreshToken = decryptStorageRefreshToken(connection.encryptedRefreshToken, { companyId, storageConnectionId: connection._id }); }
    catch { fail("STORAGE_ENCRYPTION_UNAVAILABLE", "The protected storage credential is unavailable. Check the server encryption configuration.", 503); }
  }
  if (!refreshToken) fail("STORAGE_INVALID_REQUEST", "Enter the company's Google refresh token.");
  try {
    const check = createGoogleDriveStorage({ refreshToken, rootFolderId: details.rootFolderId, rootFolderName: details.rootFolderName,
      accountKey: connection?.googleAccountId || `test:${details.accountEmail}`, companyId: companyId ? String(companyId) : undefined,
      connectionId: connection?._id ? String(connection._id) : undefined, layoutVersion: layoutVersion || connection?.layoutVersion || "client-category-v1" });
    const account = await check.getAccountInfo();
    const actualEmail = String(account.accountEmail || "").trim().toLowerCase();
    const googleAccountId = String(account.googleAccountId || "");
    if (!actualEmail || !googleAccountId || actualEmail !== details.accountEmail) fail("STORAGE_ACCOUNT_MISMATCH", "The refresh token does not match the configured Google account email.", 409);
    if (connection && connection.googleAccountId !== googleAccountId) fail("STORAGE_MIGRATION_REQUIRED", "A different Google account requires an explicit storage migration. Enter a token for the connected account.", 409);
    await StorageConnection.init();
    const assigned = await StorageConnection.findOne({ googleAccountId }).select("_id companyId").lean();
    if (assigned && String(assigned.companyId) !== String(companyId || "")) fail("STORAGE_ACCOUNT_IN_USE", "This Google account is already assigned to another company.", 409);
    const quota = await check.getStorageQuota();
    let rootFolderId, root;
    try { rootFolderId = await check.ensureRootFolder(); root = await check.getFileMetadata(rootFolderId); }
    catch (error) {
      if (storageConfigurationFailure(error).code === "STORAGE_NOT_FOUND") fail("STORAGE_ROOT_INVALID", "The configured document root folder is unavailable.", 503);
      throw error;
    }
    if (root.mimeType !== "application/vnd.google-apps.folder" || root.trashed) fail("STORAGE_ROOT_INVALID", "The configured document root folder is unavailable.", 503);
    const now = new Date();
    const values = { provider: "google_drive", accountEmail: actualEmail, googleAccountId, rootFolderId, rootFolderName: root.name || details.rootFolderName,
      connectionStatus: quota.availableBytes === 0 && quota.totalBytes !== null ? "storage_full" : "connected",
      totalStorage: quota.totalBytes, usedStorage: quota.usedBytes, availableStorage: quota.availableBytes,
      utilizationPercent: quota.utilizationPercent, warningThreshold: quota.warningThreshold, warnings: quota.warnings,
      lastConnectionCheck: now, lastSuccessfulConnectionCheck: now, lastError: null,
      connectedAt: connection?.connectedAt || now, layoutVersion: layoutVersion || connection?.layoutVersion || "client-category-v1" };
    return { values, refreshToken };
  } catch (error) {
    if (usingExistingToken && connection) {
      const failure = storageConfigurationFailure(error);
      if (["STORAGE_AUTH_REQUIRED", "STORAGE_QUOTA_EXCEEDED", "STORAGE_UNAVAILABLE", "STORAGE_PERMISSION_DENIED", "STORAGE_RATE_LIMITED", "STORAGE_ROOT_INVALID"].includes(failure.code)) {
        await recordDriveConnectionFailure({ companyId, storageConnectionId: connection._id, credentialVersion: connection.credentialVersion, code: failure.code }).catch(() => {});
      }
    }
    throw error;
  }
}

export async function testStorageConfiguration(input, { companyId } = {}) {
  const current = companyId ? await companyAndConnection(companyId) : { connection: null };
  const { values } = await verifyConfiguration(input, { companyId, connection: current.connection });
  const usage = current.connection ? await measuredUsage(companyId, current.connection._id) : { cosmosisStorageBytes: 0, cosmosisLogicalStorageBytes: 0, cosmosisUnknownSizeCount: 0 };
  return safeStorageSummary({ ...values, ...usage, storageConnectionId: current.connection?._id || null });
}

export async function configureCompanyStorage(companyId, input, options = {}) {
  const { connection } = await companyAndConnection(companyId);
  const { values, refreshToken } = await verifyConfiguration(input, { companyId, connection, layoutVersion: options.layoutVersion });
  const id = connection?._id || new mongoose.Types.ObjectId();
  let encryptedRefreshToken;
  try { encryptedRefreshToken = encryptStorageRefreshToken(refreshToken, { companyId, storageConnectionId: id }); }
  catch { fail("STORAGE_ENCRYPTION_UNAVAILABLE", "A private storage encryption key must be configured on the server before saving this connection.", 503); }
  const usage = await measuredUsage(companyId, id);
  const credentialVersion = randomUUID();
  let saved;
  try {
    if (connection) {
      saved = await StorageConnection.findOneAndUpdate({ _id: id, companyId, credentialVersion: connection.credentialVersion,
        googleAccountId: values.googleAccountId, rootFolderId: values.rootFolderId }, {
        $set: { ...values, ...usage, encryptedRefreshToken, credentialVersion },
      }, { new: true, runValidators: true }).lean();
      if (!saved) fail("STORAGE_CONNECTION_CHANGED", "The company storage connection changed. Refresh and try again.", 409);
    } else saved = await StorageConnection.create({ _id: id, companyId, ...values, ...usage, encryptedRefreshToken, credentialVersion, isCurrent: true });
  } catch (error) {
    if (error?.code === 11000) fail("STORAGE_ACCOUNT_IN_USE", "This Google account or company storage connection is already assigned. Refresh and try again.", 409);
    throw error;
  }
  const summary = safeStorageSummary(saved);
  await Company.updateOne({ _id: companyId }, { $set: { documentStorage: { ...summary, configurationRevision: credentialVersion } } });
  await audit(connection ? "storage_connection_updated" : "storage_connection_connected", companyId, id, options);
  return summary;
}

export async function readCompanyStorage(companyId) {
  const { company, connection } = await companyAndConnection(companyId);
  return safeStorageSummary(connection || company.documentStorage);
}

export async function refreshCompanyStorage(companyId, options = {}) {
  const { connection } = await companyAndConnection(companyId);
  if (!connection) fail("STORAGE_NOT_CONFIGURED", "This company has no configured document storage connection.", 409);
  if (connection.connectionStatus === "disconnected") fail("STORAGE_DISCONNECTED", "This company is disconnected. Use Reconnect Google Drive to restore its connection.", 409);
  const { values } = await verifyConfiguration({}, { companyId, connection });
  const usage = await measuredUsage(companyId, connection._id);
  const saved = await StorageConnection.findOneAndUpdate({ _id: connection._id, companyId, credentialVersion: connection.credentialVersion }, {
    $set: { ...values, ...usage },
  }, { new: true, runValidators: true }).lean();
  if (!saved) fail("STORAGE_CONNECTION_CHANGED", "The company storage connection changed. Refresh and try again.", 409);
  const summary = safeStorageSummary(saved);
  await Company.updateOne({ _id: companyId, "documentStorage.storageConnectionId": connection._id,
    "documentStorage.configurationRevision": connection.credentialVersion }, { $set: { documentStorage: { ...summary, configurationRevision: connection.credentialVersion } } });
  await audit("storage_connection_refreshed", companyId, connection._id, options);
  return summary;
}

export async function disconnectCompanyStorage(companyId, options = {}) {
  const { company, connection } = await companyAndConnection(companyId);
  if (!connection) return safeStorageSummary(company.documentStorage);
  const now = new Date();
  const credentialVersion = randomUUID();
  const saved = await StorageConnection.findOneAndUpdate({ _id: connection._id, companyId }, {
    $set: { connectionStatus: "disconnected", lastConnectionCheck: now, lastError: null, credentialVersion },
  }, { new: true }).lean();
  const summary = safeStorageSummary(saved);
  await Company.updateOne({ _id: companyId, "documentStorage.storageConnectionId": connection._id },
    { $set: { documentStorage: { ...summary, configurationRevision: credentialVersion } } });
  await audit("storage_connection_disconnected", companyId, connection._id, options);
  return summary;
}
