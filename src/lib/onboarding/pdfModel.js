import { ONBOARDING_PHASES, formatOnboardingAnswer, isFieldApplicable, isJointAnswers } from "./contract";
import { getFormExplanations, getFormFieldPresentation } from "./formExplanations";

// The completed document is derived exclusively from one saved snapshot. This
// presentation model neither validates, changes nor totals the recorded answers.
const clean = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
const hasAnswer = (value) => typeof value === "boolean" || typeof value === "number"
  || (typeof value === "string" && value.trim().length > 0) || (Array.isArray(value) && value.length > 0);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const shortLabel = (label) => label.replace(/^(?:Account Holder|Adviser) \d+\s*[—–]\s*/, "");

export function formatPdfMoney(value) {
  const source = clean(value).trim();
  // Work on decimal strings, never Number: large values and trailing precision
  // are part of the persisted response. A missing currency is not inferred.
  const match = source.match(/^(?:([A-Za-z]{3})\s*)?(\d[\d,]*)(\.\d+)?(?:\s*([A-Za-z]{3}))?$/);
  if (!match || (match[1] && match[4])) return source;
  const amount = match[2].replaceAll(",", "").replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (match[3] || "");
  const currency = match[1] || match[4];
  return currency ? `${currency.toUpperCase()} ${amount}` : `${amount} (currency unspecified)`;
}

const narrativeNames = new Set([
  "investmentService.subAccounts", "fp.regulatedDetails", "fp.financialEntity", "fp.directorships",
  "fp.mortgageDetails", "fp.restrictions", "fp.dependentNames", "fp.dependentReason", "docs.notes",
]);
const nodeType = (definition) => definition.name.endsWith(".signature") ? "signature"
  : definition.type === "checkbox" ? "boolean" : definition.type === "radio" ? "choice"
    : definition.type === "money" ? "money" : narrativeNames.has(definition.name) || definition.name.endsWith(".reportsNotes") ? "narrative" : "text";

function answerMaps(snapshot) {
  return Object.fromEntries((snapshot.phases || []).map((record) => [Number(record.phase),
    Object.fromEntries((record.answers || []).map((entry) => [entry.name, entry.value]))]));
}

// The current entry contract has two holder/adviser slots and two nationalities.
// Recognised additional recorded repeater keys can use the same presentation
// template without narrowing columns or changing the entry contract itself.
function definitionsFor(answers) {
  const definitions = ONBOARDING_PHASES.flatMap((phase) => phase.sections.flatMap((section) => section.fields.map((definition) => ({
    ...definition, phase: phase.phase, section: section.index,
    ...(/^holder\d+\.nci\.primary\d+$/.test(definition.name) ? { nciRow: Number(definition.name.match(/(\d+)$/)[1]) } : {}),
  }))));
  const additionalHolders = new Set(), additionalAdvisers = new Set(), additionalNci = new Map();
  for (const records of Object.values(answers)) for (const name of Object.keys(records)) {
    const holder = name.match(/^holder(\d+)\./) || name.match(/^signature\.holder(\d+)\./) || name.match(/\.h(\d+)(?:\.|$)/);
    const adviser = name.match(/^adviser(\d+)\./), nci = name.match(/^holder(\d+)\.nci\.(?:nationality|nci|primary)(\d+)$/);
    if (holder && Number(holder[1]) > 2) additionalHolders.add(Number(holder[1]));
    if (adviser && Number(adviser[1]) > 2) additionalAdvisers.add(Number(adviser[1]));
    if (nci && Number(nci[2]) > 2) additionalNci.set(`${nci[1]}:${nci[2]}`, [Number(nci[1]), Number(nci[2])]);
  }
  const withNumber = (source, number, adviser = false) => {
    const replace = (text) => adviser ? text.replace(/^adviser1\./, `adviser${number}.`)
      : text.replace(/^holder1\./, `holder${number}.`).replace(/^signature\.holder1\./, `signature.holder${number}.`).replace(/\.h1(?=\.|$)/, `.h${number}`);
    return { ...source, name: replace(source.name), label: source.label.replace(/(Account Holder|Adviser) 1/, `$1 ${number}`),
      ...(adviser ? { adviser: number } : { holder: number }),
      ...(source.when ? { when: { ...source.when, field: replace(source.when.field) } } : {}),
    };
  };
  const holderTemplates = definitions.filter((definition) => definition.holder === 1);
  const adviserTemplates = definitions.filter((definition) => definition.adviser === 1);
  for (const number of [...additionalHolders].sort((a, b) => a - b)) definitions.push(...holderTemplates.map((source) => withNumber(source, number)));
  for (const number of [...additionalAdvisers].sort((a, b) => a - b)) definitions.push(...adviserTemplates.map((source) => withNumber(source, number, true)));
  for (const [holder, row] of additionalNci.values()) {
    const templates = definitions.filter((definition) => definition.holder === holder && definition.nciRow === 1);
    definitions.push(...templates.map((source) => ({ ...source, name: source.name.replace(/1$/, String(row)),
      label: source.label.replace(/1$/, String(row)), nciRow: row })));
  }
  return definitions;
}

export function buildOnboardingPdfModel({ profile = {}, snapshot = {}, person = {} } = {}) {
  if (!snapshot?.submittedAt || !Array.isArray(snapshot.phases)
    || !ONBOARDING_PHASES.every(({ phase }) => snapshot.phases.some((entry) => Number(entry.phase) === phase && entry.completedAt && Array.isArray(entry.answers)))) {
    throw new Error("A complete submitted onboarding snapshot is required to create the filled form.");
  }
  if (!Number.isFinite(new Date(snapshot.submittedAt).getTime())) throw new Error("The submitted onboarding date is invalid.");
  const answers = answerMaps(snapshot), first = answers[1] || {}, companyName = clean(profile.companyName || "");
  const joint = isJointAnswers(first);
  const definitions = definitionsFor(answers);
  const holderNumbers = new Set([1, ...(joint ? [2] : [])]);
  for (const records of Object.values(answers)) for (const [name, value] of Object.entries(records)) {
    const match = name.match(/^holder(\d+)\./) || name.match(/^signature\.holder(\d+)\./);
    if (match && hasAnswer(value)) holderNumbers.add(Number(match[1]));
  }
  const holders = [...holderNumbers].sort((a, b) => a - b);
  const fields = definitions.map((source) => {
    const records = answers[source.phase] || {};
    let applicable = isFieldApplicable(source, records, { isJoint: joint });
    if (source.holder && !holderNumbers.has(source.holder)) applicable = false;
    if (source.nciRow > 1 && !["nationality", "nci"].some((prefix) => hasAnswer(records[`holder${source.holder}.nci.${prefix}${source.nciRow}`]))) applicable = false;
    const presentation = getFormFieldPresentation(source.name, { companyName });
    const definition = { ...source, ...presentation };
    const value = Object.hasOwn(records, source.name) ? clone(records[source.name]) : null;
    const answered = Object.hasOwn(records, source.name) && hasAnswer(value);
    let display = "Unanswered";
    if (!applicable) display = "Not applicable";
    else if (answered) {
      if (source.type === "money") display = formatPdfMoney(value);
      else if (Array.isArray(value)) display = value.map((entry) => clean(definition.optionLabels?.[entry] || formatOnboardingAnswer(definition, entry))).join("; ");
      else display = clean(definition.optionLabels?.[value] || formatOnboardingAnswer(definition, value));
    }
    return { id: source.name, name: source.name, label: definition.label, type: Array.isArray(value) ? "multi-choice" : nodeType(source),
      value, display, applicable, answered, phase: source.phase, section: source.section, holder: source.holder,
      adviser: source.adviser, nciRow: source.nciRow };
  });
  const byName = new Map(fields.map((field) => [field.name, field]));
  const used = new Set();
  const get = (name, label) => {
    const node = byName.get(name);
    if (!node) return null;
    used.add(name);
    return { ...node, label: label || shortLabel(node.label) };
  };
  const combined = (names, label) => {
    const parts = names.map((name) => get(name)).filter(Boolean);
    if (!parts.length) return null;
    const displays = parts.map((field) => field.display);
    return { ...parts[0], label, fieldIds: parts.map((field) => field.id),
      value: parts.map((field) => field.value), applicable: parts.some((field) => field.applicable),
      answered: parts.every((field) => field.answered),
      display: displays.every((value) => value === displays[0]) ? displays[0] : displays.join(" / ") };
  };
  const section = (id, title, subtitle, phase, blocks) => ({ id, title, subtitle, phase, blocks });
  const heading = (id, title) => ({ type: "heading", id, title });
  const row = (names, widths) => ({ type: "fieldRow", fields: names.map((entry) => Array.isArray(entry) ? get(...entry) : get(entry)).filter(Boolean), ...(widths ? { widths } : {}) });
  const paragraph = (phase, index, id) => {
    const block = getFormExplanations(phase, index, { companyName }).find((entry) => entry.id === id);
    if (!block) throw new Error(`Missing completed-form explanation: ${id}`);
    return { ...block, type: "paragraph", phase, section: index };
  };
  const textCell = (text, extra = {}) => ({ text: clean(text), ...extra });
  const fieldCell = (name) => {
    const field = get(name);
    return field ? { text: field.display, fieldIds: [name] } : { text: "Unanswered", fieldIds: [] };
  };
  const table = (id, headers, widths, rows) => ({ type: "table", id, headers, widths, rows });
  function moneyTable(id, prefix, title) {
    const source = fields.filter((field) => field.name.startsWith(`${prefix}.`));
    const categories = [...new Set(source.map((field) => field.name.slice(prefix.length + 1).replace(/\.(?:h\d+|joint)$/, "")))];
    const columns = [...holders.map((number) => `h${number}`), ...(joint || source.some((field) => field.name.endsWith(".joint") && field.answered) ? ["joint"] : [])];
    const rows = categories.map((key) => {
      const caption = source.find((field) => field.name === `${prefix}.${key}.h1`)?.label.replace(/\s*—\s*First Account Holder$/, "") || key;
      return { id: `${prefix}.${key}`, cells: [textCell(caption), ...columns.map((column) => fieldCell(`${prefix}.${key}.${column}`))] };
    });
    return [heading(`${id}-heading`, title), table(id, ["Item", ...columns.map((column) => column === "joint" ? "Joint" : `Holder ${column.slice(1)}`)], [2, ...columns.map(() => 1.15)], rows)];
  }
  const sections = [];
  const personal = [];
  for (const n of holders) {
    const prefix = `holder${n}`;
    personal.push(heading(`holder-${n}`, `Account holder ${n}`),
      row([`${prefix}.title`, `${prefix}.forenames`, `${prefix}.surname`], [0.6, 1.3, 1.3]),
      row([`${prefix}.address`, `${prefix}.postcode`], [3, 1]),
      row([`${prefix}.dob`, `${prefix}.nationality`, [`${prefix}.country`, "Country of residence"]], [1, 1.2, 1.2]),
      row([`${prefix}.homeTel`, `${prefix}.mobile`]),
      row([`${prefix}.email`, `${prefix}.nino`], [1.8, 1]),
      { type: "fieldRow", fields: [get(`${prefix}.domicile`, "Domicile"), get(`${prefix}.civilStatus`),
        combined([`${prefix}.spouseName`, `${prefix}.spouseTel`], "Spouse name / telephone")].filter(Boolean), widths: [1, 1, 1.7] });
  }
  personal.push(paragraph(1, 0, "applicant-information-sharing"));
  sections.push(section("personal-details", "Personal details", "Account holder information", 1, personal));

  const nciRows = [];
  for (const n of holders) {
    const nciNumbers = [...new Set(fields.filter((field) => field.name.startsWith(`holder${n}.nci.`) && field.nciRow && field.applicable).map((field) => field.nciRow))].sort((a, b) => a - b);
    for (const number of nciNumbers) nciRows.push({ id: `nci-${n}-${number}`, cells: [textCell(n), fieldCell(`holder${n}.nci.nationality${number}`), fieldCell(`holder${n}.nci.nci${number}`), fieldCell(`holder${n}.nci.primary${number}`)] });
  }
  const usKeys = ["isUsPerson", "bornInUs", "greenCard", "usResident"];
  const usRows = usKeys.map((key) => ({ id: `nonUs.${key}`, cells: [textCell(shortLabel(byName.get(`nonUs.${key}.h1`).label)), ...holders.map((n) => fieldCell(`nonUs.${key}.h${n}`))] }));
  sections.push(section("identity-services", "Identity & investment services", "National identifiers, US status and account preferences", 1, [
    heading("nci-heading", "National Client Identifier (NCI)"), paragraph(1, 1, "nci-instructions"),
    table("nci", ["Holder", "Nationality", "National Client Identifier", "Primary nationality"], [0.55, 1.25, 1.7, 1], nciRows),
    heading("non-us-heading", "Non-US Person Status Declaration"),
    table("non-us", ["Question", ...holders.map((n) => `Holder ${n}`)], [4.8, ...holders.map(() => 0.8)], usRows),
    paragraph(1, 2, "non-us-change-of-status"),
    heading("investment-services-heading", "Investment services"), row([["investmentService.type", "Investment service selected"]]),
    row([["investmentService.baseCurrency", "Base currency"], ["investmentService.hasIncome", "Specific income requirements?"]]),
    row([["investmentService.withdrawalFrequency", "Withdrawal frequency"]]),
    row([["investmentService.subAccounts", "Additional sub-accounts"]]),
  ]));

  const advisers = [...new Set(fields.filter((field) => field.adviser && field.applicable).map((field) => field.adviser))].sort((a, b) => a - b);
  const adviserBlocks = [heading("external-advisers-heading", "External advisers"), paragraph(1, 4, "external-adviser-instructions")];
  const adviserKeys = ["fullName", "company", "address", "telephone", "email", "canDiscuss", "canReceiveReports", "reportsNotes"];
  const adviserLabels = ["Full name", "Company", "Business address", "Telephone", "Email address", `Discuss your account with ${companyName || "the Firm"}?`, "Receive information or reports relating to your account?", "Information / reports that may be shared"];
  if (advisers.length > 0 && advisers.length <= 2) adviserBlocks.push(table("advisers", ["Detail", ...advisers.map((n) => `Adviser ${n}`)], [1.2, ...advisers.map(() => 1.8)], adviserKeys.map((key, index) => ({ id: `adviser-${key}`, cells: [textCell(adviserLabels[index]), ...advisers.map((n) => fieldCell(`adviser${n}.${key}`))] }))));
  else if (advisers.length > 2) for (const n of advisers) {
    adviserBlocks.push(heading(`adviser-${n}-heading`, `Adviser ${n}`));
    for (let index = 0; index < adviserKeys.length; index++) adviserBlocks.push(row([[`adviser${n}.${adviserKeys[index]}`, adviserLabels[index]]]));
  } else adviserBlocks.push({ type: "paragraph", id: "no-external-advisers", text: "No external adviser details recorded.", phase: 1, section: 4 });
  adviserBlocks.push(heading("communications-heading", "Daily News Wrap-Up"), row(["dailyNewsWrapUp"]),
    ...moneyTable("source-of-wealth", "sow", "Source of wealth"), paragraph(2, 0, "wealth-other-examples"));
  sections.push(section("advisers-wealth", "Advisers & source of wealth", "External advisers, communications and wealth sources", 2, adviserBlocks));

  const financial = [paragraph(3, null, "financial-profile-suitability"), paragraph(3, null, "financial-profile-accuracy"), paragraph(3, null, "financial-profile-changes"),
    heading("portfolio-purpose-heading", "Purpose of the portfolio"), row(["fp.purpose"]), heading("employment-heading", "Employment & professional status")];
  for (const n of holders) financial.push(row([[`fp.employment.h${n}`, `Holder ${n} — Employment status`], [`fp.employment.h${n}.otherText`, `Holder ${n} — Other employment details`]]));
  financial.push(row(["fp.regulated"]), row(["fp.regulatedDetails"]), row(["fp.financialEntity"]), row(["fp.directorships"]), ...moneyTable("assets", "fp.assets", "Assets"));
  sections.push(section("financial-profile", "Financial profile", "Employment, portfolio purpose and assets", 3, financial));

  sections.push(section("liabilities-investment-income", "Liabilities, investment & income", "Borrowings, proposed investment and annual income", 3, [
    ...moneyTable("liabilities", "fp.liabilities", "Liabilities"), row(["fp.mortgageDetails"]),
    heading("net-worth-heading", "Net worth & proposed investment"), row(["fp.netWorth", "fp.proposedValue"]), row(["fp.proposedPercent"]), row(["fp.restrictions"]),
    ...moneyTable("annual-income", "fp.income", "Annual income"),
  ]));

  const knowledge = fields.filter((field) => field.name.startsWith("fp.knowledge.h1."));
  sections.push(section("expenditure-experience", "Expenditure & experience", "Dependents and investment knowledge", 3, [
    ...moneyTable("annual-expenditure", "fp.expenditure", "Annual expenditure"),
    heading("dependents-heading", "Financial dependents"), row(["fp.hasDependents"]), row(["fp.dependentNames"]), row(["fp.dependentReason"]), row(["fp.dependentIndependenceDate"]),
    heading("knowledge-heading", "Knowledge & experience"),
    { type: "paragraph", id: "knowledge-experience-scale", text: "Experience scale: None; Low (< 1 year); Medium (1–5 years); High (> 5 years).", phase: 3, section: 8 },
    table("knowledge-experience", ["Investment type", ...holders.map((n) => `Holder ${n}`)], [2.1, ...holders.map(() => 1.3)], knowledge.map((field) => ({ id: field.name.replace(".h1.", "."), cells: [textCell(shortLabel(field.label)), ...holders.map((n) => fieldCell(field.name.replace(".h1.", `.h${n}.`)))] }))),
  ]));

  sections.push(section("risk-strategy", "Risk profile & strategy", "Questionnaire and preferred investment strategy", 4, [
    ...(joint ? [paragraph(4, 0, "joint-risk-instructions")] : []),
    ...Array.from({ length: 6 }, (_, index) => ({ type: "question", id: `risk-question-${index + 1}`, field: get(`risk.q${index + 1}`) })),
    heading("strategy-heading", "Investment strategy"), paragraph(4, 1, "recommended-strategy-instructions"), row(["risk.proceedRecommended"]), row(["risk.overrideProfile"]),
  ]));

  const warnings = getFormExplanations(4, 2, { companyName }).find((entry) => entry.id === "non-standard-product-warnings");
  const products = fields.filter((field) => /^risk\.product\.[^.]+\.h1$/.test(field.name));
  const opennessRows = [];
  for (let index = 0; index < holders.length; index += 2) opennessRows.push(row(holders.slice(index, index + 2)
    .map((n) => [`risk.nonStandardOpen.h${n}`, `Holder ${n} — I am open to using non-standard investments.`])));
  sections.push(section("non-standard-investments", "Non-standard investments", "Product selections and risk warnings", 4, [
    paragraph(4, 2, "non-standard-risk-consent"), ...opennessRows,
    table("non-standard-products", ["Product", "Risk warnings", ...holders.map((n) => `Holder ${n}`)], [1.5, 3.2, ...holders.map(() => 0.55)], products.map((field, index) => ({
      id: field.name.replace(/\.h1$/, ""), cells: [textCell(warnings.rows[index][0]), textCell(warnings.rows[index][1]), ...holders.map((n) => fieldCell(field.name.replace(/\.h1$/, `.h${n}`)))],
    }))),
  ]));

  const signatures = [paragraph(5, 0, "signature-agreement"), paragraph(5, 0, "beneficial-owner-confirmation")];
  for (const n of holders) signatures.push({ type: "signature", id: `signature-holder-${n}`, holder: n, title: `Account holder ${n}`, representation: "typed",
    note: "Signature recorded as typed text.", fields: [get(`signature.holder${n}.signature`, "Signature (typed text)"), get(`signature.holder${n}.name`, "Printed name"), get(`signature.holder${n}.date`, "Date")].filter(Boolean) });
  sections.push(section("declarations-signatures", "Declarations & signatures", "Agreement and account-holder signature records", 5, signatures));

  const documents = (snapshot.documents || []).map((document, index) => {
    // Names and recorded states are safe document content. Private provider IDs,
    // local paths, signed URLs and access credentials are never copied here.
    const node = { id: `document.${index}`, name: `document.${index}`, label: clean(document.category || "Document"), type: "attachment",
      value: clean(document.name || "Unnamed document"), display: clean(document.name || "Unnamed document"), applicable: true, answered: true, phase: 6, section: 0 };
    fields.push(node);used.add(node.id);
    const states = ["Submitted", ...(document.reviewedAt ? ["Reviewed"] : []), ...(document.verifiedAt ? ["Verified"] : [])];
    return { id: node.id, cells: [textCell(node.label), { text: node.display, fieldIds: [node.id] }, textCell(states.join(" / "))] };
  });
  sections.push(section("documentation-checklist", "Documentation checklist", "Certification requirements and submitted documents", 6, [
    paragraph(6, 0, "documentation-certification-instructions"), row(["docs.passport"]), row(["docs.utilityBill"]), row(["docs.notes"]),
    heading("document-register-heading", "Submitted document register"),
    ...(documents.length ? [table("document-register", ["Category", "File name", "Recorded state"], [1.2, 2.3, 1], documents)] : [{ type: "paragraph", id: "no-submitted-documents", text: "No submitted documents recorded in this snapshot.", phase: 6, section: 0 }]),
  ]));

  // A future schema extension must be visible rather than silently dropped.
  // Recognised unmapped applicable fields retain their owning phase section.
  for (const field of fields) if (field.applicable && !used.has(field.name)) {
    const target = sections.find((entry) => entry.phase === field.phase) || sections.at(-1);
    target.blocks.push(row([field.name]));
  }
  return { title: "Client Onboarding Form", clientName: clean(person.fullName || person.username || "Client"), companyName,
    submittedAt: snapshot.submittedAt || null, timezone: "UTC", fields, sections, holders };
}
