// Actual User/Team handlers and schemas with invented in-memory persistence.
// No database, network, accounts or provider storage are accessed.
const assert = require("node:assert/strict");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const oid = (number) => number.toString(16).padStart(24, "0");
const ids = { company: oid(1), foreignCompany: oid(2), officer: oid(3), leader: oid(4), member: oid(5),
  extra: oid(6), outsider: oid(7), foreign: oid(8), team: oid(9), foreignTeam: oid(10) };
const copy = (value) => value === undefined ? undefined : structuredClone(value);
let actor, users, teams, writes, audits, beforeTeamWrite, beforeUserWrite;
const pathValue = (record, path) => path.split(".").reduce((value, key) => value?.[key], record);
const scalar = (value) => String(value?._id || value);
function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((part) => matches(record, part));
    const actual = pathValue(record, key);
    if (expected === null) return actual == null;
    if (Array.isArray(expected)) return Array.isArray(actual) && actual.map(scalar).join(":") === expected.map(scalar).join(":");
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
      if ("$ne" in expected) return Array.isArray(actual) ? !actual.some((value) => scalar(value) === scalar(expected.$ne)) : scalar(actual) !== scalar(expected.$ne);
      if ("$in" in expected) return expected.$in.some((value) => scalar(value) === scalar(actual));
    }
    return Array.isArray(actual) ? actual.some((value) => scalar(value) === scalar(expected)) : scalar(actual) === scalar(expected);
  });
}
function query(work) {
  const value = { select() { return value; }, sort() { return value; }, lean: async () => copy(work()),
    then(resolve, reject) { return value.lean().then(resolve, reject); } };
  return value;
}
function apply(record, update) {
  for (const [key, value] of Object.entries(update.$set || {})) {
    const parts = key.split("."), leaf = parts.pop();
    let target = record;
    for (const part of parts) target = target[part] ||= {};
    target[leaf] = copy(value);
  }
  for (const [key, value] of Object.entries(update.$inc || {})) record[key] = (record[key] || 0) + value;
  for (const [key, value] of Object.entries(update.$push || {})) (record[key] ||= []).push(...copy(value.$each || [value]));
}
const User = {
  findOne: (filter) => query(() => users.find((record) => matches(record, filter)) || null),
  find: (filter) => query(() => users.filter((record) => matches(record, filter))),
  findOneAndUpdate: (filter, update, options) => query(() => {
    assert.equal(options.new, true); assert.equal(options.runValidators, true);
    if (beforeUserWrite) { const hook = beforeUserWrite; beforeUserWrite = null; hook(); }
    const record = users.find((entry) => matches(entry, filter));
    if (!record) return null;
    apply(record, update); writes.push({ model: "User", filter: copy(filter), update: copy(update) });
    return record;
  }),
};
const Team = {
  async init() {},
  findOne: (filter) => query(() => teams.find((record) => matches(record, filter)) || null),
  find: (filter) => query(() => teams.filter((record) => matches(record, filter))),
  async create(value) {
    if (teams.some((record) => record.companyId === value.companyId && record.nameKey === value.nameKey)) throw Object.assign(new Error("Duplicate"), { code: 11000 });
    const record = { ...copy(value), createdAt: new Date(), updatedAt: new Date() };
    teams.push(record); writes.push({ model: "Team", create: copy(value) });
    return copy(record);
  },
  findOneAndUpdate: (filter, update, options) => query(() => {
    assert.equal(options.new, true); assert.equal(options.runValidators, true);
    if (beforeTeamWrite) { const hook = beforeTeamWrite; beforeTeamWrite = null; hook(); }
    const record = teams.find((entry) => matches(entry, filter));
    if (!record) return null;
    const next = copy(record); apply(next, update);
    if (teams.some((entry) => entry._id !== next._id && entry.companyId === next.companyId && entry.nameKey === next.nameKey)) throw Object.assign(new Error("Duplicate"), { code: 11000 });
    Object.assign(record, next); writes.push({ model: "Team", filter: copy(filter), update: copy(update) });
    return record;
  }),
};
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => {} },
  "@/lib/auth": { verifyToken: async () => copy(actor) },
  "@/models/User": { __esModule: true, default: User },
  "@/models/Team": { __esModule: true, default: Team },
  "@/models/Log": { __esModule: true, default: { create: async (value) => audits.push(copy(value)) } },
} });
const teamApi = load("src/app/api/teams/route.js"), accessApi = load("src/app/api/users/im-access/route.js");
const events = load("src/lib/internalNotificationEvents.js");
const models = createServerModuleLoader();
const actualUser = models("src/models/User.js").default, actualTeam = models("src/models/Team.js").default;
const defaultTeam = () => ({ _id: ids.team, name: "Invented Team", nameKey: "invented team", companyId: ids.company,
  leaderUserId: ids.leader, memberUserIds: [ids.member, ids.extra], createdByUserId: ids.officer });
function reset() {
  actor = { id: ids.officer, role: "supervisor", companyId: ids.company, fullName: "Forged token name" };
  users = [
    { _id: ids.officer, role: "supervisor", companyId: ids.company, fullName: "Original Compliance Officer", username: "officer", isActive: true },
    ...[ids.leader, ids.member, ids.extra, ids.outsider].map((id, index) => ({ _id: id, role: "rm", companyId: ids.company,
      fullName: `Invented Manager ${index + 1}`, username: `manager${index + 1}`, email: `manager${index + 1}@example.test`, isActive: true })),
    { _id: ids.foreign, role: "rm", companyId: ids.foreignCompany, fullName: "Foreign Manager", isActive: true },
  ];
  teams = [defaultTeam(), { ...defaultTeam(), _id: ids.foreignTeam, companyId: ids.foreignCompany, name: "Foreign Team", nameKey: "foreign team" }];
  writes = []; audits = []; beforeTeamWrite = null; beforeUserWrite = null;
}
const request = (path, method, body) => new Request(`http://localhost/api/${path}`, {
  method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
});
const patchTeam = (body, id = ids.team) => teamApi.PATCH(request(`teams?id=${id}`, "PATCH", body));
const deleteTeam = (id = ids.team) => teamApi.DELETE(request(`teams?id=${id}`, "DELETE"));
const postTeam = (body = { name: "New Team", leaderUserId: ids.leader, memberUserIds: [ids.member, ids.extra] }) => teamApi.POST(request("teams", "POST", body));
const patchAccess = (body) => accessApi.PATCH(request("users/im-access", "PATCH", { id: ids.leader, revision: 0, ...body }));
const ledger = () => teams[0].internalNotificationEvents || [];
const eventPairs = (values) => values.map((entry) => `${entry.recipientId}:${entry.type}`).sort();
function assertEvent(entry, recipientId, type) {
  assert.equal(entry.recipientId, recipientId); assert.equal(entry.type, type);
  assert.equal(entry.actorId, ids.officer); assert.equal(entry.actorRole, "supervisor");
  assert.equal(entry.actorName, "Original Compliance Officer");
  assert.match(entry.id, /^[a-f\d-]{36}$/); assert(new Date(entry.createdAt).getTime() > Date.now() - 60000);
}
let checks = 0;
async function check(name, work) { reset(); await work(); console.log(`ok ${++checks} - ${name}`); }
async function main() {
  await check("notification source fields are hidden and schemas retain immutable event snapshots on tombstones", async () => {
    assert.equal(actualUser.schema.path("internalNotificationEvents").options.select, false);
    assert.equal(actualTeam.schema.path("internalNotificationEvents").options.select, false);
    assert.equal(actualTeam.schema.path("teamRevision").options.select, false);
    const entry = events.createInternalNotificationEvent({ type: "team_removed", actor: { ...actor, fullName: "Original Compliance Officer" }, recipientId: ids.member,
      details: { teamId: ids.team, teamName: "Original Team" } });
    const record = new actualTeam({ ...defaultTeam(), nameKey: "deleted:unique-tombstone", deletedAt: new Date(), internalNotificationEvents: [entry] });
    await record.validate(); assert.equal(record.nameKey, "deleted:unique-tombstone");
    assert.equal(record.internalNotificationEvents[0].details.teamName, "Original Team");
    await assert.rejects(new actualTeam({ ...defaultTeam(), internalNotificationEvents: [{ ...entry, recipientId: null }] }).validate());
    const user = new actualUser({ username: "invented", passwordHash: "invented-hash", role: "rm", companyId: ids.company, internalNotificationEvents: [entry] });
    await user.validate(); assert.equal(String(user.internalNotificationEvents[0].recipientId), ids.member);
    const cast = actualTeam.findOneAndUpdate({ _id: ids.team }, { $push: { internalNotificationEvents: { $each: [entry] } } }, { runValidators: true });
    assert.equal(cast._castUpdate(cast.getUpdate()).$push.internalNotificationEvents.$each[0].type, "team_removed");
  });
  await check("new team and initial recipient notifications commit together with safe server-derived snapshots", async () => {
    const response = await postTeam(), data = await response.json(); assert.equal(response.status, 201);
    const team = teams.find((entry) => entry._id === data.team._id);
    assert.equal(team.internalNotificationEvents.length, 3); assert.equal(writes.length, 1);
    assert.deepEqual(eventPairs(team.internalNotificationEvents), [`${ids.leader}:team_lead_assigned`, `${ids.member}:team_member_added`, `${ids.extra}:team_member_added`].sort());
    assertEvent(team.internalNotificationEvents[0], ids.leader, "team_lead_assigned");
    for (const entry of team.internalNotificationEvents) assert.deepEqual(entry.details, { teamId: team._id, teamName: "New Team" });
    assert.equal(data.team.internalNotificationEvents, undefined); assert.equal(data.team.teamRevision, undefined);
    assert.equal(new Set(team.internalNotificationEvents.map((entry) => entry.id)).size, 3);
  });
  await check("unsupported roles, stale officer accounts and foreign managers cannot create events", async () => {
    for (const role of ["client", "rm", "superadmin"]) { actor.role = role; assert.equal((await postTeam()).status, 403); }
    actor.role = "supervisor"; users[0].isActive = false; assert.equal((await postTeam()).status, 403);
    users[0].isActive = true; users[0].companyId = ids.foreignCompany; assert.equal((await postTeam()).status, 403);
    users[0].companyId = ids.company;
    assert.equal((await postTeam({ name: "Foreign", leaderUserId: ids.foreign, memberUserIds: [ids.member] })).status, 400);
    assert.equal((await patchTeam({ memberUserIds: [ids.foreign] })).status, 400);
    assert.equal((await patchTeam({ name: "Injected", internalNotificationEvents: [] })).status, 400);
    assert.equal(writes.length, 0); assert.deepEqual(ledger(), []);
  });
  await check("duplicate team creation has no separate notification writes or retry duplicates", async () => {
    const first = await postTeam(); assert.equal(first.status, 201);
    const response = await postTeam(); assert.equal(response.status, 409);
    assert.equal(writes.length, 1); assert.equal(teams.length, 3);
    assert.equal(teams[2].internalNotificationEvents.length, 3);
  });
  await check("unchanged team saves and reordered identical memberships do not notify", async () => {
    assert.equal((await patchTeam({ name: "Invented Team" })).status, 200);
    assert.equal((await patchTeam({ memberUserIds: [ids.extra, ids.member] })).status, 200);
    assert.equal(writes.length, 0); assert.deepEqual(ledger(), []);
  });
  await check("membership diffs notify added and removed managers and retained colleagues once", async () => {
    const response = await patchTeam({ memberUserIds: [ids.member, ids.outsider] }); assert.equal(response.status, 200);
    assert.deepEqual(eventPairs(ledger()), [`${ids.leader}:team_updated`, `${ids.member}:team_updated`, `${ids.extra}:team_removed`, `${ids.outsider}:team_member_added`].sort());
    assert.equal(writes.length, 1); assert.equal(teams[0].teamRevision, 1);
    assert.equal(writes[0].filter.deletedAt, null); assert.deepEqual(writes[0].filter.memberUserIds, [ids.member, ids.extra]);
    assert.equal(writes[0].update.$push.internalNotificationEvents.$each.length, 4);
    assert.equal((await patchTeam({ memberUserIds: [ids.member, ids.outsider] })).status, 200); assert.equal(ledger().length, 4);
  });
  await check("leadership swaps record removal and new assignments without stale recipient leakage", async () => {
    assert.equal((await patchTeam({ leaderUserId: ids.member, memberUserIds: [ids.leader, ids.extra] })).status, 200);
    assert.deepEqual(eventPairs(ledger()), [`${ids.leader}:team_lead_removed`, `${ids.leader}:team_member_added`, `${ids.member}:team_removed`, `${ids.member}:team_lead_assigned`, `${ids.extra}:team_updated`].sort());
    for (const entry of ledger()) assert.equal(entry.details.teamName, "Invented Team");
  });
  await check("team renames preserve old events and snapshot the new name for current recipients", async () => {
    await patchTeam({ memberUserIds: [ids.member] }); const original = copy(ledger());
    await patchTeam({ name: "Renamed Team" });
    assert.deepEqual(ledger().slice(0, original.length), original);
    const renamed = ledger().slice(original.length); assert.equal(renamed.length, 2);
    assert(renamed.every((entry) => entry.type === "team_updated" && entry.details.teamName === "Renamed Team"));
    assert.equal(teams[0].nameKey, "renamed team");
  });
  await check("concurrent source changes reject stale team writes without appending invented events", async () => {
    beforeTeamWrite = () => { teams[0].leaderUserId = ids.outsider; teams[0].teamRevision = 1; };
    const response = await patchTeam({ name: "Losing rename" }); assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "TEAM_CONFLICT");
    assert.equal(teams[0].name, "Invented Team"); assert.equal(teams[0].leaderUserId, ids.outsider);
    assert.equal(writes.length, 0); assert.deepEqual(ledger(), []);
    beforeTeamWrite = () => { teams[0].name = "Legacy concurrent rename"; teams[0].nameKey = "legacy concurrent rename"; };
    assert.equal((await patchTeam({ memberUserIds: [ids.member] })).status, 409); assert.deepEqual(ledger(), []);
  });
  await check("team deletion retains history, notifies current recipients, hides active views and supports retry", async () => {
    await patchTeam({ name: "Original Name" }); const oldEvents = copy(ledger());
    assert.equal((await deleteTeam()).status, 200); assert(teams[0].deletedAt);
    assert(teams[0].nameKey.startsWith(`deleted:${ids.team}:`)); assert.equal(teams[0].name, "Original Name");
    assert.deepEqual(ledger().slice(0, oldEvents.length), oldEvents);
    const removed = ledger().slice(oldEvents.length);
    assert.deepEqual(eventPairs(removed), [ids.leader, ids.member, ids.extra].map((id) => `${id}:team_removed`).sort());
    assert(removed.every((entry) => entry.details.teamName === "Original Name"));
    assert.equal((await deleteTeam()).status, 200); assert.equal(ledger().length, oldEvents.length + 3);
    assert.equal((await patchTeam({ name: "Reopen" })).status, 404);
    assert.deepEqual((await (await teamApi.GET(request("teams", "GET"))).json()).teams, []);
    actor = { id: ids.leader, role: "rm", companyId: ids.company };
    assert.deepEqual((await (await teamApi.GET(request("teams", "GET"))).json()).teams, []);
  });
  await check("deletion releases the original unique name while retaining the removed team's ledger", async () => {
    await deleteTeam(); const original = copy(ledger());
    const response = await postTeam({ name: "Invented Team", leaderUserId: ids.leader, memberUserIds: [ids.member] }); assert.equal(response.status, 201);
    const current = teams.find((entry) => !entry.deletedAt && entry.nameKey === "invented team");
    assert(current); assert.notEqual(current._id, ids.team); assert.deepEqual(ledger(), original);
  });
  await check("concurrent membership changes prevent stale deletion notifications and retries can use latest members", async () => {
    beforeTeamWrite = () => { teams[0].memberUserIds = [ids.outsider]; teams[0].teamRevision = 1; };
    assert.equal((await deleteTeam()).status, 409); assert.equal(teams[0].deletedAt, undefined); assert.deepEqual(ledger(), []);
    assert.equal((await deleteTeam()).status, 200);
    assert.deepEqual(eventPairs(ledger()), [`${ids.leader}:team_removed`, `${ids.outsider}:team_removed`].sort());
  });
  await check("foreign teams cannot be changed or deleted and RMs see only current own-team memberships", async () => {
    assert.equal((await patchTeam({ name: "Foreign" }, ids.foreignTeam)).status, 404);
    assert.equal((await deleteTeam(ids.foreignTeam)).status, 404);
    actor = { id: ids.outsider, role: "rm", companyId: ids.company };
    assert.deepEqual((await (await teamApi.GET(request("teams", "GET"))).json()).teams, []);
    actor.id = ids.member;
    const value = await (await teamApi.GET(request("teams", "GET"))).json(); assert.equal(value.teams.length, 1);
    assert.equal(value.teams[0].internalNotificationEvents, undefined); assert.equal(value.teams[0].teamRevision, undefined);
    assert.equal(writes.length, 0);
  });
  await check("permission events list only actual boolean changes and commit in the same revision update", async () => {
    const response = await patchAccess({ isActive: false, imPermissions: { submittedInformation: false, submittedDocuments: true, addClients: false } });
    const data = await response.json(); assert.equal(response.status, 200);
    const ledger = users[1].internalNotificationEvents; assert.equal(ledger.length, 1);
    assertEvent(ledger[0], ids.leader, "im_access_changed");
    assert.deepEqual(ledger[0].details.changes, [{ permission: "isActive", before: true, enabled: false },
      { permission: "submittedInformation", before: true, enabled: false }, { permission: "addClients", before: true, enabled: false }]);
    assert.equal(users[1].imAccessRevision, 1); assert.equal(writes.length, 1); assert.equal(audits.length, 1);
    assert.equal(data.user.internalNotificationEvents, undefined); assert.equal(data.user.passwordHash, undefined);
    assert.deepEqual(writes[0].update.$push.internalNotificationEvents, ledger[0]);
  });
  await check("permission no-ops and response retries never duplicate events, while reactivation creates a new event", async () => {
    assert.equal((await patchAccess({ isActive: true, imPermissions: { downloadData: true } })).status, 200);
    assert.equal(writes.length, 0); assert.equal(users[1].internalNotificationEvents, undefined);
    assert.equal((await patchAccess({ isActive: false })).status, 200);
    assert.equal((await patchAccess({ isActive: false })).status, 409);
    assert.equal((await patchAccess({ revision: 1, isActive: false })).status, 200);
    assert.equal(users[1].internalNotificationEvents.length, 1);
    assert.equal((await patchAccess({ revision: 1, isActive: true })).status, 200);
    assert.equal(users[1].internalNotificationEvents.length, 2);
    assert.deepEqual(users[1].internalNotificationEvents[1].details.changes, [{ permission: "isActive", before: false, enabled: true }]);
  });
  await check("stale concurrent permission updates publish no losing event and preserve the winner", async () => {
    beforeUserWrite = () => { users[1].imAccessRevision = 1; users[1].imPermissions = { addClients: false }; };
    const response = await patchAccess({ imPermissions: { downloadData: false } }); assert.equal(response.status, 409);
    assert.equal(users[1].imPermissions.addClients, false); assert.equal(users[1].imPermissions.downloadData, undefined);
    assert.equal(users[1].internalNotificationEvents, undefined); assert.equal(writes.length, 0); assert.equal(audits.length, 0);
  });
  await check("foreign or wrong-role access targets cannot receive forged notifications", async () => {
    assert.equal((await patchAccess({ id: ids.foreign, isActive: false })).status, 404);
    assert.equal((await patchAccess({ id: ids.officer, isActive: false })).status, 404);
    assert.equal((await patchAccess({ isActive: false, internalNotificationEvents: [] })).status, 400);
    assert.equal(writes.length, 0); assert(users.every((entry) => !entry.internalNotificationEvents));
  });
  await check("full event ledgers reject source mutations atomically while no-ops stay usable", async () => {
    const full = Array.from({ length: events.MAX_INTERNAL_NOTIFICATION_EVENTS }, () => events.createInternalNotificationEvent({
      type: "team_updated", actor, recipientId: ids.leader, details: { teamName: "Invented Team", teamId: ids.team },
    }));
    teams[0].internalNotificationEvents = copy(full); users[1].internalNotificationEvents = copy(full);
    assert.equal((await patchTeam({ name: "Blocked" })).status, 413);
    assert.equal((await deleteTeam()).status, 413);
    const denied = await patchAccess({ isActive: false }); assert.equal(denied.status, 413);
    assert.equal((await denied.json()).code, "INTERNAL_NOTIFICATION_HISTORY_FULL");
    assert.equal((await patchTeam({ name: "Invented Team" })).status, 200);
    assert.equal((await patchAccess({ isActive: true })).status, 200);
    assert.equal(writes.length, 0); assert.equal(teams[0].name, "Invented Team"); assert.equal(users[1].isActive, true);
  });
  await check("oversized ledgers reject new events without persisting partially changed permissions or memberships", async () => {
    const large = events.createInternalNotificationEvent({ type: "team_updated", actor, recipientId: ids.leader, details: { fixture: "x".repeat(4 * 1024 * 1024) } });
    teams[0].internalNotificationEvents = [large]; users[1].internalNotificationEvents = [large];
    assert.equal((await patchTeam({ memberUserIds: [ids.outsider] })).status, 413);
    assert.equal((await patchAccess({ imPermissions: { addClients: false } })).status, 413);
    assert.equal(writes.length, 0); assert.deepEqual(teams[0].memberUserIds, [ids.member, ids.extra]);
    assert.equal(users[1].imPermissions, undefined);
  });
  console.log(`Internal notification producer checks passed: ${checks} groups. No database or network access.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
