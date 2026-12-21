// Shared, explicit field contract for persisted individual onboarding. No sample answers.
import { COUNTRIES } from "@/app/dashboard/components/dashboardshell/pages/onboarding/countries";
const countryNames = new Set(COUNTRIES.map((country) => country.name));
const field = (name, label, type = "text", extra = {}) => ({ name, label, type, required: true, ...extra });
const section = (index, title, fields) => ({ index, title, fields });
const yesNo = ["yes", "no"];
const holder = (n) => `Account Holder ${n}`;
const personFields = (n) => {
  const prefix = `holder${n}`;
  return [
    ["title", "Title"], ["forenames", "Forename(s)"], ["surname", "Surname(s)"],
    ["address", "Residential Address"], ["postcode", "Postcode"], ["dob", "Date of Birth", "date"],
    ["nationality", "Nationality", "country"], ["country", "Country", "country"],
    ["homeTel", "Home Telephone", "tel"], ["mobile", "Mobile", "tel"], ["email", "Email Address", "email"],
    ["nino", "National Insurance Number"], ["domicile", "Where are you domiciled"],
    ["civilStatus", "Civil Status", "radio", { options: ["Single", "Married", "Separated", "Widowed", "Civil Partnership"] }],
    ["spouseName", "If married, name of spouse", "text", { when: { field: `${prefix}.civilStatus`, in: ["Married", "Civil Partnership"] } }],
    ["spouseTel", "Spouse's tel no", "tel", { when: { field: `${prefix}.civilStatus`, in: ["Married", "Civil Partnership"] } }],
  ].map(([key, label, type, extra]) => field(`${prefix}.${key}`, `${holder(n)} — ${label}`, type || "text", { holder: n, ...extra }));
};
const nciFields = (n) => [1, 2].flatMap((row) => [
  field(`holder${n}.nci.nationality${row}`, `${holder(n)} — Nationality ${row}`, "text", { holder: n, nciRow: row }),
  field(`holder${n}.nci.nci${row}`, `${holder(n)} — National Client Identifier ${row}`, "text", { holder: n, nciRow: row }),
  field(`holder${n}.nci.primary${row}`, `${holder(n)} — Primary Nationality ${row}`, "checkbox", { holder: n, required: false }),
]);
const adviserFields = (n) => {
  const prefix = `adviser${n}`;
  return [
    ["fullName", "Full Name"], ["company", "Company"], ["address", "Address"], ["telephone", "Telephone", "tel"],
    ["email", "Email Address", "email"], ["canDiscuss", "Discuss your account", "radio", { options: yesNo }],
    ["canReceiveReports", "Receive information or reports relating to your account?", "radio", { options: yesNo }],
    ["reportsNotes", "If Yes, please specify", "text", { when: { field: `${prefix}.canReceiveReports`, in: ["yes"] } }],
  ].map(([key, label, type, extra]) => field(`${prefix}.${key}`, `Adviser ${n} — ${label}`, type || "text", { adviser: n, ...extra }));
};
const slug = (value) => value.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
const moneyFields = (prefix, rows) => rows.flatMap((row) => ["h1", "h2", "joint"].map((who) => field(`${prefix}.${slug(row)}.${who}`, `${row} — ${who === "h1" ? "First Account Holder" : who === "h2" ? "Second Account Holder" : "Joint"}`, "money", { holder: who === "h1" ? 1 : 2 })));
const wealthFields = [
  ["employment", "Employment"], ["inheritanceGift", "Inheritance / Gift"], ["saleOfBusiness", "Sale of Business"],
  ["saleOfProperty", "Sale of Property"], ["other", "Other"],
].flatMap(([key, label]) => ["h1", "h2", "joint"].map((who) => field(`sow.${key}.${who}`, `${label} — ${who === "h1" ? "First Account Holder" : who === "h2" ? "Second Account Holder" : "Joint"}`, "money", { holder: who === "h1" ? 1 : 2 })));
const investmentTypes = ["Cash", "Debt and fixed interest", "Equities", "Managed Funds", "Derivatives and Structured Products", "Private Equity", "Commodities", "Alternative Investments"];
const years = ["Less than 3 years", "3 – 5 years", "6 – 10 years", "More than 10 years"];
const products = ["structured", "private_equity", "derivatives", "eis", "vct", "ucis", "unlisted_property", "hedge_funds"];
const nonUsLabels = { isUsPerson: "Is the beneficial owner a US Person?", bornInUs: "Was the beneficial owner born in the US?", greenCard: "Is the beneficial owner a Green Card Holder (irrespective of expiry date)?", usResident: "Irrespective of the Substantial Physical Presence Test, is the beneficial owner still resident in the US?" };
const productLabels = { structured: "Structured Products", private_equity: "Private Equity & Limited Partnerships", derivatives: "Derivatives & Warrants", eis: "Enterprise Investment Schemes (EISs)", vct: "Venture Capital Trusts (VCTs)", ucis: "Unregulated or Unrecognised Collective Investment Schemes", unlisted_property: "Unlisted Property / Real Estate & Limited Partnerships", hedge_funds: "Unlisted Hedge Funds" };
export const ONBOARDING_PHASES = Object.freeze([
  { phase: 1, name: "Personal Details", weight: 20, sections: [
    section(0, "Account Holders", [...personFields(1), ...personFields(2)]),
    section(1, "National Client Identifier (NCI)", [...nciFields(1), ...nciFields(2)]),
    section(2, "Non-US Person Status Declaration", ["isUsPerson", "bornInUs", "greenCard", "usResident"].flatMap((key) => [1, 2].map((n) => field(`nonUs.${key}.h${n}`, `${holder(n)} — ${nonUsLabels[key]}`, "radio", { holder: n, options: yesNo })))),
    section(3, "Investment Services", [
      field("investmentService.type", "Investment Services", "radio", { options: ["discretionary", "execution_only"] }),
      field("investmentService.baseCurrency", "Base currency of your account(s)", "radio", { options: ["GBP", "USD", "EURO", "Other"] }),
      field("investmentService.subAccounts", "Additional sub-accounts (please provide relevant information)"),
      field("investmentService.hasIncome", "Do you have any specific income requirements?", "radio", { options: yesNo }),
      field("investmentService.withdrawalFrequency", "If yes, what frequency would you like your withdrawal?", "text", { when: { field: "investmentService.hasIncome", in: ["yes"] } }),
    ]),
    section(4, "External Advisers", [...adviserFields(1), ...adviserFields(2)]),
    section(5, "Daily News Wrap-Up", [field("dailyNewsWrapUp", "Daily News Wrap-Up", "checkbox", { required: false })]),
  ] },
  { phase: 2, name: "Source of Wealth", weight: 15, sections: [section(0, "Source of Wealth", wealthFields)] },
  { phase: 3, name: "Financial Profile", weight: 15, sections: [
    section(0, "Purpose of the Portfolio", [field("fp.purpose", "Purpose of the Portfolio", "radio", { options: ["To preserve capital", "To grow capital", "To grow capital to meet future commitments", "To generate income to meet current requirements"] })]),
    section(1, "Employment Status", [
      ...[1, 2].flatMap((n) => [field(`fp.employment.h${n}`, `${holder(n)} — Employment Status`, "radio", { holder: n, options: ["Employed", "Self-Employed", "Retired", "Other"] }), field(`fp.employment.h${n}.otherText`, `${holder(n)} — Please specify`, "text", { holder: n, when: { field: `fp.employment.h${n}`, in: ["Other"] } })]),
      field("fp.regulated", "Are you licensed, authorised or otherwise regulated?", "radio", { options: yesNo }),
      field("fp.regulatedDetails", "Please provide details.", "text", { when: { field: "fp.regulated", in: ["yes"] } }),
      field("fp.financialEntity", "Financial services employer", "text", { required: false }),
      field("fp.directorships", "Please list any company directorships."),
    ]),
    section(2, "Assets", moneyFields("fp.assets", ["Main Residence", "Other Properties", "Investments", "ISAs", "Onshore and Offshore Bonds", "Deposits", "Pensions", "Trusts"])),
    section(3, "Liabilities", [...moneyFields("fp.liabilities", ["Main Residence", "Other Properties", "Loans", "Other"]), field("fp.mortgageDetails", "Please provide further detail on any mortgages here", "text")]),
    section(4, "Net Worth & Proposed Investment", [field("fp.netWorth", "What is your total net worth?", "money"), field("fp.proposedValue", "Proposed investment value", "money"), field("fp.proposedPercent", "What percentage of your total net worth does this make up?", "radio", { options: ["<25", "25-50", "50-75", ">75"] }), field("fp.restrictions", "Investment restrictions")]),
    section(5, "Annual Income", moneyFields("fp.income", ["Employment", "Pensions in payment", "Investments", "Income from trusts", "Income from rental properties", "Income from Onshore / Offshore bonds", "Other"])),
    section(6, "Annual Expenditure", moneyFields("fp.expenditure", ["Regular Outgoings", "Mortgages", "Loans", "School Fees", "Other"])),
    section(7, "Financial Dependents", [field("fp.hasDependents", "Do you have any financial dependents?", "radio", { options: yesNo }), ...[["dependentNames", "Name(s)", "text"], ["dependentReason", "Reason for dependency", "text"], ["dependentIndependenceDate", "Anticipated date of independence", "date"]].map(([key, label, type]) => field(`fp.${key}`, label, type, { when: { field: "fp.hasDependents", in: ["yes"] } }))]),
    section(8, "Knowledge & Experience", [1, 2].flatMap((n) => investmentTypes.map((type) => field(`fp.knowledge.h${n}.${slug(type)}`, `${holder(n)} — ${type}`, "radio", { holder: n, options: ["none", "low", "medium", "high"] })))),
  ] },
  { phase: 4, name: "Risk Profile", weight: 15, sections: [
    section(0, "Risk Questionnaire", [
      field("risk.q1", "How many years of investment experience do you have?", "radio", { options: years }),
      field("risk.q2", "What is your investment time horizon?", "radio", { options: years }),
      field("risk.q3", "Acceptable annual return range", "radio", { options: ["0% to +5%", "–5% to +8%", "–10% to +15%", "-25% to +30%"] }),
      field("risk.q4", "Reaction to a 20% portfolio fall", "radio", { options: ["I would want to liquidate my investments and hold the proceeds in cash.", "I would consider reducing the risk profile of the portfolio.", "I would sit tight, expecting the portfolio to recover over time.", "I would see this as a long-term buying opportunity."] }),
      field("risk.q5", "Impact on your standard of living or commitments", "radio", { options: ["Significant impact – I rely on the portfolio entirely for income and/or capital.", "Moderate impact – Income and/or capital from the portfolio support my current position and a fluctuation would have an impact.", "Low impact – Income and/or capital from the portfolio is supplementary and other sources exist to meet regular commitments.", "No impact – I have surplus capital and income, and can tolerate significant fluctuations in the portfolio value."] }),
      field("risk.q6", "Portfolio liquidity preference", "radio", { options: ["I would expect the entire portfolio to be convertible to cash on a daily basis.", "I would be comfortable with 15%–20% of the portfolio being less accessible.", "I would be comfortable with 30%–40% of the portfolio being less accessible.", "I am a long-term investor and have other assets to meet current and future commitments; liquidity is not a concern for me."] }),
    ]),
    section(1, "Investment Strategy", [field("risk.proceedRecommended", "Do you wish to proceed with the recommended strategy?", "radio", { options: yesNo }), field("risk.overrideProfile", "Preferred risk profile", "radio", { options: ["Conservative", "Balanced", "Steady Growth", "Equity"], when: { field: "risk.proceedRecommended", in: ["no"] } })]),
    section(2, "Non-Standard Investments", [
      ...[1, 2].map((n) => field(`risk.nonStandardOpen.h${n}`, `${holder(n)} — I am open to using non-standard investments.`, "radio", { holder: n, options: yesNo })),
      ...products.flatMap((product) => [1, 2].map((n) => field(`risk.product.${product}.h${n}`, `${holder(n)} — ${productLabels[product]}`, "checkbox", { holder: n, when: { field: `risk.nonStandardOpen.h${n}`, in: ["yes"] } }))),
    ]),
  ] },
  { phase: 5, name: "Signature", weight: 15, sections: [section(0, "Signatures", [1, 2].flatMap((n) => [field(`signature.holder${n}.signature`, `${holder(n)} — Signature(s)`, "text", { holder: n }), field(`signature.holder${n}.name`, `${holder(n)} — Name(s)`, "text", { holder: n }), field(`signature.holder${n}.date`, `${holder(n)} — Date`, "date", { holder: n })]))] },
  { phase: 6, name: "Documentation Checklist", weight: 20, sections: [section(0, "Documentation Checklist", [field("docs.passport", "Passport copies for each account holder", "checkbox", { mustBeTrue: true }), field("docs.utilityBill", "One utility bill showing residential address for each account holder, not older than 3 months", "checkbox", { mustBeTrue: true }), field("docs.notes", "Notes (any additional documentation)")])] },
]);

export const getPhaseDefinition = (phase) => ONBOARDING_PHASES.find((entry) => entry.phase === Number(phase));
export const getSectionDefinition = (phase, index) => getPhaseDefinition(phase)?.sections.find((entry) => entry.index === Number(index));
const present = (value) => typeof value === "boolean" || (typeof value === "string" && value.trim().length > 0);
export function isJointAnswers(answers = {}, context = {}) {
  return context.isJoint === true || Object.entries(answers).some(([name, value]) => (/^holder2\./.test(name) || /^signature\.holder2\./.test(name)) && (value === true || (typeof value === "string" && value.trim().length > 0)));
}
export function isFieldApplicable(definition, answers = {}, context = {}) {
  if (definition.holder === 2 && !isJointAnswers(answers, context)) return false;
  if (definition.adviser && !Object.entries(answers).some(([name, value]) => name.startsWith(`adviser${definition.adviser}.`) && present(value))) return false;
  if (definition.nciRow === 2 && !["nationality2", "nci2"].some((key) => present(answers[`holder${definition.holder}.nci.${key}`]))) return false;
  return !definition.when || definition.when.in.includes(answers[definition.when.field]);
}
export function sectionValidation(phase, index, answers = {}, context = {}) {
  const definition = getSectionDefinition(phase, index);
  if (!definition) return { valid: false, missingFields: [], errors: { section: "Unknown onboarding subsection." } };
  const errors = {};
  for (const entry of definition.fields) {
    if (!isFieldApplicable(entry, answers, context)) continue;
    const value = answers[entry.name];
    if (entry.required !== false && !present(value)) { errors[entry.name] = "Complete this field."; continue; }
    if (!present(value)) continue;
    if (entry.type === "checkbox" ? typeof value !== "boolean" : typeof value !== "string") errors[entry.name] = "This field has an invalid value.";
    else if (entry.mustBeTrue && value !== true) errors[entry.name] = "Confirm this checklist item.";
    else if (entry.options && !entry.options.includes(value)) errors[entry.name] = "Choose one of the available options.";
    else if (entry.type === "country" && !countryNames.has(value)) errors[entry.name] = "Choose a country from the list.";
    else if (entry.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[entry.name] = "Enter a valid email address.";
    else if (entry.type === "tel" && !/^\+?[\d\s()-]{5,30}$/.test(value)) errors[entry.name] = "Enter a valid telephone number.";
    else if (entry.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value).getTime()) || new Date(value).toISOString().slice(0, 10) !== value)) errors[entry.name] = "Enter a valid date.";
    else if (entry.name.endsWith(".dob") && new Date(value) >= new Date()) errors[entry.name] = "Date of birth must be in the past.";
    else if (entry.type === "money" && !/^(?:[A-Z]{3}\s*)?[\d][\d,]*(?:\.\d{1,2})?(?:\s*[A-Z]{3})?$/i.test(value)) errors[entry.name] = "Enter a nonnegative amount and currency, or zero.";
  }
  if (Number(phase) === 1 && Number(index) === 1) for (const n of [1, 2]) {
    if (n === 2 && !isJointAnswers(answers, context)) continue;
    const selected = [1, 2].filter((row) => answers[`holder${n}.nci.primary${row}`] === true);
    if (selected.length !== 1 || !present(answers[`holder${n}.nci.nationality${selected[0]}`])) errors[`holder${n}.nci.primary1`] = "Choose exactly one recorded primary nationality.";
  }
  if (Number(phase) === 6) {
    const uploads = context.uploads || [];
    if (!uploads.some((upload) => upload.category === "Identity")) errors["docs.identityUpload"] = "Upload an Identity document.";
    if (!uploads.some((upload) => upload.category === "Proof of Address")) errors["docs.addressUpload"] = "Upload a Proof of Address document.";
  }
  return { valid: Object.keys(errors).length === 0, missingFields: Object.keys(errors), errors };
}
export function phaseValidation(phase, answers = {}, context = {}) {
  const errors = Object.assign({}, ...(getPhaseDefinition(phase)?.sections || []).map((entry) => sectionValidation(phase, entry.index, answers, context).errors));
  if (!getPhaseDefinition(phase)) errors.phase = "Unknown onboarding phase.";
  return { valid: !Object.keys(errors).length, missingFields: Object.keys(errors), errors };
}

export function emptyForms() {
  return Object.fromEntries(ONBOARDING_PHASES.map((definition) => [String(definition.phase), { phase: definition.phase, name: definition.name, answers: {}, sections: definition.sections.map((entry) => ({ index: entry.index, id: `${definition.phase}:${entry.index}`, title: entry.title, status: "not_started", savedAt: null, completedAt: null, missingFields: [] })), completedAt: null, currentSection: 0 }]));
}
const iso = (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toISOString() : null;
export function formsFromProfile(source = {}) {
  if (source.forms) return source.forms;
  if (!source.onboardingForms) return source["1"]?.answers ? source : emptyForms();
  const forms = emptyForms();
  for (const record of source.onboardingForms.phases || []) {
    const definition = getPhaseDefinition(record.phase);
    if (!definition) continue;
    const allowed = new Set(definition.sections.flatMap((entry) => entry.fields.map((item) => item.name)));
    const answers = Object.fromEntries((record.answers || []).filter((entry) => allowed.has(entry.name) && ["string", "boolean"].includes(typeof entry.value)).map((entry) => [entry.name, entry.value]));
    forms[String(record.phase)] = { ...forms[String(record.phase)], answers,
      savedAt: iso(record.savedAt), completedAt: iso(record.completedAt),
      sections: definition.sections.map((entry) => {
        const saved = record.sections?.find((item) => Number(item.index) === entry.index);
        return { ...forms[String(record.phase)].sections[entry.index], savedAt: iso(saved?.savedAt), completedAt: iso(saved?.completedAt) };
      }),
    };
  }
  return forms;
}
export function deriveOnboardingState(source = {}, context = {}) {
  const forms = formsFromProfile(source);
  context = { uploads: source.uploads || source.documents?.uploads || [], isJoint: source.isJoint || source.accountHolders?.isJoint || isJointAnswers(forms["1"]?.answers), ...context };
  const completedSteps = [], sectionStatuses = {}, sections = {};
  const phaseProgress = {};
  let progress = 0, hasSaved = false;
  for (const definition of ONBOARDING_PHASES) {
    const saved = forms[String(definition.phase)] || {};
    const records = definition.sections.map((entry) => {
      const record = saved.sections?.find((item) => Number(item.index) === entry.index) || {};
      const completed = Boolean(record.completedAt) && sectionValidation(definition.phase, entry.index, saved.answers || {}, context).valid;
      const status = completed ? "completed" : record.savedAt ? "draft" : "not_started";
      if (record.savedAt) hasSaved = true;
      return { index: entry.index, title: entry.title, status, savedAt: record.savedAt || null, completedAt: completed ? record.completedAt : null };
    });
    const phaseComplete = Boolean(saved.completedAt) && records.every((record) => record.status === "completed");
    if (phaseComplete) completedSteps.push(definition.phase);
    progress += definition.weight * records.filter((record) => record.status === "completed").length / records.length;
    sectionStatuses[String(definition.phase)] = Object.fromEntries(records.map((record) => [record.index, record.status]));
    sections[String(definition.phase)] = records;
    phaseProgress[String(definition.phase)] = Math.round(records.filter((record) => record.status === "completed").length / records.length * 100);
  }
  const submitted = completedSteps.length === ONBOARDING_PHASES.length;
  const verified = submitted && source.status === "completed" && Boolean(source.onboarding?.approvedAt);
  return { status: verified ? "approved" : submitted ? "submitted" : hasSaved ? "in_progress" : "not_started", currentStep: ONBOARDING_PHASES.find((definition) => !completedSteps.includes(definition.phase))?.phase || 6, completedSteps, progress: Math.round(progress * 100) / 100, sectionStatuses, sections, phaseProgress, submittedAt: submitted ? iso(source.onboardingForms?.completedSnapshot?.submittedAt) || iso(source.onboarding?.submittedAt) || forms["6"]?.completedAt || null : null, ...(verified ? { approvedAt: iso(source.onboarding.approvedAt) } : {}) };
}
export function buildSavedSubmissions(source = {}) {
  const forms = formsFromProfile(source);
  const context = { uploads: source.uploads || source.documents?.uploads || [], isJoint: source.isJoint || source.accountHolders?.isJoint || isJointAnswers(forms["1"]?.answers) };
  const progress = deriveOnboardingState({ forms, ...context });
  return ONBOARDING_PHASES.flatMap((definition) => {
    const saved = forms[String(definition.phase)];
    if (!saved) return [];
    const sections = definition.sections.flatMap((entry) => {
      const record = saved.sections?.find((item) => Number(item.index) === entry.index);
      if (!record?.savedAt && !record?.completedAt) return [];
      const fields = entry.fields.filter((item) => Object.hasOwn(saved.answers || {}, item.name) && isFieldApplicable(item, saved.answers, context)).map((item) => ({ key: item.name, label: item.label, value: formatOnboardingAnswer(item, saved.answers[item.name]) }));
      if (definition.phase === 6) for (const document of source.uploads || []) fields.push({ key: `document:${document.id}`, label: document.name || "Document", value: `${document.category || "Document"} · ${document.sizeBytes ?? "—"} bytes`, url: document.url });
      const state = progress.sections[String(definition.phase)][entry.index];
      return [{ id: `${definition.phase}:${entry.index}`, index: entry.index, title: entry.title, status: state.status, savedAt: record.savedAt, updatedAt: record.savedAt, completedAt: state.completedAt, fields }];
    });
    const completed = progress.completedSteps.includes(definition.phase);
    return sections.length ? [{ phase: definition.phase, name: definition.name, completed, completedAt: completed ? saved.completedAt : null, totalSections: definition.sections.length, sections }] : [];
  });
}

export function formatOnboardingAnswer(definition, value) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (definition.type === "radio" && ["yes", "no"].includes(value)) return value === "yes" ? "Yes" : "No";
  if (definition.name === "investmentService.type") return { discretionary: "Discretionary", execution_only: "Execution only" }[value] || value;
  if (definition.name.startsWith("fp.knowledge.")) return { none: "None", low: "Low (< 1 year)", medium: "Medium (1–5 years)", high: "High (> 5 years)" }[value] || value;
  if (definition.name === "fp.proposedPercent") return { "<25": "Less than 25%", "25-50": "Between 25% and 50%", "50-75": "Between 50% and 75%", ">75": "More than 75%" }[value] || value;
  return value;
}
