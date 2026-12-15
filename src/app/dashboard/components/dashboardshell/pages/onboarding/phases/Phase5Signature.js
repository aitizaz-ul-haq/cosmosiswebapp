"use client";
import { OnboardingSection } from "../FormAnswerContext";
import { UiText } from "@/app/context/LanguageContext";


import { SectionTitle, Note, Field } from "../fields";

function SignatureBlock({ prefix, title }) {
  return (
    <div className="onb-sig-block">
      <h4 className="onb-holder-title"><UiText text={title} /></h4>
      <Field label="Signature(s)" name={`${prefix}.signature`} />
      <Field label="Name(s)" name={`${prefix}.name`} />
      <div className="onb-sig-date">
        <Field label="Date" name={`${prefix}.date`} type="date" />
      </div>
    </div>
  );
}

export default function Phase5Signature({ companyName }) {
  const firm = companyName || "the Firm";
  return (
    <div>
      <OnboardingSection index={0}>
        <SectionTitle icon="pen"><UiText text={"Signatures"} /></SectionTitle>
        <p className="onb-agreement"><UiText text={"Our agreement with you comprises this document, the Terms of Business, Engagement Letter and any other ancillary documents. You have been classified by us as a retail customer for all transactions, unless we have agreed in writing that you are a professional investor for specific investments. You agree that "} />{firm}<UiText text={" will rely on the information given in this form, and you appoint "} />{firm}<UiText text={" to manage your account(s) in accordance with the instructions you have given. You agree to notify "} />{firm}<UiText text={" of any significant changes to your circumstances which may affect the management of your account(s)."} /></p>
        <Note><UiText text={"I/We confirm that I am/we are the beneficial owners of the assets in the account(s)."} /></Note>

        <div className="onb-sig-grid">
          <SignatureBlock prefix="signature.holder1" title="Account Holder 1" />
          <SignatureBlock prefix="signature.holder2" title="Account Holder 2" />
        </div>
      </OnboardingSection>
    </div>
  );
}
