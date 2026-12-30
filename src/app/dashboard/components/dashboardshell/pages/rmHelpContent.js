import { complianceHelpSections, deleteConfirmation, tableSearch } from "./complianceHelpContent";

// Investment Manager Help. Sections whose behaviour is identical to the Compliance Officer dashboard reuse
// the same English strings (and therefore the same translations) from complianceHelpContent.js.
const compliance = (key) => complianceHelpSections.find((section) => section.key === key);
const complianceFunction = (key, title) => compliance(key).functions.find((item) => item.title === title);

const clientDetailsData = "Full name, email, phone, status, onboarding type, shared Investment Managers, company and creation date.";

export const rmHelpSections = [
  {
    key: "dashboard", title: "Dashboard", icon: "chart",
    description: "Track your clients and open the work that needs attention.",
    functions: [
      { title: "Overview cards", action: "Read the four summary cards to monitor your portfolio.", data: "Total clients, completed onboardings, in-progress onboardings and scheduled meetings. The values update from your assigned and shared clients." },
      { title: "Client Onboarding Progress", action: "Use All Clients, In Progress, Completed or Under Review to filter the chart.", data: "Client names and onboarding progress across the six phases, with the chart legend explaining each colour." },
      { title: "Upcoming Scheduled Clients", action: "Review your next scheduled onboardings. View all opens the Scheduled page.", data: "The soonest scheduled clients with their scheduled date and time." },
      { title: "Latest Submissions and Recent Client Activity", action: "Read the latest submission rows and the recent activity list. View all opens the related section.", data: "Recent submission records with client, stage and status, plus recorded client events such as new clients and completed onboardings.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      complianceFunction("dashboard", "Header search, notifications and account menu"),
      complianceFunction("dashboard", "Light mode, dark mode and sidebar controls"),
    ],
  },
  {
    key: "clients", title: "Clients", icon: "user",
    description: "Create and manage the clients assigned to or shared with you.",
    functions: [
      { title: "Browse, search and paginate Clients", action: tableSearch, data: "Name, phone, status, progress, onboarding type and who assigned the client. Row actions are Info, Edit, Email and Delete.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Add Client window", action: "Choose Add Client, complete the fields and choose Save. Cancel or Close dismisses the window without saving.", data: "Full name, email, phone, onboarding type and your remarks. Saving submits the new client to your Compliance Officer for approval." },
      { title: "Edit Client window", action: "Choose Edit, change the client’s account or access details and choose Save Changes. Leave with Cancel or Close to discard the changes.", data: "Username, full name, email, phone and an optional new password. Leave the password blank to keep the current one." },
      { title: "Client Info window", action: "Choose Info for a client that is not scheduled. Scroll inside the window to read all sections. Email opens a message to the client; Close returns to Clients.", data: clientDetailsData },
      { title: "Email a Client", action: "Choose Email in the row or Client Info window to open your email application addressed to that client.", data: "The client’s stored email address." },
      { title: "Delete Client confirmation", action: deleteConfirmation, data: "The selected client’s name and your password confirmation." },
    ],
  },
  {
    key: "registry", title: "Awaiting Registry", icon: "file",
    description: "Register clients approved by your Compliance Officer.",
    functions: [
      { title: "Browse, search and paginate Awaiting Registry", action: tableSearch, data: "Clients approved by your Compliance Officer and ready to be registered. Row actions are Info, Edit, Register and Delete." },
      { title: "Register window: Register now or Schedule onboarding", action: "Choose Register for a client, then pick one of the two options or Cancel to close the window.", data: "Register now creates the client’s credentials and emails them to the client right away. Schedule onboarding lets you create the credentials now and have them emailed on the date and time you choose." },
      { title: "Schedule onboarding date and time", action: "After choosing Schedule onboarding, pick the date and time for the onboarding and confirm it. The client moves to the Scheduled page.", data: "The scheduled registration date and time, shown later in Scheduled and in the Upcoming Scheduled Clients dashboard panel." },
      { title: "Info and Edit in Awaiting Registry", action: "Choose Info to read the client details, or Edit to update them before registering. Save Changes saves; Cancel or Close discards.", data: clientDetailsData },
      { title: "Delete Awaiting Registry client confirmation", action: deleteConfirmation, data: "The selected client’s name and your password confirmation." },
    ],
  },
  {
    key: "scheduled", title: "Scheduled", icon: "calendar",
    description: "Follow onboardings scheduled for a future date and time.",
    functions: [
      { title: "Browse, search and paginate Scheduled", action: tableSearch, data: "Full name, email, phone, onboarding type, status and the scheduled date and time. Row actions are Details and Delete." },
      { title: "Scheduled Details window", action: "Choose Details to read the schedule and client information, then Close to return to the list.", data: "The client’s details together with the scheduled registration date and time." },
      { title: "Delete Scheduled client confirmation", action: deleteConfirmation, data: "The selected client’s name and your password confirmation." },
    ],
  },
  {
    key: "onboardingstatus", title: "Onboarding Status", icon: "chart",
    description: "Follow clients whose onboarding is In progress, On hold or Cancelled.",
    functions: [
      complianceFunction("onboardingstatus", "Search, status filters, phase filters and pagination"),
      complianceFunction("onboardingstatus", "Details and Onboarding Timeline"),
      complianceFunction("onboardingstatus", "Client Details tab"),
      complianceFunction("onboardingstatus", "Remarks tab"),
      { title: "Change status and Email Client actions", action: "On a collapsed client row, choose Change status to move the client between In progress, On hold and Cancelled. Expand the client to use Email Client, which opens a message to the client.", data: "The client’s current status and stored email address. Status changes are saved immediately and update the list.", note: "Reports is a main sidebar page immediately above Records." },
    ],
  },
  {
    key: "verification", title: "IM Verification", icon: "listCheck",
    description: "Review submitted information and documents, then add your IM verification remarks.",
    functions: [
      { title: "Verify onboarding", action: "Choose Verify beside a client with IM verification status.", data: "Choose View beside a phase to review its saved information, or View Doc to open a submitted document." },
      { title: "IM verification remarks", action: "Enter IM verification remarks, then choose Verify to send the client to compliance verification.", data: "Compliance verification", note: "When a client completes a phase, the assigned Investment Manager must submit a phase completion report from Notifications. Compliance receives the completion and submitted-report notifications. Pending phase reports must be submitted before IM verification." },
    ],
  },
  {
    key: "records", title: "Records", icon: "file",
    description: "Open Records to view completed clients and their submitted information and documents.",
    functions: [
      { title: "Records", action: tableSearch, data: "Completed", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      complianceFunction("records", "View information"),
      complianceFunction("records", "Portfolio"),
      { title: "Reports", action: "Select Reports in Portfolio to read dated IM and compliance reports from client creation through final verification.", data: "IM verification remarks", note: "Choose a report on the left to read its complete remarks on the right. The author's name, designation and recorded date and time appear below." },
    ],
  },
  {
    key: "reports", title: "Reports", icon: "file",
    description: "Client reports for your Compliance Officer.",
    functions: [
      { title: "Report clients and pagination", action: tableSearch, data: "Report lists your assigned or shared clients who are In progress, On hold or Cancelled. Generate report creates a client report. View reports opens that client's saved history. Latest report opens their newest report directly.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Generate and save a client report", action: "Choose Generate report. Enter Report remarks of up to 10,000 characters, review the recorded progress and phase checklist, then choose Save report.", data: "Date and Time are automatic. Saving records the server time, author, remarks and an immutable progress snapshot in the client's history.", note: "Green ticks mean Completed; red crosses mean Remaining. Non-individual onboarding progress is unavailable. The current phase alone does not prove completion." },
      { title: "Report history and saved details", action: "Search the report list, then select a report on the left to read its saved details on the right.", data: "The newest report is selected first. Each title shows the saved date, Investment Manager and recorded progress.", note: "Saved reports cannot be edited or deleted. Uploading files and exporting PDFs are not available here." },
      { title: "Contact Compliance Officer", action: "Click Contact Compliance Officer at the bottom right to open your email app.", data: "All active Compliance Officers in your company are addressed, with a client report subject.", note: "Contact is available in report history, saved details and Latest report." },
      { title: "Report loading and save failures", action: "Read the error and choose Retry. A failed save keeps your remarks so you can retry without retyping. Close the generation window before saving to discard the draft.", data: "A report enters the client's history only after saving succeeds." },
    ],
  },
  {
    key: "teams", title: "Team", icon: "users",
    description: "Team appears only when you belong to a team created by your Compliance Officer.",
    functions: [
      { title: "Browse, search and paginate Teams", action: tableSearch, data: "Team name, team leader, team members and team size for the teams you lead or belong to.", note: "Team membership is managed by your Compliance Officer." },
      { title: "Team Leader Assessment", action: "Click Details on the team's row. Only the team leader can choose Evaluate team members.", data: "Choose an Overall rating from 1 to 5 and enter Team leader remarks.", note: "Click Submit assessment to save the assessment to the member's record." },
      { title: "Compliance Officer remarks", action: "Open Team Leader Assessment for a member to read your saved assessments and Compliance Officer remarks.", data: "Submitted assessments cannot be edited or deleted. Compliance Officer remarks are added to the saved assessment." },
    ],
  },
  {
    key: "submissions", title: "Client Information", icon: "file",
    description: "Unlock and inspect the phase information view for your clients.",
    functions: [
      complianceFunction("submissions", "Pass key window: Enter, unlock and Cancel"),
      complianceFunction("submissions", "Search clients and paginate submitted information"),
      complianceFunction("submissions", "Expand phases and view the latest submission"),
      { title: "View phase information window", action: "Choose View next to a phase, or View latest submission on the client row. Read the sections inside the window and choose Close to return.", data: "Client name, phase number and name, subsection headings, and each subsection’s Status, Submitted on and Details fields.", note: "This phase information currently contains generated sample data for interface testing. It is not a saved copy of the client’s completed form, and the generated completion dates must not be treated as submission evidence." },
    ],
  },
  {
    key: "documents", title: "Client Documents", icon: "file",
    description: "Review uploaded client documents and their storage usage.",
    functions: compliance("documents").functions,
  },
  {
    key: "imattachments", title: "Add Attachments", icon: "imattachments",
    description: "Attach additional information to a client’s record for your Compliance Officer.",
    functions: [
      { title: "Add Attachments placeholder", action: "Open Add Attachments from the Submissions dropdown to see the section.", data: "Nothing yet: the page currently shows an empty state.", note: "Adding attachments is not available yet. Attachments you add here will be visible to your Compliance Officer only." },
    ],
  },
  {
    key: "notifications", title: "Notifications", icon: "bell",
    description: "Read client onboarding activity, access changes and team updates.",
    functions: [
      {
        ...complianceFunction("notifications", "Notification reader"),
        data: "Notifications include prerequisites, phase and subsection progress, uploaded documents, submitted or amended applications, compliance decisions, access changes and team updates.",
      },
      complianceFunction("notifications", "Search and Read or Unread filter"),
      complianceFunction("notifications", "Read status and retry"),
      complianceFunction("notifications", "Bell previews and popup alerts"),
    ],
  },
  compliance("profile"),
  {
    key: "help", title: "Help", icon: "info",
    description: "Find dashboard functions, actions, window contents and current availability.",
    functions: [
      { title: "Search functions, actions, modals and data", action: "Type a section name, function, button, window or data field in Search Help. Matching functions appear under their sidebar section. Use Clear search to restore the complete guide.", data: "Documentation for every Investment Manager sidebar section, including dialog windows (modals), their fields, actions and unavailable features. Search checks headings and descriptions; it does not search private client records." },
      { title: "Browse sidebar sections and open a page", action: "Choose a topic to smoothly scroll the information panel to its functions. Search and the section list stay in place. Choose Open section on a section card to navigate to that dashboard page.", data: "Dashboard, Clients, Awaiting Registry, Scheduled, Onboarding Status, Reports, Teams, Client Information, Client Documents, Add Attachments, Notifications, Settings and Help. Opening a protected section still requires its pass key check." },
      complianceFunction("help", "Back to top"),
      complianceFunction("help", "Text magnifier"),
    ],
  },
];
