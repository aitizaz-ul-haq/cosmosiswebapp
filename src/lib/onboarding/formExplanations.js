// English explanatory content displayed by the six individual onboarding phases.
// This supplements contract.js, whose labels are intentionally shorter for saved
// submission views. Keep the source mappings and source-parity checks current when
// phase copy changes; no saved answers, account data or HTML belong in this module.
export const FORM_EXPLANATION_SOURCES = Object.freeze({
  1: "src/app/dashboard/components/dashboardshell/pages/onboarding/phases/Phase1PersonalDetails.js",
  2: "src/app/dashboard/components/dashboardshell/pages/onboarding/phases/Phase2SourceOfWealth.js",
  3: "src/app/dashboard/components/dashboardshell/pages/onboarding/phases/Phase3FinancialProfile.js",
  4: "src/app/dashboard/components/dashboardshell/pages/onboarding/phases/Phase4RiskProfile.js",
  5: "src/app/dashboard/components/dashboardshell/pages/onboarding/phases/Phase5Signature.js",
  6: "src/app/dashboard/components/dashboardshell/pages/onboarding/phases/Phase6DocumentationChecklist.js",
});

const HOLDER_GUIDANCE = [
  ["Title", "Your personal title or salutation (Mr, Mrs, Ms, Miss, Dr, etc.).", "e.g. Mr, Mrs, Ms, Dr"],
  ["Forename(s)", "Your first name(s) exactly as they appear on your passport or ID.", "e.g. John Michael"],
  ["Surname(s)", "Your family name / last name as shown on official documents.", "e.g. Smith"],
  ["Residential Address", "Your current full home address. Do not use a PO box.", "House number, street, town/city"],
  ["Postcode", "The postal / ZIP code for your residential address.", "e.g. SW1A 1AA"],
  ["Date of Birth", "Your date of birth as shown on your passport or ID.", ""],
  ["Nationality", "Select the country of your nationality. Start typing to search.", "Search your nationality…"],
  ["Country", "Select the country where you currently reside.", "Search your country of residence…"],
  ["Home Telephone", "Your landline number. Only digits and a leading + are allowed.", "e.g. +44 20 7946 0958"],
  ["Mobile", "Your mobile number. Only digits and a leading + are allowed.", "e.g. +44 7700 900123"],
  ["Email Address", "A valid email address we can use to contact you.", "e.g. name@example.com"],
  ["National Insurance Number", "Your National Insurance / tax reference number.", "e.g. QQ 12 34 56 C"],
  ["Where are you domiciled", "The country you regard as your permanent home for tax purposes.", "e.g. United Kingdom"],
  ["Civil Status", "Your current marital or civil partnership status.", ""],
  ["If married, name of spouse", "Full name of your spouse or civil partner, if applicable.", "e.g. Jane Smith"],
  ["Spouse's tel no", "Contact number for your spouse. Only digits and a leading + are allowed.", "e.g. +44 7700 900456"],
];
const ADVISER_GUIDANCE = [
  ["Full Name", "Full name of your external adviser.", "e.g. Jane Doe"],
  ["Company", "The firm or company your adviser works for.", "e.g. Doe Financial Advisers Ltd"],
  ["Address", "The business address of your adviser.", "Company address"],
  ["Telephone", "Adviser's contact number. Only digits and a leading + are allowed.", "e.g. +44 20 7946 0000"],
  ["Email Address", "A valid email address for your adviser.", "e.g. adviser@example.com"],
  ["If Yes, please specify", "", "Describe what information or reports may be shared"],
];
const MONEY_HEADERS = ["Item", "First Account Holder", "Second Account Holder", "Joint"];
const KNOWLEDGE_LEVELS = ["None", "Low (< 1 year)", "Medium (1–5 years)", "High (> 5 years)"];
const NON_STANDARD_PRODUCTS = [
  ["Structured Products", "Customised investments linked to market indices or asset classes (e.g., equities, commodities, currencies). Some offer capital protection, but others may expose you to full market risk. Liquidity can vary."],
  ["Private Equity & Limited Partnerships", "Investments in private companies via specialist funds. These may use leverage, have long lock-up periods, and involve complex legal and tax considerations."],
  ["Derivatives & Warrants", "Financial instruments whose value is based on an underlying asset (e.g., equities, currencies). Used for hedging or speculation. Some may carry the risk of losing more than your initial investment."],
  ["Enterprise Investment Schemes (EISs)", "Direct investments in small, unlisted UK companies with potential tax advantages. These are high-risk and may be illiquid. Tax advice is recommended before investing."],
  ["Venture Capital Trusts (VCTs)", "Professionally managed funds that invest in small, unlisted UK companies. VCTs offer tax benefits but may involve longer lock-up periods and higher risk."],
  ["Unregulated or Unrecognised Collective Investment Schemes", "These funds are not authorised or recognised by the FCA and are not promoted to the general public. They may carry higher risks and limited investor protections."],
  ["Unlisted Property / Real Estate & Limited Partnerships", "Investments may include direct property holdings or property-related funds. These can be illiquid and may involve complex structures or derivatives."],
  ["Unlisted Hedge Funds", "These funds may use leverage and complex strategies. They can be volatile and are often subject to long lock-up periods and limited transparency."],
];

const paragraph = (id, text, position = "before") => ({ id, type: "paragraph", position, text });
const table = (id, headers, rows = [], position = "before") => ({ id, type: "table", position, headers, rows });
const moneyLegend = (id) => [table(id, MONEY_HEADERS), paragraph(`${id}-format`, "Amount + currency")];

const EXPLANATIONS = {
  1: {
    0: [
      table("holder-field-guidance", ["Field", "Guidance", "Example / format"], HOLDER_GUIDANCE),
      paragraph("applicant-information-sharing", "Each named applicant will be authorised to access information relating to all other applicants under this agreement, including portfolio valuations, transaction history, and {companyName} and Custodian reporting, unless any applicant notifies {companyName} in writing that they do not wish such access to be granted.", "after"),
    ],
    1: [
      paragraph("nci-instructions", "We need to record your national client identifier. If more than one nationality, please record the relevant national identifier for each nationality. If you are a UK national, please enter your passport number."),
      { id: "nci-holder-headings", type: "list", position: "before", items: ["Account Holder 1 – Nationalities", "Account Holder 2 – Nationalities"] },
      table("nci-table-legend", ["#", "Nationality", "National Client Identifier (per NCI table)", "Primary Nationality"]),
    ],
    2: [
      table("non-us-table-legend", ["Question", "Account Holder 1", "Account Holder 2"]),
      paragraph("non-us-change-of-status", "Change of Status as Non-US Person. You agree to promptly inform {companyName} if your status as a Non-US Person in accordance with the above definitions were to change and you were to become a US Person.", "after"),
    ],
    3: [
      paragraph("investment-service-instructions", "Please indicate the investment service you want for your account(s)."),
      table("investment-service-field-guidance", ["Field", "Example / format"], [
        ["Additional sub-accounts (please provide relevant information)", "List any additional sub-accounts and relevant details"],
        ["If yes, what frequency would you like your withdrawal?", "e.g. Monthly, Quarterly, Annually and the amount"],
      ]),
    ],
    4: [
      paragraph("external-adviser-instructions", "If you have any external advisers (financial advisers, accountants, or solicitors) involved in your affairs, please provide their details below."),
      table("adviser-field-guidance", ["Field", "Guidance", "Example / format"], ADVISER_GUIDANCE),
    ],
    5: [],
  },
  2: {
    0: [
      paragraph("wealth-instructions", "Please provide information for each individual, and for wealth that has been generated jointly. Please specify the currency of each entry."),
      table("wealth-table-legend", ["Source", "First Account Holder", "Second Account Holder", "Joint"]),
      paragraph("wealth-amount-format", "Amount + currency"),
      paragraph("wealth-other-examples", "Other (Distribution from Trust, Life Insurance, Divorce, Lottery win)"),
    ],
  },
  3: {
    phase: [
      paragraph("financial-profile-suitability", "This section enables us to determine whether the service we provide is suitable for you. The assessment of suitability is carried out to ensure that we act in your best interests."),
      paragraph("financial-profile-accuracy", "Please ensure that all information provided is complete, accurate, and up to date. Failure to do so may result in investments being made that are not appropriate for your needs or objectives."),
      paragraph("financial-profile-changes", "You must notify us promptly if your circumstances change in a way that affects the information supplied below."),
    ],
    0: [],
    1: [table("employment-holder-legend", ["First Account Holder", "Second Account Holder"]), paragraph("employment-other-instructions", "Please specify")],
    2: [paragraph("assets-instructions", "Tell us about your assets. Please specify the currency of each entry."), ...moneyLegend("assets-table-legend")],
    3: moneyLegend("liabilities-table-legend"),
    4: [],
    5: [paragraph("income-instructions", "Tell us about your annual income. Please specify the currency of each entry."), ...moneyLegend("income-table-legend")],
    6: moneyLegend("expenditure-table-legend"),
    7: [],
    8: [
      paragraph("knowledge-instructions", "Please indicate the extent of your knowledge and experience of the following types of investments."),
      table("knowledge-holder-legend", ["First Account Holder", "Second Account Holder"]),
      table("knowledge-level-legend", ["Type of Investment", ...KNOWLEDGE_LEVELS]),
    ],
  },
  4: {
    0: [paragraph("joint-risk-instructions", "In case of joint accounts, please provide answers considering the individual circumstances of all account holders.")],
    1: [paragraph("recommended-strategy-instructions", "Based on your answers to the Risk Questionnaire an appropriate investment strategy has been suggested. Risk profiles: Conservative (6–10), Balanced (11–15), Steady Growth (16–20), Equity (21–24).")],
    2: [
      paragraph("non-standard-risk-consent", "Each authorised signatory must indicate whether they are open to using non-standard investments, and confirm that {companyName} may discuss these products with you and that you have read the corresponding risk warnings."),
      table("non-standard-holder-legend", ["Product", "Account Holder 1", "Account Holder 2"]),
      table("non-standard-product-warnings", ["Product", "Risk warnings"], NON_STANDARD_PRODUCTS),
    ],
  },
  5: {
    0: [
      paragraph("signature-agreement", "Our agreement with you comprises this document, the Terms of Business, Engagement Letter and any other ancillary documents. You have been classified by us as a retail customer for all transactions, unless we have agreed in writing that you are a professional investor for specific investments. You agree that {companyName} will rely on the information given in this form, and you appoint {companyName} to manage your account(s) in accordance with the instructions you have given. You agree to notify {companyName} of any significant changes to your circumstances which may affect the management of your account(s)."),
      paragraph("beneficial-owner-confirmation", "I/We confirm that I am/we are the beneficial owners of the assets in the account(s)."),
    ],
  },
  6: {
    0: [paragraph("documentation-certification-instructions", "To fulfil our regulatory requirements please provide us with the following documents. All documentation and certification must be in English. All references to “certified” require each copy document to be certified as an accurate and true copy of the original by an independent certifier (e.g. a banker, notary public, solicitor, regulated accountant, regulated bank or financial institution, government department, embassy or consulate). Self-certification is not permitted. Certified copies must be clear, signed, dated, with the certifier’s printed name and full contact details.")],
  },
};

// Exact full UI wording where the saved-answer contract uses a shorter caption.
const FIELD_PRESENTATION = {
  "investmentService.type": { optionLabels: {
    discretionary: "Discretionary – We will manage your account(s) at our complete discretion and select investments we deem appropriate given your risk profile and any specific restrictions.",
    execution_only: "Execution only – You make your own investment decisions and we execute those instructions.",
  } },
  "dailyNewsWrapUp": { label: "Please tick if you wish to be added to our email distribution list to receive our Daily News Wrap-Up. You can unsubscribe at any time via the link at the bottom of the email." },
  "fp.regulated": { label: "Are you licensed, authorised or otherwise regulated by any governmental regulatory authority, or employed by an entity which is licensed, authorised or regulated?" },
  "fp.financialEntity": { label: "If you work in the financial services sector, please specify the name of the entity you are employed by." },
  "fp.mortgageDetails": { label: "Please provide further detail on any mortgages here (i.e. redemption date, type, interest rate)." },
  "fp.proposedValue": { label: "What value are you proposing to invest with {companyName}?" },
  "fp.restrictions": { label: "If you wish to impose any investment restrictions to your account(s), please specify them below." },
  "risk.q1": { label: "1. How many years of investment experience do you have?" },
  "risk.q2": { label: "2. What is your investment time horizon?" },
  "risk.q3": { label: "3. Which range of annual returns would you find most acceptable for your portfolio?" },
  "risk.q4": { label: "4. If the value of your portfolio was to fall by 20% in a 12-month period, how would you react?" },
  "risk.q5": { label: "5. If the portfolio was to fall in value by the end of your time horizon, would this have a material impact on your standard of living or ability to meet commitments?" },
  "risk.q6": { label: "6. What is your view on how readily the investment portfolio can be converted to cash?" },
  "risk.overrideProfile": { label: "If you would prefer {companyName} to classify your risk profile differently, please select your preferred profile:" },
  ...Object.fromEntries([1, 2].map((number) => [`risk.nonStandardOpen.h${number}`, { label: `Account Holder ${number} – I am open to using non-standard investments.` }])),
  ...Object.fromEntries([1, 2].map((number) => [`adviser${number}.canDiscuss`, { label: `Adviser ${number} — Discuss your account with {companyName}?` }])),
};

// Treat the firm as literal text, including dollar signs/braces. A missing or
// non-string name uses the same fallback as the phase components.
function resolveCompanyText(value, companyName) {
  if (typeof value === "string") return value.replaceAll("{companyName}", () => companyName);
  if (Array.isArray(value)) return value.map((entry) => resolveCompanyText(entry, companyName));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, resolveCompanyText(entry, companyName)]));
  return value;
}
const firmName = (value) => typeof value === "string" && value.trim() ? value : "the Firm";

// sectionIndex is the contract's zero-based section.index; null selects content
// introducing the entire phase. Returned arrays/objects are independent copies.
export function getFormExplanations(phase, sectionIndex, { companyName } = {}) {
  const key = sectionIndex == null ? "phase" : String(sectionIndex);
  const entries = EXPLANATIONS[Number(phase)]?.[key] || [];
  return entries.map((entry) => ({ ...resolveCompanyText(entry, firmName(companyName)), source: FORM_EXPLANATION_SOURCES[Number(phase)] }));
}

// Only label/option text is returned here. Help text and placeholders are already
// included in the section explanation tables, outside the answer-card grid.
export function getFormFieldPresentation(name, { companyName } = {}) {
  return resolveCompanyText(FIELD_PRESENTATION[name] || {}, firmName(companyName));
}
