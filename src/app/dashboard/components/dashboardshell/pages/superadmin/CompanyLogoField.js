"use client";

import { useEffect, useId, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { companyLogoFileError } from "@/lib/clientCompanyLogo";
import { ModalButton } from "../modalkit/ModalKit";
import "./company-logo.css";

function LogoImage({ src }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <span className="company-logo-empty"><UiText text={failed ? "Logo preview unavailable" : "No company logo uploaded"} /></span>;
  // The image is a protected application response or a temporary local preview.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="company-logo-image" src={src} alt={t("Company logo")} onError={() => setFailed(true)} />;
}

export function CompanyLogoPreview({ company }) {
  return <div className="company-logo-preview"><LogoImage src={company?.logo?.url || company?.logoUrl || ""} /></div>;
}

export default function CompanyLogoField({ file, onChange, company, disabled = false }) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    if (!file) {
      setPreview("");
      if (input.current) input.current.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return <div className="company-logo-field">
    <label className="company-logo-label" htmlFor={id}><UiText text="Company logo" /></label>
    <div className="company-logo-editor">
      <div className="company-logo-preview"><LogoImage src={preview || company?.logo?.url || company?.logoUrl || ""} /></div>
      <div className="company-logo-controls">
        <label className="company-logo-file-label" htmlFor={id}><UiText text={company?.logo?.url || company?.logoUrl ? "Replace company logo" : "Upload company logo"} /></label>
        <input id={id} ref={input} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} aria-invalid={Boolean(error)}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            if (!selected) return;
            const message = companyLogoFileError(selected);
            setError(message);
            if (message) { event.target.value = ""; return; }
            onChange?.(selected);
          }} data-log-title="Select company logo" />
        {file && <div className="company-logo-selection"><span lang="en" translate="no">{file.name}</span>
          <ModalButton onClick={() => { setError(""); onChange?.(null); }} disabled={disabled} data-log-title="Discard selected company logo"><UiText text="Discard selected logo" /></ModalButton>
        </div>}
        <p id={`${id}-hint`} className="company-logo-hint"><UiText text="PNG, JPEG or WebP, up to 2 MB and 4096 by 4096 pixels. Saved to the company's Google Drive folder when you save changes." /></p>
        {error && <p id={`${id}-error`} className="company-logo-error" role="alert">{t(error)}</p>}
      </div>
    </div>
  </div>;
}
