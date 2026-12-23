// Protected verification handlers and immutable snapshots, using invented records
// and isolated model/auth/PDF doubles. No live database, storage or network calls.
const assert = require('node:assert/strict');
const { createServerModuleLoader } = require('./lib/load-server-module.cjs');
const { createFilledPdfDriveFixture } = require('./lib/filled-pdf-drive-fixture.cjs');
const oid = n => n.toString(16).padStart(24, '0');
const ids = { company: oid(1), otherCompany: oid(2), profile: oid(3), client: oid(4), manager: oid(5), officer: oid(6), shared: oid(7), outsider: oid(8), inactive: oid(9) };
const actors = {
  manager: { id: ids.manager, companyId: ids.company, role: 'rm' },
  officer: { id: ids.officer, companyId: ids.company, role: 'supervisor' },
  shared: { id: ids.shared, companyId: ids.company, role: 'rm' },
  outsider: { id: ids.outsider, companyId: ids.company, role: 'rm' },
  inactive: { id: ids.inactive, companyId: ids.company, role: 'rm' },
  client: { id: ids.client, companyId: ids.company, role: 'client' },
  foreign: { id: ids.manager, companyId: ids.otherCompany, role: 'rm' },
  admin: { id: ids.manager, companyId: ids.company, role: 'superadmin' },
};
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const at = (row, path) => path.split('.').reduce((value, key) => value?.[key], row);
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$and') return value.every(part => matches(row, part));
    if (key === '$or') return value.some(part => matches(row, part));
    const actual = at(row, key);
    if (value === null) return actual == null;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if ('$elemMatch' in value) return Array.isArray(actual) && actual.some(entry => matches(entry, value.$elemMatch));
      if ('$in' in value) return value.$in.map(String).includes(String(actual));
      if ('$ne' in value) return String(actual) !== String(value.$ne);
      if ('$exists' in value) return (actual !== undefined) === value.$exists;
      return JSON.stringify(actual) === JSON.stringify(value);
    }
    if (Array.isArray(value)) return JSON.stringify(actual) === JSON.stringify(value);
    return Array.isArray(actual) ? actual.map(String).includes(String(value)) : String(actual) === String(value);
  });
}
function setPath(row, path, value) {
  const keys = path.split('.');let target = row;
  for (const key of keys.slice(0, -1)) target = target[key] ||= {};
  target[keys.at(-1)] = clone(value);
}
const query = getter => { const q = { select() { return q; }, sort() { return q; }, lean: async () => clone(await getter()) };return q; };
let state, checks = 0;
const driveFixture = createFilledPdfDriveFixture({ getState: () => state });
const realRender = createServerModuleLoader()('src/lib/onboarding/filledPdf.js').renderFilledOnboardingPdf;
const load = createServerModuleLoader({ overrides: {
  ...driveFixture.overrides,
  '@/lib/mongodb': { connectToDatabase: async () => {} },
  '@/lib/auth': { verifyToken: req => actors[req.headers.get('x-actor')] || null },
  '@/models/User': { __esModule: true, default: {
    find: filter => query(() => state.users.filter(row => matches(row, filter))),
    findOne: filter => query(() => {
      if (state.beforeAccount && filter.role === 'rm') { const hook = state.beforeAccount;state.beforeAccount = null;hook(); }
      return state.users.find(row => matches(row, filter)) || null;
    }),
  } },
  '@/models/ClientProfile': { __esModule: true, default: {
    init: async () => {},
    find: filter => query(() => state.profiles.filter(row => matches(row, filter))),
    findOne: filter => query(() => state.profiles.find(row => matches(row, filter)) || null),
    findOneAndUpdate: (filter, update) => query(async () => {
      if (state.beforeWrite) { const hook = state.beforeWrite;state.beforeWrite = null;await hook(); }
      const profile = state.profiles.find(row => matches(row, filter));
      if (!profile) return null;
      const report = update.$set.onboardingVerification || update.$set.onboardingImVerification;
      const field = update.$set.onboardingVerification ? 'onboardingVerification' : 'onboardingImVerification';
      if (report && state.profiles.some(row => row._id !== profile._id && row.companyId === profile.companyId && row[field]?.authorId === report.authorId && row[field].requestId === report.requestId)) {
        const error = new Error('Invented duplicate request');error.code = 11000;throw error;
      }
      for (const [path, value] of Object.entries(update.$set)) setPath(profile, path, value);
      state.writes++;
      if (state.lostWriteAck) { state.lostWriteAck = false;throw new Error('Invented lost commit acknowledgement'); }
      return profile;
    }),
  } },
  './filledPdf': { renderFilledOnboardingPdf: async (input) => {
    state.pdfCalls++;
    if (state.pdfFailure) throw new Error('Private provider token must never leak');
    if (state.onPdf) state.onPdf();
    return realRender(input);
  } },
  'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
} });
const contract = load('src/lib/onboarding/contract.js');
const service = load('src/lib/onboarding/verification.js');
const pdfHelper = load('src/lib/onboarding/pdfDocument.js');
const api = load('src/app/api/onboarding-verification/route.js');
const when = '2026-01-02T00:00:00.000Z';
function completedProfile() {
  const forms = contract.emptyForms();
  for (const phase of contract.ONBOARDING_PHASES) {
    const form = forms[String(phase.phase)];
    for (const section of phase.sections) for (const field of section.fields) {
      if (!contract.isFieldApplicable(field, form.answers, { isJoint: false })) continue;
      let value = field.type === 'checkbox' ? Boolean(field.mustBeTrue) : field.options?.[0] || (field.type === 'money' ? '100 GBP' : field.type === 'date' ? '1990-02-15' : field.type === 'country' ? 'United Kingdom' : field.type === 'email' ? 'example@example.test' : field.type === 'tel' ? '+447700900123' : 'Invented saved answer');
      if (/^holder[12]\.nci\.primary1$/.test(field.name)) value = true;
      form.answers[field.name] = value;
    }
    form.savedAt = when;form.completedAt = when;form.sections.forEach(section => { section.savedAt = when;section.completedAt = when; });
  }
  const uploads = [{ storageId: oid(100), storageProvider: 'gridfs', originalName: 'Example Identity.pdf', category: 'Identity', mimeType: 'application/pdf', sizeBytes: 100, uploadedAt: when },
    { storageId: oid(101), storageProvider: 'gridfs', originalName: 'Example Address.pdf', category: 'Proof of Address', mimeType: 'application/pdf', sizeBytes: 120, uploadedAt: when }];
  const profile = { _id: ids.profile, userId: ids.client, companyId: ids.company, companyName: 'Invented Company', createdByUserId: ids.manager, assignedToUserId: ids.manager, sharedWithUserIds: [ids.shared], status: 'im_verification', onboardingType: 'individual', accountHolders: { isJoint: false }, documents: { uploads }, onboardingForms: {
    schemaVersion: 1, revision: 21,
    phases: contract.ONBOARDING_PHASES.map(phase => { const saved = forms[String(phase.phase)];return { phase: phase.phase, answers: Object.entries(saved.answers).map(([name, value]) => ({ name, value })), sections: saved.sections.map(({ index, savedAt, completedAt }) => ({ index, savedAt, completedAt })), savedAt: when, completedAt: when }; }),
    completedSnapshot: { schemaVersion: 1, submittedAt: when,
      phases: contract.ONBOARDING_PHASES.map(phase => { const saved = forms[String(phase.phase)];return { phase: phase.phase, name: phase.name, completedAt: when, answers: phase.sections.flatMap(section => section.fields).filter(field => Object.hasOwn(saved.answers, field.name) && contract.isFieldApplicable(field, saved.answers, { isJoint: false })).map(field => ({ name: field.name, value: saved.answers[field.name] })) }; }),
      documents: uploads.map(upload => ({ storageId: upload.storageId, storageProvider: upload.storageProvider, storageConnectionId: null, driveFileId: '', name: upload.originalName, category: upload.category, mimeType: upload.mimeType, sizeBytes: upload.sizeBytes, uploadedAt: upload.uploadedAt })),
    },
  } };
  profile.onboarding = contract.deriveOnboardingState(profile);
  assert.equal(profile.onboarding.progress, 100);
  return profile;
}
function reset() {
  state = { profiles: [completedProfile()], users: Object.entries(actors).filter(([name]) => !['foreign', 'admin'].includes(name)).map(([name, actor]) => ({ _id: actor.id, companyId: actor.companyId, role: actor.role, fullName: `Invented ${name}`, username: name, email: `${name}@example.test`, isActive: name !== 'inactive' })), writes: 0, pdfCalls: 0, pdfFailure: false, onPdf: null, beforeWrite: null, beforeAccount: null };
}
const input = (changes = {}) => ({ profileId: ids.profile, revision: 21, remarks: 'Reviewed all six phases and supporting documents. Onboarding is verified.', requestId: '10000000-0000-4000-8000-000000000001', ...changes });
const req = (method = 'GET', body, actor = 'manager', suffix = '') => new Request(`http://localhost/api/onboarding-verification${suffix}`, { method, headers: { 'Content-Type': 'application/json', 'x-actor': actor }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) });
async function check(name, run) { reset();await run();checks++;console.log(`ok ${checks} - ${name}`); }
const verifyIm = (changes) => api.POST(req('POST', input(changes)));
const verifyCo = (changes) => api.POST(req('POST', input({ remarks: 'Compliance reviewed and approved the submission.', ...changes }), 'officer'));
async function finish() { assert.equal((await verifyIm()).status, 201);return verifyCo(); }
async function jsonClients(actor = 'manager', suffix = '') { return (await (await api.GET(req('GET', null, actor, suffix))).json()).clients; }
(async () => {
 await check('anonymous, wrong-role, stale-tenant and inactive accounts cannot review or verify', async () => {
   for (const actor of ['missing', 'client', 'admin', 'foreign', 'inactive']) {
     assert([401, 403].includes((await api.GET(req('GET', null, actor))).status));
     assert([401, 403].includes((await api.POST(req('POST', input(), actor))).status));
   }
   assert.equal(state.writes, 0);
 });
 await check('only IM queues contain pending IM submissions; shared managers can review but not verify', async () => {
   for (const actor of ['manager', 'shared']) {
     const rows = await jsonClients(actor);assert.equal(rows.length, 1);const row = rows[0];
     assert.equal(row.canVerify, actor === 'manager');assert.equal(row.status, 'im_verification');assert.equal(row.phases.length, 6);assert.equal(row.documents.length, 3);
     assert(!JSON.stringify(row).includes('Invented saved answer'));assert(!Object.hasOwn(row, 'forms'));assert.equal(row.assignedRm.email, 'manager@example.test');
   }
   assert.deepEqual(await jsonClients('officer'), []);assert.deepEqual(await jsonClients('outsider'), []);
   assert.equal((await api.GET(req('GET', null, 'outsider', `?profileId=${ids.profile}`))).status, 404);
   assert.equal((await api.POST(req('POST', input(), 'shared'))).status, 403);assert.equal(state.writes, 0);
 });
 await check('CO cannot bypass the IM stage or invent an unbound first-stage review', async () => {
   assert.equal((await verifyCo()).status, 409);
   for (const review of [null, { remarks: 'Injected' }, { requestId: input().requestId, remarks: 'Injected', authorId: ids.manager, revision: 20, submittedAt: when, verifiedAt: when }]) {
     state.profiles[0].status = 'compliance_verification';state.profiles[0].onboardingImVerification = review;
     assert.equal((await verifyCo()).status, 409);assert.deepEqual(await jsonClients('officer'), []);
   }
   assert.equal(state.writes, 0);
 });
 await check('unknown fields, invalid revision/request ID and missing or oversized remarks are rejected for both stages', async () => {
   for (const actor of ['manager', 'officer']) for (const body of [input({ remarks: '' }), input({ remarks: 'a'.repeat(10001) }), input({ revision: -1 }), input({ requestId: 'invalid' }), input({ authorId: ids.outsider }), input({ profileId: '$where' }), input({ remarks: 'bad\u0001text' })]) assert.equal((await api.POST(req('POST', body, actor))).status, 400);
   assert.equal(state.writes, 0);
 });
 await check('draft/seeded/missing snapshots cannot masquerade as a submitted onboarding', async () => {
   for (const mutate of [profile => { profile.onboardingForms.completedSnapshot = null; }, profile => { profile.onboardingForms.phases[2].answers = []; }, profile => { profile.onboardingForms.phases[0].sections[0].completedAt = null; }, profile => { profile.onboardingForms.completedSnapshot.phases.pop(); }, profile => { profile.onboardingForms.completedSnapshot.phases[0].answers[0].value = 'Altered snapshot'; }]) {
     state.profiles = [completedProfile()];mutate(state.profiles[0]);assert.equal((await verifyIm()).status, 409);assert.deepEqual(await jsonClients(), []);
   }
   assert.equal(state.writes, 0);
 });
 await check('supporting document bindings and required categories must match the submitted snapshot', async () => {
   for (const mutate of [profile => { profile.documents.uploads.pop(); }, profile => { profile.documents.uploads[0].storageId = oid(999); }, profile => { profile.documents.uploads[0].category = 'Other Documents'; }, profile => { profile.onboardingForms.completedSnapshot.documents.push(clone(profile.onboardingForms.completedSnapshot.documents[0])); }]) {
     state.profiles = [completedProfile()];mutate(state.profiles[0]);assert.equal((await verifyIm()).status, 409);
   }
   assert.equal(state.writes, 0);
 });
 await check('IM verification records required remarks and advances only to the compliance queue', async () => {
   const response = await verifyIm();assert.equal(response.status, 201);const body = await response.json();
   assert.equal(body.client.status, 'compliance_verification');assert.equal(body.client.onboarding.status, 'submitted');assert.equal(body.report, null);
   assert.equal(body.client.imVerification.remarks, input().remarks);assert.equal(body.client.imVerification.authorName, 'Invented manager');assert.equal(body.client.imVerification.revision, 21);
   assert.equal(body.client.canVerify, false);assert(!state.profiles[0].onboardingVerification);assert.equal(state.writes, 1);
   assert.deepEqual(await jsonClients(), []);const coQueue = await jsonClients('officer');assert.equal(coQueue.length, 1);assert.equal(coQueue[0].canVerify, true);
   assert.equal((await verifyIm({ requestId: '10000000-0000-4000-8000-000000000002' })).status, 409);
 });
 await check('compliance verification saves both reviewers and atomically completes onboarding', async () => {
   assert.equal((await finish()).status, 201);const profile = state.profiles[0];
   assert.equal(profile.status, 'completed');assert.equal(profile.onboarding.status, 'approved');assert.equal(state.writes, 2);
   const rows = await jsonClients('officer', '?records=1');assert.equal(rows.length, 1);const report = rows[0].finalReport;
   assert.equal(report.title, 'Final Onboarding Report');assert.equal(report.authorName, 'Invented officer');assert.equal(report.imVerification.authorName, 'Invented manager');
   assert.equal(report.imVerificationRemarks, input().remarks);assert.equal(report.complianceVerificationRemarks, 'Compliance reviewed and approved the submission.');
   assert.equal(report.phases.length, 6);assert(report.phases.every(phase => phase.completed));assert.equal(report.documents.length, 3);assert.equal(report.documents[2].kind, 'filled_onboarding_form');
   assert.deepEqual(await jsonClients('officer'), []);assert.deepEqual(await jsonClients('manager'), []);assert.equal((await jsonClients('manager', '?records=1')).length, 1);
   assert.equal(profile.onboardingForms.completedSnapshot.filledFormDocument.id, String(state.pdfs[0]._id));assert(!Object.hasOwn(state.pdfs[0], 'bytes'));assert.equal(state.pdfs[0].storageProvider, 'google-drive');
 });
 await check('legacy awaiting and ongoing submitted records normalize to IM verification and retain both stages', async () => {
   for (const status of ['awaiting_verification', 'ongoing']) {
     reset();state.profiles[0].status = status;const rows = await jsonClients();assert.equal(rows[0].status, 'im_verification');assert.equal(rows[0].canVerify, true);
     assert.equal((await finish()).status, 201);assert.equal(state.profiles[0].status, 'completed');assert.equal(state.pdfCalls, 1);
   }
 });
 await check('legitimate legacy unknown document sizes are preserved through both stages', async () => {
   state.profiles[0].documents.uploads[0].sizeBytes = null;state.profiles[0].onboardingForms.completedSnapshot.documents[0].sizeBytes = null;
   const response = await finish();assert.equal(response.status, 201);assert.equal((await response.json()).report.documents[0].sizeBytes, null);
 });
 await check('already generated immutable PDF is reused at IM and CO stages', async () => {
   const profile = state.profiles[0], person = state.users.find(user => user._id === ids.client);
   const descriptor = await pdfHelper.prepareFilledOnboardingPdf({ profile, snapshot: profile.onboardingForms.completedSnapshot, person });
   profile.onboardingForms.completedSnapshot.filledFormDocument = descriptor;const renders = state.pdfCalls;
   const response = await finish();assert.equal(response.status, 201);assert.equal(state.pdfCalls, renders);assert.equal((await response.json()).report.documents[2].id, descriptor.id);
 });
 await check('identical IM retries retain original remarks and do not create a final report', async () => {
   const first = await (await verifyIm()).json();const retry = await verifyIm();assert.equal(retry.status, 200);
   assert.deepEqual((await retry.json()).client.imVerification, first.client.imVerification);assert.equal(state.writes, 1);assert.equal(state.pdfCalls, 1);
   assert.equal((await verifyIm({ remarks: 'Changed remarks' })).status, 409);
 });
 await check('identical CO retries return the original immutable report without another write', async () => {
   const first = await (await finish()).json();const retry = await verifyCo();assert.equal(retry.status, 200);
   assert.equal((await retry.json()).report.id, first.report.id);assert.equal(state.writes, 2);assert.equal(state.pdfCalls, 1);
   assert.equal((await verifyCo({ remarks: 'Changed report' })).status, 409);
 });
 await check('parallel identical IM and CO decisions serialize and retry returns the original stage snapshot', async () => {
   for (const operation of [verifyIm, verifyCo]) {
     const responses = await Promise.all([operation(), operation()]);assert(responses.some(response => response.status === 201));
     for (const response of responses) assert([200, 201, 409].includes(response.status));
     assert.equal((await operation()).status, 200);
   }
   assert.equal(state.writes, 2);assert.equal(state.pdfs.length, 1);
 });
 await check('lost MongoDB acknowledgements preserve committed IM and CO decisions and finish publication', async () => {
   state.lostWriteAck = true;assert.equal((await verifyIm()).status, 201);assert.equal(state.profiles[0].status, 'compliance_verification');
   state.lostWriteAck = true;assert.equal((await verifyCo()).status, 201);assert.equal(state.profiles[0].status, 'completed');
   assert.equal(state.writes, 2);assert.equal((await verifyCo()).status, 200);assert.equal(state.writes, 2);
 });
 await check('current and archived request IDs cannot be replayed for another profile or new revision', async () => {
   assert.equal((await finish()).status, 201);
   const another = completedProfile();another._id = oid(999);state.profiles.push(another);
   assert.equal((await verifyIm({ profileId: another._id })).status, 409);assert.equal(another.status, 'im_verification');assert.equal(state.writes, 2);
   const oldIm = clone(state.profiles[0].onboardingImVerification), oldReport = clone(state.profiles[0].onboardingVerification);
   state.profiles = [completedProfile()];state.profiles[0].onboardingImVerificationHistory = [oldIm];state.profiles[0].onboardingVerificationHistory = [oldReport];
   assert.equal((await verifyIm()).status, 409);
   assert.equal((await verifyIm({ requestId: '10000000-0000-4000-8000-000000000002' })).status, 201);assert.equal((await verifyCo()).status, 409);
 });
 await check('stale revision and concurrent status/assignment/forms/doc changes cannot verify at either stage', async () => {
   for (const isCo of [false, true]) for (const mutate of [profile => { profile.status = 'on_hold'; }, profile => { profile.assignedToUserId = ids.outsider; }, profile => { profile.onboardingForms.revision++; }, profile => { profile.documents.uploads.pop(); }, profile => { profile.onboardingForms.completedSnapshot.submittedAt = '2026-02-02T00:00:00.000Z'; }]) {
     reset();if (isCo) assert.equal((await verifyIm()).status, 201);const count = state.writes;
     assert.equal((await (isCo ? verifyCo({ revision: 20 }) : verifyIm({ revision: 20 }))).status, 409);
     state.beforeWrite = () => mutate(state.profiles[0]);assert.equal((await (isCo ? verifyCo() : verifyIm())).status, 409);assert.equal(state.writes, count);assert(!state.profiles[0].onboardingVerification);
   }
 });
 await check('concurrent replacement of IM remarks cannot be approved by compliance', async () => {
   assert.equal((await verifyIm()).status, 201);state.beforeWrite = () => { state.profiles[0].onboardingImVerification.remarks = 'Changed concurrently'; };
   assert.equal((await verifyCo()).status, 409);assert.equal(state.writes, 1);assert(!state.profiles[0].onboardingVerification);
 });
 await check('PDF errors and account revocation before commit preserve the current stage', async () => {
   state.pdfFailure = true;const response = await verifyIm();assert.equal(response.status, 503);assert(!(await response.text()).includes('Private provider token'));
   state.pdfFailure = false;state.onPdf = () => { state.users.find(user => user._id === ids.manager).isActive = false; };
   assert.equal((await verifyIm()).status, 403);assert.equal(state.writes, 0);assert.equal(state.profiles[0].status, 'im_verification');
   reset();assert.equal((await verifyIm()).status, 201);state.users.find(user => user._id === ids.officer).isActive = false;
   assert.equal((await verifyCo()).status, 403);assert.equal(state.writes, 1);assert.equal(state.profiles[0].status, 'compliance_verification');
 });
 await check('completed reports retain protected original PDF links, reviewer identities and immutable names', async () => {
   await finish();const rows = await jsonClients('officer', '?records=1');const report = rows[0].finalReport;
   assert.equal(rows[0].verifiedAt, report.createdAt);assert(report.documents.every(document => document.url.startsWith('/api/')));
   assert(report.documents[2].url.includes(`reportId=${report.id}`));assert(!JSON.stringify(report).includes('driveFileId'));assert(!JSON.stringify(report).includes('Invented saved answer'));
   state.users.find(person => person._id === ids.manager).fullName = 'Renamed manager';state.users.find(person => person._id === ids.officer).fullName = 'Renamed officer';
   const detail = await (await api.GET(req('GET', null, 'manager', `?profileId=${ids.profile}`))).json();assert.equal(detail.client.finalReport.imVerification.authorName, 'Invented manager');assert.equal(detail.client.finalReport.authorName, 'Invented officer');
 });
 await check('actual embedded schemas validate both stages and keep stage/history fields hidden', async () => {
   await finish();const Model = createServerModuleLoader()('src/models/ClientProfile.js').default;
   for (const field of ['onboardingVerification', 'onboardingImVerification', 'onboardingImVerificationHistory']) assert.equal(Model.schema.path(field).options.select, false);
   const profile = new Model(state.profiles[0]);await profile.validate();assert.equal(profile.onboardingVerification.imVerification.remarks, input().remarks);assert.equal(profile.onboardingVerification.documents.length, 3);
 });
 await check('mongoose update casting and query validators preserve immutable IM and CO report fields', async () => {
   await finish();const Model = createServerModuleLoader()('src/models/ClientProfile.js').default;const report = clone(state.profiles[0].onboardingVerification);
   const query = Model.findOneAndUpdate({ _id: ids.profile, status: 'compliance_verification' }, { $set: { status: 'completed', onboardingVerification: report, 'onboarding.status': 'approved', 'onboarding.approvedAt': new Date() } }, { new: true, runValidators: true });
   const cast = query._castUpdate(query.getUpdate());assert.equal(String(cast.$set.onboardingVerification.reportId), report.reportId);
   assert.equal(cast.$set.onboardingVerification.imVerification.remarks, input().remarks);assert(cast.$set.onboardingVerification.imVerification.verifiedAt instanceof Date);
   assert(cast.$set.onboardingVerification.completedAt instanceof Date);await query.validate(cast, query.getOptions(), false);
 });
 console.log(`Passed ${checks} two-stage onboarding verification groups; no live data or network used.`);
})().catch(error => { console.error(error);process.exitCode = 1; });
