"use client";

import { useEffect, useState } from "react";
import "./styles/dashboardshell.css";
import "./styles/dashboard-dark.css";
import "./styles/dashboard-dark-cards.css";
import "./styles/dashboard-dark-tables.css";
import "./styles/dashboard-dark-dialogs.css";
import DashboardSideBarSection from "./subcomps/dashboardsidebarsection";
import DashboardDetailsSection from "./subcomps/dashboarddetailssection";
import useDashboardTheme, { DashboardThemeContext } from "./useDashboardTheme";
import { SettingsNavigationContext } from "@/app/context/SettingsNavigationContext";
import { useTranslation } from "@/app/context/LanguageContext";
import { DashboardNotificationsProvider } from "@/app/context/DashboardNotificationsContext";
import { DashboardNotificationToasts } from "./DashboardNotificationAlerts";

export default function DashboardShell({ config, onLogout, user, activeMenu, setActiveMenu, children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsRequest, setSettingsRequest] = useState(null);
  const { t } = useTranslation();
  const themeControls = useDashboardTheme();
  const { theme } = themeControls;
  const navigate = (menu, section = null) => {
    setSettingsRequest((current) => ({ section: menu === "profile" ? section : null, sequence: (current?.sequence || 0) + 1 }));
    setActiveMenu?.(menu);
    setMobileOpen(false);
  };
  const openSettingsSection = (section) => navigate("profile", section);

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event) => { if (event.key === "Escape") setMobileOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  return (
    <DashboardThemeContext.Provider value={themeControls}>
    <SettingsNavigationContext.Provider value={{ request: settingsRequest, openSection: openSettingsSection }}>
    <DashboardNotificationsProvider user={user}>
    <div className={`dashboard-container${collapsed ? " sidebar-is-collapsed" : ""}`} data-role={user?.role}>
      {mobileOpen && <button type="button" className="dashboard-sidebar-backdrop" data-log-title="Close navigation" onClick={() => setMobileOpen(false)} aria-label={t("Close navigation")} />}
      <DashboardSideBarSection config={config} user={user} activeMenu={activeMenu} setActiveMenu={navigate} onLogout={onLogout} collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <DashboardDetailsSection onLogout={onLogout} user={user} config={config} activeMenu={activeMenu} setActiveMenu={navigate} mobileOpen={mobileOpen} onOpenMobile={() => setMobileOpen(true)} theme={theme}>{children}</DashboardDetailsSection>
    </div>
    <DashboardNotificationToasts onNavigate={navigate} />
    </DashboardNotificationsProvider>
    </SettingsNavigationContext.Provider>
    </DashboardThemeContext.Provider>
  );
}
