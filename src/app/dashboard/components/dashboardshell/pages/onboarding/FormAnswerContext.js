"use client";

import { createContext, useContext } from "react";

const FormAnswerContext = createContext(null);

export const FormAnswerProvider = FormAnswerContext.Provider;
export const useFormAnswers = () => useContext(FormAnswerContext);

export function OnboardingSection({ index, children }) {
  const form = useFormAnswers();
  if (form && form.section !== index) return null;
  return <div className="onb-form-section" data-onboarding-section={index}>{children}</div>;
}

export function AnswerInput({ name, type = "text", value, defaultValue, onChange, disabled, ...props }) {
  const form = useFormAnswers();
  if (!form || !name) return <input {...props} name={name} type={type} value={value} defaultValue={defaultValue} disabled={disabled} onChange={onChange} />;
  const answer = form.answers[name];
  const choice = type === "radio" || type === "checkbox";
  const invalid = Boolean(form.errors?.[name] && answer !== undefined && answer !== "");
  return <input {...props} name={name} type={type}
    {...(choice ? { value, checked: type === "checkbox" ? answer === true : answer === value } : { value: answer ?? "" })}
    disabled={disabled || form.disabled || form.inapplicable?.(name)} aria-invalid={invalid || undefined} aria-required={form.required?.(name) || undefined}
    onChange={(event) => {
      if (type !== "radio" || event.target.checked) form.change(name, type === "checkbox" ? event.target.checked : event.target.value);
      onChange?.(event);
    }} />;
}

export function AnswerTextarea({ name, onChange, ...props }) {
  const form = useFormAnswers();
  if (!form) return <textarea {...props} name={name} onChange={onChange} />;
  return <textarea {...props} name={name} value={form.answers[name] ?? ""} disabled={form.disabled || form.inapplicable?.(name)}
    aria-required={form.required?.(name) || undefined} aria-invalid={Boolean(form.errors?.[name] && form.answers[name]) || undefined}
    onChange={(event) => { form.change(name, event.target.value); onChange?.(event); }} />;
}
