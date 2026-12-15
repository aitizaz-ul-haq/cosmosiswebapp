"use client";
import { OnboardingSection, AnswerInput } from "../FormAnswerContext";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import {
  SectionTitle,
  Note,
  Field,
  TextArea,
  ChoiceGroup,
  YesNo,
} from "../fields";

const ASSET_ROWS = [
  "Main Residence",
  "Other Properties",
  "Investments",
  "ISAs",
  "Onshore and Offshore Bonds",
  "Deposits",
  "Pensions",
  "Trusts",
];

const LIABILITY_ROWS = ["Main Residence", "Other Properties", "Loans", "Other"];

const INCOME_ROWS = [
  "Employment",
  "Pensions in payment",
  "Investments",
  "Income from trusts",
  "Income from rental properties",
  "Income from Onshore / Offshore bonds",
  "Other",
];

const EXPENDITURE_ROWS = [
  "Regular Outgoings",
  "Mortgages",
  "Loans",
  "School Fees",
  "Other",
];

const INVESTMENT_TYPES = [
  "Cash",
  "Debt and fixed interest",
  "Equities",
  "Managed Funds",
  "Derivatives and Structured Products",
  "Private Equity",
  "Commodities",
  "Alternative Investments",
];

const EMPLOYMENT_STATUS = ["Employed", "Self-Employed", "Retired", "Other"];

function slug(str) {
  return str.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
}

function MoneyTable({ prefix, rows }) {
  const { t: tUi } = useTranslation();
  return (
    <div className="onb-table-wrap">
      <table className="onb-table">
        <thead>
          <tr>
            <th style={{ minWidth: "170px" }}><UiText text={"Item"} /></th>
            <th><UiText text={"First Account Holder"} /></th>
            <th><UiText text={"Second Account Holder"} /></th>
            <th><UiText text={"Joint"} /></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = `${prefix}.${slug(row)}`;
            return (
              <tr key={row}>
                <td className="onb-row-label">{row}</td>
                <td>
                  <AnswerInput type="text" name={`${key}.h1`} placeholder={tUi("Amount + currency")} />
                </td>
                <td>
                  <AnswerInput type="text" name={`${key}.h2`} placeholder={tUi("Amount + currency")} />
                </td>
                <td>
                  <AnswerInput type="text" name={`${key}.joint`} placeholder={tUi("Amount + currency")} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function KnowledgeMatrix({ prefix, title }) {
  const levels = [
    { value: "none", label: "None" },
    { value: "low", label: "Low (< 1 year)" },
    { value: "medium", label: "Medium (1–5 years)" },
    { value: "high", label: "High (> 5 years)" },
  ];
  return (
    <>
      <span className="onb-label"><UiText text={title} /></span>
      <div className="onb-table-wrap onb-matrix-wrap">
        <table className="onb-table onb-matrix">
          <thead>
            <tr>
              <th style={{ minWidth: "170px" }}><UiText text={"Type of Investment"} /></th>
              {levels.map((l) => (
                <th key={l.value} className="center">
                  <UiText text={l.label} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {INVESTMENT_TYPES.map((type) => {
              const name = `${prefix}.${slug(type)}`;
              return (
                <tr key={type}>
                  <td className="onb-row-label">{type}</td>
                  {levels.map((l) => (
                    <td key={l.value} className="center">
                      <AnswerInput type="radio" name={name} value={l.value} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Phase3FinancialProfile({ companyName }) {
  const { t: tUi } = useTranslation();
  const firm = companyName || "the Firm";
  return (
    <div>
      <OnboardingSection index={0}>
        <Note><UiText text={"This section enables us to determine whether the service we provide is suitable for you. The assessment of suitability is carried out to ensure that we act in your best interests."} /></Note>
        <Note><UiText text={"Please ensure that all information provided is complete, accurate, and up to date. Failure to do so may result in investments being made that are not appropriate for your needs or objectives."} /></Note>
        <Note><UiText text={"You must notify us promptly if your circumstances change in a way that affects the information supplied below."} /></Note>

        <SectionTitle icon="target"><UiText text={"Purpose of the Portfolio"} /></SectionTitle>
        <div className="onb-holder-col onb-purpose-col">
          <ChoiceGroup
            name="fp.purpose"
            type="radio"
            stacked
            options={[
              "To preserve capital",
              "To grow capital",
              "To grow capital to meet future commitments",
              "To generate income to meet current requirements",
            ]}
          />
        </div>
      </OnboardingSection>
      <OnboardingSection index={1}>
        <SectionTitle icon="briefcase"><UiText text={"Employment Status"} /></SectionTitle>
        <div className="onb-grid-2 onb-grid-2-compact">
          <div className="onb-holder-col">
            <h4 className="onb-holder-title"><UiText text={"First Account Holder"} /></h4>
            <ChoiceGroup name="fp.employment.h1" stacked otherInput options={EMPLOYMENT_STATUS} />
          </div>
          <div className="onb-holder-col">
            <h4 className="onb-holder-title"><UiText text={"Second Account Holder"} /></h4>
            <ChoiceGroup name="fp.employment.h2" stacked otherInput options={EMPLOYMENT_STATUS} />
          </div>
        </div>

        <div className="onb-half-fields">
          <YesNo
            label="Are you licensed, authorised or otherwise regulated by any governmental regulatory authority, or employed by an entity which is licensed, authorised or regulated?"
            name="fp.regulated"
          />
          <TextArea label="Please provide details." name="fp.regulatedDetails" rows={5} />
          <Field
            label="If you work in the financial services sector, please specify the name of the entity you are employed by."
            name="fp.financialEntity"
          />
          <TextArea label="Please list any company directorships." name="fp.directorships" rows={5} />
        </div>
      </OnboardingSection>
      <OnboardingSection index={2}>
        <SectionTitle icon="home"><UiText text={"Assets"} /></SectionTitle>
        <Note><UiText text={"Tell us about your assets. Please specify the currency of each entry."} /></Note>
        <MoneyTable prefix="fp.assets" rows={ASSET_ROWS} />
      </OnboardingSection>
      <OnboardingSection index={3}>
        <SectionTitle icon="scale"><UiText text={"Liabilities"} /></SectionTitle>
        <MoneyTable prefix="fp.liabilities" rows={LIABILITY_ROWS} />
        <div className="onb-textarea-70">
          <TextArea
            label="Please provide further detail on any mortgages here (i.e. redemption date, type, interest rate)."
            name="fp.mortgageDetails"
            rows={6}
          />
        </div>
      </OnboardingSection>
      <OnboardingSection index={4}>
        <SectionTitle icon="trendUp"><UiText text={"Net Worth & Proposed Investment"} /></SectionTitle>
        <div className="onb-networth-fields">
          <div className="onb-field-55">
            <Field label="What is your total net worth?" name="fp.netWorth" />
          </div>
          <div className="onb-field-55">
            <Field
              label={tUi("What value are you proposing to invest with {value0}?", { value0: firm })}
              name="fp.proposedValue"
            />
          </div>
          <ChoiceGroup
            label="What percentage of your total net worth does this make up?"
            name="fp.proposedPercent"
            options={[
              { value: "<25", label: "Less than 25%" },
              { value: "25-50", label: "Between 25% and 50%" },
              { value: "50-75", label: "Between 50% and 75%" },
              { value: ">75", label: "More than 75%" },
            ]}
          />
          <div className="onb-textarea-55">
            <TextArea
              label="If you wish to impose any investment restrictions to your account(s), please specify them below."
              name="fp.restrictions"
              rows={6}
            />
          </div>
        </div>
      </OnboardingSection>
      <OnboardingSection index={5}>
        <SectionTitle icon="wallet"><UiText text={"Annual Income"} /></SectionTitle>
        <Note><UiText text={"Tell us about your annual income. Please specify the currency of each entry."} /></Note>
        <MoneyTable prefix="fp.income" rows={INCOME_ROWS} />
      </OnboardingSection>
      <OnboardingSection index={6}>
        <SectionTitle icon="chart"><UiText text={"Annual Expenditure"} /></SectionTitle>
        <MoneyTable prefix="fp.expenditure" rows={EXPENDITURE_ROWS} />
      </OnboardingSection>
      <OnboardingSection index={7}>
        <SectionTitle icon="users"><UiText text={"Financial Dependents"} /></SectionTitle>
        <div className="onb-networth-fields">
          <YesNo label="Do you have any financial dependents?" name="fp.hasDependents" />
          <div className="onb-field-55">
            <Field label="Name(s)" name="fp.dependentNames" />
          </div>
          <div className="onb-textarea-55">
            <TextArea label="Reason for dependency" name="fp.dependentReason" rows={6} />
          </div>
          <div className="onb-field-55 onb-field-40">
            <Field
              label="Anticipated date of independence"
              name="fp.dependentIndependenceDate"
              type="date"
            />
          </div>
        </div>
      </OnboardingSection>
      <OnboardingSection index={8}>
        <SectionTitle icon="listCheck"><UiText text={"Knowledge & Experience"} /></SectionTitle>
        <Note><UiText text={"Please indicate the extent of your knowledge and experience of the following types of investments."} /></Note>
        <KnowledgeMatrix prefix="fp.knowledge.h1" title="First Account Holder" />
        <KnowledgeMatrix prefix="fp.knowledge.h2" title="Second Account Holder" />
      </OnboardingSection>
    </div>
  );
}
