"use client";

import { useId } from "react";
import { useTranslation } from "@/app/context/LanguageContext";
import Icon from "../modalkit/Icon";
import "../styles/passkey.css";

export const PASS_KEY_LENGTH = 4;
const DIGIT_ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]];

// Masked 4-digit pass key entry. Accepts the on-screen keypad, the top-row digits and the numpad.
// `data-log-ignore` keeps ActionLogger from recording which keys were pressed.
export default function PassKeyPad({ value, onChange, onSubmit, disabled = false, error = "", label }) {
  const { t } = useTranslation();
  const statusId = useId();
  const errorId = useId();

  const append = (digit) => {
    if (!disabled && value.length < PASS_KEY_LENGTH) onChange(value + digit);
  };
  const remove = () => {
    if (!disabled && value) onChange(value.slice(0, -1));
  };
  const clear = () => {
    if (!disabled && value) onChange("");
  };

  const handleKeyDown = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      append(event.key);
    } else if (event.key === "Backspace") {
      event.preventDefault();
      remove();
    } else if (event.key === "Delete") {
      event.preventDefault();
      clear();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (value.length === PASS_KEY_LENGTH) onSubmit?.();
    }
  };

  // Mouse/touch presses return focus to the pad so typed digits and Enter keep working.
  const press = (action) => (event) => {
    action();
    event.currentTarget.closest("[data-passkey-pad]")?.focus({ preventScroll: true });
  };

  return (
    <div
      className="pk-pad"
      data-passkey-pad
      data-log-ignore
      tabIndex={-1}
      role="group"
      aria-label={label || t("Pass key keypad")}
      aria-describedby={error ? `${statusId} ${errorId}` : statusId}
      onKeyDown={handleKeyDown}
    >
      <div className={`pk-slots${error ? " has-error" : ""}`} aria-hidden="true">
        {Array.from({ length: PASS_KEY_LENGTH }, (_, index) => (
          <span key={index} className={`pk-slot${index < value.length ? " is-filled" : ""}`}>
            {index < value.length && (
              <svg className="pk-star" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
            )}
          </span>
        ))}
      </div>
      <span id={statusId} className="pk-sr" role="status" aria-live="polite">
        {t("{count} of {total} digits entered", { count: value.length, total: PASS_KEY_LENGTH })}
      </span>
      {error && <p id={errorId} className="pk-error" role="alert">{t(error)}</p>}
      <div className="pk-keys">
        {DIGIT_ROWS.flat().map((digit) => (
          <button key={digit} type="button" className="pk-key" disabled={disabled} onClick={press(() => append(digit))}>{digit}</button>
        ))}
        <button type="button" className="pk-key pk-key-action" disabled={disabled || !value} onClick={press(clear)}>{t("Clear")}</button>
        <button type="button" className="pk-key" disabled={disabled} onClick={press(() => append("0"))}>0</button>
        <button type="button" className="pk-key pk-key-action" disabled={disabled || !value} aria-label={t("Delete last digit")} onClick={press(remove)}><Icon name="backspace" size={20} /></button>
      </div>
    </div>
  );
}
