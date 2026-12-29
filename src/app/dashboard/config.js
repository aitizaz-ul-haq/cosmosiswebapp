// src/app/dashboard/configs.js
export const dashboardConfigs = {
  superadmin: {
    header: { logoText: "Superadmin", searchPlaceholder: "Search companies, compliance officers, users, reports..." },
    sidebar: {
      menu: [
        {
          key: "dashboard",
          label: "Dashboard",
          iconlink: "/images/dashboard.png",
        },
        // {
        //   key: "requesteddemonstration",
        //   label: "Demo Requests",
        //   iconlink: "/images/request.png",
        // },
        // {
        //   key: "demo users",
        //   label: "Demo Users",
        //   iconlink: "/images/demo.png",
        // },
        {
          key: "companies",
          label: "Companies",
          iconlink: "/images/building.png",
        },
        {
          key: "supervisors",
          label: "Compliance Officers",
          iconlink: "/images/manager.png",
        },
        {
          key: "users",
          label: "Users",
          iconlink: "/images/multiple-users-silhouette.png",
        },
        { key: "logs", label: "Logs", iconlink: "/images/file.png" },
        { key: "reports", label: "Reports", iconlink: "/images/report.png" },
        {
          key: "notifications",
          label: "Notifications",
          iconlink: "/images/bell-filled-white.svg",
        },
        // {
        //   key: "system settings",
        //   label: "System Settings",
        //   iconlink: "/images/settings.png",
        // },
        {
          key: "profile",
          label: "Settings",
          iconlink: "/images/profile-user.png",
        },
      ],
    },
  },
  supervisor: {
    header: { logoText: "Compliance Officer", searchPlaceholder: "Search clients, teams, submitted information, documents, reports..." },
    sidebar: {
      groups: {
        onboarding: { label: "Client Onboarding", icon: "grouponboarding" },
        submissions: { label: "Submissions", icon: "groupsubmissions" },
        management: { label: "Management", icon: "groupmanagement" },
      },
      menu: [
        { key: "dashboard", label: "Dashboard", iconlink: "/images/dashboard.png" },
        { key: "clients", label: "Clients", group: "onboarding", iconlink: "/images/clients.png" },
        { key: "onboardingstatus", label: "Onboarding Status", group: "onboarding", iconlink: "/images/OnboardingStatus.png" },
        { key: "verification", label: "Compliance Verification", group: "onboarding", icon: "verification" },
        { key: "approvals", label: "Pending Approvals", group: "onboarding", iconlink: "/images/tick-filled-white.svg" },
        { key: "underreview", label: "Under Review", group: "onboarding", iconlink: "/images/under-review-white.svg" },
        { key: "submissions", label: "Client Information", group: "submissions", iconlink: "/images/file.png" },
        { key: "documents", label: "Client Documents", group: "submissions", iconlink: "/images/file.png" },
        { key: "imattachments", label: "IM Attachments", group: "submissions", icon: "imattachments" },
        { key: "rms", label: "Investment Managers", group: "management", iconlink: "/images/Relationshipmanager.png" },
        { key: "imaccess", label: "IM Access Control", group: "management", icon: "verification" },
        { key: "teams", label: "Teams", group: "management", iconlink: "/images/multiple-users-silhouette.png" },
        { key: "reports", label: "Reports", iconlink: "/images/report.png" },
        { key: "records", label: "Records", iconlink: "/images/file.png" },
        { key: "notifications", label: "Notifications", iconlink: "/images/bell-filled-white.svg" },
        { key: "profile", label: "Settings", icon: "settings", iconlink: "/images/settings.png" },
        { key: "userguide", label: "User Guide", icon: "userguide" },
        { key: "help", label: "Help", icon: "help" },
      ],
    },
  },
  rm: {
    header: { logoText: "Investment Manager", searchPlaceholder: "Search clients, onboarding, submissions, reports..." },
    sidebar: {
      groups: {
        onboarding: { label: "Onboarding", icon: "grouponboarding" },
        submissions: { label: "Submissions", icon: "groupsubmissions" },
        management: { label: "Management", icon: "groupmanagement" },
      },
      menu: [
        { key: "dashboard", label: "Dashboard", iconlink: "/images/dashboard.png" },
        { key: "clients", label: "Clients", group: "onboarding", iconlink: "/images/clients.png" },
        { key: "registry", label: "Awaiting Registry", group: "onboarding", iconlink: "/images/file.png" },
        { key: "scheduled", label: "Scheduled", group: "onboarding", iconlink: "/images/file.png" },
        { key: "onboardingstatus", label: "Onboarding Status", group: "onboarding", iconlink: "/images/OnboardingStatus.png" },
        { key: "verification", label: "IM Verification", group: "onboarding", icon: "verification" },
        { key: "submissions", label: "Client Information", group: "submissions", iconlink: "/images/file.png" },
        { key: "documents", label: "Client Documents", group: "submissions", iconlink: "/images/file.png" },
        { key: "imattachments", label: "Add Attachments", group: "submissions", icon: "imattachments" },
        { key: "teams", label: "Team", group: "management", iconlink: "/images/multiple-users-silhouette.png" },
        { key: "reports", label: "Reports", iconlink: "/images/report.png" },
        { key: "records", label: "Records", iconlink: "/images/file.png" },
        { key: "notifications", label: "Notifications", iconlink: "/images/bell-filled-white.svg" },
        { key: "profile", label: "Settings", icon: "settings", iconlink: "/images/profile-user.png" },
        { key: "userguide", label: "User Guide", icon: "userguide" },
        { key: "help", label: "Help", icon: "help" },
      ],
    },
  },
  client: {
    header: { logoText: "Client", searchPlaceholder: "Search onboarding tasks, documents, or help..." },
    sidebar: {
      groups: {
        submissions: { label: "Submissions", icon: "groupsubmissions" },
      },
      menu: [
        {
          key: "dashboard",
          label: "Dashboard",
          iconlink: "/images/dashboard.png",
        },
        { 
          key: "onboarding", 
          label: "Onboarding",
          iconlink: "/images/building.png",
        },
        {
          key: "submissions",
          label: "Submitted Information",
          group: "submissions",
          iconlink: "/images/file.png",
        },
        { key: "documents", label: "Submitted Documents", group: "submissions", iconlink: "/images/file.png" },
        { 
          key: "profile", 
          label: "Settings",
          icon: "settings",
          iconlink: "/images/profile-user.png",
        },
        { key: "userguide", label: "User Guide", icon: "userguide" },
        { key: "help", label: "Help", icon: "help" },
      ],
    },
  },
};
