import { createHash } from "node:crypto";
import { PassThrough, Readable } from "node:stream";
// Load Drive and its OAuth helper without the SDK barrel for every Google API.
import { drive as createDriveApi, auth as googleAuth } from "googleapis/build/src/apis/drive";
import { connectToDatabase } from "@/lib/mongodb";
import StorageFolder from "@/models/StorageFolder";
import { CompanyStorageError, resolveDriveConnectionCredentials, recordDriveConnectionFailure } from "./storageConnections";
import { DOCUMENT_CATEGORIES } from "@/lib/storage/documentCategories";

const FOLDER_TYPE = "application/vnd.google-apps.folder";
const FILE_FIELDS = "id,name,mimeType,size,parents,appProperties,trashed,md5Checksum,sha256Checksum,version,capabilities(canDownload)";
const CHUNK_UNIT = 256 * 1024;
export { DOCUMENT_CATEGORIES } from "@/lib/storage/documentCategories";

// Never retain the upstream error as `cause`: Google request errors can contain
// OAuth credentials, Authorization headers and private resumable session URLs.
export class StorageError extends Error {
  constructor(code, message, status = 503, retryable = false) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

const upstreamStatus = (error) => Number(error?.response?.status || error?.status || error?.code) || 0;
export function safeStorageError(error) {
  if (error instanceof StorageError) return error;
  if (error instanceof CompanyStorageError) return new StorageError(error.code, error.message, error.status, error.retryable);
  const status = upstreamStatus(error);
  const body = error?.response?.data;
  const reason = body?.error?.errors?.[0]?.reason || body?.error?.status || body?.error || "";
  if (reason === "invalid_grant" || status === 401 || reason === "authError") {
    return new StorageError("STORAGE_AUTH_REQUIRED", "Document storage needs to be reconnected by an administrator.", 503);
  }
  if (["storageQuotaExceeded", "teamDriveFileLimitExceeded", "activeItemCreationLimitExceeded"].includes(reason)) {
    return new StorageError("STORAGE_QUOTA_EXCEEDED", "Document storage is full. Please contact your administrator.", 507);
  }
  if (status === 429 || ["rateLimitExceeded", "userRateLimitExceeded", "sharingRateLimitExceeded"].includes(reason)) {
    return new StorageError("STORAGE_RATE_LIMITED", "Document storage is busy. Please try again shortly.", 429, true);
  }
  if (status === 404) return new StorageError("STORAGE_NOT_FOUND", "The document could not be found.", 404);
  if (status === 409) return new StorageError("STORAGE_CONFLICT", "The document storage request conflicts with an existing item. Please try again.", 409, true);
  if (status === 403) return new StorageError("STORAGE_PERMISSION_DENIED", "Document storage permissions are unavailable. Please contact your administrator.", 503);
  return new StorageError("STORAGE_UNAVAILABLE", "Document storage is unavailable. Please try again.", 503, true);
}

const digest = (value) => createHash("sha256").update(value).digest("hex");
const escapeQuery = (value) => String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const header = (headers, name) => headers?.get?.(name) || headers?.[name] || headers?.[name.toLowerCase()]
  || Object.entries(headers || {}).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
const resolveQuery = async (query) => query?.lean ? query.lean() : query;
const validId = (id) => typeof id === "string" && /^[a-z\d_-]{1,200}$/i.test(id);
const validBytes = (size) => Number.isSafeInteger(size) && size > 0;
function requireId(id) {
  if (!validId(id)) throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document storage reference.", 400);
  return id;
}
function safeNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}
function properties(input) {
  return Object.fromEntries(Object.entries(input || {}).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => [key, String(value)]));
}
function folderName(value, id, fallback) {
  const label = String(value || "").normalize("NFC").replace(/[\u0000-\u001f\u007f/\\]/g, " ").replace(/\s+/g, " ").trim() || fallback;
  return `${Array.from(label).slice(0, 160).join("")} [${id}]`;
}
function validateSessionUrl(value) {
  try {
    const url = new URL(value);
    if (url.origin === "https://www.googleapis.com" && /^\/upload\/drive\/v3\/files(?:\/[a-z\d_-]+)?$/i.test(url.pathname)
      && !url.username && !url.password && url.searchParams.has("upload_id")) return url.href;
  } catch { /* Only a Drive-issued resumable URI is accepted. */ }
  throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document upload session. Please select your file again.", 400);
}
function uploadState(response, total) {
  if (response.status === 308) {
    const range = header(response.headers, "range");
    const match = range ? /^bytes=0-(\d+)$/i.exec(range) : null;
    const receivedBytes = match ? Number(match[1]) + 1 : 0;
    if ((range && !match) || !Number.isSafeInteger(receivedBytes) || receivedBytes < 0 || receivedBytes > total) {
      throw new StorageError("STORAGE_UPLOAD_FAILED", "Document upload progress could not be confirmed. Please try again.", 503, true);
    }
    return { complete: false, receivedBytes, nextOffset: receivedBytes };
  }
  if (response.status >= 200 && response.status < 300) return { complete: true, receivedBytes: total, nextOffset: total, file: response.data };
  throw safeStorageError({ response });
}

function oauthClient(refreshToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new StorageError("STORAGE_NOT_CONFIGURED", "Document storage has not been configured. Please contact your administrator.", 503);
  }
  const auth = new googleAuth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  auth.forceRefreshOnFailure = true;
  return auth;
}

// Inject API clients, folder storage and the DB connector to test without network
// traffic or a real MongoDB. All external failures leave this boundary sanitized.
export function createGoogleDriveStorage(options = {}) {
  const auth = options.auth || (options.drive ? null : oauthClient(options.refreshToken));
  const drive = options.drive || createDriveApi({ version: "v3", auth, timeout: 30000 });
  const folderStore = options.folderStore || StorageFolder;
  const connectDatabase = options.connectDatabase || (options.folderStore ? async () => {} : connectToDatabase);
  const configuredRoot = options.rootFolderId;
  const rootFolderId = String(configuredRoot || "").trim();
  const rootFolderName = String(options.rootFolderName || "Cosmosis Documents").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 160) || "Cosmosis Documents";
  const storageConnectionId = String(options.connectionId || options.storageConnectionId || "");
  const companyId = String(options.companyId || "");
  const layoutVersion = options.layoutVersion || "manager-client-v2";
  const accountKey = options.accountKey || storageConnectionId || digest(`${process.env.GOOGLE_CLIENT_ID || ""}:${options.refreshToken || ""}`);
  let rootPromise;
  const run = async (operation) => {
    try { return await operation(); } catch (error) {
      const failure = safeStorageError(error);
      try { await options.onError?.(failure); } catch { /* Status persistence must not expose an upstream error. */ }
      throw failure;
    }
  };
  const request = async (params) => {
    if (!auth?.request) throw new StorageError("STORAGE_NOT_CONFIGURED", "Document storage authentication is unavailable.", 503);
    return auth.request({ timeout: 30000, retry: false, ...params });
  };
  const generateFileId = () => run(async () => {
    const response = await drive.files.generateIds({ count: 1, space: "drive", type: "files" });
    return requireId(response.data?.ids?.[0]);
  });
  const getFileMetadata = (fileId) => run(async () => {
    const response = await drive.files.get({ fileId: requireId(fileId), fields: FILE_FIELDS, supportsAllDrives: true });
    if (response.data?.trashed) throw new StorageError("STORAGE_NOT_FOUND", "The document could not be found.", 404);
    return response.data;
  });
  const createFolder = ({ fileId, name, parentId, appProperties = {} }) => run(async () => {
    const id = fileId || await generateFileId();
    try {
      const response = await drive.files.create({
        requestBody: { id: requireId(id), name, mimeType: FOLDER_TYPE, ...(parentId ? { parents: [requireId(parentId)] } : {}), appProperties: properties(appProperties) },
        fields: FILE_FIELDS, supportsAllDrives: true,
      });
      return response.data;
    } catch (error) {
      // A timeout may follow a successful create. The same allocated ID can be
      // retried without creating a second folder; 409 confirms it already exists.
      if (upstreamStatus(error) !== 409) throw error;
      const existing = await getFileMetadata(id);
      if (existing.mimeType !== FOLDER_TYPE || existing.name !== name || (parentId && !existing.parents?.includes(parentId))) {
        throw new StorageError("STORAGE_FOLDER_CONFLICT", "Document storage folders could not be confirmed. Please contact your administrator.", 503);
      }
      return existing;
    }
  });
  const ensureFolder = async ({ key, name, parentId, companyId, managerId, clientId, category, existingFolderId }) => {
    await connectDatabase();
    await folderStore.init?.();
    let record = await resolveQuery(folderStore.findOne({ key }));
    if (!record) {
      const driveFolderId = existingFolderId || await generateFileId();
      try {
        record = await resolveQuery(folderStore.findOneAndUpdate({ key }, { $setOnInsert: {
          key, driveFolderId, name, parentId: parentId || null, companyId: companyId || null,
          managerId: managerId || null, clientId: clientId || null, category: category || "", ready: Boolean(existingFolderId),
          ...(storageConnectionId ? { storageConnectionId } : {}),
        } }, { upsert: true, new: true, setDefaultsOnInsert: true }));
      } catch (error) {
        if (error?.code !== 11000) throw error;
        record = await resolveQuery(folderStore.findOne({ key }));
      }
    }
    if (!record?.driveFolderId) throw new StorageError("STORAGE_FOLDER_UNAVAILABLE", "Document storage folders are temporarily unavailable. Please try again.", 503, true);
    if (record.ready) {
      const id = requireId(record.driveFolderId);
      // Folder identity belongs to the stable company/manager/client IDs. Keep
      // its readable label current without creating another folder on rename.
      if (record.name !== name) {
        const existing = await getFileMetadata(id);
        if (existing.mimeType !== FOLDER_TYPE || (parentId && !existing.parents?.includes(parentId))
          || (existing.appProperties?.cosmosisKey && existing.appProperties.cosmosisKey !== digest(key))) {
          throw new StorageError("STORAGE_FOLDER_CONFLICT", "Document storage folders could not be confirmed. Please contact your administrator.", 503);
        }
        await drive.files.update({ fileId: id, requestBody: { name }, fields: FILE_FIELDS, supportsAllDrives: true });
        await folderStore.updateOne({ key, driveFolderId: id }, { $set: { name } });
      }
      return id;
    }
    await createFolder({ fileId: record.driveFolderId, name, parentId, appProperties: {
      cosmosis: "documents-v1", cosmosisKey: digest(key), companyId, managerId, clientId, category,
    } });
    await folderStore.updateOne({ key, driveFolderId: record.driveFolderId }, { $set: { ready: true } });
    return record.driveFolderId;
  };
  const ensureRootFolder = () => {
    if (!rootPromise) rootPromise = run(async () => {
      if (rootFolderId) {
        const folder = await getFileMetadata(rootFolderId);
        if (folder.mimeType !== FOLDER_TYPE) throw new StorageError("STORAGE_ROOT_INVALID", "The configured document storage folder is unavailable. Please contact your administrator.", 503);
        return rootFolderId;
      }
      const key = `root:${accountKey}`;
      await connectDatabase();
      const cached = await resolveQuery(folderStore.findOne({ key }));
      if (cached?.ready) return requireId(cached.driveFolderId);
      // drive.file exposes this application's files only. The private marker
      // prevents adopting an unrelated folder that happens to have the same name.
      const response = await drive.files.list({
        q: `trashed = false and mimeType = '${FOLDER_TYPE}' and name = '${escapeQuery(rootFolderName)}' and appProperties has { key='cosmosis' and value='documents-v1' } and 'root' in parents`,
        fields: "files(id,name,mimeType,parents)", pageSize: 100, orderBy: "createdTime",
      });
      const existingFolderId = response.data?.files?.[0]?.id;
      return ensureFolder({ key, name: rootFolderName, existingFolderId });
    }).catch((error) => { rootPromise = null; throw error; });
    return rootPromise;
  };
  const ensureClientFolder = ({ companyId, companyName, managerId, managerName, clientId, clientName, category = "Other Documents" }) => run(async () => {
    if (!/^[a-f\d]{24}$/i.test(companyId || "") || !/^[a-f\d]{24}$/i.test(clientId || "") || !DOCUMENT_CATEGORIES.includes(category)
      || (managerId !== undefined && !/^[a-f\d]{24}$/i.test(managerId || ""))) {
      throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document company, client or category.", 400);
    }
    const company = companyId.toLowerCase(), client = clientId.toLowerCase();
    if (options.companyId && company !== String(options.companyId).toLowerCase()) throw new StorageError("STORAGE_COMPANY_MISMATCH", "Document storage is unavailable for this company.", 403);
    const root = await ensureRootFolder();
    if (layoutVersion === "client-category-v1") {
      const key = `${storageConnectionId || root}:client:${client}`;
      const clientFolder = await ensureFolder({ key, name: client, parentId: root, companyId: company, clientId: client });
      return ensureFolder({ key: `${key}:category:${category}`, name: category, parentId: clientFolder, companyId: company, clientId: client, category });
    }
    const companyFolder = await ensureFolder({ key: `${root}:company:${company}`, name: managerId ? folderName(companyName, company, "Company") : company, parentId: root, companyId: company });
    if (managerId) {
      const manager = managerId.toLowerCase();
      const managerKey = `${root}:company:${company}:manager:${manager}`;
      const managerFolder = await ensureFolder({ key: managerKey, name: folderName(managerName, manager, "Investment Manager"), parentId: companyFolder, companyId: company, managerId: manager });
      return ensureFolder({ key: `${managerKey}:client:${client}`, name: folderName(clientName, client, "Client"), parentId: managerFolder,
        companyId: company, managerId: manager, clientId: client });
    }
    // Older maintenance callers can still address the original category tree.
    // New application uploads always supply their authoritative manager scope.
    const clientFolder = await ensureFolder({ key: `${root}:company:${company}:client:${client}`, name: client, parentId: companyFolder, companyId: company, clientId: client });
    return ensureFolder({ key: `${root}:company:${company}:client:${client}:category:${category}`, name: category, parentId: clientFolder, companyId: company, clientId: client, category });
  });
  const uploadFile = ({ fileId, folderId, name, mimeType, bytes, appProperties = {} }) => run(async () => {
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new StorageError("STORAGE_INVALID_REQUEST", "Choose a nonempty document to upload.", 400);
    const id = fileId || await generateFileId();
    const response = await drive.files.create({
      requestBody: { id: requireId(id), name, mimeType, parents: [requireId(folderId)], appProperties: properties(appProperties) },
      media: { mimeType, body: Readable.from([bytes]) }, fields: FILE_FIELDS, supportsAllDrives: true,
    });
    return response.data;
  });
  const ensureCompanyFolder = ({ companyId: ownerCompanyId, companyName }) => run(async () => {
    if (!/^[a-f\d]{24}$/i.test(String(ownerCompanyId || "")) || companyId !== String(ownerCompanyId) || !storageConnectionId) {
      throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid company folder ownership.", 400);
    }
    const root = await ensureRootFolder();
    // Reuse the established company folder in the manager/client layout. New
    // companies also get this readable folder for company-level assets.
    const key = `${root}:company:${companyId}`;
    const folderId = await ensureFolder({ key, name: folderName(companyName, companyId, "Company"), parentId: root, companyId });
    const folder = await getFileMetadata(folderId);
    if (folder.mimeType !== FOLDER_TYPE || !folder.parents?.includes(root)
      || folder.appProperties?.companyId !== companyId || folder.appProperties?.cosmosisKey !== digest(key)) {
      throw new StorageError("STORAGE_FOLDER_CONFLICT", "The company's private folder could not be confirmed.", 409);
    }
    return folderId;
  });
  const ensureGeneratedPdfHistoryFolder = ({ companyId: ownerCompanyId, clientId, profileId, parentId }) => run(async () => {
    if (![ownerCompanyId, clientId, profileId].every((id) => /^[a-f\d]{24}$/i.test(String(id || "")))
      || !storageConnectionId || (companyId && ownerCompanyId !== companyId)) {
      throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid generated document folder ownership.", 400);
    }
    requireId(parentId);
    const key = `${storageConnectionId}:generated-pdf-history:${profileId}:${parentId}`;
    const folderId = await ensureFolder({ key,
      name: "Onboarding Form History", parentId, companyId: ownerCompanyId, clientId, category: "filled-onboarding-history" });
    const folder = await getFileMetadata(folderId);
    if (folder.mimeType !== FOLDER_TYPE || !folder.parents?.includes(parentId)
      || folder.appProperties?.cosmosisKey !== digest(key) || folder.appProperties?.companyId !== ownerCompanyId
      || folder.appProperties?.clientId !== clientId || folder.appProperties?.category !== "filled-onboarding-history") {
      throw new StorageError("STORAGE_FOLDER_CONFLICT", "The generated document history folder could not be confirmed.", 409);
    }
    return folderId;
  });
  const startResumableUpload = ({ fileId, folderId, name, mimeType, sizeBytes, appProperties = {} }) => run(async () => {
    if (!validBytes(sizeBytes)) throw new StorageError("STORAGE_INVALID_REQUEST", "Choose a nonempty document to upload.", 400);
    requireId(fileId); requireId(folderId);
    const response = await request({
      method: "POST", url: `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`,
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mimeType, "X-Upload-Content-Length": String(sizeBytes) },
      data: { id: fileId, name, mimeType, parents: [folderId], appProperties: properties(appProperties) },
    });
    const sessionUrl = validateSessionUrl(header(response.headers, "location"));
    return { sessionUrl, fileId, folderId };
  });
  const uploadChunk = ({ sessionUrl, bytes, start, total }) => run(async () => {
    const url = validateSessionUrl(sessionUrl);
    if (!Buffer.isBuffer(bytes) || !bytes.length || !Number.isSafeInteger(start) || start < 0 || !validBytes(total)
      || start + bytes.length > total || (start + bytes.length < total && bytes.length % CHUNK_UNIT !== 0)) {
      throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document upload chunk. Please select your file again.", 400);
    }
    try {
      const response = await request({ method: "PUT", url, data: bytes,
        headers: { "Content-Type": "application/octet-stream", "Content-Length": String(bytes.length), "Content-Range": `bytes ${start}-${start + bytes.length - 1}/${total}` },
        maxRedirects: 0, validateStatus: (status) => (status >= 200 && status < 300) || status === 308,
      });
      return uploadState(response, total);
    } catch (error) {
      if ([404, 410].includes(upstreamStatus(error))) throw new StorageError("UPLOAD_SESSION_EXPIRED", "Your document upload session expired. Please select the file again.", 410);
      throw error;
    }
  });
  const getUploadStatus = ({ sessionUrl, total }) => run(async () => {
    if (!validBytes(total)) throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document upload size.", 400);
    try {
      const response = await request({ method: "PUT", url: validateSessionUrl(sessionUrl), data: Buffer.alloc(0),
        headers: { "Content-Length": "0", "Content-Range": `bytes */${total}` },
        maxRedirects: 0, validateStatus: (status) => (status >= 200 && status < 300) || status === 308,
      });
      return uploadState(response, total);
    } catch (error) {
      if ([404, 410].includes(upstreamStatus(error))) throw new StorageError("UPLOAD_SESSION_EXPIRED", "Your document upload session expired. Please select the file again.", 410);
      throw error;
    }
  });
  const getFileStream = (fileId, range = {}) => run(async () => {
    const hasRange = range.start !== undefined || range.end !== undefined;
    if (hasRange && (!Number.isSafeInteger(range.start) || range.start < 0 || !Number.isSafeInteger(range.end) || range.end < range.start)) {
      throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document byte range.", 400);
    }
    const response = await drive.files.get({ fileId: requireId(fileId), alt: "media", supportsAllDrives: true }, {
      responseType: "stream", timeout: 30000, ...(hasRange ? { headers: { Range: `bytes=${range.start}-${range.end}` } } : {}),
    });
    const output = new PassThrough();
    response.data.once("error", (error) => output.destroy(safeStorageError(error)));
    output.once("close", () => response.data.destroy());
    response.data.pipe(output);
    return output;
  });
  const replaceFile = ({ fileId, name, mimeType, bytes, appProperties }) => run(async () => {
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new StorageError("STORAGE_INVALID_REQUEST", "Choose a nonempty replacement document.", 400);
    const response = await drive.files.update({ fileId: requireId(fileId),
      requestBody: { ...(name ? { name } : {}), ...(mimeType ? { mimeType } : {}), ...(appProperties ? { appProperties: properties(appProperties) } : {}) },
      media: { mimeType, body: Readable.from([bytes]) }, fields: FILE_FIELDS, supportsAllDrives: true,
    });
    return response.data;
  });
  const copyFile = ({ sourceFileId, fileId, folderId, name, appProperties = {} }) => run(async () => {
    requireId(sourceFileId); requireId(fileId); requireId(folderId);
    if (sourceFileId === fileId) throw new StorageError("STORAGE_INVALID_REQUEST", "Invalid document copy reference.", 400);
    const expectedProperties = properties(appProperties);
    try {
      const response = await drive.files.copy({ fileId: sourceFileId,
        requestBody: { id: fileId, parents: [folderId], ...(name ? { name } : {}), appProperties: expectedProperties },
        fields: FILE_FIELDS, supportsAllDrives: true,
      });
      return response.data;
    } catch (error) {
      // The caller persists its generated destination ID before requesting a
      // copy, so an ambiguous success can be retried without duplicate bytes.
      if (upstreamStatus(error) !== 409) throw error;
      const existing = await getFileMetadata(fileId);
      if (!existing.parents?.includes(folderId) || (name && existing.name !== name)
        || Object.entries(expectedProperties).some(([key, value]) => existing.appProperties?.[key] !== value)) {
        throw new StorageError("STORAGE_COPY_CONFLICT", "The shared document copy could not be confirmed. Please try again.", 409);
      }
      return existing;
    }
  });
  const moveFile = ({ fileId, folderId, name, appProperties }) => run(async () => {
    requireId(fileId); requireId(folderId);
    const existing = await getFileMetadata(fileId);
    const expectedProperties = appProperties ? properties(appProperties) : null;
    const removedParents = (existing.parents || []).filter((parent) => parent !== folderId);
    const alreadyInFolder = existing.parents?.includes(folderId);
    const changes = { ...(name ? { name } : {}), ...(expectedProperties ? { appProperties: { ...existing.appProperties, ...expectedProperties } } : {}) };
    if (alreadyInFolder && !removedParents.length && (!name || existing.name === name)
      && (!expectedProperties || Object.entries(expectedProperties).every(([key, value]) => existing.appProperties?.[key] === value))) return existing;
    try {
      const response = await drive.files.update({ fileId, requestBody: changes,
        ...(!alreadyInFolder ? { addParents: folderId } : {}), ...(removedParents.length ? { removeParents: removedParents.join(",") } : {}),
        fields: FILE_FIELDS, supportsAllDrives: true,
      });
      return response.data;
    } catch (error) {
      if (upstreamStatus(error) !== 409) throw error;
      const moved = await getFileMetadata(fileId);
      if (moved.parents?.length !== 1 || moved.parents[0] !== folderId || (name && moved.name !== name)
        || (expectedProperties && Object.entries(expectedProperties).some(([key, value]) => moved.appProperties?.[key] !== value))) {
        throw new StorageError("STORAGE_MOVE_CONFLICT", "The document folder change could not be confirmed. Please try again.", 409, true);
      }
      return moved;
    }
  });
  const deleteFile = (fileId) => run(async () => {
    try { await drive.files.delete({ fileId: requireId(fileId), supportsAllDrives: true }); }
    catch (error) { if (upstreamStatus(error) !== 404) throw error; }
    return { deleted: true };
  });
  const getStorageQuota = () => run(async () => {
    const response = await drive.about.get({ fields: "storageQuota(limit,usage,usageInDrive,usageInDriveTrash)" });
    const quota = response.data?.storageQuota || {};
    const totalBytes = safeNumber(quota.limit), usedBytes = safeNumber(quota.usage);
    const availableBytes = totalBytes !== null && usedBytes !== null ? Math.max(0, totalBytes - usedBytes) : null;
    const utilization = totalBytes !== null && totalBytes > 0 && usedBytes !== null ? usedBytes / totalBytes * 100 : null;
    const utilizationPercent = utilization === null ? null : Math.round(utilization * 100) / 100;
    const warnings = utilization === null ? [] : [80, 90, 95].filter((threshold) => utilization >= threshold);
    return { connected: true, connectionStatus: "connected", totalBytes, usedBytes, availableBytes, utilizationPercent,
      warningThreshold: warnings.at(-1) || null, warnings, driveUsedBytes: safeNumber(quota.usageInDrive), trashBytes: safeNumber(quota.usageInDriveTrash) };
  });
  const testConnection = () => run(async () => {
    await drive.about.get({ fields: "user(permissionId)" });
    return { connected: true, connectionStatus: "connected" };
  });
  const getAccountInfo = () => run(async () => {
    const response = await drive.about.get({ fields: "user(emailAddress,permissionId,displayName)" });
    const user = response.data?.user;
    if (!user?.emailAddress || !user?.permissionId) throw new StorageError("STORAGE_ACCOUNT_UNVERIFIED", "The connected Google account could not be verified.", 503);
    return { accountEmail: String(user.emailAddress).toLowerCase(), googleAccountId: String(user.permissionId), displayName: user.displayName || "" };
  });
  return { generateFileId, createFolder, ensureRootFolder, ensureCompanyFolder, ensureClientFolder, ensureGeneratedPdfHistoryFolder, uploadFile, startResumableUpload,
    uploadChunk, getUploadStatus, getFileMetadata, getFileStream, replaceFile, copyFile, moveFile, deleteFile, testConnection, getStorageQuota,
    getAccountInfo, companyId, storageConnectionId, layoutVersion };
}

const connections = new Map();
export async function getDriveStorage({ companyId, storageConnectionId } = {}) {
  let configuration;
  try { configuration = await resolveDriveConnectionCredentials({ companyId, storageConnectionId }); }
  catch (error) { throw safeStorageError(error); }
  if (!validId(configuration.rootFolderId)) throw new StorageError("STORAGE_ROOT_INVALID", "Your company's document storage root is unavailable. Please contact your administrator.", 503);
  const key = digest([configuration.companyId, configuration.storageConnectionId, configuration.credentialVersion,
    configuration.refreshToken, configuration.rootFolderId, configuration.layoutVersion, process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET].join(":"));
  if (!connections.has(key)) {
    const storage = createGoogleDriveStorage({
      refreshToken: configuration.refreshToken, rootFolderId: configuration.rootFolderId,
      rootFolderName: configuration.rootFolderName, accountKey: configuration.storageConnectionId,
      companyId: configuration.companyId, connectionId: configuration.storageConnectionId,
      layoutVersion: configuration.layoutVersion,
      onError: (error) => ["STORAGE_AUTH_REQUIRED", "STORAGE_QUOTA_EXCEEDED", "STORAGE_PERMISSION_DENIED", "STORAGE_UNAVAILABLE", "STORAGE_RATE_LIMITED", "STORAGE_ROOT_INVALID"].includes(error.code)
        ? recordDriveConnectionFailure({ companyId: configuration.companyId, storageConnectionId: configuration.storageConnectionId,
          credentialVersion: configuration.credentialVersion, code: error.code }) : undefined,
    });
    if (connections.size >= 100) connections.delete(connections.keys().next().value);
    connections.set(key, storage);
  }
  return connections.get(key);
}
