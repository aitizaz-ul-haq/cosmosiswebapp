// Real PDF rendering and protected-route checks with invented records/in-memory
// models only. No database connection, provider call, credential or live file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createServerModuleLoader } = require('./lib/load-server-module.cjs');
const { createFilledPdfDriveFixture } = require('./lib/filled-pdf-drive-fixture.cjs');
const OUT = '/tmp/cosmosis-onboarding-completion';
fs.mkdirSync(OUT, { recursive: true });
const load = createServerModuleLoader();
const contract = load('src/lib/onboarding/contract.js');
const { getFormExplanations } = load('src/lib/onboarding/formExplanations.js');
const { renderFilledOnboardingPdf } = load('src/lib/onboarding/filledPdf.js');
const { filledFormDocument } = load('src/lib/onboarding/filledFormDocument.js');
const { completeProfile } = require('./check-onboarding-persistence.cjs');
const oid = n => n.toString(16).padStart(24, '0');
const copy = value => structuredClone(value);
const initial = completeProfile({ documents: true });
initial.companyName = 'Example Wealth Management';
const originalSnapshot = copy(initial.onboardingForms.completedSnapshot);
originalSnapshot.phases[0].answers.find(answer => answer.name === 'holder1.forenames').value = 'Élodie Zoë';
initial.onboardingForms.phases[0].answers.find(answer => answer.name === 'holder1.forenames').value = 'Élodie Zoë';
const person = { fullName: 'Élodie Zoë O’Connor', username: 'example.client' };
const results = [];
let normal;
async function check(name, body) { await body();results.push({ name, pass: true });console.log('PASS', name); }
function geometry(layout) {
  assert.equal(layout.columnCount, 3);
  assert.deepEqual([...new Set(layout.pages.map(page => page.phase))], [1, 2, 3, 4, 5, 6]);
  for (let phase = 1; phase <= 6; phase++) {
    const pages = layout.pages.filter(page => page.phase === phase);
    assert.equal(pages[0].continuation, false);
    assert(pages.slice(1).every(page => page.continuation));
  }
  for (const field of layout.fields) {
    assert(field.x >= 33.99 && field.x + field.width <= 561.3);
    assert(field.y >= 45 && field.y + field.height <= 801.9, `${field.name} escaped page ${field.page}`);
    assert(field.column >= 0 && field.column <= 2);
    assert.equal(field.width, layout.cellWidth, 'A field has a different standard width');
    assert.equal(field.height, layout.cellHeight, 'A field has a different standard height');
    assert(field.contentBottom <= field.y + field.height - 8, `${field.name} overflowed its field box`);
  }
  for (const block of layout.explanations) {
    assert(block.y >= 45 && block.y + block.height <= 801.9, `${block.id} escaped page ${block.page}`);
    for (const field of layout.fields.filter(field => field.page === block.page)) {
      assert(block.y + block.height <= field.y || block.y >= field.y + field.height,
        `${block.id} overlaps ${field.name} on page ${block.page}`);
    }
  }
  for (const page of layout.pages) for (const column of [0, 1, 2]) {
    const fields = layout.fields.filter(field => field.page === page.page && field.column === column).sort((a, b) => a.y - b.y);
    for (let index = 1; index < fields.length; index++) assert(fields[index].y >= fields[index - 1].y + fields[index - 1].height, `Fields overlap on page ${page.page}`);
  }
  const expected = contract.ONBOARDING_PHASES.flatMap(phase => phase.sections.flatMap(section => section.fields.map(field => field.name)));
  assert(expected.every(name => layout.fields.some(field => field.name === name)), 'A defined field was omitted');
}
function text(bytes, name) {
  const filename = path.join(OUT, `${name}.pdf`);fs.writeFileSync(filename, bytes);
  return execFileSync('pdftotext', ['-layout', filename, '-'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}
const profile = () => ({ ...copy(initial), _id: oid(3), userId: oid(4), companyId: oid(1), assignedToUserId: oid(5), sharedWithUserIds: [oid(7)], status: 'awaiting_verification', onboardingForms: { ...copy(initial.onboardingForms), completedSnapshot: copy(originalSnapshot) } });
let state;
const valueAt = (row, field) => field.split('.').reduce((value, key) => value?.[key], row);
function matches(row, filter) {
  if (!row) return false;
  return Object.entries(filter).every(([field, value]) => {
    if (field === '$or') return value.some(clause => matches(row, clause));
    const actual = valueAt(row, field);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if ('$in' in value) return value.$in.map(String).includes(String(actual));
      if ('$ne' in value) return String(actual) !== String(value.$ne);
      return JSON.stringify(actual) === JSON.stringify(value);
    }
    if (Array.isArray(actual)) return actual.map(String).includes(String(value));
    return String(actual) === String(value);
  });
}
function query(get) {
  const q = { select() { return q; }, lean: async () => get() };
  return q;
}
class OnboardingError extends Error { constructor(message, status, code) { super(message);this.status = status;this.code = code; } }
const actors = {
  client: { id: oid(4), companyId: oid(1), role: 'client' },
  manager: { id: oid(5), companyId: oid(1), role: 'rm' },
  shared: { id: oid(7), companyId: oid(1), role: 'rm' },
  stranger: { id: oid(8), companyId: oid(1), role: 'rm' },
  officer: { id: oid(6), companyId: oid(1), role: 'supervisor' },
  foreignOfficer: { id: oid(9), companyId: oid(2), role: 'supervisor' },
};
const userModel = { findOne: filter => query(() => state.users.find(user => matches(user, filter)) || null) };
const profileModel = {
  findOne: filter => query(() => matches(state.profile, filter) ? copy(state.profile) : null),
  findOneAndUpdate: (filter, update) => query(() => {
    if (state.concurrentWinner) {
      state.profile.onboardingForms.completedSnapshot.filledFormDocument = copy(update.$set['onboardingForms.completedSnapshot.filledFormDocument']);
      state.concurrentWinner = false;return null;
    }
    if (state.conflict || !matches(state.profile, filter)) return null;
    state.profile.onboardingForms.completedSnapshot.filledFormDocument = copy(update.$set['onboardingForms.completedSnapshot.filledFormDocument']);
    state.bindings++;return copy(state.profile);
  }),
};
const driveFixture = createFilledPdfDriveFixture({ getState: () => state, artifactsKey: 'artifacts' });
const pdfModel = driveFixture.pdfModel;
const helperLoad = createServerModuleLoader({ overrides: { ...driveFixture.overrides, '@/models/ClientProfile': { __esModule: true, default: profileModel } } });
const helper = helperLoad('src/lib/onboarding/pdfDocument.js');
const routeLoad = createServerModuleLoader({ overrides: {
  ...driveFixture.overrides,
  '@/lib/mongodb': { connectToDatabase: async () => {} },
  '@/models/User': { __esModule: true, default: userModel },
  '@/models/ClientProfile': { __esModule: true, default: profileModel },
  '@/models/FilledOnboardingPdf': { __esModule: true, default: pdfModel },
  '@/lib/onboarding/pdfDocument': helper,
  '@/lib/onboarding/server': {
    OnboardingError,
    onboardingAccount: async req => {
      const actor = actors[req.headers.get('x-actor')];if (!actor) throw new OnboardingError('Unauthorized', 401, 'ONBOARDING_UNAUTHORIZED');
      if (!state.users.some(user => matches(user, { _id: actor.id, companyId: actor.companyId, role: actor.role, isActive: { $ne: false } }))) throw new OnboardingError('Unavailable', 403, 'ONBOARDING_FORBIDDEN');
      return actor;
    },
    onboardingScope: (actor, id) => ({ _id: id, companyId: actor.companyId,
      ...(actor.role === 'client' ? { userId: actor.id } : {}), ...(actor.role === 'rm' ? { $or: [{ assignedToUserId: actor.id }, { sharedWithUserIds: actor.id }] } : {}) }),
  },
} });
const route = routeLoad('src/app/api/client-onboarding/pdf/route.js');
function reset() {
  state = { profile: profile(), artifacts: [], users: Object.values(actors).map(actor => ({ _id: actor.id, ...actor, isActive: true, fullName: 'Example Person', documentCompanyIds: [] })), bindings: 0, conflict: false };
  Object.assign(state.users.find(user => user._id === actors.client.id), person);
}
const request = (actor = 'client', range, method = 'GET', suffix = '') => new Request(`http://localhost/api/client-onboarding/pdf?profileId=${state.profile._id}${suffix}`, { method, headers: { 'x-actor': actor, ...(range ? { Range: range } : {}) } });
async function prepareBound() {
  const descriptor = await helper.prepareFilledOnboardingPdf({ profile: state.profile, snapshot: state.profile.onboardingForms.completedSnapshot, person });
  state.profile.onboardingForms.completedSnapshot.filledFormDocument = descriptor;return descriptor;
}

(async () => {
  await check('Rendered six phase-separated A4 form sections in three columns with every defined field', async () => {
    normal = await renderFilledOnboardingPdf({ profile: initial, snapshot: originalSnapshot, person });geometry(normal.layout);
    assert(normal.pageCount >= 6);assert(normal.bytes.subarray(0, 5).toString() === '%PDF-');
    const extracted = text(normal.bytes, 'filled-onboarding-sample');
    assert(extracted.includes('Élodie Zoë O’Connor'));assert(extracted.includes('Phase 3: Financial Profile'));
    fs.writeFileSync(path.join(OUT, 'pdf-layout.json'), JSON.stringify(normal.layout, null, 2));
  });
  await check('Every field box has one standard size, including long-choice and value continuations', () => {
    assert.equal(normal.layout.cellHeight, 112);
    assert(normal.layout.fields.some(field => field.continued && field.name === 'risk.q5'));
    assert.equal(new Set(normal.layout.fields.map(field => `${field.width}:${field.height}`)).size, 1);
  });
  await check('Form explanations, agreements, field guidance and warnings render in their own phase and subsection', () => {
    for (const phase of contract.ONBOARDING_PHASES) for (const section of [null, ...phase.sections.map(section => section.index)]) {
      for (const block of getFormExplanations(phase.phase, section, { companyName: initial.companyName })) {
        const rendered = normal.layout.explanations.filter(entry => entry.id === block.id && entry.phase === phase.phase);
        assert(rendered.length, `The filled form omitted ${block.id}`);
        assert(rendered.every(entry => entry.section === section), `${block.id} appeared under another subsection`);
      }
    }
    const extracted = execFileSync('pdftotext', ['-raw', path.join(OUT, 'filled-onboarding-sample.pdf'), '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    for (const phrase of ['Do not use a PO box.', 'Please ensure that all information provided is complete, accurate, and up to date.',
      'Our agreement with you comprises this document', 'Self-certification is not permitted.', 'Tax advice is recommended before investing.',
      'You can unsubscribe at any time via the link at the bottom of the email.']) {
      assert(extracted.includes(phrase), `A descriptive form passage is absent from extracted PDF text: ${phrase}`);
    }
  });
  await check('Unselected choices and unused conditional fields remain visible without inventing answers', async () => {
    const snapshot = copy(originalSnapshot);snapshot.phases[0].answers.push({ name: 'holder1.spouseName', value: 'DO NOT PRINT INACTIVE VALUE' });
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });
    const extracted = text(rendered.bytes, 'filled-onboarding-options');
    assert(extracted.includes('Civil Partnership'));assert(extracted.includes('Not applicable'));
    const raw = execFileSync('pdftotext', ['-raw', path.join(OUT, 'filled-onboarding-options.pdf'), '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    assert(raw.includes('long-term buying opportunity.'));
    for (const option of ['Low (< 1 year)', 'Medium (1–5 years)', 'High (> 5 years)',
      'Less than 25%', 'Between 25% and 50%', 'Between 50% and 75%', 'More than 75%']) {
      assert(raw.includes(option), `The filled form omitted the full option label: ${option}`);
    }
    assert(!extracted.includes('DO NOT PRINT INACTIVE VALUE'));
  });
  await check('Long values and unbroken Unicode text continue onto later pages without clipping or losing the end', async () => {
    const snapshot = copy(originalSnapshot);
    snapshot.phases[5].answers.find(entry => entry.name === 'docs.notes').value = `${'Detailed saved remark Élodie Zoë. '.repeat(120)} ${'Ž'.repeat(350)} FINAL_VALUE_END_987`;
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });geometry(rendered.layout);
    assert(rendered.layout.fields.some(field => field.name === 'docs.notes' && field.continued));
    const extracted = text(rendered.bytes, 'filled-onboarding-long');assert(extracted.includes('FINAL_VALUE_END_987'));
  });
  await check('Shared descriptor supports cached safe projections and virtual legacy submissions', () => {
    const p = profile();assert.equal(filledFormDocument(p).sizeBytes, null);
    p.onboardingForms.completedSnapshot.filledFormDocument = { id: oid(100), sizeBytes: 1024, sha256: 'example', pageCount: 8 };
    delete p.onboardingForms.completedSnapshot.phases;
    assert.equal(filledFormDocument(p).id, oid(100));
    assert.equal(filledFormDocument({ ...p, onboardingForms: { completedSnapshot: null } }), null);
  });
  await check('Immutable generation caches Drive versions and stores only private metadata in Mongo', async () => {
    reset();const first = await prepareBound();const again = await helper.prepareFilledOnboardingPdf({ profile: state.profile, snapshot: state.profile.onboardingForms.completedSnapshot, person });
    assert.equal(first.id, again.id);assert.equal(state.artifacts.length, 1);assert(first.sizeBytes > 0);
    const model = load('src/models/FilledOnboardingPdf.js').default;assert.equal(model.schema.path('bytes').options.select, false);
    assert(!Object.hasOwn(state.artifacts[0], 'bytes'));assert.equal(state.artifacts[0].storageProvider, 'google-drive');
    assert.equal(driveFixture.artifactBytes(state.artifacts[0]).subarray(0, 5).toString(), '%PDF-');
  });
  await check('Protected client/assigned/shared manager/officer reads support GET HEAD byte ranges and download', async () => {
    reset();const descriptor = await prepareBound();
    for (const actor of ['client', 'manager', 'shared', 'officer']) assert.equal((await route.GET(request(actor))).status, 200);
    const mediaReads = state.drivePdfEvents.filter(event => event === 'verify').length;
    const head = await route.HEAD(request('client', undefined, 'HEAD'));assert.equal(head.status, 200);assert.equal((await head.arrayBuffer()).byteLength, 0);
    assert.equal(state.drivePdfEvents.filter(event => event === 'verify').length, mediaReads, 'Cached HEAD must inspect metadata without reading PDF media');
    assert(state.drivePdfEvents.includes('metadata'));
    const range = await route.GET(request('client', 'bytes=0-9'));assert.equal(range.status, 206);assert.equal((await range.arrayBuffer()).byteLength, 10);
    assert.equal(range.headers.get('content-range'), `bytes 0-9/${descriptor.sizeBytes}`);
    assert.equal((await route.GET(request('client', 'bytes=999999999-'))).status, 416);
    const download = await route.GET(request('client', undefined, 'GET', '&download=1'));assert.match(download.headers.get('content-disposition'), /^attachment/);
  });
  await check('Anonymous inactive unrelated and wrong-company callers cannot retrieve the PDF', async () => {
    reset();await prepareBound();
    for (const [actor, status] of [['missing', 401], ['stranger', 404], ['foreignOfficer', 404]]) assert.equal((await route.GET(request(actor))).status, status);
    state.users.find(user => user._id === actors.client.id).isActive = false;assert.equal((await route.GET(request())).status, 403);
  });
  await check('Officer document-company grants authorize only current persisted grants', async () => {
    reset();await prepareBound();const account = state.users.find(user => user._id === actors.foreignOfficer.id);
    account.documentCompanyIds = [state.profile.companyId];assert.equal((await route.GET(request('foreignOfficer'))).status, 200);
    account.documentCompanyIds = [];assert.equal((await route.GET(request('foreignOfficer'))).status, 404);
  });
  await check('Client hold/cancel seal generated PDF while authorized staff retain document review', async () => {
    reset();await prepareBound();
    for (const status of ['on_hold', 'cancelled']) { state.profile.status = status;assert.equal((await route.GET(request())).status, 409);assert.equal((await route.GET(request('manager'))).status, 200); }
  });
  await check('Legacy submitted and approved profiles lazily bind generated content through exact snapshot CAS', async () => {
    for (const status of ['ongoing', 'awaiting_verification', 'completed']) {
      reset();state.profile.status = status;
      if (status === 'completed') state.profile.onboarding = { ...state.profile.onboarding, status: 'approved', approvedAt: '2026-12-18T12:00:00.000Z' };
      assert.equal((await route.GET(request())).status, 200);assert.equal(state.bindings, 1);assert.equal(state.artifacts.length, 1);
    }
  });
  await check('Failed snapshot CAS and orphan artifact never become readable', async () => {
    reset();state.conflict = true;assert.equal((await route.GET(request())).status, 409);
    assert.equal(state.bindings, 0);assert.equal(state.artifacts.length, 1);
    state.profile.onboardingForms.completedSnapshot = null;assert.equal((await route.GET(request())).status, 404);
  });
  await check('Concurrent first HEAD/GET accepts the identical snapshot binding from the winning request', async () => {
    reset();state.concurrentWinner = true;const head = await route.HEAD(request('client', undefined, 'HEAD'));
    assert.equal(head.status, 200);assert.equal(state.artifacts.length, 1);assert.equal((await route.GET(request())).status, 200);
  });
  await check('A current snapshot cannot retrieve bytes from another snapshot fingerprint', async () => {
    reset();await prepareBound();state.profile.onboardingForms.completedSnapshot.phases[0].answers[0].value = 'Changed after artifact';
    assert.equal((await route.GET(request())).status, 404);
  });
  fs.writeFileSync(path.join(OUT, 'pdf-results.json'), JSON.stringify({ results, sample: { pages: normal.pageCount, bytes: normal.bytes.length }, liveRequests: 0 }, null, 2));
  console.log(`Completed ${results.length} PDF generation/private-route groups; zero live requests.`);
})().catch(error => { console.error(error);fs.writeFileSync(path.join(OUT, 'pdf-failure.json'), JSON.stringify({ error: error.stack, results }, null, 2));process.exitCode = 1; });
