// Real PDF rendering and protected-route checks with invented records/in-memory
// models only. No database connection, provider call, credential or live file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createServerModuleLoader } = require('./lib/load-server-module.cjs');
const { createFilledPdfDriveFixture } = require('./lib/filled-pdf-drive-fixture.cjs');
const { inspectFilledPdf } = require('./lib/inspect-filled-pdf.cjs');
const { createOnboardingRedesignSample } = require('./lib/onboarding-redesign-sample.cjs');
const OUT = '/tmp/cosmosis-onboarding-redesign';
fs.mkdirSync(OUT, { recursive: true });
const load = createServerModuleLoader();
const contract = load('src/lib/onboarding/contract.js');
const { getFormExplanations, getFormFieldPresentation } = load('src/lib/onboarding/formExplanations.js');
const { buildOnboardingPdfModel } = load('src/lib/onboarding/pdfModel.js');
const { renderFilledOnboardingPdf } = load('src/lib/onboarding/filledPdf.js');
const { filledFormDocument } = load('src/lib/onboarding/filledFormDocument.js');
const { completeProfile, makeValidAnswers } = require('./check-onboarding-persistence.cjs');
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
let normalInspection;
const compact = value => String(value).replace(/\s+/g, ' ').trim();
const fieldValue = (snapshot, phase, name, value) => {
  const answers = snapshot.phases.find(entry => Number(entry.phase) === phase).answers;
  const saved = answers.find(entry => entry.name === name);
  if (saved) saved.value = value; else answers.push({ name, value });
};
const modelFor = snapshot => buildOnboardingPdfModel({ profile: initial, snapshot, person });
async function check(name, body) { await body();results.push({ name, pass: true });console.log('PASS', name); }
function geometry(layout, snapshot = originalSnapshot) {
  assert.equal(layout.pages[0].kind, 'cover');
  assert.equal(layout.pages[1].kind, 'contents');
  assert.deepEqual([...new Set(layout.pages.filter(page => page.kind === 'section').map(page => page.phase))], [1, 2, 3, 4, 5, 6]);
  const pageFor = page => layout.pages.find(entry => entry.page === page);
  for (const field of layout.fields) {
    const page = pageFor(field.page);
    assert(field.x >= 44.9 && field.x + field.width <= 550.4, `${field.name} escaped the side margins`);
    assert(field.y >= page.contentTop - .1 && field.y + field.height <= page.contentBottom + .1, `${field.name} escaped page ${field.page}`);
    assert(field.contentBottom <= field.y + field.height + .1, `${field.name} overflowed its field area`);
    assert(field.labelSize >= 9.5, `${field.name} uses a reduced label size`);
  }
  for (const block of [...layout.explanations, ...layout.tables]) {
    const page = pageFor(block.page);
    assert(block.y >= page.contentTop - .1 && block.y + block.height <= page.contentBottom + .1, `${block.id} escaped page ${block.page}`);
  }
  for (const header of layout.tables.filter(table => table.header)) assert(layout.tables.some(table => table.id === header.id && table.page === header.page && !table.header && table.y >= header.y + header.height - .1), `Orphan table header: ${header.id} on page ${header.page}`);
  for (const heading of layout.headings) {
    const page = pageFor(heading.page);
    assert(heading.y + heading.height < page.contentBottom - 12, `Orphan heading: ${heading.title}`);
  }
  const expected = modelFor(snapshot).fields.filter(field => field.applicable).map(field => field.name);
  assert(expected.every(name => layout.fields.some(field => field.name === name)), `Applicable fields were omitted: ${expected.filter(name => !layout.fields.some(field => field.name === name)).join(', ')}`);
}
function text(bytes, name) {
  const filename = path.join(OUT, `${name}.pdf`);fs.writeFileSync(filename, bytes);
  return execFileSync('pdftotext', ['-raw', filename, '-'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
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
  await check('A4 document uses a company-led cover, real contents and all ten grouped sections', async () => {
    normal = await renderFilledOnboardingPdf({ profile: initial, snapshot: originalSnapshot, person });geometry(normal.layout);
    assert(normal.pageCount >= 12);assert(normal.bytes.subarray(0, 5).toString() === '%PDF-');
    const filename = path.join(OUT, 'filled-onboarding-sample.pdf');
    normalInspection = inspectFilledPdf(filename, normal.bytes);
    const extracted = compact(normalInspection.text);
    assert(extracted.includes('Élodie Zoë O’Connor'));assert(extracted.includes('Generated by Cosmosis'));
    assert.equal(normal.layout.toc.length, 10);
    assert.equal(normal.layout.sections.length, 10);
    const coverTitle = normalInspection.pages[0].words.filter(word => ['Client', 'Onboarding', 'Form'].includes(word.text) && word.y > 100 && word.y < 500);
    assert.equal(coverTitle.length, 3);assert(Math.max(...coverTitle.map(word => word.y)) - Math.min(...coverTitle.map(word => word.y)) < 1, 'Cover title was broken onto multiple lines');
    assert(new Set(normal.layout.fields.map(field => Math.round(field.width))).size >= 3, 'Fields do not use content-aware widths');
    assert(normal.layout.tables.length >= 7, 'Financial/repeated answers are not tables');
    fs.writeFileSync(path.join(OUT, 'pdf-layout.json'), JSON.stringify(normal.layout, null, 2));
  });
  await check('PDF links and bookmarks target actual section pages, with sequential totals and embedded readable fonts', () => {
    assert.equal(normalInspection.pages.length, normal.pageCount);
    for (const [index, page] of normalInspection.pages.entries()) {
      assert(Math.abs(page.width - 595.28) < .1 && Math.abs(page.height - 841.89) < .1);
      const words = compact(page.words.map(word => word.text).join(' '));
      assert(words.includes(`Page ${index + 1} of ${normal.pageCount}`), `Incorrect footer on page ${index + 1}`);
      for (const word of page.words) assert(word.x >= 44.8 && word.right <= 550.5 && word.y >= 0 && word.bottom <= 828, `Cropped text on page ${index + 1}: ${word.text}`);
    }
    for (const entry of normal.layout.toc) {
      assert.equal(normalInspection.destinations[entry.destination], entry.page, `Wrong named destination for ${entry.title}`);
      assert(normalInspection.links.some(link => link.source === 2 && link.page === entry.page), `Contents has no correct link for ${entry.title}`);
      assert(normalInspection.outlines.some(outline => outline.title === entry.title && outline.page === entry.page), `Missing/wrong bookmark for ${entry.title}`);
      assert.equal(normal.layout.pages[entry.page - 1].sectionId, entry.id);
    }
    assert(normalInspection.fontSizes.length > 100);
    assert(Math.min(...normalInspection.fontSizes) >= 9.5, 'Text smaller than 9.5pt was printed');
    assert(normalInspection.fonts.includes('Poppins-Regular'));assert(normalInspection.fonts.includes('Poppins-SemiBold'));
    for (const font of normalInspection.fonts.trim().split('\n').slice(2)) assert(/\byes\s+yes\s+yes\b/.test(font), `Font is not embedded, subsetted and Unicode mapped: ${font}`);
  });
  await check('All agreements, suitability text, original risk questions and eight complete product warnings survive', () => {
    const extracted = compact(normalInspection.text);
    const retained = ['applicant-information-sharing', 'nci-instructions', 'non-us-change-of-status', 'external-adviser-instructions',
      'wealth-other-examples', 'financial-profile-suitability', 'financial-profile-accuracy', 'financial-profile-changes',
      'recommended-strategy-instructions', 'non-standard-risk-consent', 'signature-agreement', 'beneficial-owner-confirmation', 'documentation-certification-instructions'];
    for (const phase of contract.ONBOARDING_PHASES) for (const section of [null, ...phase.sections.map(section => section.index)]) {
      for (const block of getFormExplanations(phase.phase, section, { companyName: initial.companyName })) {
        if (retained.includes(block.id)) assert(extracted.includes(compact(block.text)), `Required explanatory content was omitted: ${block.id}`);
        if (block.id === 'non-standard-product-warnings') for (const [product, warning] of block.rows) {
          assert(extracted.includes(compact(product)), `Product missing: ${product}`);
          assert(extracted.includes(compact(warning)), `Warning missing: ${product}`);
        }
      }
    }
    for (let number = 1; number <= 6; number++) assert(extracted.includes(compact(getFormFieldPresentation(`risk.q${number}`).label)), `Risk question ${number} is incomplete`);
    assert(extracted.includes('You can unsubscribe at any time via the link at the bottom of the email.'));
    assert(!extracted.includes('Start typing to search.'));assert(!extracted.includes('e.g. John Michael'));
  });
  await check('Selected answers retain full wording without repeating unselected choices or inactive saved values', async () => {
    const snapshot = copy(originalSnapshot);fieldValue(snapshot, 1, 'holder1.spouseName', 'DO NOT PRINT INACTIVE VALUE');
    const options = contract.getSectionDefinition(4, 0).fields.find(field => field.name === 'risk.q4').options;
    fieldValue(snapshot, 4, 'risk.q4', options.at(-1));
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });
    const extracted = compact(text(rendered.bytes, 'filled-onboarding-options'));
    assert(extracted.includes(options.at(-1)));assert(!extracted.includes(options[0]));
    assert(!extracted.includes('DO NOT PRINT INACTIVE VALUE'));
    assert(extracted.includes('Not applicable'));assert(extracted.includes('Low (< 1 year)'));assert(extracted.includes('Less than 25%'));
    assert(!extracted.includes('Between 25% and 50%'));assert(!extracted.includes('Civil Partnership'));
  });
  await check('Zero, false, unanswered and conditionally inapplicable fields are distinct, with exact money precision', async () => {
    const snapshot = copy(originalSnapshot);
    for (const [phase, name, value] of [[3, 'fp.netWorth', '0.00 GBP'], [3, 'fp.proposedValue', '12345678901234567890.10 USD'],
      [3, 'fp.assets.main_residence.h1', '0 EUR'], [3, 'fp.assets.investments.h1', '1500.50'], [1, 'dailyNewsWrapUp', false],
      [1, 'investmentService.subAccounts', ''], [1, 'holder1.civilStatus', 'Single'], [1, 'holder1.spouseName', 'DO NOT PRINT INACTIVE VALUE']]) fieldValue(snapshot, phase, name, value);
    const model = modelFor(snapshot), node = name => model.fields.find(field => field.name === name);
    assert.equal(node('dailyNewsWrapUp').display, 'No');assert.equal(node('dailyNewsWrapUp').answered, true);
    assert.equal(node('investmentService.subAccounts').display, 'Unanswered');assert.equal(node('investmentService.subAccounts').answered, false);
    assert.equal(node('holder1.spouseName').display, 'Not applicable');assert.equal(node('holder1.spouseName').applicable, false);
    assert.equal(node('fp.netWorth').display, 'GBP 0.00');
    assert.equal(node('fp.proposedValue').display, 'USD 12,345,678,901,234,567,890.10');
    assert.equal(node('fp.assets.main_residence.h1').display, 'EUR 0');
    assert.equal(node('fp.assets.investments.h1').display, '1,500.50 (currency unspecified)');
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });
    const extracted = compact(text(rendered.bytes, 'filled-onboarding-money'));
    for (const name of ['dailyNewsWrapUp', 'investmentService.subAccounts', 'fp.netWorth', 'fp.proposedValue', 'fp.assets.main_residence.h1', 'fp.assets.investments.h1']) assert(extracted.includes(node(name).display), `Lost amount or answer ${name}`);
  });
  await check('One and two holder snapshots cover every applicable stable field and preserve signature identities', async () => {
    const snapshot = copy(originalSnapshot);
    for (const phase of contract.ONBOARDING_PHASES) {
      const answers = makeValidAnswers(phase.phase, true, 'joint');
      for (const section of phase.sections) for (const field of section.fields) {
        if (field.adviser) answers[field.name] = field.type === 'radio' ? 'yes' : field.type === 'email' ? `adviser${field.adviser}@example.test` : field.type === 'tel' ? '+447700900111' : `Invented adviser ${field.adviser} ${field.name.split('.').at(-1)}`;
        if (field.when) answers[field.when.field] = field.when.in[0];
      }
      for (const section of phase.sections) for (const field of section.fields) if (field.when && !Object.hasOwn(answers, field.name)) answers[field.name] = field.type === 'checkbox' ? false : field.type === 'date' ? '2035-01-01' : field.type === 'tel' ? '+447700900222' : field.options?.[0] || `Recorded ${field.name}`;
      snapshot.phases.find(entry => entry.phase === phase.phase).answers = Object.entries(answers).map(([name, value]) => ({ name, value }));
    }
    fieldValue(snapshot, 1, 'holder1.forenames', 'Élodie Zoë');fieldValue(snapshot, 1, 'holder2.forenames', 'Amira');
    fieldValue(snapshot, 5, 'signature.holder1.name', 'Recorded distinct signer name');
    const model = modelFor(snapshot);
    const defined = contract.ONBOARDING_PHASES.flatMap(phase => phase.sections.flatMap(section => section.fields.map(field => field.name)));
    assert(defined.every(name => model.fields.some(field => field.name === name)), 'Source field missing in document model');
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });geometry(rendered.layout, snapshot);
    const extracted = compact(text(rendered.bytes, 'filled-onboarding-joint'));
    for (const field of model.fields.filter(field => field.applicable && field.answered)) assert(extracted.includes(compact(field.display)), `Saved answer missing: ${field.name} = ${field.display}`);
    assert(extracted.includes('Account holder 2'));assert(extracted.includes('Adviser 2'));assert(extracted.includes('Recorded distinct signer name'));
    for (const holder of [1, 2]) {
      const pages = new Set(rendered.layout.fields.filter(field => field.name.startsWith(`signature.holder${holder}.`)).map(field => field.page));
      assert.equal(pages.size, 1, `Holder ${holder} signature group split across pages`);
    }
    assert(!compact(normalInspection.text).includes('Account holder 2'), 'Single-holder form invented another holder');
  });
  await check('Recognised additional recorded holders, nationalities and advisers retain their own grouped answers', async () => {
    const snapshot = copy(originalSnapshot);
    for (const phase of snapshot.phases) for (const entry of [...phase.answers]) {
      if (!/^holder1\.|^signature\.holder1\.|\.h1(?:\.|$)/.test(entry.name)) continue;
      const name = entry.name.replace(/^holder1\./, 'holder3.').replace(/^signature\.holder1\./, 'signature.holder3.').replace(/\.h1(?=\.|$)/, '.h3');
      phase.answers.push({ name, value: entry.value });
    }
    fieldValue(snapshot, 1, 'holder3.forenames', 'Distinct third holder');
    for (let number = 3; number <= 35; number++) for (const [key, value] of [['nationality', `Recorded nationality ${number}`], ['nci', `IDENTIFIER-${number}`], ['primary', false]]) fieldValue(snapshot, 1, `holder1.nci.${key}${number}`, value);
    for (let adviser = 1; adviser <= 3; adviser++) for (const [key, value] of [['fullName', `Recorded adviser ${adviser}`], ['company', `Adviser company ${adviser}`], ['address', `Private recorded business address ${adviser}`],
      ['telephone', '+447700900111'], ['email', `adviser${adviser}@example.test`], ['canDiscuss', 'no'], ['canReceiveReports', 'yes'], ['reportsNotes', `Exact reports sharing details ${adviser}`]]) fieldValue(snapshot, 1, `adviser${adviser}.${key}`, value);
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });geometry(rendered.layout, snapshot);
    const inspection = inspectFilledPdf(path.join(OUT, 'filled-onboarding-repeaters.pdf'), rendered.bytes), extracted = compact(inspection.text);
    assert(extracted.includes('Account holder 3'));assert(extracted.includes('Distinct third holder'));
    for (let number = 3; number <= 35; number++) assert(extracted.includes(`IDENTIFIER-${number}`));
    for (let adviser = 1; adviser <= 3; adviser++) assert(extracted.includes(`Exact reports sharing details ${adviser}`));
    const nciPages = [...new Set(rendered.layout.tables.filter(table => table.id === 'nci').map(table => table.page))];
    assert(nciPages.length >= 2, 'NCI repeater did not exercise continuation');
    for (const number of nciPages) assert(compact(inspection.pages[number - 1].words.map(word => word.text).join(' ')).includes('National Client Identifier'), `Missing NCI continuation header on page ${number}`);
  });
  await check('Long values, unbroken Unicode and document repeaters paginate without clipped tails or lost table headings', async () => {
    const snapshot = copy(originalSnapshot);
    fieldValue(snapshot, 1, 'holder1.forenames', `${'Élodie Zoë '.repeat(35)}FINAL_NAME_END_678`);
    fieldValue(snapshot, 1, 'holder1.address', `${'12 Long Example Avenue, Invented Town. '.repeat(35)}FINAL_ADDRESS_END_345`);
    fieldValue(snapshot, 6, 'docs.notes', `${'Detailed saved remark Élodie Zoë. '.repeat(120)} ${'Ž'.repeat(350)} FINAL_VALUE_END_987`);
    snapshot.documents = Array.from({ length: 38 }, (_, index) => ({ name: `invented-submitted-document-${String(index + 1).padStart(2, '0')}.pdf`, category: index % 2 ? 'Proof of Address' : 'Identity',
      url: 'https://private.example.test/secret?token=NEVER_PRINT_TOKEN', driveFileId: 'NEVER_PRINT_DRIVE_ID', localPath: '/private/NEVER_PRINT_LOCAL_PATH' }));
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot, person });geometry(rendered.layout, snapshot);
    assert(rendered.layout.fields.some(field => field.name === 'docs.notes' && field.continued));
    const inspection = inspectFilledPdf(path.join(OUT, 'filled-onboarding-long.pdf'), rendered.bytes);
    const extracted = compact(inspection.text);
    for (const tail of ['FINAL_VALUE_END_987', 'FINAL_NAME_END_678', 'FINAL_ADDRESS_END_345']) assert(extracted.includes(tail), `Clipped long answer: ${tail}`);
    for (const document of snapshot.documents) assert(extracted.includes(document.name), `Lost attachment: ${document.name}`);
    for (const forbidden of ['NEVER_PRINT_TOKEN', 'NEVER_PRINT_DRIVE_ID', 'NEVER_PRINT_LOCAL_PATH']) assert(!extracted.includes(forbidden));
    const tablePages = [...new Set(rendered.layout.tables.filter(table => table.id === 'document-register').map(table => table.page))];
    assert(tablePages.length >= 2, 'Document register did not exercise table pagination');
    for (const page of tablePages) {
      const words = compact(inspection.pages[page - 1].words.map(word => word.text).join(' '));
      assert(words.includes('File name') && words.includes('Recorded state'), `Missing repeated document table header on page ${page}`);
    }
    for (const page of inspection.pages) for (const word of page.words) assert(word.x >= 44.8 && word.right <= 550.5 && word.bottom <= 828, `Long content cropped: ${word.text}`);
  });
  await check('Regenerated branded review sample uses invented joint records and unchanged supplied Nemesis artwork', async () => {
    const fixture = createOnboardingRedesignSample(), companyLogo = fs.readFileSync(path.resolve('scripts/fixtures/onboarding-redesign/nemesis-logo.png'));
    const sample = await renderFilledOnboardingPdf({ ...fixture, branding: { companyName: fixture.profile.companyName, companyLogo } });
    const artifact = path.resolve('artifacts/onboarding-redesign');fs.mkdirSync(artifact, { recursive: true });
    const inspection = inspectFilledPdf(path.join(artifact, 'Filled-Onboarding-Form-Sample.pdf'), sample.bytes), extracted = compact(inspection.text);
    geometry(sample.layout, fixture.snapshot);
    for (const field of buildOnboardingPdfModel(fixture).fields.filter(field => field.applicable && field.answered)) assert(extracted.includes(compact(field.display)), `Review sample lost saved answer: ${field.name}`);
    for (const entry of sample.layout.toc) assert.equal(inspection.destinations[entry.destination], entry.page, `Wrong sample contents destination: ${entry.title}`);
    assert(inspection.images.some(image => image.width === 512 && image.height === 512), 'Company artwork was not embedded');
    assert(extracted.includes('Élodie O’Connor & Amira Patel'));assert(extracted.includes('Amira Patel'));
    assert(extracted.includes('Casey Morgan'));assert(extracted.includes('Jordan Lee'));
    for (const document of fixture.snapshot.documents) assert(extracted.includes(document.name));
    assert(!extracted.includes('Invented answer'));assert(!extracted.includes('Invented redesign'));
    assert(extracted.includes('Generated by Cosmosis'));assert(extracted.includes('22 Dec 2026'));
    fs.writeFileSync(path.join(OUT, 'sample-layout.json'), JSON.stringify(sample.layout, null, 2));
  });
  await check('Incomplete snapshots and invalid submission timestamps are rejected before PDF export', async () => {
    for (const snapshot of [null, {}, { ...copy(originalSnapshot), submittedAt: 'not-a-date' }, { ...copy(originalSnapshot), phases: originalSnapshot.phases.slice(0, 5) },
      { ...copy(originalSnapshot), phases: originalSnapshot.phases.map((phase, index) => index === 0 ? { ...phase, completedAt: null } : phase) }]) {
      await assert.rejects(() => renderFilledOnboardingPdf({ profile: initial, snapshot, person }));
    }
  });
  await check('Pathological display names and usernames keep bounded headers and preserve the full display identity', async () => {
    const displayName = `${'É'.repeat(5000)}EXTREME_DISPLAY_NAME_END_567`;
    const extremePerson = { fullName: displayName, username: `${'U'.repeat(5000)}EXTREME_USERNAME_END_654` };
    const rendered = await renderFilledOnboardingPdf({ profile: initial, snapshot: originalSnapshot, person: extremePerson });geometry(rendered.layout);
    const inspection = inspectFilledPdf(path.join(OUT, 'filled-onboarding-extreme-identity.pdf'), rendered.bytes);
    // Reconstruct the actual paginated paragraph, excluding running headers and
    // footers that pdftotext inserts between its continuation fragments.
    const identityText = rendered.layout.explanations.filter(block => block.id === 'client-display-name').flatMap(block =>
      inspection.pages[block.page - 1].words.filter(word => word.y >= block.y - .1 && word.y < block.y + block.height - .1)
        .map(word => word.text)).join('').replace(/\s+/g, '');
    assert(identityText.includes(displayName), 'Full display name was shortened or clipped');
    assert(compact(inspection.pages[0].words.map(word => word.text).join(' ')).includes('Client account'));
    for (const page of inspection.pages) for (const word of page.words) assert(word.x >= 44.8 && word.right <= 550.5 && word.bottom <= 828, `Extreme identity overflowed page: ${word.text}`);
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
  await check('Concurrent cached officer previews and native PDF range requests do not contend for publication', async () => {
    reset();const descriptor = await prepareBound();
    assert.equal((await route.HEAD(request('officer', undefined, 'HEAD'))).status, 200);
    const before = copy(state.profile), publications = state.drivePdfEvents.filter(event => event === 'publish').length;
    const responses = await Promise.all([
      route.HEAD(request('officer', undefined, 'HEAD')),
      route.GET(request('officer', 'bytes=0-9')),
      route.GET(request('officer', 'bytes=10-29')),
      route.GET(request('manager')),
      route.HEAD(request('client', undefined, 'HEAD')),
    ]);
    assert.deepEqual(responses.map(response => response.status), [200, 206, 206, 200, 200]);
    assert.equal((await responses[1].arrayBuffer()).byteLength, 10);
    assert.equal((await responses[2].arrayBuffer()).byteLength, 20);
    assert.equal((await responses[3].arrayBuffer()).byteLength, descriptor.sizeBytes);
    assert.equal(state.drivePdfEvents.filter(event => event === 'publish').length, publications, 'Cached readers republished an unchanged file');
    assert.deepEqual(state.profile, before, 'Cached readers changed submitted information');
    assert.equal(state.filledPdfStates[0].lease, null);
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
    for (const status of ['ongoing', 'awaiting_verification', 'im_verification', 'compliance_verification', 'completed']) {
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
