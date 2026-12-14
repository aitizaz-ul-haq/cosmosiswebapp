// Authorized setup: use the existing private OAuth credentials, create/reuse the
// application's root folder, and set only its ID in .env.local. No tokens log.
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const ROOT = path.resolve(__dirname, "..");

async function configureRootFolder(id) {
  if (!/^[a-z\d_-]{1,200}$/i.test(id)) throw new Error("Invalid root folder reference");
  const filename = path.join(ROOT, ".env.local");
  const source = await fs.readFile(filename, "utf8");
  const line = /^([ \t]*(?:export[ \t]+)?GOOGLE_DRIVE_FOLDER_ID[ \t]*=[ \t]*)([^\r\n]*)(\r?)$/gm;
  let found = false;
  let updated = source.replace(line, (_, prefix, value, carriage) => {
    found = true;
    const comment = /[ \t]+#.*$/.exec(value)?.[0] || "";
    return `${prefix}"${id}"${comment}${carriage}`;
  });
  if (!found) {
    const newline = source.includes("\r\n") ? "\r\n" : "\n";
    updated = `${source}${source && !source.endsWith("\n") ? newline : ""}GOOGLE_DRIVE_FOLDER_ID="${id}"${newline}`;
  }
  if (updated === source) return false;
  const temporary = path.join(ROOT, `.env.local.drive-setup-${process.pid}-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, updated, { mode: 0o600, flag: "wx" });
    await fs.rename(temporary, filename);
  } finally { await fs.unlink(temporary).catch(() => {}); }
  return true;
}

async function main() {
  loadEnvConfig(ROOT, false, { info() {}, error() {} });
  const mongoose = require("mongoose");
  let safeStorageError;
  try {
    const storageModule = loadServerModule("src/lib/storage/googleDriveStorage.js");
    safeStorageError = storageModule.safeStorageError;
    const storage = storageModule.getDriveStorage();
    const connection = await storage.testConnection();
    const quota = await storage.getStorageQuota();
    const rootFolderId = await storage.ensureRootFolder();
    const environmentUpdated = await configureRootFolder(rootFolderId);
    console.log(JSON.stringify({ success: true, ...connection, rootFolderId, environmentUpdated,
      totalBytes: quota.totalBytes, usedBytes: quota.usedBytes, availableBytes: quota.availableBytes,
      utilizationPercent: quota.utilizationPercent, warningThreshold: quota.warningThreshold }));
  } catch (error) {
    const safe = safeStorageError?.(error);
    console.error(JSON.stringify({ success: false, code: safe?.code || "STORAGE_SETUP_FAILED",
      error: safe?.message || "Document storage setup could not be completed. Check the private server configuration." }));
    process.exitCode = 1;
  } finally { await mongoose.disconnect().catch(() => {}); }
}

if (require.main === module) main();
module.exports = { configureRootFolder };
