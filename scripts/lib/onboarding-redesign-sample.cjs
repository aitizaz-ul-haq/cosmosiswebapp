// Safe invented submission used only by the offline renderer checks and sample.
// No application defaults, identities or financial answers are changed.
const { completeProfile, makeValidAnswers } = require('../check-onboarding-persistence.cjs');

function createOnboardingRedesignSample() {
  const profile = completeProfile({ documents: true });
  profile.companyName = 'Nemesis';profile.accountHolders.isJoint = true;
  const snapshot = structuredClone(profile.onboardingForms.completedSnapshot);
  snapshot.submittedAt = '2026-12-22T09:30:00.000Z';
  const values = Object.fromEntries(snapshot.phases.map(phase => [phase.phase, makeValidAnswers(phase.phase, true, 'redesign')]));
  const set = (phase, answers) => Object.assign(values[phase], answers);
  for (const [number, name, surname, address, postcode, birth, nationality] of [
    [1, 'Élodie Zoë', 'O’Connor', '12 Example Gardens, Bristol', 'BS1 1AA', '1984-06-12', 'United Kingdom'],
    [2, 'Amira', 'Patel', '34 Sample Road, Bath', 'BA1 1AB', '1986-09-21', 'United Kingdom'],
  ]) set(1, Object.fromEntries(Object.entries({ title: 'Ms', forenames: name, surname, address, postcode, dob: birth, nationality, country: 'United Kingdom',
    homeTel: '+441134960001', mobile: `+44770090000${number}`, email: `sample.holder${number}@example.test`, nino: `EXAMPLE-TAX-${number}`, domicile: 'United Kingdom', civilStatus: 'Single',
    'nci.nationality1': nationality, 'nci.nci1': `EXAMPLE-NCI-${number}`, 'nci.primary1': true,
  }).map(([key, value]) => [`holder${number}.${key}`, value])));
  for (const number of [1, 2]) for (const key of ['isUsPerson', 'bornInUs', 'greenCard', 'usResident']) values[1][`nonUs.${key}.h${number}`] = 'no';
  set(1, { 'investmentService.type': 'discretionary', 'investmentService.baseCurrency': 'GBP', 'investmentService.hasIncome': 'yes',
    'investmentService.withdrawalFrequency': 'Quarterly; GBP 1,250 per withdrawal', 'investmentService.subAccounts': 'USD sub-account for existing overseas holdings.', dailyNewsWrapUp: false });
  for (const [number, name, company, address] of [[1, 'Casey Morgan', 'Example Financial Planning Ltd', '10 Example Square, Bristol BS1 1AA'],
    [2, 'Jordan Lee', 'Sample Tax Advisers Ltd', '20 Sample Street, Bath BA1 1AB']]) set(1, Object.fromEntries(Object.entries({ fullName: name, company, address,
    telephone: `+44113496000${number}`, email: `adviser${number}@example.test`, canDiscuss: 'yes', canReceiveReports: number === 1 ? 'yes' : 'no',
    ...(number === 1 ? { reportsNotes: 'Quarterly portfolio valuations and annual tax statements only.' } : {}),
  }).map(([key, value]) => [`adviser${number}.${key}`, value])));
  for (const phase of [2, 3]) for (const [name, value] of Object.entries(values[phase])) if (value === '100 GBP') {
    values[phase][name] = name.endsWith('.joint') ? '0 GBP' : name.endsWith('.h2') ? '12500.50 GBP' : '25000.00 GBP';
  }
  set(3, { 'fp.purpose': 'To grow capital', 'fp.employment.h1': 'Employed', 'fp.employment.h2': 'Self-Employed', 'fp.regulated': 'no',
    'fp.financialEntity': '', 'fp.directorships': 'Sample Consulting Ltd (non-executive director).',
    'fp.mortgageDetails': 'Repayment mortgage; fixed interest until June 2030.', 'fp.netWorth': '750000.00 GBP', 'fp.proposedValue': '150000 GBP',
    'fp.proposedPercent': '<25', 'fp.restrictions': 'Exclude tobacco and weapons manufacturers.', 'fp.hasDependents': 'yes',
    'fp.dependentNames': 'Dependent A (one child)', 'fp.dependentReason': 'Education and living expenses.', 'fp.dependentIndependenceDate': '2035-09-01' });
  let level = 0;
  for (const name of Object.keys(values[3]).filter(name => name.startsWith('fp.knowledge.'))) values[3][name] = ['none', 'low', 'medium', 'high'][level++ % 4];
  set(4, { 'risk.q1': '6 – 10 years', 'risk.q2': 'More than 10 years', 'risk.q3': '–10% to +15%',
    'risk.q4': 'I would sit tight, expecting the portfolio to recover over time.',
    'risk.q5': 'Low impact – Income and/or capital from the portfolio is supplementary and other sources exist to meet regular commitments.',
    'risk.q6': 'I would be comfortable with 15%–20% of the portfolio being less accessible.', 'risk.proceedRecommended': 'no', 'risk.overrideProfile': 'Balanced',
    'risk.nonStandardOpen.h1': 'yes', 'risk.nonStandardOpen.h2': 'yes' });
  let product = 0;
  for (const name of Object.keys(values[4]).filter(name => name.startsWith('risk.product.'))) values[4][name] = product++ % 3 === 0;
  for (const [number, name] of [[1, 'Élodie Zoë O’Connor'], [2, 'Amira Patel']]) set(5, {
    [`signature.holder${number}.signature`]: name, [`signature.holder${number}.name`]: name, [`signature.holder${number}.date`]: '2026-12-22',
  });
  set(6, { 'docs.passport': true, 'docs.utilityBill': true, 'docs.notes': 'Certified identity and address copies submitted for both account holders. Review remains pending.' });
  snapshot.documents = [
    { name: 'sample-holder-1-passport.pdf', category: 'Identity' }, { name: 'sample-holder-2-passport.pdf', category: 'Identity' },
    { name: 'sample-holder-1-address.pdf', category: 'Proof of Address' }, { name: 'sample-holder-2-address.pdf', category: 'Proof of Address' },
  ];
  for (const phase of snapshot.phases) {
    phase.completedAt = snapshot.submittedAt;
    phase.answers = Object.entries(values[phase.phase]).map(([name, value]) => ({ name, value }));
  }
  profile.onboardingForms.completedSnapshot = snapshot;
  return { profile, snapshot, person: { fullName: 'Élodie O’Connor & Amira Patel', username: 'redesign.sample' } };
}

module.exports = { createOnboardingRedesignSample };
