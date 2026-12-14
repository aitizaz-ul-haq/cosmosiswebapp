// Verify and refresh an existing company connection. New connections are made
// through Company Management; no global refresh token or folder is used here.
const path = require("node:path");
const { loadEnvConfig } = require("@next/env");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const ROOT = path.resolve(__dirname, "..");

async function main() {
  loadEnvConfig(ROOT, false, { info() {}, error() {} });
  const mongoose = require("mongoose");
  try {
    const args = process.argv.slice(2);
    const companyId = args.length === 1 ? /^--company-id=([a-f\d]{24})$/i.exec(args[0])?.[1] : null;
    if (!companyId) throw new Error("INVALID_COMPANY_ARGUMENT");
    const { refreshCompanyStorage } = loadServerModule("src/lib/storage/companyStorage.js");
    const storage = await refreshCompanyStorage(companyId);
    console.log(JSON.stringify({ success: true, companyId, documentStorage: storage, environmentUpdated: false }));
  } catch {
    console.error(JSON.stringify({ success: false, error: "Use --company-id=<company ID> to check an existing company connection. Configure or reconnect storage in Company Management if verification fails." }));
    process.exitCode = 1;
  } finally { await mongoose.disconnect().catch(() => {}); }
}

if (require.main === module) main();
