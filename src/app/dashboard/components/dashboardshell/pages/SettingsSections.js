"use client";

import { useEffect, useId, useRef, useState } from "react";
import { getRoleLabel } from "@/lib/roles";
import { useDashboardThemeControls } from "../useDashboardTheme";
import DashboardShellIcon from "../subcomps/microcomps/dashboardshellicon";
import Icon from "./modalkit/Icon";
import { usePreferences } from "@/app/context/PreferencesContext";
import { useTranslation } from "@/app/context/LanguageContext";
import { useSettingsNavigation } from "@/app/context/SettingsNavigationContext";
import { LANGUAGES, getLanguage } from "@/lib/i18n/languages";
import LanguageFlag from "../subcomps/microcomps/languageflag";
import PassKeySettings, { hasPassKeys } from "./PassKeySettings";
import FontSizeSettings from "./FontSizeSettings";
import { FONT_SIZE_SETTINGS_ENABLED } from "@/lib/userPreferences";
import { CompanyLogoPreview } from "./superadmin/CompanyLogoField";
import "./styles/settings.css";

const displayValue = (value) => value === null || value === undefined || value === "" ? "—" : value;

function InformationFields({ fields }) {
  const { t } = useTranslation();
  return (
    <dl className="settings-information-grid">
      {fields.map(([label, value]) => <div className="settings-information-field" key={label}><dt>{t(label)}</dt><dd lang="en" translate="no">{displayValue(value)}</dd></div>)}
    </dl>
  );
}

function SettingsAccordion({ sectionKey, title, description, icon, expanded, onToggle, editAction, children, idPrefix }) {
  const { t } = useTranslation();
  const headingId = `${idPrefix}-${sectionKey}-heading`;
  const panelId = `${idPrefix}-${sectionKey}-panel`;
  return (
    <section className="settings-accordion-item" data-section={sectionKey}>
      <div className="settings-accordion-header">
        <h3>
          <button id={headingId} type="button" className="settings-accordion-toggle" aria-label={t(title)} aria-expanded={expanded} aria-controls={panelId} onClick={onToggle} data-log-title={`Settings: ${expanded ? "Collapse" : "Expand"} ${title}`}>
            <span className="settings-accordion-icon"><Icon name={icon} size={20} /></span>
            <span className="settings-accordion-label"><span className="settings-accordion-title">{t(title)}</span><span className="settings-accordion-description">{t(description)}</span></span>
            <Icon name="chevronDown" size={18} className="settings-accordion-chevron" />
          </button>
        </h3>
      </div>
      <div
        id={panelId}
        role="region"
        aria-labelledby={headingId}
        aria-hidden={!expanded}
        inert={!expanded ? "" : undefined}
        className={`settings-accordion-panel${expanded ? " is-expanded" : ""}`}
      >
        <div className="settings-accordion-panel-inner">
          <div className="settings-accordion-panel-content">
            {children}
            {editAction && (
              <div className="settings-accordion-actions">
                <button type="button" className="settings-inline-edit" onClick={editAction.onClick} disabled={editAction.disabled} aria-label={t("Edit {section}", { section: t(title) })} title={editAction.disabled ? t("{section} is unavailable", { section: t(title) }) : t("Edit {section}", { section: t(title) })} data-log-title={`Settings: Edit ${title}`}><Icon name="pencil" size={14} /><span>{t("Edit")}</span></button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function LanguageSelect() {
  const { language, setLanguage, saving } = usePreferences();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);
  const listId = useId();
  const selected = getLanguage(language);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[LANGUAGES.findIndex((item) => item.code === language)]?.focus();
    const dismiss = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, language]);

  const choose = (code) => {
    setOpen(false);
    triggerRef.current?.focus();
    if (code !== language) setLanguage(code);
  };

  return (
    <div className="settings-language">
      <label id={`${listId}-label`} className="settings-language-label">{t("Preferred language")}</label>
      <div className="settings-language-select" ref={containerRef}>
        <button ref={triggerRef} type="button" className="settings-language-trigger" aria-labelledby={`${listId}-label ${listId}-value`} aria-haspopup="listbox" aria-controls={open ? listId : undefined} aria-expanded={open} aria-busy={saving} data-log-title="Choose preferred language" onClick={() => setOpen((value) => !value)} onKeyDown={(event) => { if (["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); setOpen(true); } }}>
          <LanguageFlag language={language} /><span id={`${listId}-value`}>{t(selected.name)}</span><Icon name="chevronDown" size={18} />
        </button>
        {open && <div id={listId} role="listbox" aria-labelledby={`${listId}-label`} className="settings-language-options" onKeyDown={(event) => {
          const index = optionRefs.current.indexOf(document.activeElement);
          let next;
          if (event.key === "ArrowDown") next = (index + 1) % LANGUAGES.length;
          if (event.key === "ArrowUp") next = (index - 1 + LANGUAGES.length) % LANGUAGES.length;
          if (event.key === "Home") next = 0;
          if (event.key === "End") next = LANGUAGES.length - 1;
          if (next !== undefined) { event.preventDefault(); optionRefs.current[next]?.focus(); }
          if (event.key === "Escape") { event.preventDefault(); setOpen(false); triggerRef.current?.focus(); }
          if (event.key === "Tab") setOpen(false);
        }}>
          {LANGUAGES.map((item, index) => <button key={item.code} ref={(element) => { optionRefs.current[index] = element; }} type="button" role="option" aria-selected={language === item.code} className="settings-language-option" tabIndex={language === item.code ? 0 : -1} data-log-title={`Select language: ${item.name}`} onClick={() => choose(item.code)}><LanguageFlag language={item.code} /><span className="settings-language-name">{t(item.name)}<small lang={item.code}>{item.nativeName}</small></span>{language === item.code && <span className="settings-language-check" aria-hidden="true">✓</span>}</button>)}
        </div>}
      </div>
      <p className="settings-language-hint">{t("Only interface text is translated. Enter and view all data in English.")}</p>
      <p className="settings-language-hint" role="status">{t(saving ? "Saving preferences..." : "Your preferences are saved to your account across devices.")}</p>
    </div>
  );
}

export default function SettingsSections({ userDetails, companyDetails, formatDate, securityForm, onEditPersonal, onEditCompany }) {
  const [openSection, setOpenSection] = useState(null);
  const idPrefix = useId();
  const themeControls = useDashboardThemeControls();
  const { t } = useTranslation();
  const settingsNavigation = useSettingsNavigation();
  const sectionsRef = useRef(null);

  useEffect(() => {
    const section = settingsNavigation?.request?.section;
    setOpenSection(section || null);
    if (!section) return;
    let observer;
    const frame = requestAnimationFrame(() => {
      const heading = sectionsRef.current?.querySelector(`[data-section="${section}"] .settings-accordion-toggle`);
      const page = sectionsRef.current?.closest(".dashboard-page-view");
      const focusHeading = () => {
        if (page?.hasAttribute("inert")) return;
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        observer?.disconnect();
      };
      if (page?.hasAttribute("inert")) {
        observer = new MutationObserver(focusHeading);
        observer.observe(page, { attributes: true, attributeFilter: ["inert"] });
      } else focusHeading();
    });
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [settingsNavigation?.request]);
  const darkMode = themeControls?.theme === "dark";
  const user = userDetails || {};
  const status = user.isActive ? "Active" : "Inactive";
  const companyName = companyDetails?.name || user.companyName || "—";
  const joined = formatDate?.(user.createdAt) || "—";
  const summaries = [
    { label: "Account Status", value: status, icon: "shield", tone: user.isActive ? "green" : "slate" },
    { label: "Role", value: getRoleLabel(user.role), icon: "user", tone: "violet" },
    { label: "Company", value: companyName, icon: "building", tone: "blue" },
    { label: "Member Since", value: joined, icon: "calendar", tone: "green" },
  ];
  const toggle = (key) => setOpenSection((current) => current === key ? null : key);
  const accordionProps = (key) => ({ sectionKey: key, expanded: openSection === key, onToggle: () => toggle(key), idPrefix });

  return (
    <div className="settings-sections" ref={sectionsRef}>
      <div className="settings-summary-scroll" role="region" aria-label={t("Account summary")} tabIndex={0}>
        <dl className="settings-summary-row">
          {summaries.map((summary) => <div className={`settings-summary-card tone-${summary.tone}`} key={summary.label}><dt><span className="settings-summary-icon"><Icon name={summary.icon} size={20} /></span>{t(summary.label)}</dt><dd title={String(displayValue(summary.value))} lang="en" translate="no">{displayValue(summary.value)}</dd></div>)}
        </dl>
      </div>

      <section className="settings-section-list" aria-labelledby={`${idPrefix}-title`}>
        <h2 id={`${idPrefix}-title`}>{t("Settings")}</h2>
        <div className="settings-accordion-columns">
        <div className="settings-accordion-list">
          <SettingsAccordion {...accordionProps("password")} title="Change Profile Password" description="Update the password you use to sign in" icon="lock">
            {securityForm || <p className="settings-unavailable">{t("Security settings are unavailable.")}</p>}
          </SettingsAccordion>

          {hasPassKeys(user.role) && (
            <SettingsAccordion {...accordionProps("passkeys")} title="Change Pass Key" description="Set the 4-digit pass keys that protect sensitive sections" icon="key">
              <PassKeySettings role={user.role} />
            </SettingsAccordion>
          )}

          <SettingsAccordion {...accordionProps("appearance")} title="Appearance" description={FONT_SIZE_SETTINGS_ENABLED ? "Theme and font size" : "Light and dark mode"} icon="eye">
            <div className="settings-appearance-row">
              <span className={`settings-appearance-label${!darkMode ? " is-selected" : ""}`}><DashboardShellIcon name="sun" size={21} /><span>{t("Light mode")}</span></span>
              <button type="button" className="settings-appearance-switch" role="switch" aria-label={t("Dark mode")} aria-checked={darkMode} disabled={!themeControls} onClick={() => themeControls?.setTheme(darkMode ? "light" : "dark")} data-log-title={`Settings: Switch to ${darkMode ? "light" : "dark"} mode`}><span className="settings-appearance-thumb" /></button>
              <span className={`settings-appearance-label${darkMode ? " is-selected" : ""}`}><DashboardShellIcon name="moon" size={21} /><span>{t("Dark mode")}</span></span>
            </div>
            <p className="settings-appearance-hint">{t("Your preferences are saved to your account across devices.")}</p>
            {FONT_SIZE_SETTINGS_ENABLED && <FontSizeSettings />}
          </SettingsAccordion>
        </div>

        <div className="settings-accordion-list">
          <SettingsAccordion {...accordionProps("language")} title="Language" description="Choose your preferred interface language" icon="globe">
            <LanguageSelect />
          </SettingsAccordion>

          <SettingsAccordion {...accordionProps("personal")} title="Personal Information" description="Your account and contact details" icon="user" editAction={{ onClick: onEditPersonal, disabled: !userDetails || !onEditPersonal }}>
            <InformationFields fields={[
              ["Username", user.username], ["Full Name", user.fullName], ["Phone", user.phone], ["Company", companyName],
              ["Role", getRoleLabel(user.role)], ["Email", user.email], ["Status", status], ["Account Created", joined],
            ]} />
          </SettingsAccordion>

          {user.role !== "client" && <SettingsAccordion {...accordionProps("company")} title="Company Information" description="Company details and primary contact" icon="building" editAction={{ onClick: onEditCompany, disabled: !companyDetails || !onEditCompany }}>
            {companyDetails ? <><CompanyLogoPreview company={companyDetails} /><InformationFields fields={[
              ["Company Name", companyDetails.name], ["Legal Name", companyDetails.legalName], ["Website", companyDetails.website], ["Registration No.", companyDetails.registrationNumber],
              ["Tax ID", companyDetails.taxId], ["Status", companyDetails.status], ["Contact Name", companyDetails.primaryContact?.fullName], ["Contact Email", companyDetails.primaryContact?.email],
            ]} /></> : <p className="settings-unavailable">{t("Company information is unavailable. Contact your administrator if your account needs a company assignment.")}</p>}
          </SettingsAccordion>}
        </div>
        </div>
      </section>
    </div>
  );
}
