
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import DashboardShellIcon from "./dashboardshellicon";

export default function DashboardSidebarMenuContainer({ config, activeMenu, setActiveMenu, collapsed }) {
  const { t: tUi } = useTranslation();
  return (
    <nav className="dashboard-sidebar-menu-container" aria-label={tUi("Dashboard navigation")}>
      {(config?.sidebar?.menu || []).map((item) => (
        <button type="button" className={`menu-options ${activeMenu === item.key ? "active" : ""}`} key={item.key} onClick={() => setActiveMenu?.(item.key)} data-log-title={`Menu: ${item.label}`} aria-current={activeMenu === item.key ? "page" : undefined} title={collapsed ? tUi(item.label) : undefined}>
          <DashboardShellIcon name={item.icon || (item.key === "onboarding" ? "companies" : item.key)} size={24} />
          <span className="menu-options-label"><UiText text={item.label} /></span>
        </button>
      ))}
    </nav>
  );
}
