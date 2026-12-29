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
import { watchVisibleRefresh } from "@/lib/liveRefresh";

export default function DashboardHeaderSection({ onLogout, user, config, setActiveMenu, mobileOpen, onOpenMobile, theme }) {
  const { t, language } = useTranslation();
  const { error } = usePreferences();
  const settingsNavigation = useSettingsNavigation();
  const appearanceLabel = t("Appearance settings: {mode}", { mode: t(theme === "dark" ? "Dark mode" : "Light mode") });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [phaseSummary, setPhaseSummary] = useState({ identity: "", loading: true, count: 0, error: "" });
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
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

  useEffect(() => {
    if (!notificationsOpen || !["rm", "supervisor"].includes(user?.role)) return undefined;
    let active = true;
    setPhaseSummary({ identity, loading: true, count: 0, error: "" });
    const get = async (url) => {
      const response = await fetch(url, { credentials: "include", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("Unable to load phase notifications. Open Notifications to retry.");
      return data;
    };
    const load = async () => {
      try {
        const [phaseData, receipts] = await Promise.all([
          get("/api/client-reports/onboarding?tasks=1"), get("/api/notification-reads"),
        ]);
        if (!Array.isArray(phaseData.pendingPhaseReports) || !Array.isArray(phaseData.notifications) || !Array.isArray(receipts.reads)) throw new Error("Unable to load phase notifications. Open Notifications to retry.");
        const readKeys = new Set(receipts.reads.map((receipt) => receipt.key));
        const count = user.role === "rm" ? phaseData.pendingPhaseReports.filter((task) => task.canSubmit !== false).length
          : phaseData.notifications.filter((event) => !readKeys.has(event.key)).length;
        if (active) setPhaseSummary({ identity, loading: false, count, error: "" });
      } catch {
        if (active) setPhaseSummary({ identity, loading: false, count: 0, error: "Unable to load phase notifications. Open Notifications to retry." });
      }
    };
    const stopRefresh = watchVisibleRefresh(load, 15000);
    return () => { active = false; stopRefresh(); };
  }, [notificationsOpen, identity, user?.role]);
  const visiblePhaseSummary = phaseSummary.identity === identity ? phaseSummary : { loading: true, count: 0, error: "" };

  return (
    <header className="dasboard-header-section">
      <button type="button" className="dashboard-mobile-menu-button dashboard-header-icon-button" data-log-title="Open navigation" onClick={onOpenMobile} aria-label={t("Open navigation")} aria-controls="dashboard-sidebar" aria-expanded={mobileOpen}><DashboardShellIcon name="menu" /></button>
      <DashboardHeaderSearchBar config={config} setActiveMenu={setActiveMenu} />
      <div className="dashboard-header-actions">
        <div className="dashboard-header-notifications" ref={notificationsRef}>
          <button type="button" className="dashboard-header-icon-button" aria-label={t("Notifications")} aria-expanded={notificationsOpen} aria-controls="dashboard-notifications-popover" onClick={() => setNotificationsOpen((value) => !value)} data-log-title="Notifications"><DashboardShellIcon name="notifications" /><span className="dashboard-notification-dot" /></button>
          {notificationsOpen && <div id="dashboard-notifications-popover" className="dashboard-notifications-popover"><strong>{t("Notifications")}</strong>{["rm", "supervisor"].includes(user?.role) ? <>
            <p role={visiblePhaseSummary.error ? "alert" : "status"}>{visiblePhaseSummary.loading ? t("Checking phase notifications…") : visiblePhaseSummary.error ? t(visiblePhaseSummary.error)
              : t(user.role === "rm" ? "Pending phase reports: {count}" : "Unread phase notifications: {count}", { count: visiblePhaseSummary.count })}</p>
            <button type="button" className="dashboard-notifications-link" data-log-title="View recent client activity" onClick={() => { setActiveMenu?.("notifications"); setNotificationsOpen(false); }}>{t("View recent client activity")}</button>
          </> : <p>{t("Your account notifications will appear here.")}</p>}</div>}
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
