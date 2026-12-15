"use client";
import { OnboardingSection, AnswerInput } from "../FormAnswerContext";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { SectionTitle, Note } from "../fields";

const ROWS = [
  { key: "employment", label: "Employment" },
  { key: "inheritanceGift", label: "Inheritance / Gift" },
  { key: "saleOfBusiness", label: "Sale of Business" },
  { key: "saleOfProperty", label: "Sale of Property" },
  {
    key: "other",
    label: "Other",
    sublabel: "(Distribution from Trust, Life Insurance, Divorce, Lottery win)",
  },
];

export default function Phase2SourceOfWealth() {
  const { t: tUi } = useTranslation();
  return (
    <div>
      <OnboardingSection index={0}>
        <SectionTitle icon="wallet"><UiText text={"Source of Wealth"} /></SectionTitle>
        <Note><UiText text={"Please provide information for each individual, and for wealth that has been generated jointly. Please specify the currency of each entry."} /></Note>
        <div className="onb-table-wrap">
          <table className="onb-table onb-table-equal">
            <thead>
              <tr>
                <th><UiText text={"Source"} /></th>
                <th><UiText text={"First Account Holder"} /></th>
                <th><UiText text={"Second Account Holder"} /></th>
                <th><UiText text={"Joint"} /></th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.key}>
                  <td className="onb-row-label">
                    {row.label}
                    {row.sublabel && (
                      <span className="onb-row-sublabel">{row.sublabel}</span>
                    )}
                  </td>
                  <td>
                    <AnswerInput type="text" name={`sow.${row.key}.h1`} placeholder={tUi("Amount + currency")} />
                  </td>
                  <td>
                    <AnswerInput type="text" name={`sow.${row.key}.h2`} placeholder={tUi("Amount + currency")} />
                  </td>
                  <td>
                    <AnswerInput type="text" name={`sow.${row.key}.joint`} placeholder={tUi("Amount + currency")} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </OnboardingSection>
    </div>
  );
}
