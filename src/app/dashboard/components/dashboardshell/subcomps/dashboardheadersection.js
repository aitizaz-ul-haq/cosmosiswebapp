"use client";

import { useEffect, useRef, useState } from "react";
import DashboardHeaderSearchBar from "./microcomps/dashboardheadersearchbar";
import DashboardAccountMenu from "./microcomps/dashboardaccountmenu";
import DashboardShellIcon from "./microcomps/dashboardshellicon";
import { useDashboardThemeControls } from "../useDashboardTheme";
import { useTranslation } from "@/app/context/LanguageContext";
import { usePreferences } from "@/app/context/PreferencesContext";
import { useSettingsNavigation } from "@/app/context/SettingsNavigationContext";
import { getLanguage } from "@/lib/i18n/languages";
import LanguageFlag from "./microcomps/languageflag";

export default function DashboardHeaderSection({ onLogout, user, config, setActiveMenu, mobileOpen, onOpenMobile, theme, onToggleTheme }) {
  const themeControls = useDashboardThemeControls();
  const { t, language } = useTranslation();
  const { error } = usePreferences();
  const settingsNavigation = useSettingsNavigation();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef(null);
  useEffect(() => {
    if (!notificationsOpen) return;
    const dismiss = (event) => {
      if (event.key === "Escape" || (event.type === "pointerdown" && !notificationsRef.current?.contains(event.target))) setNotificationsOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", dismiss); };
  }, [notificationsOpen]);

  return (
    <header className="dasboard-header-section">
      <button type="button" className="dashboard-mobile-menu-button dashboard-header-icon-button" data-log-title="Open navigation" onClick={onOpenMobile} aria-label={t("Open navigation")} aria-controls="dashboard-sidebar" aria-expanded={mobileOpen}><DashboardShellIcon name="menu" /></button>
      <DashboardHeaderSearchBar config={config} setActiveMenu={setActiveMenu} />
      <div className="dashboard-header-actions">
        <div className="dashboard-header-notifications" ref={notificationsRef}>
          <button type="button" className="dashboard-header-icon-button" aria-label={t("Notifications")} aria-expanded={notificationsOpen} aria-controls="dashboard-notifications-popover" onClick={() => setNotificationsOpen((value) => !value)} data-log-title="Notifications"><DashboardShellIcon name="notifications" /><span className="dashboard-notification-dot" /></button>
          {notificationsOpen && <div id="dashboard-notifications-popover" className="dashboard-notifications-popover"><strong>{t("Notifications")}</strong>{["rm", "supervisor"].includes(user?.role) ? <button type="button" className="dashboard-notifications-link" data-log-title="View recent client activity" onClick={() => { setActiveMenu?.("notifications"); setNotificationsOpen(false); }}>{t("View recent client activity")}</button> : <p>{t("Your account notifications will appear here.")}</p>}</div>}
        </div>
        <div className="dashboard-header-theme" role="group" aria-label={t("Dashboard theme")}>
          {["light", "dark"].map((mode) => (
            <button
              key={mode}
              type="button"
              className="dashboard-header-icon-button"
              aria-label={t(mode === "light" ? "Light mode" : "Dark mode")}
              title={t(mode === "light" ? "Light mode" : "Dark mode")}
              aria-pressed={theme === mode}
              onClick={() => themeControls?.setTheme(mode)}
              data-log-title={`Switch to ${mode} mode`}
            >
              <DashboardShellIcon name={mode === "light" ? "sun" : "moon"} />
            </button>
          ))}
        </div>
        <div className="dashboard-header-language">
          <button type="button" className="dashboard-header-icon-button" aria-label={t("Language settings: {language}", { language: getLanguage(language).nativeName })} title={t("Language settings: {language}", { language: getLanguage(language).nativeName })} onClick={() => settingsNavigation?.openSection("language")} data-log-title="Open language settings"><LanguageFlag language={language} /></button>
        </div>
        <button type="button" className="dashboard-header-icon-button" aria-label={t("Settings")} title={t("Settings")} onClick={() => setActiveMenu?.("profile")} data-log-title="Settings"><DashboardShellIcon name="settings" /></button>
        <span className="dashboard-header-divider" />
        <DashboardAccountMenu user={user} onLogout={onLogout} setActiveMenu={setActiveMenu} />
      </div>
      {error && <div className="dashboard-preference-error" role="alert">{t(error)}</div>}
    </header>
  );
}
