"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { useSettingsNavigation } from "@/app/context/SettingsNavigationContext";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalButton, ModalShell } from "../modalkit/ModalKit";
import PassKeyPad, { PASS_KEY_LENGTH } from "./PassKeyPad";
import "../styles/submissions.css";

const PASS_KEY_NAMES = { information: "Pass Key 1", documents: "Pass Key 2" };
const SECTION_TITLES = { information: "Submitted Information", documents: "Submitted Documents" };

// Each protected section mounts a fresh gate; verification is never cached.
// Default keys still require a change; RM pages keep the keypad visible alongside that notice.
export default function PassKeyGate({ section = "information", onVerified, onCancel, sectionLabel = "this section", showKeypadOnDefault = false, embedded = false }) {
  const { t } = useTranslation();
  const settings = useSettingsNavigation();
  const descriptionId = useId();
  const [passKey, setPassKey] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState("loading");
  const pending = useRef(false);
  const mounted = useRef(false);
  const dialogRef = useRef(null);
  const anchorRef = useRef(null);
  const [portalTarget, setPortalTarget] = useState(null);
  const returnFocus = useRef(typeof document !== "undefined" ? document.activeElement : null);

  useEffect(() => {
    setPortalTarget(anchorRef.current?.closest(".dashboard-page-view") || anchorRef.current?.parentElement);
  }, []);

  useEffect(() => {
    mounted.current = true;
    // Requests are not aborted on cleanup (avoids dev-overlay AbortError); the mounted guard ignores late results.
    fetch("/api/me/passkeys", { credentials: "include", cache: "no-store" })
      .then((res) => res.json().catch(() => ({})))
      .then((data) => { if (mounted.current) setStatus(data?.sections?.[section]?.isDefault ? "default" : "ready"); })
      // The verification endpoint enforces the default-key rule if this lookup fails.
      .catch(() => { if (mounted.current) setStatus("ready"); });
    return () => {
      mounted.current = false;
    };
  }, [section]);

  useEffect(() => {
    if ((!portalTarget && !embedded) || status === "loading") return undefined;
    const dialog = dialogRef.current;
    const previousFocus = returnFocus.current;
    // This dialog belongs to the content page; sidebar/header navigation stays available.
    if (dialog && !dialog.closest("[inert]")) (dialog.querySelector("[data-passkey-pad]") || dialog).focus({ preventScroll: true });
    return () => {
      if (previousFocus?.isConnected && !previousFocus.closest("[inert]")) previousFocus.focus({ preventScroll: true });
    };
  }, [portalTarget, status, embedded]);

  const handleCancel = () => {
    setPassKey("");
    onCancel?.();
  };

  const goToSettings = () => settings?.openSection?.("passkeys");

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (pending.current) return;
    if (passKey.length !== PASS_KEY_LENGTH) {
      setError("Enter your 4-digit pass key");
      return;
    }
    pending.current = true;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/me/passkeys/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ section, passKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!mounted.current) return;
      if (data?.code === "PASS_KEY_DEFAULT") {
        setPassKey("");
        setStatus("default");
        return;
      }
      if (!res.ok || !data?.success) {
        setPassKey("");
        setError(data?.error || "Incorrect pass key");
        return;
      }
      setPassKey("");
      onVerified?.();
    } catch {
      if (mounted.current) setError("Something went wrong. Please try again.");
    } finally {
      pending.current = false;
      if (mounted.current) {
        setSubmitting(false);
        requestAnimationFrame(() => dialogRef.current?.querySelector("[data-passkey-pad]")?.focus({ preventScroll: true }));
      }
    }
  };

  const passKeyName = PASS_KEY_NAMES[section] || PASS_KEY_NAMES.information;
  const defaultKeypad = status === "default" && showKeypadOnDefault;

  if (embedded) return <section className="portfolio-passkey" ref={dialogRef} tabIndex={-1} aria-describedby={descriptionId} aria-busy={submitting}>
    {status === "loading" ? <p role="status"><UiText text="Loading..." /></p> : <>
      <h3><UiText text={status === "default" && !showKeypadOnDefault ? "Change your pass key" : t("Enter {passKey}", { passKey: t(passKeyName) })} /></h3>
      <p id={descriptionId}><UiText text={SECTION_TITLES[section] || SECTION_TITLES.information} /></p>
      {status === "default" && <div className="pk-default-notice" role="status">
        <p className="pk-default-message">{t("Your {passKey} is still the default (0000). Change it in Settings before you can open this section.", { passKey: t(passKeyName) })}</p>
        <ModalButton variant="primary" icon="key" onClick={goToSettings} data-log-title="Go to Settings to change default pass key"><UiText text="Go to Settings" /></ModalButton>
      </div>}
      {status === "default" && !showKeypadOnDefault && <div className="portfolio-passkey-actions"><ModalButton variant="neutral" onClick={handleCancel} data-log-title="Cancel portfolio pass key"><UiText text="Cancel" /></ModalButton></div>}
      {(status === "ready" || defaultKeypad) && <form onSubmit={handleSubmit}>
        <PassKeyPad value={passKey} onChange={(next) => { setPassKey(next); if (error) setError(""); }} onSubmit={handleSubmit} disabled={submitting} error={error} label={t(passKeyName)} />
        <div className="portfolio-passkey-actions">
          <ModalButton variant="neutral" onClick={handleCancel} data-log-title="Cancel portfolio pass key"><UiText text="Cancel" /></ModalButton>
          <ModalButton type="submit" variant="primary" disabled={submitting} data-log-title="Verify portfolio pass key"><UiText text={submitting ? "Verifying…" : "Enter"} /></ModalButton>
        </div>
      </form>}
    </>}
  </section>;

  return <>
    <span ref={anchorRef} hidden />
    {portalTarget && status === "default" && !showKeypadOnDefault && createPortal(
      <ModalShell
        size="sm"
        icon="alertTriangle"
        iconTone="amber"
        title="Change your pass key"
        subtitle={t("{passKey} protects {section}.", { passKey: t(passKeyName), section: t(sectionLabel) })}
        onClose={handleCancel}
        closeLogTitle="Cancel default pass key warning and return to Dashboard"
        dismissOnOverlay={false}
        overlayClassName="sub-gate-overlay"
        wrapperProps={{ ref: dialogRef, tabIndex: -1, "aria-describedby": descriptionId, "aria-modal": false }}
        footer={
          <>
            <ModalButton type="button" variant="neutral" onClick={handleCancel} data-log-title="Cancel default pass key warning and return to Dashboard"><UiText text={"Cancel"} /></ModalButton>
            <ModalButton type="button" variant="primary" icon="key" onClick={goToSettings} data-log-title="Go to Settings to change default pass key"><UiText text={"Go to Settings"} /></ModalButton>
          </>
        }
      >
        <p id={descriptionId} className="pk-default-message">
          {t("Your {passKey} is still the default (0000). Change it in Settings before you can open this section.", { passKey: t(passKeyName) })}
        </p>
      </ModalShell>,
      portalTarget
    )}
    {portalTarget && (status === "ready" || defaultKeypad) && createPortal(
      <ModalShell
        size="sm"
        icon="lock"
        title={t("Enter {passKey}", { passKey: t(passKeyName) })}
        subtitle={<span id={descriptionId}><UiText text={"Please enter pass key"} /><br /><UiText text={SECTION_TITLES[section] || SECTION_TITLES.information} /></span>}
        onClose={onCancel ? handleCancel : undefined}
        closeLogTitle="Cancel section pass key and return to Dashboard"
        dismissOnOverlay={false}
        overlayClassName="sub-gate-overlay"
        as="form"
        wrapperProps={{ onSubmit: handleSubmit, ref: dialogRef, tabIndex: -1, "aria-busy": submitting, "aria-describedby": descriptionId, "aria-modal": false }}
        footer={
          <>
            <ModalButton type="button" variant="neutral" onClick={handleCancel} data-log-title="Cancel section pass key and return to Dashboard"><UiText text={"Cancel"} /></ModalButton>
            <ModalButton type="submit" variant="primary" disabled={submitting} data-log-title="Section pass key Enter button clicked">
              {submitting ? <UiText text={"Verifying…"} /> : <UiText text={"Enter"} />}
            </ModalButton>
          </>
        }
      >
        {defaultKeypad && <div className="pk-default-notice" role="status">
          <p className="pk-default-message">
            {t("Your {passKey} is still the default (0000). Change it in Settings before you can open this section.", { passKey: t(passKeyName) })}
          </p>
          <ModalButton type="button" variant="primary" icon="key" onClick={goToSettings} data-log-title="Go to Settings to change default pass key"><UiText text={"Go to Settings"} /></ModalButton>
        </div>}
        <PassKeyPad value={passKey} onChange={(next) => { setPassKey(next); if (error) setError(""); }} onSubmit={handleSubmit} disabled={submitting} error={error} label={t(passKeyName)} />
      </ModalShell>,
      portalTarget
    )}
  </>;
}
