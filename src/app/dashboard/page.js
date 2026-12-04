"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { dashboardConfigs } from "./config";
import { logUIAction } from "@/lib/logUIAction";
import { getRoleLabel } from "@/lib/roles";
import { useTranslation, UiText } from "@/app/context/LanguageContext";
import { useUser } from "../context/UserContext";
import { useRouter, useSearchParams } from "next/navigation";

import ActionLogger from "./components/ActionLogger";
import RMsPage from "./components/dashboardshell/pages/RMsPage";
import TeamsPage from "./components/dashboardshell/pages/TeamsPage";
import UserPage from "./components/dashboardshell/pages/UserPage";
import LogsPage from "./components/dashboardshell/pages/LogsPage";
import ReportsPage from "./components/dashboardshell/pages/ReportsPage";
import ProfilePage from "./components/dashboardshell/pages/ProfilePage";
import SettingsPage from "./components/dashboardshell/pages/SettingsPage";
import HelpPage from "./components/dashboardshell/pages/HelpPage";
import UserGuidePage from "./components/dashboardshell/pages/UserGuidePage";
import IMAttachmentsPage from "./components/dashboardshell/pages/IMAttachmentsPage";
import DashboardShell from "./components/dashboardshell/dashboardshell";
import ClientsPage from "./components/dashboardshell/pages/ClientsPage";
import RegistryPage from "./components/dashboardshell/pages/RegistryPage";
import ScheduledPage from "./components/dashboardshell/pages/ScheduledPage";
import ApprovalsPage from "./components/dashboardshell/pages/ApprovalsPage";
import UnderReviewPage from "./components/dashboardshell/pages/UnderReviewPage";
import RMDashboard from "./components/dashboardshell/pages/RMDashboard";
import CompaniesPage from "./components/dashboardshell/pages/CompaniesPage";
import OnboardingPage from "./components/dashboardshell/pages/OnboardingPage";
import OnboardingStatusPage from "./components/dashboardshell/pages/OnboardingStatusPage";
import SupervisorsPage from "./components/dashboardshell/pages/SupervisorPage";
import SubmissionsPage from "./components/dashboardshell/pages/SubmissionsPage";
import SubmittedDocumentsPage from "./components/dashboardshell/pages/SubmittedDocumentsPage";
import ClientSubmissionsPage from "./components/dashboardshell/pages/ClientSubmissionsPage";
import ClientDashboard from "./components/dashboardshell/pages/ClientDashboard";
import SupervisorDashboard from "./components/dashboardshell/pages/SupervisorDashboard";
import SuperAdminDashboard from "./components/dashboardshell/pages/SuperAdminDashboard";

import NotificationsPage from "./components/dashboardshell/pages/NotificationsPage";
import RMTeamsPage from "./components/dashboardshell/pages/RMTeamsPage";
import { rmHelpSections } from "./components/dashboardshell/pages/rmHelpContent";
import { rmUserGuideSections, rmUserGuideTopics } from "./components/dashboardshell/pages/rmUserGuideContent";
// import SettingsPage from "./components/dashboardshell/pages/SettingsPage";
// import DemoUsers from "./components/dashboardshell/pages/DemoUsers";
// import DemoRequests from "./components/dashboardshell/pages/DemoRequests";
// import DemoRequests from "./components/dashboardshell/pages/RequestedDemonstration";
// import RequestedDemonstration from "./components/dashboardshell/pages/RequestedDemonstration";

const getPageMap = (userRole, setActiveMenu) => {
  const baseMap = {
    // "demo users": <DemoUsers />,
    // "system settings": <SettingsPage />,
    // requesteddemonstration: <RequestedDemonstration />,

    rms: <RMsPage />,
    logs: <LogsPage />,
    users: <UserPage />,
    clients: <ClientsPage />,
    registry: <RegistryPage />,
    scheduled: <ScheduledPage />,
    approvals: <ApprovalsPage />,
    reports: <ReportsPage />,
    profile: <SettingsPage />,
    companies: <CompaniesPage />,
    onboarding: <OnboardingPage />,
    supervisors: <SupervisorsPage />,
    submissions: <SubmissionsPage onCancel={() => setActiveMenu("dashboard")} />,
    onboardingstatus: <OnboardingStatusPage onNavigate={setActiveMenu} />,
    underreview: <UnderReviewPage />,
    notifications: <NotificationsPage />,
  };

  // Role-based dashboard override
  if (userRole === "superadmin") {
    return {
      ...baseMap,
      dashboard: <SuperAdminDashboard />,
    };
  }

  if (userRole === "supervisor") {
    return {
      ...baseMap,
      teams: <TeamsPage />,
      documents: <SubmittedDocumentsPage onCancel={() => setActiveMenu("dashboard")} />,
      profile: <SettingsPage />,
      help: <HelpPage onNavigate={setActiveMenu} />,
      userguide: <UserGuidePage />,
      imattachments: <IMAttachmentsPage />,
      dashboard: <SupervisorDashboard />,
    };
  }

  if (userRole === "rm") {
    return {
      ...baseMap,
      teams: <RMTeamsPage />,
      documents: <SubmittedDocumentsPage onCancel={() => setActiveMenu("dashboard")} />,
      imattachments: <IMAttachmentsPage title="Attachments" description="Attach additional client information for your Compliance Officer." emptyText="Attachments you add for your clients will appear here." />,
      userguide: <UserGuidePage sections={rmUserGuideSections} topics={rmUserGuideTopics} description="Step-by-step guides with screenshots for everything you can do as an Investment Manager." searchExample="Search for a topic, e.g. add client" />,
      help: <HelpPage onNavigate={setActiveMenu} sections={rmHelpSections} description="Explore every Investment Manager section, its functions, actions and window contents." />,
      dashboard: <RMDashboard />,
    };
  }

  if (userRole === "client") {
    return {
      ...baseMap,
      dashboard: <ClientDashboard />,
      submissions: <ClientSubmissionsPage />,
    };
  }

  return {
    ...baseMap,
    dashboard: <div><UiText text="🏠 Super Admin Dashboard Overview" /></div>,
  };
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<p><UiText text="Loading..." /></p>}>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const { t: tUi } = useTranslation();
  const { user, logout, loading } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeMenu, setActiveMenu] = useState("");
  const logoutPending = useRef(false);

  useEffect(() => {
    // Wait for the auto-login check to finish before deciding to redirect.
    if (loading || logoutPending.current) return;

    if (!user) {
      router.replace("/login");
      return;
    }

    const config = dashboardConfigs[user.role] || dashboardConfigs.client;
    const menuParam = searchParams?.get("menu");
    const menuKeys = config?.sidebar?.menu?.map((item) => item.key) || [];

    if (menuParam && menuKeys.includes(menuParam)) {
      setActiveMenu(menuParam);
      router.replace("/dashboard");
      return;
    }

    // Set default menu based on role
    const firstMenuItem = config?.sidebar?.menu?.[0]?.key || "dashboard";
    if (!activeMenu) {
      setActiveMenu(firstMenuItem);
    }
  }, [user, router, activeMenu, searchParams, loading]);

  if (loading || !user) return <p><UiText text="Loading..." /></p>;

  const handleLogout = async () => {
    if (logoutPending.current) return;
    logoutPending.current = true;
    try {
      await logUIAction("logout", { username: user.username });
      await logout();
      // Load a fresh login document after clearing the cookie and router cache.
      window.location.replace("/login");
    } catch (err) {
      logoutPending.current = false;
      console.error("Logout failed:", err);
      window.alert(tUi("Unable to log out. Please try again."));
    }
  };

  const config = dashboardConfigs[user.role] || dashboardConfigs.client;

  return (
    <DashboardShell
      config={config}
      onLogout={handleLogout}
      user={user}
      activeMenu={activeMenu}
      setActiveMenu={setActiveMenu}
    >
      {/* 🔒 Tracks every button/menu interaction in the dashboard for the audit log */}
      <ActionLogger context="dashboard" />
      {getPageMap(user.role, setActiveMenu)[activeMenu] || <div><UiText text="Welcome" /> {getRoleLabel(user.role)}!</div>}
    </DashboardShell>
  );
}
