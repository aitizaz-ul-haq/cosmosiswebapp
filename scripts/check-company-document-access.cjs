// Offline integration checks for explicit Compliance Officer document-read grants.
// Exercises the real list/file handlers with invented accounts, profiles and streams.
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const mongoose = require("mongoose");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");

const noNetwork = () => { throw new Error("Network is disabled in company-document access checks."); };
for (const name of ["node:http", "node:https"]) {
  const transport = require(name); transport.request = noNetwork; transport.get = noNetwork;
}
global.fetch = noNetwork;
const oid = (number) => number.toString(16).padStart(24, "0");
const companies = [101, 102, 103, 104].map(oid);
const ids = { officer: oid(1), manager: oid(2), clients: [11, 12, 13, 14].map(oid) };
const bytes = Buffer.from("Invented company document only.");
let actor, users, profiles, metadataCalls, streamCalls, providerContexts, checks = 0;
const scalar = (value) => String(value);
function matches(row, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((part) => matches(row, part));
    const actual = key === "documents.uploads.storageId" ? row.documents?.uploads?.map((upload) => upload.storageId) : row[key];
    const values = Array.isArray(actual) ? actual : [actual];
    if (expected && typeof expected === "object" && !(expected instanceof mongoose.Types.ObjectId)) {
      if ("$in" in expected) return values.some((value) => expected.$in.some((entry) => scalar(entry) === scalar(value)));
      if ("$ne" in expected) return values.every((value) => scalar(value) !== scalar(expected.$ne));
    }
    return values.some((value) => scalar(value) === scalar(expected));
  });
}
function query(source, filter, single = false) {
  const result = { select() { return result; }, sort() { return result; }, async lean() {
    const rows = source().filter((row) => matches(row, filter));
    return single ? rows[0] || null : rows;
  } };
  return result;
}
const User = { findOne: (filter) => query(() => users, filter, true), find: (filter) => query(() => users, filter) };
const ClientProfile = { findOne: (filter) => query(() => profiles, filter, true), find: (filter) => query(() => profiles, filter) };
const loader = createServerModuleLoader({ overrides: {
  "next/server": { NextResponse: { json: (body, options = {}) => Response.json(body, options) } },
  "@/lib/auth": { verifyToken: () => actor },
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  "@/models/User": { __esModule: true, default: User },
  "@/models/ClientProfile": { __esModule: true, default: ClientProfile },
  "@/models/StorageCleanup": { __esModule: true, default: {} },
  "@/lib/storage/documentPlacement": { synchronizeClientDocumentPlacement: async () => { throw new Error("No writes are authorized in document read checks."); } },
  "@/lib/storage/googleDriveStorage": { safeStorageError: () => ({ code: "STORAGE_UNAVAILABLE", message: "Storage unavailable.", status: 503 }) },
  "@/lib/storage/documentProvider": { getDocumentProvider(upload, context) {
    providerContexts.push({ ...context, connectionId: upload.storageConnectionId });
    const profile = profiles.find((entry) => entry.documents.uploads.includes(upload));
    return { async getMetadata() {
      metadataCalls += 1;
      return { name: upload.originalName, mimeType: "text/plain", sizeBytes: bytes.length,
        companyId: profile.companyId, clientId: profile.userId, profileId: profile._id,
        storageId: upload.storageId, storageConnectionId: upload.storageConnectionId, folderId: upload.driveFolderId };
    }, async openReadStream({ start, end }) { streamCalls += 1; return Readable.from([bytes.subarray(start, end + 1)]); } };
  } },
} });
const list = loader("src/app/api/client-documents/route.js");
const files = loader("src/app/api/client-documents/file/[id]/route.js");
function reset() {
  metadataCalls = 0; streamCalls = 0; providerContexts = [];
  actor = { id: ids.officer, role: "supervisor", companyId: companies[0] };
  users = [
    { _id: ids.officer, role: "supervisor", companyId: companies[0], isActive: true, documentCompanyIds: [companies[1], companies[2]] },
    { _id: ids.manager, role: "rm", companyId: companies[0], isActive: true, documentCompanyIds: [companies[1], companies[2]] },
    ...ids.clients.map((id, index) => ({ _id: id, role: "client", companyId: companies[index], isActive: true,
      username: `invented.client.${index}`, fullName: `Invented Client ${index}`, documentCompanyIds: [companies[1]] })),
  ];
  profiles = companies.map((companyId, index) => ({ _id: oid(31 + index), companyId, userId: ids.clients[index],
    assignedToUserId: ids.manager, sharedWithUserIds: [], status: "ongoing", documents: { uploads: [{
      storageId: oid(51 + index), storageConnectionId: oid(71 + index), storageProvider: "google-drive",
      driveFolderId: `invented-folder-${index}`, driveFileId: `invented-file-${index}`, originalName: `company-${index}.txt`,
      mimeType: "text/plain", sizeBytes: bytes.length,
    }] } }));
}
const request = (index = 0, options = {}) => new Request(`http://localhost/api/client-documents/file/${oid(51 + index)}`, options);
const context = (index) => ({ params: { id: oid(51 + index) } });
const read = (index, options) => files.GET(request(index, options), context(index));
async function check(name, test) { reset(); await test(); checks += 1; console.log(`PASS ${name}`); }
async function main() {
  await check("primary and two explicitly granted companies appear in the existing submitted list", async () => {
    const response = await list.GET(new Request("http://localhost/api/client-documents?companyId=" + companies[3]));
    assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
    const body = await response.json();
    assert.deepEqual(body.clients.map((client) => client.userId).sort(), ids.clients.slice(0, 3).sort());
    assert(!JSON.stringify(body).includes("invented-file")); assert.equal(metadataCalls, 0);
  });
  await check("both granted document streams select their own company and stored connection", async () => {
    for (const index of [1, 2]) { const response = await read(index); assert.equal(response.status, 200); assert.equal(await response.text(), bytes.toString()); }
    assert.deepEqual(providerContexts, [1, 2].map((index) => ({ companyId: companies[index], connectionId: oid(71 + index) })));
  });
  await check("awaiting/completed clients retain granted document review and counted private filled-form links", async () => {
    const submittedAt = "2026-12-18T10:00:00.000Z";
    for (const [index, status] of [[1, "awaiting_verification"], [2, "completed"]]) {
      profiles[index].status = status;
      profiles[index].onboardingForms = { revision: 21, completedSnapshot: { submittedAt,
        phases: [1, 2, 3, 4, 5, 6].map((phase) => ({ phase, completedAt: submittedAt })),
        filledFormDocument: { id: oid(500 + index), sizeBytes: 5000, pageCount: 9 },
      } };
      const response = await read(index); assert.equal(response.status, 200); assert.equal(await response.text(), bytes.toString());
    }
    const body = await (await list.GET(new Request("http://localhost/api/client-documents"))).json();
    for (const index of [1, 2]) {
      const row = body.clients.find((client) => client.userId === ids.clients[index]); assert.equal(row.documentCount, 2);
      assert.equal(row.totalSizeBytes, bytes.length + 5000);
      const pdf = row.documents.find((document) => document.kind === "filled_onboarding_form"); assert(pdf);
      assert.equal(pdf.url, `/api/client-onboarding/pdf?profileId=${profiles[index]._id}`);
    }
    users[0].documentCompanyIds = [];metadataCalls = 0;
    assert.equal((await read(1)).status, 404); assert.equal((await read(2)).status, 404);assert.equal(metadataCalls, 0);
    const revoked = await (await list.GET(new Request("http://localhost/api/client-documents"))).json();
    assert(!revoked.clients.some((client) => [ids.clients[1], ids.clients[2]].includes(client.userId)));
  });
  await check("granted-company HEAD, range and download preserve private response behavior", async () => {
    const head = await files.HEAD(request(1), context(1)); assert.equal(head.status, 200); assert.equal(await head.text(), ""); assert.equal(streamCalls, 0);
    const range = await read(1, { headers: { Range: "bytes=3-9" } }); assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-range"), `bytes 3-9/${bytes.length}`); assert.equal(await range.text(), bytes.subarray(3, 10).toString());
    const download = await files.GET(new Request(`${request(1).url}?download=1`), context(1));
    assert.equal(download.status, 200); assert.match(download.headers.get("content-disposition"), /^attachment;/); await download.text();
  });
  await check("an unassigned fourth company is denied before any provider request", async () => {
    actor.documentCompanyIds = [companies[3]];
    assert.equal((await read(3)).status, 404); assert.equal((await files.HEAD(request(3), context(3))).status, 404);
    assert.equal(metadataCalls, 0); assert.equal(providerContexts.length, 0);
  });
  await check("revocation applies to an already opened URL and subsequent list without a new JWT", async () => {
    const allowed = await read(1); assert.equal(allowed.status, 200); await allowed.text();
    users[0].documentCompanyIds = [companies[2]]; providerContexts = []; metadataCalls = 0;
    assert.equal((await read(1)).status, 404); assert.equal(metadataCalls, 0); assert.equal(providerContexts.length, 0);
    const body = await (await list.GET(new Request("http://localhost/api/client-documents"))).json();
    assert.deepEqual(body.clients.map((client) => client.userId).sort(), [ids.clients[0], ids.clients[2]].sort());
  });
  await check("client grants are ignored and own-document restrictions remain", async () => {
    actor = { id: ids.clients[0], role: "client", companyId: companies[0], documentCompanyIds: companies };
    assert.equal((await read(1)).status, 404); assert.equal(metadataCalls, 0);
    assert.equal((await list.GET(new Request("http://localhost/api/client-documents"))).status, 403);
    const own = await read(0); assert.equal(own.status, 200); await own.text();
  });
  await check("manager grants are ignored and assigned/shared restrictions remain", async () => {
    actor = { id: ids.manager, role: "rm", companyId: companies[0], documentCompanyIds: companies };
    assert.equal((await read(1)).status, 404); assert.equal(metadataCalls, 0);
    profiles[0].assignedToUserId = oid(99); assert.equal((await read(0)).status, 404);
    profiles[0].sharedWithUserIds = [ids.manager]; const shared = await read(0); assert.equal(shared.status, 200); await shared.text();
    const body = await (await list.GET(new Request("http://localhost/api/client-documents"))).json(); assert.equal(body.clients.length, 1);
  });
  await check("forged primary-company claims fail persisted account validation", async () => {
    actor.companyId = companies[1]; assert.equal((await read(1)).status, 403);
    assert.equal((await list.GET(new Request("http://localhost/api/client-documents"))).status, 403); assert.equal(metadataCalls, 0);
  });
  await check("inactive accounts cannot list or stream formerly granted documents", async () => {
    users[0].isActive = false; assert.equal((await read(1)).status, 403);
    assert.equal((await list.GET(new Request("http://localhost/api/client-documents"))).status, 403); assert.equal(metadataCalls, 0);
  });
  await check("stale role claims cannot preserve officer grants", async () => {
    users[0].role = "rm"; assert.equal((await read(1)).status, 403);
    assert.equal((await list.GET(new Request("http://localhost/api/client-documents"))).status, 403); assert.equal(metadataCalls, 0);
  });
  await check("client identities must match each profile company; missing clients are omitted", async () => {
    profiles.push({ ...profiles[1], _id: oid(90), userId: ids.clients[2] });
    profiles.push({ ...profiles[1], _id: oid(91), userId: oid(999) });
    const body = await (await list.GET(new Request("http://localhost/api/client-documents"))).json();
    assert.equal(body.clients.length, 3); assert(!body.clients.some((client) => [oid(90), oid(91)].includes(client.profileId)));
  });
  await check("extra document reads do not authorize deletion", async () => {
    assert.equal((await files.DELETE(request(1), context(1))).status, 403); assert.equal(metadataCalls, 0);
  });
  await check("malformed and duplicate persisted grants cannot create additional scope", async () => {
    users[0].documentCompanyIds = [companies[1], companies[1], null, "not-a-company"];
    const body = await (await list.GET(new Request("http://localhost/api/client-documents"))).json(); assert.equal(body.clients.length, 2);
    assert.equal((await read(2)).status, 404); assert.equal(metadataCalls, 0);
  });
  console.log(`${checks} company document access checks passed; no network or live data used.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
