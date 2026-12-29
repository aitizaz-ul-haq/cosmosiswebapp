// Real notification read handlers and adapters with in-memory auth/model doubles.
// No database, account credentials, external services or live records are used.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");

const oid = number => number.toString(16).padStart(24, "0");
const ids = { company: oid(1), otherCompany: oid(2), manager: oid(3), officer: oid(4), otherManager: oid(5), profile: oid(6) };
const firstId = "10000000-0000-4000-8000-000000000001";
const secondId = "10000000-0000-4000-8000-000000000002";
const when = "2026-12-29T10:00:00.000Z";
let actor, events, receipts, profiles, writes, databaseCalls, duplicateRace, sourceFailure;
class ReportHistoryError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}
const clone = value => structuredClone(value);
const at = (value, path) => path.split(".").reduce((entry, part) => entry?.[part], value);
const equal = (actual, expected) => Array.isArray(actual) ? actual.includes(expected) : actual === expected;
function matches(record, scope) {
  return Object.entries(scope).every(([key, expected]) => key === "$or"
    ? expected.some(item => matches(record, item)) : equal(at(record, key), expected));
}
function query(get) {
  const result = { select() { return result; }, sort() { return result; }, lean: async () => clone(await get()) };
  return result;
}
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => { databaseCalls += 1; } },
  "@/lib/auth": { verifyToken: () => actor },
  "@/models/ClientProfile": { __esModule: true, default: { findOne: scope => query(() => profiles.find(profile => matches(profile, scope)) || null) } },
  "@/models/NotificationRead": { __esModule: true, default: {
    init: async () => {},
    find: scope => query(() => receipts.filter(receipt => matches(receipt, scope))),
    findOne: scope => query(() => receipts.find(receipt => matches(receipt, scope)) || null),
    findOneAndUpdate: (scope, update) => query(() => {
      const existing = receipts.find(receipt => matches(receipt, scope));
      if (existing) return existing;
      const receipt = clone(update.$setOnInsert); receipts.push(receipt); writes += 1;
      if (duplicateRace) { duplicateRace = false; throw Object.assign(new Error("Parallel receipt won"), { code: 11000 }); }
      return receipt;
    }),
  } },
  "@/lib/onboarding/reportHistoryService": {
    ReportHistoryError,
    readOnboardingReportTasks: async account => {
      if (sourceFailure) throw sourceFailure;
      assert.equal(account.companyId, actor.companyId);
      assert.equal(account.id, actor.id);
      return { notifications: events.filter(event => event.recipientId === account.id && event.companyId === account.companyId), pendingPhaseReports: [] };
    },
  },
} });
const api = load("src/app/api/notification-reads/route.js");
const helpers = load("src/lib/notificationReads.js");
const { onboardingReportNotificationRows } = load("src/lib/onboarding/reportNotifications.js");
function event(type = "phase_completed", id = firstId, changes = {}) {
  const key = `onboarding:${type}:${id}`;
  return { id: key, key, eventType: type, type, profileId: ids.profile, clientName: "Invented Client", phase: 1,
    phaseName: "Personal Details", eventDate: when, managerName: "Invented Investment Manager", completionId: id,
    canSubmit: type === "phase_completed", companyId: ids.company, recipientId: ids.manager, ...changes };
}
function reset() {
  actor = { id: ids.manager, companyId: ids.company, role: "rm" };
  events = [event()]; receipts = []; writes = 0; databaseCalls = 0; duplicateRace = false; sourceFailure = null;
  profiles = [{ _id: ids.profile, companyId: ids.company, assignedToUserId: ids.manager, sharedWithUserIds: [], createdAt: when,
    onboarding: { submittedAt: when, approvedAt: when } }];
}
const bodyFor = source => ({ profileId: source.profileId, eventType: source.eventType, eventDate: source.eventDate, eventId: source.key });
const request = body => new Request("http://localhost/api/notification-reads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const result = async response => ({ status: response.status, body: await response.json(), cache: response.headers.get("cache-control") });
let checks = 0;
async function check(name, run) { reset(); await run(); console.log(`ok ${++checks} - ${name}`); }

(async () => {
  await check("new phase events require original UUID identity and canonical date", async () => {
    const valid = bodyFor(events[0]);
    assert.equal(helpers.validateNotificationReadInput(valid).key, events[0].key);
    for (const invalid of [
      { ...valid, eventId: undefined }, { ...valid, eventId: "onboarding:phase_completed:" },
      { ...valid, eventId: `onboarding:phase_report_submitted:${firstId}` }, { ...valid, eventDate: "bad-date" },
      { ...valid, eventDate: "2026-12-29T10:00:00Z" }, { ...valid, profileId: "wrong" },
      { ...valid, userId: ids.officer }, { ...valid, readAt: when }, { ...valid, companyId: ids.otherCompany },
    ]) {
      assert.equal(helpers.validateNotificationReadInput(invalid), null);
      assert.equal((await result(await api.PATCH(request(invalid)))).status, 400);
    }
    assert.equal(databaseCalls, 0); assert.equal(writes, 0);
  });
  await check("client and anonymous sessions cannot mark staff phase events", async () => {
    actor = null; assert.equal((await result(await api.PATCH(request(bodyFor(events[0]))))).status, 401);
    actor = { id: ids.manager, companyId: ids.company, role: "client" };
    assert.equal((await result(await api.PATCH(request(bodyFor(events[0]))))).status, 403);
    assert.equal(databaseCalls, 0); assert.equal(writes, 0);
  });
  await check("receipt identity and first read time survive duplicate opens and race retries", async () => {
    duplicateRace = true;
    const first = await result(await api.PATCH(request(bodyFor(events[0]))));
    const second = await result(await api.PATCH(request(bodyFor(events[0]))));
    assert.equal(first.status, 200); assert.equal(second.status, 200);
    assert.equal(first.body.read.key, events[0].key); assert.equal(second.body.read.readAt, first.body.read.readAt);
    assert.equal(writes, 1); assert.equal(receipts[0].companyId, ids.company); assert.equal(receipts[0].userId, ids.manager);
    assert.equal(first.cache, "private, no-store");
  });
  await check("two phases completed at the same time have independent read receipts", async () => {
    events.push(event("phase_completed", secondId, { phase: 2, phaseName: "Source of Wealth" }));
    for (const source of events) assert.equal((await result(await api.PATCH(request(bodyFor(source))))).status, 200);
    assert.equal(writes, 2); assert.notEqual(receipts[0].key, receipts[1].key);
  });
  await check("invented event, mismatched profile and wrong date cannot create receipts", async () => {
    const valid = bodyFor(events[0]);
    assert.equal((await result(await api.PATCH(request({ ...valid, eventId: `onboarding:phase_completed:${secondId}` })))).status, 404);
    assert.equal((await result(await api.PATCH(request({ ...valid, profileId: oid(90) })))).status, 404);
    const stale = await result(await api.PATCH(request({ ...valid, eventDate: "2026-12-29T10:00:01.000Z" })));
    assert.equal(stale.status, 409); assert.equal(stale.body.code, "EVENT_CHANGED"); assert.equal(writes, 0);
  });
  await check("tenant and assigned-recipient scope reject another manager's event", async () => {
    actor = { ...actor, id: ids.otherManager };
    assert.equal((await result(await api.PATCH(request(bodyFor(events[0]))))).status, 404);
    actor = { ...actor, id: ids.manager, companyId: ids.otherCompany };
    assert.equal((await result(await api.PATCH(request(bodyFor(events[0]))))).status, 404); assert.equal(writes, 0);
  });
  await check("inactive staff authorization failure is returned without a receipt", async () => {
    sourceFailure = new ReportHistoryError("Your account is unavailable.", 403, "ONBOARDING_REPORT_FORBIDDEN");
    const response = await result(await api.PATCH(request(bodyFor(events[0]))));
    assert.equal(response.status, 403); assert.equal(response.body.code, "ONBOARDING_REPORT_FORBIDDEN"); assert.equal(writes, 0);
  });
  await check("compliance can mark an IM report notice while read status stays per account", async () => {
    actor = { ...actor, id: ids.officer, role: "supervisor" };
    events = [event("phase_report_submitted", secondId, { recipientId: ids.officer, completionId: firstId, reportId: secondId, canSubmit: false })];
    const response = await result(await api.PATCH(request(bodyFor(events[0]))));
    assert.equal(response.status, 200); assert.equal(receipts[0].userId, ids.officer);
    const own = await result(await api.GET(new Request("http://localhost/api/notification-reads")));
    assert.equal(own.body.reads.length, 1);
    actor = { ...actor, id: ids.manager, role: "rm" };
    assert.deepEqual((await result(await api.GET(new Request("http://localhost/api/notification-reads")))).body.reads, []);
  });
  await check("legacy created/submitted/approved receipts keep their original keys", async () => {
    for (const type of ["created", "submitted", "approved"]) {
      const body = { profileId: ids.profile, eventType: type, eventDate: when };
      const response = await result(await api.PATCH(request(body)));
      assert.equal(response.status, 200); assert.equal(response.body.read.key, `${ids.profile}:${type}:${when}`);
      assert.equal(helpers.validateNotificationReadInput({ ...body, eventId: events[0].key }), null);
    }
    assert.equal(writes, 3);
  });
  await check("phase notification adapter exposes current IM task and CO history links", async () => {
    const task = { id: firstId, completionId: firstId, profileId: ids.profile, clientName: "Invented Client", phase: 1,
      phaseName: "Personal Details", completedAt: when, canSubmit: true };
    const translate = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key]));
    const managerRow = onboardingReportNotificationRows(events, [task], "rm", translate)[0];
    assert.equal(managerRow.phaseTask, task); assert.equal(managerRow.eventId, events[0].key);
    assert.equal(managerRow.title, "Phase 1 completed"); assert(managerRow.description.includes("Submit your phase completion report"));
    const officerRow = onboardingReportNotificationRows([event("phase_report_submitted", secondId, { reportId: secondId })], [], "supervisor", translate)[0];
    assert.equal(officerRow.phaseTask, null); assert.equal(officerRow.reportId, secondId); assert(officerRow.description.includes("Invented Investment Manager"));
    assert.deepEqual(onboardingReportNotificationRows([{ ...events[0], eventDate: "invalid" }], [], "rm", translate), []);
    assert.equal(onboardingReportNotificationRows([{ ...events[0], canSubmit: false }], [task], "rm", translate)[0].phaseTask, null);
  });
  await check("receipt schema accepts stable phase keys longer than the legacy 64 characters", async () => {
    const model = createServerModuleLoader()("src/models/NotificationRead.js").default;
    const source = event("phase_report_submitted", secondId);
    assert(source.key.length > 64);
    await new model({ companyId: ids.company, userId: ids.officer, profileId: ids.profile,
      eventType: source.eventType, eventDate: when, key: source.key }).validate();
  });
  console.log(`Passed ${checks} phase notification groups; no network or database access.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
