"use client";

import { useEffect, useRef, useState } from "react";
import DashboardHeaderSearchBar from "./microcomps/dashboardheadersearchbar";
import DashboardAccountMenu from "./microcomps/dashboardaccountmenu";
import DashboardShellIcon from "./microcomps/dashboardshellicon";
import { useTranslation } from "@/app/context/LanguageContext";
import { usePreferences } from "@/app/context/PreferencesContext";
import { useSettingsNavigation } from "@/app/context/SettingsNavigationContext";
import { getLanguage } from "@/lib/i18n/languages";
import LanguageFlag from "./microcomps/languageflag";
import { useDashboardNotifications } from "@/app/context/DashboardNotificationsContext";
import { DashboardNotificationMenu } from "../DashboardNotificationAlerts";

export default function DashboardHeaderSection({ onLogout, user, config, setActiveMenu, mobileOpen, onOpenMobile, theme }) {
  const { t, language } = useTranslation();
  const { error } = usePreferences();
  const settingsNavigation = useSettingsNavigation();
  const appearanceLabel = t("Appearance settings: {mode}", { mode: t(theme === "dark" ? "Dark mode" : "Light mode") });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { notifications } = useDashboardNotifications();
  const notificationsRef = useRef(null);
  useEffect(() => {
    if (!notificationsOpen) return;
    const dismiss = (event) => {
      if (event.key === "Escape" || (event.type === "pointerdown" && !notificationsRef.current?.contains(event.target))) {
        setNotificationsOpen(false);
        if (event.key === "Escape") notificationsRef.current?.querySelector("button")?.focus();
      }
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
          <button type="button" className="dashboard-header-icon-button" aria-label={t("Notifications")} aria-expanded={notificationsOpen} aria-controls="dashboard-notifications-popover" onClick={() => setNotificationsOpen((value) => !value)} data-log-title="Notifications"><DashboardShellIcon name="notifications" />{notifications.some((entry) => entry.status === "Unread") && <span className="dashboard-notification-dot" />}</button>
          {notificationsOpen && <DashboardNotificationMenu onNavigate={setActiveMenu} onClose={() => setNotificationsOpen(false)} />}
        </div>
        <div className="dashboard-header-theme">
            <button
              type="button"
              className="dashboard-header-icon-button"
              aria-label={appearanceLabel}
              title={appearanceLabel}
              onClick={() => settingsNavigation?.openSection("appearance")}
              data-log-title="Open appearance settings"
            >
              <DashboardShellIcon name={theme === "dark" ? "moon" : "sun"} />
            </button>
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
