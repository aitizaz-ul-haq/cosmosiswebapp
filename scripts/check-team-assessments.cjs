// Run: node scripts/check-team-assessments.cjs
// Exercise real route/helper/model code with isolated in-memory data. No database or network is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("next/dist/compiled/babel/bundle");
const ROOT = path.join(__dirname, "..");
const oid = (number) => number.toString(16).padStart(24, "0");
const uuid = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const ids = { company: oid(1), otherCompany: oid(2), leader: oid(3), member: oid(4), officer: oid(5), otherLeader: oid(6), otherOfficer: oid(7), otherMember: oid(8), team: oid(20), otherTeam: oid(21), foreignTeam: oid(22) };
let session;
let databaseCalls = 0;
let sequence = 5000;
const state = { users: [], teams: [], assessments: [], writes: 0, remarkWrites: 0, duplicateCreate: false, concurrentRemark: null };
const clone = (value) => structuredClone(value);
const scalar = (value) => String(value?._id || value);
function valuesAt(value, parts) {
  if (!parts.length) return Array.isArray(value) ? value : [value];
  if (Array.isArray(value)) return value.flatMap((item) => valuesAt(item, parts));
  return valuesAt(value?.[parts[0]], parts.slice(1));
}
function matches(record, query = {}) {
  return Object.entries(query).every(([key, expected]) => {
    if (key === "$or") return expected.some((item) => matches(record, item));
    const actual = valuesAt(record, key.split("."));
    if (expected === null) return actual.some((item) => item == null);
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if (expected.$in) return actual.some((item) => expected.$in.some((candidate) => scalar(item) === scalar(candidate)));
      if (expected.$ne !== undefined) return !actual.some((item) => scalar(item) === scalar(expected.$ne));
    }
    return actual.some((item) => scalar(item) === scalar(expected));
  });
}
function queryFor(source, filter, single = false, mutation) {
  let sort;
  const query = {
    select() { return query; },
    sort(value) { sort = value; return query; },
    async lean() {
      if (mutation) return mutation();
      const records = source().filter((record) => matches(record, filter)).map(clone);
      if (sort) records.sort((left, right) => {
        for (const [key, direction] of Object.entries(sort)) {
          if (left[key] < right[key]) return -direction;
          if (left[key] > right[key]) return direction;
        }
        return 0;
      });
      return single ? records[0] || null : records;
    },
    then(resolve, reject) { return query.lean().then(resolve, reject); },
  };
  return query;
}
const User = { findOne: (filter) => queryFor(() => state.users, filter, true) };
const Team = { findOne: (filter) => queryFor(() => state.teams, filter, true) };
const TeamAssessment = {
  async init() {},
  find: (filter) => queryFor(() => state.assessments, filter),
  findOne: (filter) => queryFor(() => state.assessments, filter, true),
  async create(value) {
    const assessment = { ...clone(value), _id: oid(++sequence) };
    if (state.assessments.some((item) => item.companyId === assessment.companyId && item.leaderId === assessment.leaderId && item.requestId === assessment.requestId)) {
      const error = new Error("Duplicate"); error.code = 11000; throw error;
    }
    state.assessments.push(assessment); state.writes += 1;
    if (state.duplicateCreate) { state.duplicateCreate = false; const error = new Error("Concurrent insert won"); error.code = 11000; throw error; }
    return clone(assessment);
  },
  findOneAndUpdate(filter, update, options) {
    assert.equal(options.new, true);
    assert.equal(options.runValidators, true);
    return queryFor(() => state.assessments, filter, true, () => {
      const target = state.assessments.find((record) => record._id === filter._id && record.companyId === filter.companyId);
      if (state.concurrentRemark && target) {
        target.complianceRemarks.push({ ...clone(update.$push.complianceRemarks), ...state.concurrentRemark });
        state.concurrentRemark = null;
        state.remarkWrites += 1;
      }
      const record = state.assessments.find((item) => matches(item, filter));
      if (!record) return null;
      record.complianceRemarks.push(clone(update.$push.complianceRemarks)); state.remarkWrites += 1;
      return clone(record);
    });
  },
};
const cache = new Map();
const overrides = {
  "next/server": { NextResponse: { json: (body, options = {}) => ({ status: options.status || 200, headers: options.headers || {}, body: JSON.parse(JSON.stringify(body)) }) } },
  "@/lib/auth": { verifyToken: () => session },
  "@/lib/mongodb": { connectToDatabase: async () => { databaseCalls += 1; } },
  "@/models/User": { __esModule: true, default: User },
  "@/models/Team": { __esModule: true, default: Team },
  "@/models/TeamAssessment": { __esModule: true, default: TeamAssessment },
};
function load(relative, customOverrides = overrides) {
  const absolute = path.join(ROOT, relative);
  if (customOverrides === overrides && cache.has(absolute)) return cache.get(absolute);
  const source = fs.readFileSync(absolute, "utf8");
  const code = babel.core().transformSync(source, { plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false }).code;
  const exports = {};
  if (customOverrides === overrides) cache.set(absolute, exports);
  const imports = (name) => {
    if (Object.hasOwn(customOverrides, name)) return customOverrides[name];
    if (name.startsWith("@/")) return load(`src/${name.slice(2)}.js`, customOverrides);
    return require(name);
  };
  vm.runInNewContext(code, { exports, require: imports, console, Date, URL, Object, JSON, Math, String, Number, Boolean, Array, Set, Map }, { filename: absolute });
  return exports;
}
const actor = (role = "rm", overrides = {}) => ({ id: role === "supervisor" ? ids.officer : ids.leader, companyId: ids.company, role, ...overrides });
function reset() {
  databaseCalls = 0; state.writes = 0; state.remarkWrites = 0; state.assessments = []; state.duplicateCreate = false; state.concurrentRemark = null;
  state.users = [
    { _id: ids.leader, role: "rm", companyId: ids.company, fullName: "Morgan Team Leader", username: "morgan", isActive: true },
    { _id: ids.member, role: "rm", companyId: ids.company, fullName: "Jamie Team Member", username: "jamie", isActive: true },
    { _id: ids.otherLeader, role: "rm", companyId: ids.company, fullName: "Other Leader", isActive: true },
    { _id: ids.officer, role: "supervisor", companyId: ids.company, fullName: "Alex Compliance", isActive: true },
    { _id: ids.otherOfficer, role: "supervisor", companyId: ids.company, fullName: "Taylor Compliance", isActive: true },
    { _id: ids.otherMember, role: "rm", companyId: ids.otherCompany, fullName: "Foreign Member", isActive: true },
  ];
  state.teams = [
    { _id: ids.team, companyId: ids.company, name: "Wealth Team", leaderUserId: ids.leader, memberUserIds: [ids.member] },
    { _id: ids.otherTeam, companyId: ids.company, name: "Other Team", leaderUserId: ids.otherLeader, memberUserIds: [ids.member] },
    { _id: ids.foreignTeam, companyId: ids.otherCompany, name: "Foreign Team", leaderUserId: ids.leader, memberUserIds: [ids.otherMember] },
  ];
  session = actor();
}
const request = (body, search = "") => ({ url: `https://assessments.example/api/team-assessments${search}`, json: async () => body });
const valid = (overrides = {}) => ({ teamId: ids.team, memberId: ids.member, rating: 4, remarks: "Consistently supports client onboarding and the team.", requestId: uuid(1), ...overrides });
let checks = 0;
async function check(name, callback) {
  reset();
  try { await callback(); checks += 1; console.log(`ok ${checks} - ${name}`); }
  catch (error) { error.message = `${name}: ${error.message}`; throw error; }
}

async function main() {
  const api = load("src/app/api/team-assessments/route.js");
  const library = load("src/lib/teamAssessments.js");
  const get = (search = `?teamId=${ids.team}`) => api.GET(request(undefined, search));
  const post = (body = valid()) => api.POST(request(body));
  const patch = (id, body = { remarks: "Review the next quarter's training goals.", requestId: uuid(2) }) => api.PATCH(request(body, `?id=${id}`));
  const officer = () => { session = actor("supervisor"); };
  assert.equal(api.DELETE, undefined);
  assert.equal(api.PUT, undefined);

  await check("missing sessions fail every method before database access", async () => {
    session = null;
    assert.equal((await get()).status, 401);
    assert.equal((await post()).status, 401);
    assert.equal((await patch(oid(999))).status, 401);
    assert.equal(databaseCalls, 0);
  });
  await check("invalid identities and unsupported roles are forbidden before database access", async () => {
    for (const value of [actor("client"), actor("superadmin"), actor("unknown"), actor("rm", { id: "bad" }), actor("rm", { companyId: "bad" })]) {
      session = value; assert.equal((await get()).status, 403); assert.equal((await post()).status, 403); assert.equal((await patch(oid(999))).status, 403);
    }
    assert.equal(databaseCalls, 0);
  });
  await check("only RMs create and only officers append remarks", async () => {
    assert.equal((await patch(oid(999))).status, 403);
    officer(); assert.equal((await post()).status, 403);
    assert.equal(databaseCalls, 0);
  });
  await check("each method verifies the current actor account remains active in its tenant and role", async () => {
    for (const change of [null, { isActive: false }, { role: "client" }, { companyId: ids.otherCompany }]) {
      reset();
      const original = state.users.find((user) => user._id === ids.leader);
      state.users = state.users.filter((user) => user._id !== ids.leader);
      if (change) state.users.push({ ...original, ...change });
      assert.equal((await get()).status, 403); assert.equal((await post()).status, 403);
      officer();
      state.users.find((user) => user._id === ids.officer).isActive = false;
      assert.equal((await patch(oid(999))).status, 403);
    }
  });
  await check("GET requires valid filters and rejects unsupported or duplicate query fields", async () => {
    for (const search of ["", "?teamId=", "?teamId=bad", "?memberId=bad", `?teamId=${ids.team}&leaderId=${ids.otherLeader}`, `?teamId=${ids.team}&teamId=${ids.otherTeam}`, `?memberId=${ids.member}&memberId=${ids.leader}`]) assert.equal((await get(search)).status, 400);
    assert.equal(databaseCalls, 0);
  });
  await check("POST validates the form and rejects forged metadata", async () => {
    for (const value of [null, [], {}, valid({ teamId: "bad" }), valid({ memberId: "bad" }), valid({ rating: 0 }), valid({ rating: 6 }), valid({ rating: 2.5 }), valid({ rating: "4" }), valid({ remarks: " " }), valid({ remarks: "x".repeat(5001) }), valid({ requestId: "bad" }), valid({ companyId: ids.otherCompany }), valid({ leaderId: ids.otherLeader }), valid({ memberName: "Forged" }), valid({ createdAt: "1900-01-01" }), valid({ complianceRemarks: [] })]) assert.equal((await post(value)).status, 400);
    assert.equal(databaseCalls, 0); assert.equal(state.writes, 0);
  });
  await check("new evaluations require actual current leadership and membership", async () => {
    session = actor("rm", { id: ids.member });
    assert.equal((await post(valid({ memberId: ids.leader }))).status, 403);
    session = actor();
    for (const value of [valid({ teamId: ids.otherTeam }), valid({ teamId: ids.foreignTeam, memberId: ids.otherMember }), valid({ memberId: ids.otherLeader }), valid({ teamId: oid(999) }), valid({ memberId: ids.leader })]) assert.equal((await post(value)).status, 403);
    assert.equal(state.writes, 0);
  });
  await check("removed, inactive, wrong-role and other-tenant team members cannot be evaluated", async () => {
    const original = clone(state.users.find((user) => user._id === ids.member));
    for (const change of [null, { isActive: false }, { role: "supervisor" }, { role: "client" }, { companyId: ids.otherCompany }]) {
      state.users = state.users.filter((user) => user._id !== ids.member);
      if (change) state.users.push({ ...original, ...change });
      assert.equal((await post()).status, 404);
    }
    assert.equal(state.writes, 0);
  });
  await check("server derives immutable names, authorship and timestamp and returns safe projection", async () => {
    const before = Date.now();
    const response = await post(valid({ remarks: "  Good progress.\nReview next month.  " }));
    const value = response.body.assessment;
    assert.equal(response.status, 201);
    assert.equal(response.headers["Cache-Control"], "private, no-store");
    assert.equal(value.teamName, "Wealth Team"); assert.equal(value.memberName, "Jamie Team Member"); assert.equal(value.leaderName, "Morgan Team Leader");
    assert.equal(value.memberId, ids.member); assert.equal(value.leaderId, ids.leader); assert.equal(value.rating, 4);
    assert.equal(value.remarks, "Good progress.\nReview next month.");
    assert(Date.parse(value.createdAt) >= before && Date.parse(value.createdAt) <= Date.now());
    assert.deepEqual(value.complianceRemarks, []);
    assert.equal(value.companyId, undefined); assert.equal(value.requestId, undefined);
    assert.equal(state.writes, 1);
  });
  await check("trimmed maximum remarks and uppercase identifiers/request UUID normalize correctly", async () => {
    const value = valid({ teamId: ids.team.toUpperCase(), memberId: ids.member.toUpperCase(), remarks: `  ${"x".repeat(5000)}  `, requestId: "ABCDEF00-0000-4000-8000-000000000001" });
    const response = await post(value);
    assert.equal(response.status, 201); assert.equal(response.body.assessment.remarks.length, 5000);
    assert.equal(state.assessments[0].requestId, value.requestId.toLowerCase());
  });
  await check("identical retries preserve one record and original snapshots", async () => {
    const first = await post();
    state.teams[0].name = "Renamed Team"; state.users[0].fullName = "New name";
    const retry = await post();
    assert.equal(retry.status, 200); assert.deepEqual(retry.body.assessment, first.body.assessment); assert.equal(state.writes, 1);
  });
  await check("reused create request UUID rejects changed member/team/rating/remarks", async () => {
    await post();
    for (const value of [valid({ teamId: ids.otherTeam }), valid({ memberId: ids.otherLeader }), valid({ rating: 5 }), valid({ remarks: "Different" })]) assert.equal((await post(value)).status, 409);
    assert.equal(state.writes, 1);
  });
  await check("concurrent duplicate creates recover the winning assessment", async () => {
    state.duplicateCreate = true;
    const response = await post();
    assert.equal(response.status, 200); assert.equal(state.writes, 1); assert.equal(state.assessments.length, 1);
  });
  await check("current leaders may append new dated assessments without rewriting history", async () => {
    const first = (await post()).body.assessment;
    const second = (await post(valid({ requestId: uuid(2), rating: 5, remarks: "Continued improvement." }))).body.assessment;
    assert.notEqual(second.id, first.id); assert.equal(state.writes, 2);
    assert.equal(state.assessments[0].rating, 4);
    const response = await get(); assert.equal(response.body.assessments.length, 2); assert.equal(response.body.assessments[0].id, second.id);
  });
  await check("GET isolates same-company evaluations by original leader, including peers and evaluated members", async () => {
    const own = (await post()).body.assessment;
    session = actor("rm", { id: ids.otherLeader });
    const other = (await post(valid({ teamId: ids.otherTeam }))).body.assessment;
    state.assessments.push({ ...clone(state.assessments[0]), _id: oid(7001), companyId: ids.otherCompany });
    session = actor();
    let response = await get(`?memberId=${ids.member}`); assert.deepEqual(response.body.assessments.map((item) => item.id), [own.id]);
    session = actor("rm", { id: ids.member }); response = await get(`?memberId=${ids.member}`); assert.deepEqual(response.body.assessments, []);
    officer(); response = await get(`?memberId=${ids.member}`); assert.equal(response.body.assessments.length, 2); assert.equal(response.body.assessments[0].id, other.id);
  });
  await check("team/member filters combine and never leak other-company records", async () => {
    await post(); officer();
    for (const search of [`?teamId=${ids.team}&memberId=${ids.otherLeader}`, `?teamId=${ids.foreignTeam}`, `?memberId=${ids.otherMember}`]) assert.deepEqual((await get(search)).body.assessments, []);
    assert.equal((await get(`?teamId=${ids.team}&memberId=${ids.member}`)).body.assessments.length, 1);
  });
  await check("history and identical lost-response retries survive reassignment and team deletion", async () => {
    const first = (await post()).body.assessment;
    state.teams = [];
    assert.deepEqual((await get()).body.assessments, [first]);
    assert.deepEqual((await post()).body.assessment, first);
    assert.equal((await post(valid({ requestId: uuid(2) }))).status, 403);
    officer(); assert.deepEqual((await get(`?memberId=${ids.member}`)).body.assessments, [first]);
  });
  await check("soft-deleted teams reject new assessments while preserving history and retry identity", async () => {
    const first = (await post()).body.assessment;
    state.teams[0].deletedAt = new Date();
    assert.deepEqual((await get()).body.assessments, [first]);
    assert.deepEqual((await post()).body.assessment, first);
    assert.equal((await post(valid({ requestId: uuid(3) }))).status, 403);
    assert.equal(state.writes, 1);
  });
  await check("PATCH validates IDs, exact fields, required text and UUID before DB access", async () => {
    officer();
    for (const search of ["", "?id=bad", `?id=${oid(999)}&id=${oid(998)}`, `?id=${oid(999)}&teamId=${ids.team}`]) assert.equal((await api.PATCH(request({}, search))).status, 400);
    for (const body of [null, [], {}, { remarks: " ", requestId: uuid(1) }, { remarks: "x".repeat(5001), requestId: uuid(1) }, { remarks: "Valid", requestId: "bad" }, { remarks: "Valid", requestId: uuid(1), officerName: "Forged" }, { remarks: "Valid", requestId: uuid(1), rating: 5 }]) assert.equal((await patch(oid(999), body)).status, 400);
    assert.equal(databaseCalls, 0);
  });
  await check("officers append named dated remarks without changing original assessment", async () => {
    const first = (await post()).body.assessment;
    officer(); const before = Date.now();
    const response = await patch(first.id, { remarks: "  Follow up on the training plan.  ", requestId: uuid(2) });
    assert.equal(response.status, 200);
    const value = response.body.assessment;
    assert.deepEqual({ ...value, complianceRemarks: [] }, first);
    assert.equal(value.complianceRemarks.length, 1); const note = value.complianceRemarks[0];
    assert.equal(note.officerName, "Alex Compliance"); assert.equal(note.remarks, "Follow up on the training plan.");
    assert(Date.parse(note.createdAt) >= before && Date.parse(note.createdAt) <= Date.now());
    assert.equal(note.officerId, undefined); assert.equal(note.requestKey, undefined);
    session = actor(); assert.deepEqual((await get()).body.assessments[0].complianceRemarks, value.complianceRemarks);
  });
  await check("officers cannot append remarks to foreign or missing assessments", async () => {
    const first = (await post()).body.assessment;
    state.assessments[0].companyId = ids.otherCompany; officer();
    assert.equal((await patch(first.id)).status, 404); assert.equal((await patch(oid(999))).status, 404); assert.equal(state.remarkWrites, 0);
  });
  await check("identical remark retries append once and changed text with reused UUID conflicts", async () => {
    const first = (await post()).body.assessment; officer();
    const one = await patch(first.id); const retry = await patch(first.id);
    assert.deepEqual(retry.body, one.body); assert.equal(state.remarkWrites, 1);
    assert.equal((await patch(first.id, { remarks: "Different", requestId: uuid(2) })).status, 409);
    assert.equal(state.remarkWrites, 1);
  });
  await check("simultaneous identical remark retries recover the atomic winner without duplication", async () => {
    const first = (await post()).body.assessment; officer(); state.concurrentRemark = {};
    const response = await patch(first.id);
    assert.equal(response.status, 200); assert.equal(response.body.assessment.complianceRemarks.length, 1); assert.equal(state.remarkWrites, 1);
  });
  await check("simultaneous remark UUID reuse with different text returns conflict", async () => {
    const first = (await post()).body.assessment; officer(); state.concurrentRemark = { remarks: "Competing note text." };
    const response = await patch(first.id);
    assert.equal(response.status, 409); assert.equal(state.remarkWrites, 1); assert.equal(state.assessments[0].complianceRemarks[0].remarks, "Competing note text.");
  });
  await check("multiple officers and later notes append independently and remain visible to original leader", async () => {
    const first = (await post()).body.assessment; officer(); await patch(first.id);
    session = actor("supervisor", { id: ids.otherOfficer }); await patch(first.id);
    await patch(first.id, { remarks: "Later follow-up.", requestId: uuid(3) });
    state.teams = []; session = actor();
    const notes = (await get()).body.assessments[0].complianceRemarks;
    assert.equal(notes.length, 3); assert.deepEqual(notes.map((note) => note.officerName), ["Alex Compliance", "Taylor Compliance", "Taylor Compliance"]);
    assert.equal(state.remarkWrites, 3);
  });
  await check("real model enforces required fields, integer ratings, lengths and immutable snapshots", async () => {
    const Model = load("src/models/TeamAssessment.js", {}).default;
    const snapshot = { _id: oid(8000), companyId: ids.company, teamId: ids.team, teamName: "Team", memberId: ids.member, memberName: "Member", leaderId: ids.leader, leaderName: "Leader", requestId: uuid(1), rating: 4, remarks: "Assessment", createdAt: new Date(), complianceRemarks: [] };
    await new Model(snapshot).validate();
    for (const changes of [{ rating: 2.5 }, { rating: 6 }, { remarks: "x".repeat(5001) }, { memberId: null }, { teamId: null }, { leaderId: null }, { complianceRemarks: [{ remarks: "Missing author" }] }]) await assert.rejects(new Model({ ...snapshot, ...changes }).validate());
    const record = Model.hydrate(snapshot);
    for (const [key, value] of Object.entries({ companyId: ids.otherCompany, teamId: ids.otherTeam, teamName: "Changed", memberId: ids.otherLeader, memberName: "Changed", leaderId: ids.member, leaderName: "Changed", rating: 5, remarks: "Changed", requestId: uuid(3), createdAt: new Date("1900-01-01") })) record[key] = value;
    const serialized = library.serializeTeamAssessment(record);
    assert.equal(serialized.teamName, "Team"); assert.equal(serialized.memberName, "Member"); assert.equal(serialized.leaderName, "Leader"); assert.equal(serialized.rating, 4); assert.equal(serialized.remarks, "Assessment");
    assert.equal(String(record.companyId), ids.company); assert.equal(String(record.teamId), ids.team); assert.equal(String(record.memberId), ids.member); assert.equal(String(record.leaderId), ids.leader); assert.equal(record.requestId, uuid(1));
    const note = { requestKey: `${ids.officer}:${uuid(2)}`, officerId: ids.officer, officerName: "Officer", remarks: "Review", createdAt: new Date() };
    const update = Model.findOneAndUpdate({ _id: record._id }, { $push: { complianceRemarks: note } }, { new: true, runValidators: true });
    const cast = update._castUpdate(update.getUpdate());
    assert.equal(cast.$push.complianceRemarks.remarks, "Review"); assert.equal(cast.$push.complianceRemarks.officerName, "Officer");
  });
  console.log(`Team assessment checks passed: ${checks}. No database or network access was used.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
