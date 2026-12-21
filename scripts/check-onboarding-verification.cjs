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
    if (value && typeof value === 'object' && !Array.isArray(value)) {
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
      const report = update.$set.onboardingVerification;
      if (report && state.profiles.some(row => row._id !== profile._id && row.companyId === profile.companyId && row.onboardingVerification?.authorId === report.authorId && row.onboardingVerification.requestId === report.requestId)) {
        const error = new Error('Invented duplicate request');error.code = 11000;throw error;
      }
      for (const [path, value] of Object.entries(update.$set)) setPath(profile, path, value);
      state.writes++;return profile;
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
  const profile = { _id: ids.profile, userId: ids.client, companyId: ids.company, companyName: 'Invented Company', createdByUserId: ids.manager, assignedToUserId: ids.manager, sharedWithUserIds: [ids.shared], status: 'awaiting_verification', onboardingType: 'individual', accountHolders: { isJoint: false }, documents: { uploads }, onboardingForms: {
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

(async () => {
 await check('anonymous, wrong-role, stale-tenant and inactive accounts cannot review or complete', async () => {
   for (const actor of ['missing', 'client', 'admin', 'foreign', 'inactive']) {
     assert([401, 403].includes((await api.GET(req('GET', null, actor))).status));
     assert([401, 403].includes((await api.POST(req('POST', input(), actor))).status));
   }
   assert.equal(state.writes, 0);
 });
 await check('assigned/shared manager and same-company officer review safe summaries only', async () => {
   for (const actor of ['manager', 'shared', 'officer']) {
     const response = await api.GET(req('GET', null, actor));assert.equal(response.status, 200);
     const data = await response.json();assert.equal(data.clients.length, 1);const row = data.clients[0];
     assert.equal(row.canComplete, actor === 'manager');assert.equal(row.status, 'awaiting_verification');assert.equal(row.phases.length, 6);assert.equal(row.documents.length, 3);
     assert(!JSON.stringify(row).includes('Invented saved answer'));assert(!Object.hasOwn(row, 'forms'));
     assert.equal(row.assignedRm.email, 'manager@example.test');
   }
   assert.equal((await (await api.GET(req('GET', null, 'outsider'))).json()).clients.length, 0);
   assert.equal((await api.GET(req('GET', null, 'outsider', `?profileId=${ids.profile}`))).status, 404);
 });
 await check('officers and shared managers cannot complete another manager assigned onboarding', async () => {
   for (const actor of ['officer', 'shared', 'outsider']) assert([403, 404].includes((await api.POST(req('POST', input(), actor))).status));
   assert.equal(state.writes, 0);
 });
 await check('unknown fields, invalid revision/request ID and missing or oversized remarks are rejected', async () => {
   for (const body of [input({ remarks: '' }), input({ remarks: 'a'.repeat(10001) }), input({ revision: -1 }), input({ requestId: 'invalid' }), input({ authorId: ids.outsider }), input({ profileId: '$where' }), input({ remarks: 'bad\u0001text' })]) {
     assert.equal((await api.POST(req('POST', body))).status, 400);
   }
   assert.equal(state.writes, 0);
 });
 await check('draft/seeded/missing snapshots cannot masquerade as a submitted onboarding', async () => {
   for (const mutate of [profile => { profile.onboardingForms.completedSnapshot = null; }, profile => { profile.onboardingForms.phases[2].answers = []; }, profile => { profile.onboardingForms.phases[0].sections[0].completedAt = null; }, profile => { profile.onboardingForms.completedSnapshot.phases.pop(); }, profile => { profile.onboardingForms.completedSnapshot.phases[0].answers[0].value = 'Altered snapshot'; }]) {
     state.profiles = [completedProfile()];mutate(state.profiles[0]);
     assert.equal((await api.POST(req('POST', input()))).status, 409);
     assert.equal((await (await api.GET(req())).json()).clients.length, 0);
   }
   assert.equal(state.writes, 0);
 });
 await check('supporting document bindings and required categories must match the submitted snapshot', async () => {
   for (const mutate of [profile => { profile.documents.uploads.pop(); }, profile => { profile.documents.uploads[0].storageId = oid(999); }, profile => { profile.documents.uploads[0].category = 'Other Documents'; }, profile => { profile.onboardingForms.completedSnapshot.documents.push(clone(profile.onboardingForms.completedSnapshot.documents[0])); }]) {
     state.profiles = [completedProfile()];mutate(state.profiles[0]);assert.equal((await api.POST(req('POST', input()))).status, 409);
   }
   assert.equal(state.writes, 0);
 });
 await check('legitimate legacy unknown document sizes are preserved without invented byte counts', async () => {
   state.profiles[0].documents.uploads[0].sizeBytes = null;state.profiles[0].onboardingForms.completedSnapshot.documents[0].sizeBytes = null;
   const response = await api.POST(req('POST', input()));assert.equal(response.status, 201);
   assert.equal((await response.json()).report.documents[0].sizeBytes, null);
 });
 await check('completion atomically records all phases/documents and final remarks with the lifecycle change', async () => {
   const response = await api.POST(req('POST', input()));assert.equal(response.status, 201);const body = await response.json();
   assert.equal(body.client.status, 'completed');assert.equal(body.client.onboarding.status, 'approved');assert.equal(body.client.canComplete, false);
   assert.equal(body.report.title, 'Final Onboarding Report');assert.equal(body.report.remarks, input().remarks);assert.equal(body.report.authorName, 'Invented manager');
   assert.equal(body.report.phases.length, 6);assert(body.report.phases.every(phase => phase.completed));assert.equal(body.report.documents.length, 3);
   assert.equal(body.report.documents[2].kind, 'filled_onboarding_form');assert.equal(state.profiles[0].onboardingForms.completedSnapshot.filledFormDocument.id, String(state.pdfs[0]._id));assert.equal(state.writes, 1);
   assert(!Object.hasOwn(state.pdfs[0], 'bytes'));assert.equal(state.pdfs[0].storageProvider, 'google-drive');
 });
 await check('legacy ongoing submitted forms appear as awaiting and complete safely with the missing PDF', async () => {
   state.profiles[0].status = 'ongoing';const list = await (await api.GET(req())).json();assert.equal(list.clients[0].status, 'awaiting_verification');assert.equal(list.clients[0].canComplete, true);
   assert.equal((await api.POST(req('POST', input()))).status, 201);assert.equal(state.pdfCalls, 1);assert.equal(state.profiles[0].status, 'completed');
 });
 await check('already generated immutable PDF is reused while finalizing', async () => {
   const profile = state.profiles[0], person = state.users.find(user => user._id === ids.client);
   const descriptor = await pdfHelper.prepareFilledOnboardingPdf({ profile, snapshot: profile.onboardingForms.completedSnapshot, person });
   profile.onboardingForms.completedSnapshot.filledFormDocument = descriptor;const renders = state.pdfCalls;
   const response = await api.POST(req('POST', input()));assert.equal(response.status, 201);assert.equal(state.pdfCalls, renders);assert.equal((await response.json()).report.documents[2].id, descriptor.id);
 });
 await check('same completion retry returns the original report without another write or PDF', async () => {
   const first = await (await api.POST(req('POST', input()))).json();const retry = await api.POST(req('POST', input()));assert.equal(retry.status, 200);
   assert.equal((await retry.json()).report.id, first.report.id);assert.equal(state.writes, 1);assert.equal(state.pdfCalls, 1);
   assert.equal((await api.POST(req('POST', input({ remarks: 'Changed report' })))).status, 409);
 });
 await check('parallel identical completions serialize under the publication lease and retry returns the same report', async () => {
   const responses = await Promise.all([api.POST(req('POST', input())), api.POST(req('POST', input()))]);
   const created = responses.find(response => response.status === 201);assert(created);
   for (const response of responses.filter(response => response !== created)) {
     assert([200, 409].includes(response.status));
     if (response.status === 409) assert.equal((await response.json()).code, 'ONBOARDING_PDF_SYNC_BUSY');
   }
   const original = await created.json(), retry = await api.POST(req('POST', input()));assert.equal(retry.status, 200);
   assert.equal((await retry.json()).report.id, original.report.id);assert.equal(state.writes, 1);assert.equal(state.pdfs.length, 1);
   assert.equal((await api.POST(req('POST', input({ requestId: '10000000-0000-4000-8000-000000000002' })))).status, 409);
 });
 await check('reusing a completion request ID for another client is rejected without partial lifecycle writes', async () => {
   assert.equal((await api.POST(req('POST', input()))).status, 201);
   const another = completedProfile();another._id = oid(999);state.profiles.push(another);
   const response = await api.POST(req('POST', input({ profileId: another._id })));assert.equal(response.status, 409);assert.equal(another.status, 'awaiting_verification');assert(!another.onboardingVerification);assert.equal(state.writes, 1);
 });
 await check('stale revision and concurrent status/assignment/forms/doc changes cannot finalize', async () => {
   assert.equal((await api.POST(req('POST', input({ revision: 20 })))).status, 409);
   for (const mutate of [profile => { profile.status = 'on_hold'; }, profile => { profile.assignedToUserId = ids.outsider; }, profile => { profile.onboardingForms.revision++; }, profile => { profile.documents.uploads.pop(); }, profile => { profile.onboardingForms.completedSnapshot.submittedAt = '2026-02-02T00:00:00.000Z'; }]) {
     state.profiles = [completedProfile()];state.beforeWrite = () => mutate(state.profiles[0]);assert.equal((await api.POST(req('POST', input()))).status, 409);
     assert(!state.profiles[0].onboardingVerification);
   }
   assert.equal(state.writes, 0);
 });
 await check('PDF errors and account revocation before commit leave onboarding awaiting verification', async () => {
   state.pdfFailure = true;let response = await api.POST(req('POST', input()));assert.equal(response.status, 503);assert(!(await response.text()).includes('Private provider token'));
   state.pdfFailure = false;state.onPdf = () => { state.users.find(user => user._id === ids.manager).isActive = false; };
   response = await api.POST(req('POST', input()));assert.equal(response.status, 403);assert.equal(state.writes, 0);assert.equal(state.profiles[0].status, 'awaiting_verification');
 });
 await check('completed report remains immutable through subsequent reads and returns protected document links', async () => {
   await api.POST(req('POST', input()));const list = await (await api.GET(req('GET', null, 'officer'))).json();const report = list.clients[0].finalReport;
   assert.equal(list.clients[0].status, 'completed');assert.equal(list.clients[0].verifiedAt, report.createdAt);assert.equal(report.remarks, input().remarks);
   assert(report.documents.every(document => document.url.startsWith('/api/')));assert(!JSON.stringify(report).includes('driveFileId'));assert(!JSON.stringify(report).includes('Invented saved answer'));
   assert.equal((await api.POST(req('POST', input(), 'officer'))).status, 403);assert.equal(state.writes, 1);
 });
 await check('actual embedded schema validates the atomic report and keeps the field hidden', async () => {
   await api.POST(req('POST', input()));const Model = createServerModuleLoader()('src/models/ClientProfile.js').default;
   assert.equal(Model.schema.path('onboardingVerification').options.select, false);
   const profile = new Model(state.profiles[0]);await profile.validate();assert.equal(profile.onboardingVerification.phases.length, 6);assert.equal(profile.onboardingVerification.documents.length, 3);
 });
 await check('actual mongoose update casting and query validators preserve every embedded immutable report field', async () => {
   await api.POST(req('POST', input()));const Model = createServerModuleLoader()('src/models/ClientProfile.js').default;
   const report = clone(state.profiles[0].onboardingVerification);
   const query = Model.findOneAndUpdate({ _id: ids.profile, status: 'awaiting_verification', 'onboardingVerification.reportId': { $exists: false } }, {
     $set: { status: 'completed', onboardingVerification: report, 'onboarding.status': 'approved', 'onboarding.approvedAt': new Date() },
   }, { new: true, runValidators: true });
   const cast = query._castUpdate(query.getUpdate());
   assert.equal(String(cast.$set.onboardingVerification.reportId), report.reportId);
   assert.equal(cast.$set.onboardingVerification.remarks, report.remarks);assert.equal(cast.$set.onboardingVerification.phases.length, 6);assert.equal(cast.$set.onboardingVerification.documents.length, 3);
   assert(cast.$set.onboardingVerification.completedAt instanceof Date);assert.equal(cast.$set.status, 'completed');
   await query.validate(cast, query.getOptions(), false);
 });
 console.log(`Passed ${checks} onboarding verification groups; no live data or network used.`);
})().catch(error => { console.error(error);process.exitCode = 1; });
