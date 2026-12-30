
import { useTranslation } from "@/app/context/LanguageContext";
import DashboardPageLoading from "../pages/loading/DashboardPageLoading";
import { dashboardConfigs } from "../../../config";

export default function DashboardMenuSection({ activeMenu, userRole, children }) {
  const { t: tUi } = useTranslation();
  const tableMenus = ["companies", "supervisors", "users", "clients", "rms", "imaccess", "teams", "registry", "scheduled", "approvals", "underreview", "onboardingstatus", "verification", "submissions", "documents", "imattachments", "reports", "records", "logs", "demo users", "requesteddemonstration"];
  const managementPage = tableMenus.includes(activeMenu) || (["superadmin", "supervisor", "rm"].includes(userRole) && activeMenu === "notifications");
  const sharedPageBackground = managementPage || ["help", "userguide"].includes(activeMenu) || (userRole === "client" && activeMenu === "onboarding");
  const brandedPage = !managementPage && !["dashboard", "profile", "help", "userguide", "onboarding", "notifications"].includes(activeMenu);
  const pageLabel = dashboardConfigs[userRole]?.sidebar.menu.find((menu) => menu.key === activeMenu)?.label || activeMenu || "dashboard";
  return (
    <DashboardPageLoading key={`${userRole}:${activeMenu}`} pageLabel={pageLabel}>
      <div className={`dashboard-menus-section${activeMenu === "dashboard" ? " dashboard-home-content" : ""}${brandedPage ? " dashboard-menus-bg" : ""}${sharedPageBackground ? " dashboard-management-content" : ""}`} id="dashboard-content" role="region" aria-label={tUi("Dashboard content")}>{children}</div>
    </DashboardPageLoading>
  );
}
