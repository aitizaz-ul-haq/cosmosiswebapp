// The real notification feed, receipt route and UI adapters with invented data.
// No network, MongoDB, credentials or live records are used.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const { completeProfile } = require("./check-onboarding-persistence.cjs");
const oid = (value) => value.toString(16).padStart(24, "0");
const uuid = (value) => `10000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const ids = { company: oid(1), foreignCompany: oid(2), manager: oid(3), otherManager: oid(4), officer: oid(5), client: oid(6),
  otherClient: oid(7), profile: oid(8), sharedProfile: oid(9), movedProfile: oid(10), foreignProfile: oid(11), team: oid(12) };
const WHEN = "2026-12-30T09:00:00.000Z";
const completed = completeProfile();
const copy = (value) => value === undefined ? undefined : structuredClone(value);
let actor, users, profiles, teams, receipts, writes, databaseCalls, duplicateRace;
function valuesAt(value, parts) {
  if (!parts.length) return Array.isArray(value) ? value : [value];
  if (Array.isArray(value)) return value.flatMap((entry) => valuesAt(entry, parts));
  return valuesAt(value?.[parts[0]], parts.slice(1));
}
function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((part) => matches(record, part));
    const actual = valuesAt(record, key.split("."));
    if (expected === null) return actual.some((value) => value == null);
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if ("$ne" in expected) return !actual.some((value) => String(value) === String(expected.$ne));
      if ("$in" in expected) return actual.some((value) => expected.$in.some((entry) => String(value) === String(entry)));
    }
    return actual.some((value) => String(value) === String(expected));
  });
}
function query(work, receiptProjection = false) {
  let selection = "";
  const result = { select(fields) { selection = fields; return result; }, sort() { return result; },
    async lean() {
      const value = copy(await work());
      if (!receiptProjection || !selection || value == null) return value;
      const safe = (entry) => Object.fromEntries(selection.split(/\s+/).filter((key) => key && !key.startsWith("-")).map((key) => [key, entry[key]]));
      return Array.isArray(value) ? value.map(safe) : safe(value);
    }, then(resolve, reject) { return result.lean().then(resolve, reject); } };
  return result;
}
const source = (records) => ({ findOne: (filter) => query(() => records().find((record) => matches(record, filter)) || null),
  find: (filter) => query(() => records().filter((record) => matches(record, filter))) });
const readModel = {
  async init() {},
  find: (filter) => query(() => receipts.filter((record) => matches(record, filter)), true),
  findOne: (filter) => query(() => receipts.find((record) => matches(record, filter)) || null, true),
  findOneAndUpdate: (filter, update, options) => query(() => {
    assert.equal(options.upsert, true); assert.equal(options.new, true); assert.equal(options.runValidators, true);
    assert.deepEqual(Object.keys(update), ["$setOnInsert"]);
    const existing = receipts.find((record) => matches(record, filter));
    if (existing) return existing;
    const record = copy(update.$setOnInsert); receipts.push(record); writes += 1;
    if (duplicateRace) { duplicateRace = false; throw Object.assign(new Error("Concurrent receipt won"), { code: 11000 }); }
    return record;
  }, true),
};
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => { databaseCalls += 1; } },
  "@/lib/auth": { verifyToken: async () => copy(actor) },
  "@/models/User": { __esModule: true, default: source(() => users) },
  "@/models/ClientProfile": { __esModule: true, default: source(() => profiles) },
  "@/models/Team": { __esModule: true, default: source(() => teams) },
  "@/models/ClientReport": { __esModule: true, default: { find: () => query(() => []) } },
  "@/models/NotificationRead": { __esModule: true, default: readModel },
} });
const feed = load("src/lib/internalNotifications.js");
const { readOnboardingReportTasks } = load("src/lib/onboarding/reportHistoryService.js");
const api = load("src/app/api/notification-reads/route.js");
const helpers = load("src/lib/notificationReads.js");
const { onboardingPhaseNotifications } = load("src/lib/onboarding/reportHistory.js");
const { internalNotificationRows } = load("src/lib/internalNotificationRows.js");
const { onboardingReportNotificationRows } = load("src/lib/onboarding/reportNotifications.js");
const eventHelpers = load("src/lib/internalNotificationEvents.js");
const actualReceipt = createServerModuleLoader()("src/models/NotificationRead.js").default;
function internal(type, number, details = {}, changes = {}) {
  return { id: uuid(number), type, recipientId: ids.manager, actorId: ids.officer, actorName: "Original Compliance Officer",
    actorRole: "supervisor", clientName: "", createdAt: WHEN, details, ...changes };
}
function profile(overrides = {}) {
  return { ...copy(completed), _id: ids.profile, companyId: ids.company, userId: ids.client,
    assignedToUserId: ids.manager, sharedWithUserIds: [], createdAt: WHEN,
    internalNotificationEvents: [internal("phase_started", 1, { phase: 2, phaseName: "Source of Wealth" },
      { actorId: ids.client, actorName: "Original Client Name", actorRole: "client", clientName: "Original Client Name" })],
    onboardingReportEvents: [], ...overrides };
}
function phaseEvent(phase, number) {
  return { id: uuid(number), type: "phase_completed", authorId: ids.client, authorRole: "client", authorName: "Original Client Name",
    managerId: ids.manager, managerName: "Original Manager Name", phase, phaseName: phase === 1 ? "Personal Details" : "Source of Wealth",
    completedAt: completed.onboardingForms.phases[phase - 1].completedAt, createdAt: WHEN, completionId: uuid(number), revision: 12 };
}
function reset() {
  actor = { id: ids.manager, role: "rm", companyId: ids.company };
  users = [
    { _id: ids.manager, companyId: ids.company, role: "rm", fullName: "Renamed Manager", username: "manager", isActive: true,
      passwordHash: "PRIVATE_PASSWORD", internalNotificationEvents: [internal("im_access_changed", 2,
        { changes: [{ permission: "downloadData", enabled: false, before: true }], passwordHash: "PRIVATE_PASSWORD" })] },
    { _id: ids.otherManager, companyId: ids.company, role: "rm", fullName: "Other Manager", isActive: true },
    { _id: ids.officer, companyId: ids.company, role: "supervisor", fullName: "Renamed Officer", isActive: true },
    { _id: ids.client, companyId: ids.company, role: "client", fullName: "Current Client Name" },
    { _id: ids.otherClient, companyId: ids.company, role: "client", fullName: "Other Client" },
  ];
  profiles = [profile(), profile({ _id: ids.sharedProfile, userId: ids.otherClient, assignedToUserId: ids.otherManager, sharedWithUserIds: [ids.manager],
    internalNotificationEvents: [internal("document_uploaded", 3, { documentName: "shared-only.pdf" })] }),
  profile({ _id: ids.movedProfile, assignedToUserId: ids.otherManager, internalNotificationEvents: [internal("onboarding_amended", 4)] }),
  profile({ _id: ids.foreignProfile, companyId: ids.foreignCompany, internalNotificationEvents: [internal("onboarding_submitted", 5)] })];
  teams = [{ _id: ids.team, companyId: ids.company, deletedAt: WHEN, internalNotificationEvents: [internal("team_removed", 6, { teamId: ids.team, teamName: "Original Deleted Team" }),
    internal("team_member_added", 7, { teamId: ids.team, teamName: "Other Recipient Team" }, { recipientId: ids.otherManager })] },
  { _id: oid(13), companyId: ids.foreignCompany, internalNotificationEvents: [internal("team_member_added", 8, { teamId: oid(13), teamName: "Foreign Team" })] }];
  receipts = []; writes = 0; databaseCalls = 0; duplicateRace = false;
}
const patchBody = (notification) => ({ profileId: notification.profileId, eventType: notification.eventType, eventDate: notification.eventDate, eventId: notification.key });
const request = (body) => new Request("http://localhost/api/notification-reads", body === undefined ? {} : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const result = async (response) => ({ status: response.status, body: await response.json(), cache: response.headers.get("cache-control") });
const translate = (text, values = {}) => text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
let checks = 0;
async function check(name, work) { reset(); await work(); console.log(`ok ${++checks} - ${name}`); }
async function main() {
  await check("feed includes only current assigned-client and own-recipient own-company User/Team events", async () => {
    const rows = await feed.readInternalNotifications(actor);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map((entry) => entry.type).sort(), ["phase_started", "im_access_changed", "team_removed"].sort());
    assert(!JSON.stringify(rows).includes("shared-only.pdf")); assert(!JSON.stringify(rows).includes("Foreign Team"));
    assert.equal(rows.find((entry) => entry.type === "phase_started").profileId, ids.profile);
    assert.equal(rows.find((entry) => entry.type === "im_access_changed").profileId, null);
  });
  await check("inactive, removed, wrong-role and wrong-company accounts cannot read internal events", async () => {
    for (const changes of [{ isActive: false }, { role: "client" }, { companyId: ids.foreignCompany }]) {
      const original = copy(users[0]); Object.assign(users[0], changes);
      assert.deepEqual(await feed.readInternalNotifications(actor), []); users[0] = original;
    }
    actor.role = "supervisor"; assert.deepEqual(await feed.readInternalNotifications(actor), []);
    actor.role = "rm"; users.shift(); assert.deepEqual(await feed.readInternalNotifications(actor), []);
  });
  await check("reassignment removes former and shared-only notification access while retaining original recipient isolation", async () => {
    const key = (await feed.readInternalNotifications(actor)).find((entry) => entry.type === "phase_started").key;
    profiles[0].assignedToUserId = ids.otherManager; profiles[0].sharedWithUserIds = [ids.manager];
    assert(!(await feed.readInternalNotifications(actor)).some((entry) => entry.key === key));
    actor.id = ids.otherManager;
    assert(!(await feed.readInternalNotifications(actor)).some((entry) => entry.key === key), "Old client-event recipients do not migrate to a new manager");
  });
  await check("safe DTOs expose event metadata without answers, uploads, passwords, grants or arbitrary detail objects", async () => {
    profiles[0].onboardingForms.privateSentinel = "PRIVATE_ANSWERS";
    profiles[0].documents.privateSentinel = "PRIVATE_UPLOAD_BINDING";
    profiles[0].internalNotificationEvents[0].details = { phase: 2, phaseName: "Source of Wealth", passwordHash: "PRIVATE_PASSWORD", answers: "PRIVATE_ANSWERS",
      uploadedFileId: "PRIVATE_UPLOAD_BINDING", nested: { secret: "PRIVATE_PROVIDER_TOKEN" }, documentName: "display-name.pdf" };
    const response = await readOnboardingReportTasks(actor), serialized = JSON.stringify(response);
    for (const sentinel of ["PRIVATE_ANSWERS", "PRIVATE_UPLOAD_BINDING", "PRIVATE_PASSWORD", "PRIVATE_PROVIDER_TOKEN", "passwordHash", "assignedToUserId"]) assert(!serialized.includes(sentinel));
    const entry = response.notifications.find((row) => row.type === "phase_started");
    assert.deepEqual(entry.details, { phaseName: "Source of Wealth", documentName: "display-name.pdf", phase: 2 });
    const permission = response.notifications.find((row) => row.type === "im_access_changed");
    assert.deepEqual(permission.details.changes, [{ permission: "downloadData", enabled: false }]);
    assert.equal(entry.recipientId, undefined); assert.equal(entry.actorId, undefined);
  });
  await check("deleted-team and restored permission notifications remain historical with original snapshots", async () => {
    const before = await feed.readInternalNotifications(actor), revoked = before.find((row) => row.type === "im_access_changed");
    users[0].imPermissions = { downloadData: true };
    users[0].internalNotificationEvents.push(internal("im_access_changed", 9, { changes: [{ permission: "downloadData", enabled: true }] }));
    users[2].fullName = "Later Officer Name"; teams[0].name = "Later Team Name";
    const after = await feed.readInternalNotifications(actor);
    assert(after.some((row) => row.key === revoked.key && row.details.changes[0].enabled === false));
    assert.equal(after.filter((row) => row.type === "im_access_changed").length, 2);
    const removed = after.find((row) => row.type === "team_removed");
    assert.equal(removed.details.teamName, "Original Deleted Team"); assert.equal(removed.actorName, "Original Compliance Officer");
  });
  await check("approval and under-review notifications include original officer remarks only for currently assigned profiles", async () => {
    const report = (type, number, changes = {}) => ({ id: uuid(number), type, authorId: ids.officer, authorName: "Original Decision Officer",
      authorRole: "supervisor", createdAt: WHEN, remarks: "Original mandatory compliance report remarks.", ...changes });
    profiles[0].onboardingReportEvents = [report("compliance_approval", 10), report("compliance_under_review", 11), report("compliance_approval", 12, { authorRole: "rm" })];
    profiles[1].onboardingReportEvents = [report("compliance_approval", 13)];
    const rows = (await readOnboardingReportTasks(actor)).notifications.filter((row) => row.reportId);
    assert.equal(rows.length, 2); assert.deepEqual(rows.map((row) => row.type).sort(), ["compliance_approval", "compliance_under_review"]);
    assert(rows.every((row) => row.remarks === "Original mandatory compliance report remarks." && row.actorName === "Original Decision Officer" && row.profileId === ids.profile));
    profiles[0].assignedToUserId = ids.otherManager;
    assert.equal((await readOnboardingReportTasks(actor)).notifications.filter((row) => row.reportId).length, 0);
  });
  await check("invalid source identities/dates are ignored and duplicate ledger entries have one stable notification", async () => {
    profiles[0].internalNotificationEvents.push(copy(profiles[0].internalNotificationEvents[0]), internal("phase_started", 14, {}, { id: "invalid" }),
      internal("phase_started", 15, {}, { createdAt: "bad-date" }), internal("unknown_type", 16));
    const rows = await feed.readInternalNotifications(actor);
    assert.equal(rows.filter((row) => row.type === "phase_started").length, 1);
    assert.equal(rows.length, 3);
    assert.equal(new Set(rows.map((row) => row.key)).size, rows.length);
  });
  await check("phase completion and required-report prompts have separate stable identities and task actions", async () => {
    profiles[0].onboardingReportEvents = [phaseEvent(1, 20), phaseEvent(2, 21)];
    const data = await readOnboardingReportTasks(actor), phase = data.notifications.filter((row) => row.eventType.startsWith("phase_"));
    assert.equal(phase.length, 4); assert.equal(new Set(phase.map((row) => row.key)).size, 4);
    assert.equal(new Set(phase.map((row) => row.eventDate)).size, 1); assert.equal(data.pendingPhaseReports.length, 2);
    const rows = onboardingReportNotificationRows(data.notifications, data.pendingPhaseReports, "rm", translate);
    assert.equal(rows.filter((row) => row.phaseTask).length, 2);
    assert(rows.filter((row) => row.phaseTask).every((row) => row.eventType === "phase_report_required"));
    assert(rows.filter((row) => row.eventType === "phase_completed").every((row) => row.phaseTask === null));
    profiles[0].onboardingReportEvents.push({ ...phaseEvent(1, 22), type: "phase_report", completionId: uuid(20), authorRole: "rm", remarks: "Original phase report." });
    const later = await readOnboardingReportTasks(actor);
    assert(later.notifications.some((row) => row.key === `onboarding:phase_report_required:${uuid(20)}`));
    const historical = onboardingReportNotificationRows(later.notifications, later.pendingPhaseReports, "rm", translate).find((row) => row.key === `onboarding:phase_report_required:${uuid(20)}`);
    assert.equal(historical.phaseTask, null);
  });
  await check("Compliance receives phase completion/report history while IM-only required prompts stay scoped", async () => {
    profiles[0].onboardingReportEvents = [phaseEvent(1, 20), { ...phaseEvent(1, 22), type: "phase_report", completionId: uuid(20), authorRole: "rm", remarks: "Original phase report." }];
    actor = { id: ids.officer, companyId: ids.company, role: "supervisor" };
    const data = await readOnboardingReportTasks(actor);
    assert.deepEqual(data.notifications.map((row) => row.eventType).sort(), ["phase_completed", "phase_report_submitted"]);
    assert.deepEqual(data.pendingPhaseReports, []);
    assert(data.notifications.every((row) => row.managerName === "Original Manager Name"));
    assert(onboardingReportNotificationRows(data.notifications, [], "supervisor", translate).every((row) => row.phaseTask === null));
    const sharedActor = { id: ids.otherManager, companyId: ids.company, role: "rm" };
    assert.deepEqual(onboardingPhaseNotifications(profiles[0], sharedActor), []);
  });
  await check("internal read input supports nonclient events and rejects forged fields, IDs and dates", async () => {
    const notification = (await feed.readInternalNotifications(actor)).find((row) => row.type === "team_removed"), valid = patchBody(notification);
    assert.equal(helpers.validateNotificationReadInput(valid).profileId, null);
    assert.equal(helpers.validateNotificationReadInput({ ...valid, profileId: undefined }).key, notification.key);
    for (const invalid of [{ ...valid, userId: ids.otherManager }, { ...valid, companyId: ids.foreignCompany }, { ...valid, readAt: WHEN },
      { ...valid, eventId: "internal:team_removed:not-a-uuid" }, { ...valid, eventId: "onboarding:phase_completed:" + uuid(20) },
      { ...valid, eventDate: WHEN.replace(".000Z", "Z") }, { ...valid, profileId: "bad" }, { ...valid, eventType: "created" },
      { ...valid, eventDate: "invalid" }]) {
      assert.equal(helpers.validateNotificationReadInput(invalid), null);
      assert.equal((await result(await api.PATCH(request(invalid)))).status, 400);
    }
    assert.equal(writes, 0);
  });
  await check("nonclient team and permission events at the same time have independent persistent receipts", async () => {
    const notifications = await feed.readInternalNotifications(actor), chosen = notifications.filter((row) => row.profileId === null);
    assert.equal(chosen.length, 2); duplicateRace = true;
    for (const notification of chosen) {
      const first = await result(await api.PATCH(request(patchBody(notification)))); assert.equal(first.status, 200);
      const second = await result(await api.PATCH(request(patchBody(notification)))); assert.deepEqual(second.body.read, first.body.read);
      assert.deepEqual(Object.keys(first.body.read).sort(), ["key", "readAt"]);
      assert.equal(first.cache, "private, no-store");
    }
    assert.equal(writes, 2); assert.equal(receipts.length, 2); assert(receipts.every((receipt) => receipt.profileId === null && receipt.eventType === "internal"));
    const data = await result(await api.GET(request())); assert.equal(data.body.reads.length, 2);
  });
  await check("same-timestamp phase completion and report-required notifications can be read independently", async () => {
    profiles[0].onboardingReportEvents = [phaseEvent(1, 20), phaseEvent(2, 21)];
    const notifications = (await readOnboardingReportTasks(actor)).notifications.filter((row) => row.eventType.startsWith("phase_"));
    for (const notification of notifications) assert.equal((await api.PATCH(request(patchBody(notification)))).status, 200);
    assert.equal(writes, 4); assert.equal(new Set(receipts.map((receipt) => receipt.key)).size, 4);
    assert(receipts.every((receipt) => receipt.profileId === ids.profile));
  });
  await check("forged source events, profile associations and changed source dates cannot be marked read", async () => {
    const notifications = await feed.readInternalNotifications(actor), team = notifications.find((row) => row.type === "team_removed"), phase = notifications.find((row) => row.profileId);
    assert.equal((await api.PATCH(request({ ...patchBody(team), eventId: `internal:team_removed:${uuid(999)}` }))).status, 404);
    assert.equal((await api.PATCH(request({ ...patchBody(team), profileId: ids.profile }))).status, 404);
    assert.equal((await api.PATCH(request({ ...patchBody(phase), profileId: ids.sharedProfile }))).status, 404);
    const changed = await result(await api.PATCH(request({ ...patchBody(team), eventDate: "2026-12-30T09:00:01.000Z" })));
    assert.equal(changed.status, 409); assert.equal(changed.body.code, "EVENT_CHANGED"); assert.equal(writes, 0);
  });
  await check("receipts follow current recipient and assignment scope and remain isolated by account and company", async () => {
    const source = (await feed.readInternalNotifications(actor)).find((row) => row.profileId);
    assert.equal((await api.PATCH(request(patchBody(source)))).status, 200);
    actor.id = ids.otherManager;
    assert.equal((await api.PATCH(request(patchBody(source)))).status, 404);
    assert.deepEqual((await result(await api.GET(request()))).body.reads, []);
    actor.id = ids.manager; actor.companyId = ids.foreignCompany;
    assert.equal((await api.PATCH(request(patchBody(source)))).status, 403);
    assert.deepEqual((await result(await api.GET(request()))).body.reads, []);
    actor.companyId = ids.company; profiles[0].assignedToUserId = ids.otherManager; profiles[0].sharedWithUserIds = [ids.manager];
    assert.equal((await api.PATCH(request(patchBody(source)))).status, 404);
    assert.equal(writes, 1);
  });
  await check("anonymous and nonstaff receipt requests fail before data access and inactive source actors fail closed", async () => {
    actor = null; assert.equal((await api.GET(request())).status, 401);
    assert.equal((await api.PATCH(request({}))).status, 401);
    actor = { id: ids.client, role: "client", companyId: ids.company };
    assert.equal((await api.GET(request())).status, 403); assert.equal(databaseCalls, 0);
    actor = { id: ids.manager, role: "rm", companyId: ids.company };
    const source = (await feed.readInternalNotifications(actor))[0]; users[0].isActive = false;
    assert.equal((await api.PATCH(request(patchBody(source)))).status, 403); assert.equal(writes, 0);
  });
  await check("UI adapters render original actors, all changed permissions, team snapshots and compliance report links", async () => {
    const report = { id: uuid(40), type: "compliance_approval", authorId: ids.officer, authorName: "Original Decision Officer", authorRole: "supervisor", createdAt: WHEN, remarks: "Approval report text." };
    profiles[0].onboardingReportEvents = [report];
    users[0].internalNotificationEvents[0].details.changes.push({ permission: "submittedInformation", enabled: true });
    const rows = internalNotificationRows(await feed.readInternalNotifications(actor), translate);
    const access = rows.find((row) => row.type === "im_access_changed");
    assert(access.description.includes("Download submitted data: Disabled")); assert(access.description.includes("Submitted information access: Enabled"));
    assert(access.description.includes("Original Compliance Officer"));
    assert(rows.find((row) => row.type === "team_removed").description.includes("Original Deleted Team"));
    const approval = rows.find((row) => row.type === "compliance_approval"); assert.equal(approval.reportId, uuid(40)); assert.equal(approval.remarks, "Approval report text.");
    assert(approval.description.includes("Original Decision Officer"));
    assert(rows.every((row) => row.id === row.key && row.date === row.eventDate));
    assert.deepEqual(internalNotificationRows([{ ...access, eventDate: "invalid" }], translate), []);
  });
  await check("receipt schema accepts nonclient internal identities and distinct required-report keys without loosening legacy requirements", async () => {
    const source = (await feed.readInternalNotifications(actor)).find((row) => row.type === "team_removed");
    const base = { companyId: ids.company, userId: ids.manager, profileId: null, eventType: "internal", eventDate: WHEN, key: source.key, readAt: new Date() };
    await new actualReceipt(base).validate();
    await new actualReceipt({ ...base, profileId: ids.profile, eventType: "phase_report_required", key: `onboarding:phase_report_required:${uuid(20)}` }).validate();
    await assert.rejects(new actualReceipt({ ...base, eventType: "created" }).validate());
    await assert.rejects(new actualReceipt({ ...base, eventType: "invented" }).validate());
    const unique = actualReceipt.schema.indexes().find(([, options]) => options.unique);
    assert.deepEqual(unique[0], { companyId: 1, userId: 1, key: 1 });
  });
  await check("event schema and capacity enforce valid types/recipients and preserve boundary records", async () => {
    const event = eventHelpers.createInternalNotificationEvent({ type: "im_access_changed", actor, recipientId: ids.manager }, new Date(WHEN));
    assert.equal(event.createdAt.toISOString(), WHEN);
    assert.equal(eventHelpers.createInternalNotificationEvent({ type: "phase_started", actor, recipientId: null }), null);
    assert.throws(() => eventHelpers.createInternalNotificationEvent({ type: "unknown", actor, recipientId: ids.manager }));
    const mongoose = require("mongoose");
    const Model = mongoose.models.InternalNotificationFixture || mongoose.model("InternalNotificationFixture", new mongoose.Schema({ events: [eventHelpers.InternalNotificationEventSchema] }));
    await new Model({ events: [event] }).validate();
    await assert.rejects(new Model({ events: [{ ...event, actorRole: "unknown" }] }).validate());
    await assert.rejects(new Model({ events: [{ ...event, recipientId: null }] }).validate());
    const full = Array.from({ length: eventHelpers.MAX_INTERNAL_NOTIFICATION_EVENTS }, () => event);
    assert.doesNotThrow(() => eventHelpers.assertInternalNotificationCapacity(full, [null]));
    assert.throws(() => eventHelpers.assertInternalNotificationCapacity(full, [event]), (error) => error.status === 413 && error.code === "INTERNAL_NOTIFICATION_HISTORY_FULL");
    assert.throws(() => eventHelpers.assertInternalNotificationCapacity([], [{ ...event, details: { fixture: "x".repeat(4 * 1024 * 1024) } }]));
    assert.equal(full.length, eventHelpers.MAX_INTERNAL_NOTIFICATION_EVENTS);
  });
  console.log(`Internal notification feed/receipt checks passed: ${checks} groups. No network or database access.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
