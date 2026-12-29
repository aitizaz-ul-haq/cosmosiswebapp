"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { dashboardConfigs } from "./config";
import { logUIAction } from "@/lib/logUIAction";
import { getRoleLabel } from "@/lib/roles";
import { useTranslation, UiText } from "@/app/context/LanguageContext";
import { useUser } from "../context/UserContext";
import { useRouter, useSearchParams } from "next/navigation";
import { ClientOnboardingAccessProvider } from "../context/ClientOnboardingAccessContext";
import ClientOnboardingGate from "./components/dashboardshell/pages/ClientOnboardingGate";

import ActionLogger from "./components/ActionLogger";
import RMsPage from "./components/dashboardshell/pages/RMsPage";
import IMAccessControlPage from "./components/dashboardshell/pages/IMAccessControlPage";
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
import VerificationPage from "./components/dashboardshell/pages/VerificationPage";
import RecordsPage from "./components/dashboardshell/pages/RecordsPage";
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
import { clientHelpSections } from "./components/dashboardshell/pages/clientHelpContent";
import { clientUserGuideSections, clientUserGuideTopics } from "./components/dashboardshell/pages/clientUserGuideContent";
// import SettingsPage from "./components/dashboardshell/pages/SettingsPage";
// import DemoUsers from "./components/dashboardshell/pages/DemoUsers";
// import DemoRequests from "./components/dashboardshell/pages/DemoRequests";
// import DemoRequests from "./components/dashboardshell/pages/RequestedDemonstration";
// import RequestedDemonstration from "./components/dashboardshell/pages/RequestedDemonstration";

const getPageMap = (userRole, setActiveMenu, rmTeams, selectedProfileId) => {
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
    submissions: <SubmissionsPage selectedProfileId={selectedProfileId} onShowAll={() => setActiveMenu("submissions")} onCancel={() => setActiveMenu("dashboard")} />,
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
      imaccess: <IMAccessControlPage />,
      teams: <TeamsPage />,
      verification: <VerificationPage />,
      records: <RecordsPage onNavigate={setActiveMenu} />,
      documents: <SubmittedDocumentsPage selectedProfileId={selectedProfileId} onShowAll={() => setActiveMenu("documents")} onCancel={() => setActiveMenu("dashboard")} />,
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
      reports: <ReportsPage title="Report" description="Client reports for your Compliance Officer." />,
      verification: <VerificationPage />,
      records: <RecordsPage onNavigate={setActiveMenu} />,
      teams: <RMTeamsPage teams={rmTeams} />,
      documents: <SubmittedDocumentsPage selectedProfileId={selectedProfileId} onShowAll={() => setActiveMenu("documents")} onCancel={() => setActiveMenu("dashboard")} />,
      imattachments: <IMAttachmentsPage title="Add Attachments" description="Attach additional information to a client’s record for your Compliance Officer." emptyText="Attachments you add for your clients will appear here." />,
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
      documents: <SubmittedDocumentsPage />,
      userguide: <UserGuidePage sections={clientUserGuideSections} topics={clientUserGuideTopics} description="Step-by-step guides with screenshots for your client dashboard and onboarding." searchExample="Search for a topic, e.g. upload documents" />,
      help: <HelpPage onNavigate={setActiveMenu} sections={clientHelpSections} description="Explore your client dashboard, onboarding, submissions and account settings." searchHint="Try “password”, “personal details”, “upload” or “submissions”." emptyHint="Try a section name, action or field such as “onboarding”, “signature” or “document size”." />,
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
  const [submissionTarget, setSubmissionTarget] = useState({ identity: "", profileId: "" });
  const [teamMembership, setTeamMembership] = useState({ identity: "", teams: [], settled: false });
  const logoutPending = useRef(false);
  const accountIdentity = `${user?.role || ""}:${user?.id || user?._id || ""}:${user?.companyId || ""}`;
  const membershipMatches = teamMembership.identity === accountIdentity;
  const teams = membershipMatches ? teamMembership.teams : [];
  const membershipSettled = membershipMatches && teamMembership.settled;
  const hasTeam = user?.role === "rm" && teams.length > 0;
  const baseConfig = dashboardConfigs[user?.role] || dashboardConfigs.client;
  const config = useMemo(() => user?.role === "rm" ? {
    ...baseConfig,
    sidebar: { ...baseConfig.sidebar, menu: baseConfig.sidebar.menu.filter((item) => item.key !== "teams" || hasTeam) },
  } : baseConfig, [baseConfig, hasTeam, user?.role]);

  useEffect(() => {
    if (user?.role !== "rm") return;
    let active = true;
    let requestVersion = 0;
    setTeamMembership({ identity: accountIdentity, teams: [], settled: false });
    const loadTeams = async () => {
      const version = ++requestVersion;
      try {
        const response = await fetch("/api/teams", { credentials: "include", cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.teams)) throw new Error("Unable to load teams");
        if (active && version === requestVersion) setTeamMembership({ identity: accountIdentity, teams: data.teams, settled: true });
      } catch {
        if (active && version === requestVersion) {
          setTeamMembership({ identity: accountIdentity, teams: [], settled: true });
        }
      }
    };
    loadTeams();
    window.addEventListener("focus", loadTeams);
    return () => {
      // Let pending reads finish; inactive or superseded loads cannot update membership.
      active = false;
      window.removeEventListener("focus", loadTeams);
    };
  }, [accountIdentity, user?.role]);

  useEffect(() => {
    // Wait for the auto-login check to finish before deciding to redirect.
    if (loading || logoutPending.current) return;

    if (!user) {
      router.replace("/login");
      return;
    }

    const menuParam = searchParams?.get("menu");
    const menuKeys = config?.sidebar?.menu?.map((item) => item.key) || [];

    // Keep a Team deep link pending until the account's membership is known.
    if (user.role === "rm" && menuParam === "teams" && !membershipSettled) return;

    if (user.role === "rm" && menuParam === "teams" && !hasTeam) {
      setActiveMenu("dashboard");
      router.replace("/dashboard");
      return;
    }

    if (menuParam && menuKeys.includes(menuParam)) {
      setSubmissionTarget({ identity: "", profileId: "" });
      setActiveMenu(menuParam);
      const formQuery = new URLSearchParams();
      for (const key of ["phase", "section"]) if (/^\d+$/.test(searchParams.get(key) || "")) formQuery.set(key, searchParams.get(key));
      router.replace(formQuery.size ? `/dashboard?${formQuery}` : "/dashboard");
      return;
    }

    // Set default menu based on role
    const firstMenuItem = config?.sidebar?.menu?.[0]?.key || "dashboard";
    if (!menuKeys.includes(activeMenu)) {
      setActiveMenu(firstMenuItem);
    }
  }, [user, router, activeMenu, searchParams, loading, config, membershipSettled, hasTeam]);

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

  const navigate = (menu, profileId = "") => {
    setSubmissionTarget({ identity: accountIdentity, profileId: ["submissions", "documents"].includes(menu) ? String(profileId) : "" });
    setActiveMenu(user.role === "rm" && menu === "teams" && !hasTeam ? "dashboard" : menu);
  };
  const selectedProfileId = submissionTarget.identity === accountIdentity ? submissionTarget.profileId : "";
  const visibleMenu = user.role === "rm" && activeMenu === "teams" && !hasTeam ? "dashboard" : activeMenu;
  const awaitingTeamLink = user.role === "rm" && searchParams?.get("menu") === "teams" && !membershipSettled;

  return (
    <ClientOnboardingAccessProvider key={accountIdentity} user={user}>
    <DashboardShell
      config={config}
      onLogout={handleLogout}
      user={user}
      activeMenu={visibleMenu}
      setActiveMenu={navigate}
    >
      {/* 🔒 Tracks every button/menu interaction in the dashboard for the audit log */}
      <ActionLogger context="dashboard" />
      <ClientOnboardingGate onboardingPage={visibleMenu === "onboarding"} requireCompleted={["submissions", "documents"].includes(visibleMenu)} enabled={user.role === "client" && ["onboarding", "submissions", "documents"].includes(visibleMenu)} title={visibleMenu === "onboarding" ? "Client Onboarding" : visibleMenu === "documents" ? "Submitted Documents" : "Submitted Information"}>
        {awaitingTeamLink ? <p><UiText text="Loading..." /></p> : getPageMap(user.role, navigate, teams, selectedProfileId)[visibleMenu] || <div><UiText text="Welcome" /> {getRoleLabel(user.role)}!</div>}
      </ClientOnboardingGate>
    </DashboardShell>
    </ClientOnboardingAccessProvider>
  );
}
