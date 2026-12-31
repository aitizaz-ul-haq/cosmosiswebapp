// Real read-only shell feed and client normalization, with in-memory models only.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const oid = value => String(value).padStart(24, "0");
const ids = { company: oid(1), foreign: oid(2), manager: oid(3), officer: oid(4), client: oid(5), shared: oid(6) };
const when = "2026-12-30T10:00:00.000Z";
let actor, users, profiles, receipts, databaseCalls;
const clone = value => structuredClone(value);
const at = (value, key) => key.split(".").reduce((entry, part) => entry?.[part], value);
function matches(value, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some(option => matches(value, option));
    const actual = at(value, key);
    if (expected && typeof expected === "object") {
      if ("$in" in expected) return expected.$in.includes(actual);
      if ("$ne" in expected) return actual !== expected.$ne;
    }
    return Array.isArray(actual) ? actual.includes(expected) : actual === expected;
  });
}
function query(read) {
  const result = { select() { return result; }, sort() { return result; }, lean: async () => clone(read()) };
  return result;
}
const load = createServerModuleLoader({ overrides: {
  "@/lib/auth": { verifyToken: async () => actor },
  "@/lib/mongodb": { connectToDatabase: async () => { databaseCalls += 1; } },
  "@/models/User": { __esModule: true, default: { findOne: filter => query(() => users.find(user => matches(user, filter)) || null),
    find: filter => query(() => users.filter(user => matches(user, filter))) } },
  "@/models/ClientProfile": { __esModule: true, default: { find: filter => query(() => profiles.filter(profile => matches(profile, filter))) } },
  "@/models/Team": { __esModule: true, default: { find: () => query(() => []) } },
  "@/models/NotificationRead": { __esModule: true, default: { find: filter => query(() => receipts.filter(read => matches(read, filter))) } },
  "@/models/ClientReport": { __esModule: true, default: {} },
} });
const { GET } = load("src/app/api/notifications/route.js");
const { dashboardNotificationRows } = load("src/lib/dashboardNotifications.js");
const uuid = "10000000-0000-4000-8000-000000000001";
function reset() {
  databaseCalls = 0;
  actor = { id: ids.manager, role: "rm", companyId: ids.company };
  users = [{ _id: ids.manager, role: "rm", companyId: ids.company, isActive: true, fullName: "Original Manager", passwordHash: "SENSITIVE_PASSWORD" },
    { _id: ids.officer, role: "supervisor", companyId: ids.company, isActive: true },
    { _id: ids.client, role: "client", companyId: ids.company, fullName: "Invented Client", email: "client@example.test" }];
  const profile = { _id: oid(10), companyId: ids.company, userId: ids.client, assignedToUserId: ids.manager,
    sharedWithUserIds: [], createdAt: when, onboarding: { submittedAt: when, approvedAt: when },
    createdByNameSnapshot: "Original Manager", createdByRoleSnapshot: "rm",
    onboardingForms: { secret: "SENSITIVE_ANSWERS" }, documents: { uploads: [{ url: "SENSITIVE_DOCUMENT_URL" }] },
    internalNotificationEvents: [{ id: uuid, type: "document_uploaded", recipientId: ids.manager, actorId: ids.client,
      actorRole: "client", actorName: "Invented Client", clientName: "Invented Client", createdAt: when,
      details: { documentName: "Invented identity.pdf", category: "Identity", secret: "SENSITIVE_EVENT_DETAIL" } }] };
  profiles = [profile, { ...clone(profile), _id: oid(11), assignedToUserId: oid(90), sharedWithUserIds: [ids.manager], internalNotificationEvents: [] },
    { ...clone(profile), _id: oid(12), companyId: ids.foreign }, { ...clone(profile), _id: oid(13), assignedToUserId: oid(90) }];
  receipts = [{ companyId: ids.company, userId: ids.manager, key: "owned-receipt", readAt: when },
    { companyId: ids.foreign, userId: ids.manager, key: "foreign-receipt" }, { companyId: ids.company, userId: ids.officer, key: "officer-receipt" }];
}
async function get() { const response = await GET(new Request("http://localhost/api/notifications")); return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() }; }
let groups = 0;
async function check(name, run) { reset(); await run(); console.log(`ok ${++groups} - ${name}`); }
(async () => {
  await check("anonymous and unsupported roles fail before source access", async () => {
    actor = null; assert.equal((await get()).status, 401);
    actor = { id: ids.client, role: "client", companyId: ids.company }; assert.equal((await get()).status, 403);
    assert.equal(databaseCalls, 0);
  });
  await check("persisted account activation, role and company are revalidated", async () => {
    users[0].isActive = false; assert.equal((await get()).status, 403);
    users[0].isActive = true; users[0].companyId = ids.foreign; assert.equal((await get()).status, 403);
    users[0].companyId = ids.company; users[0].role = "client"; assert.equal((await get()).status, 403);
  });
  await check("IM feed combines scoped legacy activity, assigned events and own receipts privately", async () => {
    const result = await get(); assert.equal(result.status, 200); assert.equal(result.cache, "private, no-store");
    assert.deepEqual(result.body.clients.map(client => client.profileId).sort(), [oid(10), oid(11)]);
    assert.equal(result.body.notifications.length, 1); assert.equal(result.body.notifications[0].profileId, oid(10));
    assert.deepEqual(result.body.reads.map(read => read.key), ["owned-receipt"]);
    assert(!JSON.stringify(result.body).includes("SENSITIVE_"));
    assert.equal(result.body.clients[0].createdByNameSnapshot, "Original Manager");
  });
  await check("Compliance receives its company legacy activity without another account's internal feed", async () => {
    actor = { id: ids.officer, role: "supervisor", companyId: ids.company };
    const result = await get(); assert.equal(result.status, 200); assert.equal(result.body.clients.length, 3);
    assert.deepEqual(result.body.notifications, []); assert.deepEqual(result.body.reads.map(read => read.key), ["officer-receipt"]);
  });
  await check("normalization retains safe original sender metadata and stable distinct identities", async () => {
    const { body } = await get();
    const rows = dashboardNotificationRows(body, "rm");
    assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
    const created = rows.find(row => row.eventType === "created");
    assert.equal(created.senderName, "Original Manager"); assert.equal(created.senderDashboard, "Investment Manager dashboard");
    const upload = rows.find(row => row.type === "document_uploaded");
    assert.equal(upload.senderRole, "client"); assert.equal(upload.senderDashboard, "Client dashboard");
    const approved = rows.find(row => row.eventType === "approved");
    assert.equal(approved.senderRole, ""); assert.equal(approved.senderDashboard, "Unavailable");
    assert.equal(approved.senderName, "", "A historical completion date does not identify its original verifier");
  });
  await check("older phase notices identify their source role without inventing an unknown creator", async () => {
    const { body } = await get();
    body.clients[0].createdByRoleSnapshot = "";
    body.notifications.push(...["phase_completed", "phase_report_required", "phase_report_submitted"].map((eventType, index) => ({
      key: `onboarding:${eventType}:${uuid}`, eventType, profileId: oid(10), eventDate: when,
      completionId: uuid, phase: index + 1, clientName: "Original Client", managerName: "Original Manager",
    })));
    const rows = dashboardNotificationRows(body, "rm");
    for (const eventType of ["phase_completed", "phase_report_required"]) {
      const row = rows.find(entry => entry.eventType === eventType);
      assert.equal(row.senderRole, "client"); assert.equal(row.senderName, "Original Client");
    }
    const phaseReport = rows.find(row => row.eventType === "phase_report_submitted");
    assert.equal(phaseReport.senderRole, "rm"); assert.equal(phaseReport.senderName, "Original Manager");
    const created = rows.find(row => row.profileId === oid(10) && row.eventType === "created");
    assert.equal(created.senderRole, ""); assert.equal(created.senderDashboard, "Unavailable");
    body.notifications.at(-1).actorRole = "supervisor";
    assert.equal(dashboardNotificationRows(body, "rm").find(row => row.eventType === "phase_report_submitted").senderRole, "supervisor",
      "Recorded author identity takes precedence over old event fallbacks");
  });
  await check("recorded submissions suppress duplicate legacy notices and malformed dates stay out", async () => {
    const { body } = await get();
    body.notifications.push({ key: `internal:onboarding_submitted:${uuid}`, eventType: "internal", type: "onboarding_submitted",
      profileId: oid(10), eventDate: "2026-12-30T10:00:00.100Z", clientName: "Invented Client", actorName: "Invented Client", actorRole: "client" });
    body.notifications.push({ key: "invalid", eventType: "internal", type: "document_uploaded", eventDate: "invalid" });
    const rows = dashboardNotificationRows(body, "rm");
    assert.equal(rows.filter(row => row.profileId === oid(10) && ["submitted", "onboarding_submitted"].includes(row.type || row.eventType)).length, 1);
    assert(!rows.some(row => row.key === "invalid"));
  });
  console.log(`Passed ${groups} dashboard notification feed groups; no database or network access.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
