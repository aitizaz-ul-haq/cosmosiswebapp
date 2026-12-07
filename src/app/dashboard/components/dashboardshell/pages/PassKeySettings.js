"use client";

import { useEffect, useId, useState } from "react";
import { useTranslation } from "@/app/context/LanguageContext";
import Icon from "./modalkit/Icon";
import "./styles/passkey.css";

const SECTION_FORMS = {
  information: { name: "Pass Key 1", label: "Submitted Information" },
  documents: { name: "Pass Key 2", label: "Submitted Documents" },
};
const SECTIONS_BY_ROLE = { rm: ["information", "documents"], supervisor: ["information", "documents"] };
const EMPTY_FORM = { currentPassword: "", newPassKey: "", confirmPassKey: "" };
const digitsOnly = (value) => value.replace(/\D/g, "").slice(0, 4);
export const hasPassKeys = (role) => (SECTIONS_BY_ROLE[role] || []).length > 0;

function PassKeyForm({ section, isDefault, onChanged }) {
  const { t } = useTranslation();
  const id = useId();
  const { name, label } = SECTION_FORMS[section];
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: field === "currentPassword" ? value : digitsOnly(value) }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const next = {};
    if (!form.currentPassword) next.currentPassword = "Current password is required";
    if (!/^\d{4}$/.test(form.newPassKey)) next.newPassKey = "The pass key must be exactly 4 digits";
    else if (form.newPassKey === "0000") next.newPassKey = "Choose a pass key other than 0000";
    if (!next.newPassKey && form.confirmPassKey !== form.newPassKey) next.confirmPassKey = "The pass keys do not match";
    setMessage(null);
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/me/passkeys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ section, currentPassword: form.currentPassword, newPassKey: form.newPassKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setForm(EMPTY_FORM);
        setMessage({ type: "success", text: "Pass key changed successfully" });
        onChanged(section);
      } else if (data.field) {
        setErrors({ [data.field]: data.error });
      } else {
        setMessage({ type: "error", text: data.error || "Failed to change pass key" });
      }
    } catch {
      setMessage({ type: "error", text: "Something went wrong. Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const field = (key, labelText, props) => (
    <div className="profile-form-group">
      <label htmlFor={`${id}-${key}`} className="profile-form-label">{t(labelText)}</label>
      <input
        id={`${id}-${key}`}
        className={`profile-form-input${errors[key] ? " error" : ""}`}
        value={form[key]}
        onChange={(event) => update(key, event.target.value)}
        aria-invalid={Boolean(errors[key])}
        disabled={submitting}
        {...props}
      />
      {errors[key] && <span className="profile-field-error">{t(errors[key])}</span>}
    </div>
  );
  const passKeyProps = { type: "password", inputMode: "numeric", pattern: "[0-9]*", maxLength: 4, autoComplete: "off" };

  return (
    <form className="settings-passkey-form" onSubmit={submit} noValidate data-section-passkey={section}>
      <div className="settings-passkey-heading">
        <span className="settings-passkey-icon"><Icon name="key" size={16} /></span>
        <h5>{t(name)}<small>{t(label)}</small></h5>
        {isDefault !== null && (
          <span className={`settings-passkey-status ${isDefault ? "is-default" : "is-custom"}`}>{t(isDefault ? "Default — change required" : "Custom pass key set")}</span>
        )}
      </div>
      <div className="settings-passkey-grid">
        {field("currentPassword", "Current Password", { type: "password", autoComplete: "current-password", placeholder: t("Enter your current password") })}
        {field("newPassKey", "New Pass Key", { ...passKeyProps, placeholder: t("4 digits") })}
        {field("confirmPassKey", "Confirm New Pass Key", { ...passKeyProps, placeholder: t("Repeat 4 digits") })}
      </div>
      <div>
        <button type="submit" className="profile-primary-btn" disabled={submitting} data-log-title={`Settings: Change ${name}`}>
          <Icon name="key" size={16} />
          {submitting ? t("Changing Pass Key...") : t("Change {passKey}", { passKey: t(name) })}
        </button>
      </div>
      {message && <div className={`profile-message ${message.type}`} role="status">{t(message.text)}</div>}
    </form>
  );
}

// Pass key controls shown in the Settings → Change Pass Key accordion.
export default function PassKeySettings({ role }) {
  const { t } = useTranslation();
  const sections = SECTIONS_BY_ROLE[role] || [];
  const [status, setStatus] = useState({});

  useEffect(() => {
    if (!(SECTIONS_BY_ROLE[role] || []).length) return undefined;
    let active = true;
    fetch("/api/me/passkeys", { credentials: "include", cache: "no-store" })
      .then((res) => res.json().catch(() => ({})))
      .then((data) => { if (active) setStatus(data?.sections || {}); })
      .catch(() => {});
    return () => { active = false; };
  }, [role]);

  if (!sections.length) return null;
  const markChanged = (section) => setStatus((current) => ({ ...current, [section]: { isDefault: false } }));

  return (
    <div className="settings-passkeys">
      <p className="settings-passkeys-hint">{t("Pass keys are 4-digit codes that protect sensitive sections. New accounts start with 0000, which must be changed before the section can be opened.")}</p>
      {sections.map((section) => (
        <PassKeyForm key={section} section={section} isDefault={status[section]?.isDefault ?? null} onChanged={markChanged} />
      ))}
    </div>
  );
}
