import { connectToDatabase } from "@/lib/mongodb";
import Company from "@/models/Company";
import StorageConnection from "@/models/StorageConnection";
import { decryptStorageRefreshToken } from "./credentialEncryption";

export class CompanyStorageError extends Error {
  constructor(code, message, status = 503, retryable = false) {
    super(message); this.name = "CompanyStorageError"; this.code = code; this.status = status; this.retryable = retryable;
  }
}

const isId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));
export async function resolveDriveConnectionCredentials({ companyId, storageConnectionId } = {}) {
  if (!isId(companyId) || (storageConnectionId && !isId(storageConnectionId))) throw new CompanyStorageError("STORAGE_INVALID_REQUEST", "A verified company storage connection is required.", 400);
  await connectToDatabase();
  let id = storageConnectionId;
  if (!id) {
    const company = await Company.findById(companyId).select("documentStorage.storageConnectionId").lean();
    id = company?.documentStorage?.storageConnectionId;
  }
  if (!id) throw new CompanyStorageError("STORAGE_NOT_CONFIGURED", "Document storage has not been configured for your company. Please contact your administrator.");
  const connection = await StorageConnection.findOne({ _id: id, companyId }).select("+encryptedRefreshToken +credentialVersion").lean();
  if (!connection) throw new CompanyStorageError("STORAGE_CONNECTION_UNAVAILABLE", "This document's company storage connection is unavailable.");
  if (connection.connectionStatus === "disconnected") throw new CompanyStorageError("STORAGE_DISCONNECTED", "Your company's document storage is disconnected. Please contact your administrator.");
  if (connection.connectionStatus === "authentication_expired") throw new CompanyStorageError("STORAGE_AUTH_REQUIRED", "Your company's document storage needs to be reconnected by an administrator.");
  let refreshToken;
  try { refreshToken = decryptStorageRefreshToken(connection.encryptedRefreshToken, { companyId, storageConnectionId: connection._id }); }
  catch { throw new CompanyStorageError("STORAGE_CREDENTIAL_UNAVAILABLE", "The company's protected storage configuration is unavailable. Please contact your administrator."); }
  return { companyId: String(connection.companyId), storageConnectionId: String(connection._id), refreshToken,
    rootFolderId: connection.rootFolderId, rootFolderName: connection.rootFolderName,
    googleAccountId: connection.googleAccountId, layoutVersion: connection.layoutVersion,
    credentialVersion: connection.credentialVersion, status: connection.connectionStatus };
}

export async function recordDriveConnectionFailure({ companyId, storageConnectionId, credentialVersion, code }) {
  if (!isId(companyId) || !isId(storageConnectionId)) return;
  if (!["STORAGE_AUTH_REQUIRED", "STORAGE_QUOTA_EXCEEDED", "STORAGE_PERMISSION_DENIED", "STORAGE_UNAVAILABLE", "STORAGE_RATE_LIMITED", "STORAGE_UPLOAD_FAILED", "STORAGE_ROOT_INVALID"].includes(code)) return;
  const status = code === "STORAGE_AUTH_REQUIRED" ? "authentication_expired" : code === "STORAGE_QUOTA_EXCEEDED" ? "storage_full" : "connection_error";
  const safeCode = typeof code === "string" && /^STORAGE_[A-Z_]+$/.test(code) ? code : "STORAGE_UNAVAILABLE";
  await connectToDatabase();
  const filter = { _id: storageConnectionId, companyId, connectionStatus: { $ne: "disconnected" }, ...(credentialVersion ? { credentialVersion } : {}) };
  const changed = await StorageConnection.findOneAndUpdate(filter, {
    $set: { connectionStatus: status, lastConnectionCheck: new Date(), lastError: safeCode },
  }, { new: true }).select("_id").lean();
  if (changed) await Company.updateOne({ _id: companyId, "documentStorage.storageConnectionId": storageConnectionId,
    ...(credentialVersion ? { "documentStorage.configurationRevision": credentialVersion } : {}) }, {
    $set: { "documentStorage.connectionStatus": status, "documentStorage.lastConnectionCheck": new Date(), "documentStorage.lastError": safeCode },
  });
}
