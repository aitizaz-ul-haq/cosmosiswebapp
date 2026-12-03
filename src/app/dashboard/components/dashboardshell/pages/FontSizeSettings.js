"use client";

import { useId } from "react";
import { useTranslation } from "@/app/context/LanguageContext";
import { usePreferences } from "@/app/context/PreferencesContext";
import { FONT_SIZE_STEPS, FONT_SIZE_STEP_PX } from "@/lib/userPreferences";

const STEP_LABELS = { small: "Small", default: "Default", medium: "Medium", big: "Big" };

function FontSizeSlider({ label, description, value, onChange, disabled, logTitle }) {
  const { t } = useTranslation();
  const id = useId();
  const index = Math.max(0, FONT_SIZE_STEPS.indexOf(value));
  return (
    <div className="settings-fontsize-group">
      <label className="settings-fontsize-label" htmlFor={id}>{t(label)}</label>
      <p className="settings-fontsize-description" id={`${id}-description`}>{t(description)}</p>
      <input
        id={id}
        className="settings-fontsize-slider"
        type="range"
        min={0}
        max={FONT_SIZE_STEPS.length - 1}
        step={1}
        value={index}
        disabled={disabled}
        aria-describedby={`${id}-description`}
        aria-valuetext={t(STEP_LABELS[FONT_SIZE_STEPS[index]])}
        data-log-title={logTitle}
        onChange={(event) => onChange(FONT_SIZE_STEPS[Number(event.target.value)])}
      />
      <div className="settings-fontsize-ticks" aria-hidden="true">
        {FONT_SIZE_STEPS.map((step, stepIndex) => (
          <span key={step} className={stepIndex === index ? "is-selected" : ""}>{t(STEP_LABELS[step])}</span>
        ))}
      </div>
    </div>
  );
}

// Heading and text sizes are independent; each step is FONT_SIZE_STEP_PX larger than the previous one.
export default function FontSizeSettings() {
  const { t } = useTranslation();
  const { headingSize, textSize, setHeadingSize, setTextSize } = usePreferences();
  return (
    <div className="settings-fontsize" role="group" aria-labelledby="settings-fontsize-title">
      <h4 className="settings-fontsize-title" id="settings-fontsize-title">{t("Font size")}</h4>
      <FontSizeSlider label="Headings" description="Titles of pages, sections and windows" value={headingSize} onChange={setHeadingSize} logTitle="Settings: Change heading font size" />
      <FontSizeSlider label="Text" description="Descriptions, tables, forms and all other text" value={textSize} onChange={setTextSize} logTitle="Settings: Change text font size" />
      <p className="settings-appearance-hint">{t("Each step changes the size by {px} px. The default sits between Small and Medium.", { px: FONT_SIZE_STEP_PX })}</p>
    </div>
  );
}
