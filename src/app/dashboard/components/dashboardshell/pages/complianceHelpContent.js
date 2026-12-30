import { FONT_SIZE_SETTINGS_ENABLED } from "@/lib/userPreferences";

export const tableSearch = "The field filter includes every data column displayed in the table. Choose All Fields to search across them, or choose one column and type in Search. Clear the search to restore the list. The page controls show up to 10 records at a time and move between matching results.";
export const deleteConfirmation = "Delete opens a confirmation window naming the selected record. Enter your own account password and choose Delete. Cancel or Close leaves the record unchanged; controls wait while the request is being processed.";
const approvalDetails = "Full name, email, phone, status, onboarding type, assigned Investment Manager, shared Investment Managers, assigned by, Investment Manager remarks and creation date.";

// Describe the controls that exist today. Keep unavailable features explicit so Help
// does not imply that opening a page generates reports or saves sample submissions.
export const complianceHelpSections = [
  {
    key: "dashboard", title: "Dashboard", icon: "chart",
    description: "Understand company activity and open the work that needs attention.",
    functions: [
      { title: "Overview cards", action: "Read the four summary cards to monitor your company.", data: "Investment Manager count, active clients, completed onboardings and in-progress onboardings. Active clients exclude On hold and Cancelled. Monthly comparisons appear when the underlying dates are available." },
      { title: "Onboarding Progress by Client", action: "Use All Clients, In Progress, Completed or Under Review to filter the chart.", data: "Client names and onboarding progress across the six phases. An empty state appears when no clients match." },
      { title: "Pending Approvals and Quick Actions", action: "Review and View all open Pending Approvals. Quick Actions also open Under Review, Reports and Onboarding Status.", data: "The five most recent pending clients, company name and time since creation.", note: "Investment Managers generate reports. Compliance Officers review the saved snapshots." },
      { title: "Recently Submitted Information", action: "Choose View submitted information to open the pass-key-protected Submitted Information page.", data: "Up to five recent submission records with date and time, client name, company, assigned Investment Manager, stage and status.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Investment Manager Performance", action: "Choose This Month, Last Month or All Time to change the reporting period.", data: "Each manager’s name, assigned client total, clients in the selected period, completed onboardings and in-progress onboardings." },
      { title: "Header search, notifications and account menu", action: "Search dashboard pages by name in the top bar and select a result, or press Enter to open the first result. The bell shows recent notification previews; select a preview to open it in Notifications. The account menu opens Settings or logs you out.", data: "Page names, your account name and designation, and a link to recorded recent client activity. The header search finds pages; use this Help page to search individual functions." },
      { title: "Light mode, dark mode and sidebar controls", action: "Select the current light or dark icon in the top bar to open Appearance in Settings. Change the theme there. Your choice is saved to your account. Collapse or expand the sidebar; on a phone, use the menu button to open it.", data: "The current appearance and the same sidebar destinations in either theme. Theme changes also apply to dialog windows." },
    ],
  },
  {
    key: "rms", title: "Investment Managers", icon: "briefcase",
    description: "Manage Investment Manager accounts within your company.",
    functions: [
      { title: "Browse, search and paginate Investment Managers", action: tableSearch, data: "Name, email, phone and company. Row actions are Details, Email, Edit and Delete." },
      { title: "Team Leader Assessment", action: "Click Details on the Investment Manager's row, then open an assessment under Team Leader Assessment.", data: "Enter Compliance Officer remarks and save them. The team leader can read your remarks on the assessment." },
      { title: "Add Investment Manager window", action: "Choose Add Investment Manager, complete the form and choose Save. Cancel or Close dismisses the form.", data: "Required username, full name, email, phone and password. The username is used to log in; the account is created as an Investment Manager in your company." },
      { title: "Edit Investment Manager window", action: "Choose Edit for the account, update its details and choose Save Changes. Leave New Password blank to keep the existing password.", data: "Username, full name, email, phone and optional new password. Password fields have a show/hide control." },
      { title: "Email an Investment Manager", action: "Choose Email to open your email application addressed to the manager. Compose and send the message there.", data: "The selected Investment Manager’s email address." },
      { title: "Delete Investment Manager confirmation", action: deleteConfirmation, data: "The selected Investment Manager’s name and your password confirmation." },
    ],
  },
  {
    key: "imaccess", title: "IM Access Control", icon: "shield",
    description: "Manage login, submitted data, downloads and client creation for your company's Investment Managers.",
    functions: [
      { title: "Permissions", action: "Choose Permissions beside an Investment Manager.", note: "Changes take effect after you save. Each data permission is controlled separately." },
      { title: "Profile activation", action: "Allow this Investment Manager to log in. Turning this off also ends access for existing sessions." },
      { title: "Data access control", action: "Allow access to clients' submitted onboarding information.", data: "Allow access to clients' submitted documents and document previews." },
      { title: "Download submitted data", action: "Allow downloads of submitted information and documents when the related data access is enabled." },
      { title: "Add clients", action: "Allow this Investment Manager to add new clients." },
      { title: "Save Changes", action: "Switch permissions on or off, then choose Save Changes." },
    ],
  },
  {
    key: "teams", title: "Teams", icon: "users",
    description: "Group Investment Managers under a leader and contact the group.",
    functions: [
      { title: "Browse, search and paginate Teams", action: tableSearch, data: "Team name, team leader and team members. Row actions are Email Team Leader, Edit, View and Delete. Retry reloads the list after a loading error." },
      { title: "Add Team window", action: "Choose Add Team. Enter a unique team name, select one Team Leader and at least one Team Member, then choose Add Team. Add Team Member creates another selector; Remove removes that member row. Cancel closes the form.", data: "Team name, one leader and a list of members selected from active Investment Managers in your company. A leader cannot also be a member, and members cannot be repeated. At least two active managers are needed." },
      { title: "Edit Team window", action: "Choose Edit to rename the team, reassign its leader, or add and remove members. Choose Save Changes to save.", data: "The current team name, leader and selected members. Unavailable assignments are shown for replacement or removal before saving." },
      { title: "View Team window", action: "Choose View to inspect the team. Close returns to the list. Send message to team opens a group email in your email application.", data: "Team name, member count, leader name and email, and each member’s name and email. Unavailable accounts or emails are identified." },
      { title: "Email Team Leader and Send message to team", action: "Email Team Leader addresses the leader only. Send message to team, inside View, addresses the leader and every member with duplicate email addresses removed. Send the message from your email application.", data: "The selected recipients and a subject containing the team name. The actions are disabled when required email addresses are unavailable; repair the relevant Investment Manager account first." },
      { title: "Delete Team confirmation", action: deleteConfirmation, data: "The selected team name and your password confirmation. Deleting a team removes its grouping record; the Investment Manager accounts remain." },
    ],
  },
  {
    key: "clients", title: "Clients", icon: "user",
    description: "Manage client accounts, assignments, access and onboarding details.",
    functions: [
      { title: "Browse, search and paginate Clients", action: tableSearch, data: "Name, status, progress, onboarding type, assigned Investment Manager, shared Investment Managers and assigned by. Hover over shortened names to see the full value. Phone and email are available in Info.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Add Client window", action: "Choose Add Client, complete the fields and choose Save. Select an assigned Investment Manager. Enable sharing and select additional managers when shared access is needed. Cancel or Close dismisses the form.", data: "Username, full name, email, phone, status, onboarding type (Individual, Joint, Corporate or Trust), assigned Investment Manager, password and sharing selections. Required fields are marked in the form." },
      { title: "Edit Client window", action: "Choose Edit, change the client’s account or access details and choose Save Changes. Leave New Password blank to retain the existing password. Use the sharing checkbox and manager selections to update access.", data: "Username, full name, email, phone, status, onboarding type, assigned Investment Manager, optional new password and shared Investment Managers." },
      { title: "Client Info window", action: "Choose Info for a client that is not scheduled. Scroll inside the window to read all sections. Email opens a message to the client; Close returns to Clients.", data: "Client Information: full name, username, email and phone. Company: company name. Onboarding & Progress: status, type and individual phase/progress. Assignment & Access: assigned to, assigned by and shared with. Additional Information: Investment Manager remarks and creation date." },
      { title: "Client Schedule Details window", action: "For a Scheduled client, Info opens Client Schedule Details. Read the schedule and choose Close to return.", data: "Overview status, onboarding type, Investment Manager, shared with and assigned by; Investment Manager remarks; scheduled date, time, time zone and location; your local time when different; and creation date.", note: "Compliance Officers have a read-only schedule view. Scheduled passwords, credential copy actions and Edit schedule belong to the Investment Manager view." },
      { title: "Email a Client", action: "Choose Email in the row or Client Info window to open your email application addressed to that client.", data: "The client’s stored email address." },
      { title: "Delete Client confirmation", action: deleteConfirmation, data: "The selected client’s name and your password confirmation." },
    ],
  },
  {
    key: "onboardingstatus", title: "Onboarding Status", icon: "chart",
    description: "Follow clients whose onboarding is In progress, On hold or Cancelled.",
    functions: [
      { title: "Search, status filters, phase filters and pagination", action: "Search client names, creation dates, remarks, statuses or phases. Combine the search with status and phase dropdown filters. Use page controls for up to 10 clients per page.", data: "Client name, date added, Investment Manager remarks, current status, individual onboarding phase and progress. Read more and Show less expand or shorten long remarks.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Details and Onboarding Timeline", action: "Choose Details or expand the client row. In Onboarding Timeline, inspect Prerequisites and Phases 1–6. Collapse closes the expanded panel.", data: "Phase names and subsection headings, submitted indicators, current phase and pending sections. Submitted colours use recorded completed phases or a submitted/approved application; individual subsection submission status is not tracked separately.", note: "The phase timeline is available for Individual onboarding. The other onboarding types show an availability message." },
      { title: "Client Details tab", action: "Expand a client and choose Client Details. Use the tab buttons or left/right arrow keys to switch tabs.", data: "Full name, email, phone, onboarding type, Investment Manager, shared with, company, assigned by, date added, status and current phase." },
      { title: "Remarks tab", action: "Choose Remarks to read the Investment Manager’s saved remarks. Read more and Show less control long text.", data: "The remarks text and whether a remarks entry is present." },
      { title: "Submitted Information and Notify Investment Manager actions", action: "In an expanded client, Submitted Information opens that section and its pass key prompt. Unlock it, then search for the client there.", data: "Company clients and phase submission summaries in the Submitted Information destination.", note: "Notify Investment Manager is currently disabled. Compliance Officers cannot change client status from this page; status controls are available in the Investment Manager view." },
    ],
  },
  {
    key: "verification", title: "Compliance Verification", icon: "listCheck",
    description: "Review clients verified by their Investment Manager, then add your compliance verification remarks.",
    functions: [
      { title: "Verify onboarding", action: "Choose Verify beside a client with Compliance verification status.", data: "Choose View beside a phase to review its saved information, or View Doc to open a submitted document." },
      { title: "Compliance verification remarks", action: "Review the IM verification remarks, enter Compliance verification remarks, then choose Verify to complete onboarding.", data: "Final Onboarding Report" },
      { title: "Contact Investment Manager", action: "Choose Contact Investment Manager to open an email addressed to the client's assigned Investment Manager.", data: "Investment Manager" },
    ],
  },
  {
    key: "records", title: "Records", icon: "file",
    description: "Open Records to view completed clients and their submitted information and documents.",
    functions: [
      { title: "Records", action: tableSearch, data: "Completed", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "View information", action: "In Records, choose View information or View docs to open that section in Portfolio, then enter its pass key.", data: "Submitted phases" },
      { title: "Portfolio", action: "Choose Portfolio beside a completed client to open Information, Documents and Reports in one reader.", data: "Select Information or Documents, then enter that section's pass key to read the permitted saved content.", note: "Information and Documents keep separate pass-key checks and respect your current data and download permissions." },
      { title: "Reports", action: "Select Reports in Portfolio to read dated IM and compliance reports from client creation through final verification.", data: "IM verification remarks", note: "Choose a report on the left to read its complete remarks on the right. The author's name, designation and recorded date and time appear below." },
    ],
  },
  {
    key: "approvals", title: "Pending Approvals", icon: "checkCircle",
    description: "Inspect new clients and approve them or move them into review.",
    functions: [
      { title: "Browse, search and paginate Pending Approvals", action: tableSearch, data: "Clients waiting for approval: full name, email, phone, status and onboarding type. Row actions are Details and Delete." },
      { title: "Pending Approval Details window", action: "Choose Details to open the client information window. Read the information cards and remarks. Close dismisses the window.", data: approvalDetails },
      { title: "Email and Verify inside Details", action: "Email opens a message addressed to the client. Verify opens the Nemesis website in a new browser tab.", data: "The client’s email address and the external Nemesis website.", note: "Verify opens the website; it does not automatically verify the client or update their status." },
      { title: "Review a pending client", action: "In Details, choose Review to move the client to Under Review. A successful update removes them from Pending Approvals and closes Details.", data: "The selected client’s existing information is retained with an Under review status.", note: "Under-review and approval decisions require remarks. The original author, remarks and decision date are saved in the client's onboarding report history." },
      { title: "Approve a pending client", action: "In Details, choose Approve to make the client ready for the Investment Manager to register. A successful update closes Details and removes the client from this list.", data: "The selected client moves to Awaiting registry. The Investment Manager completes registration immediately or schedules it.", note: "Under-review and approval decisions require remarks. The original author, remarks and decision date are saved in the client's onboarding report history." },
      { title: "Delete pending client confirmation", action: deleteConfirmation, data: "The pending client’s name and your password confirmation." },
    ],
  },
  {
    key: "underreview", title: "Under Review", icon: "search",
    description: "Review clients previously moved out of Pending Approvals.",
    functions: [
      { title: "Browse, search and paginate Under Review", action: tableSearch, data: "Clients with Under review status: full name, email, phone, status and onboarding type. Row actions are Details and Delete." },
      { title: "Under Review Details window", action: "Choose Details to read the client information and Investment Manager remarks. Close dismisses the window.", data: approvalDetails },
      { title: "Email and Verify inside review Details", action: "Email opens a message to the client. Verify opens the Nemesis website in a new tab; it does not change the client’s record.", data: "The client’s stored email address and the external Nemesis website." },
      { title: "Approve an Under Review client", action: "Choose Approve inside Details. After the update succeeds, the client leaves Under Review and Details closes.", data: "The client’s status becomes Awaiting registry so the Investment Manager can register or schedule onboarding.", note: "Under-review and approval decisions require remarks. The original author, remarks and decision date are saved in the client's onboarding report history." },
      { title: "Delete Under Review client confirmation", action: deleteConfirmation, data: "The client’s name and your password confirmation." },
    ],
  },
  {
    key: "reports", title: "Reports", icon: "file",
    description: "Review saved client reports across your company.",
    functions: [
      { title: "Report clients and pagination", action: tableSearch, data: "Reports lists clients in your company who are In progress, On hold or Cancelled. View reports opens a client's saved history. Latest report opens their newest report directly.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Report history and saved details", action: "Search the report list, then select a report on the left to read its saved details on the right.", data: "The newest report is selected first. Each title shows the saved date, Investment Manager and recorded progress.", note: "Saved reports cannot be edited or deleted. Uploading files and exporting PDFs are not available here." },
      { title: "Contact Investment Manager", action: "Click Contact Investment Manager at the bottom right to open your email app.", data: "Contact Investment Manager addresses the selected report's author, or the assigned manager when no reports are saved. The client report subject is filled in.", note: "Contact is available in report history, saved details and Latest report." },
      { title: "Recorded progress and phase status", action: "Read the saved progress and phase checklist in report details. Green ticks mean Completed; red crosses mean Remaining.", data: "Reports preserve the client's recorded onboarding state when saved. Non-individual onboarding progress is unavailable.", note: "Investment Managers generate reports. The Compliance Officer view reviews saved reports and cannot change their snapshots." },
      { title: "Report loading failures", action: "Read the error and choose Retry to load the client list, report history or saved details again.", data: "Retry does not create or alter a saved report." },
    ],
  },
  {
    key: "notifications", title: "Notifications", icon: "bell",
    description: "Read recorded client activity across your company.",
    functions: [
      { title: "Notification reader", action: "Select a notification title in the left sidebar to read its complete message and recorded details on the right.", data: "Title, full Description, Date and Time, the affected User, their Email when available, the Recipient viewing it, and confirmed Status. Read status is remembered across visits." },
      { title: "Search and Read or Unread filter", action: "Choose a search field, type in Search and combine it with All notifications, Unread or Read. Clear Search and choose All notifications to restore the full list.", data: "Matching notifications remain in the sidebar with their confirmed read status." },
      { title: "Read status and retry", action: "Selecting a notification saves Read status for your signed-in account; other users keep their own read status. If saving fails, the notification stays Unread and the reader offers Retry.", data: "Notifications are saved inside the application; no email or push alert is sent." },
      { title: "Bell previews and popup alerts", action: "Click a notification preview in the bell menu to open it in Notifications.", data: "New notifications appear across dashboard pages as up to six translucent green and purple title alerts. Dismiss an alert with its close button; selecting its title opens that notification in the reader." },
    ],
  },
  {
    key: "submissions", title: "Submitted Information", icon: "file",
    description: "Unlock and inspect the phase information view for engaged clients.",
    functions: [
      { title: "Pass key window: Enter, unlock and Cancel", action: "Enter your 4-digit Pass Key 1 with the on-screen keypad, keyboard or numpad and choose Enter to unlock Submitted Information. Digits appear as asterisks. Cancel, Close or Escape returns to Dashboard. The prompt appears each time you reopen the section. While Pass Key 1 is still 0000, a warning offers Cancel or Go to Settings to change it first.", data: "Your pass key is checked for this unlock. An incorrect pass key or a failed request displays an error for retry. Repeated incorrect attempts are temporarily blocked." },
      { title: "Search clients and paginate submitted information", action: "Choose All Fields, Client, Status, Phase or Date created and search the list. Date created matches the displayed date text. Use the pagination controls to browse up to 10 matching clients at a time.", data: "Clients with In progress, On hold or Cancelled status; client username or name, date added, current phase and status. Non-individual types do not currently provide phase entries.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Expand phases and view the latest submission", action: "Choose anywhere on a client row, the client name, or Details to expand or collapse the phase list. View latest submission opens the latest available phase directly.", data: "Phase number and name, Completed or In progress status, completion date/time when present, and completed subsection counts." },
      { title: "View phase information window", action: "Choose View next to a phase, or View latest submission on the client row. Read the sections inside the window and choose Close to return.", data: "Client name, phase number and name, subsection headings, and each subsection’s Status, Submitted on and Details fields.", note: "This phase information currently contains generated sample data for interface testing. It is not a saved copy of the client’s completed form, and the generated completion dates must not be treated as submission evidence. The window is read-only for Compliance Officers." },
    ],
  },
  {
    key: "documents", title: "Submitted Documents", icon: "file",
    description: "Review uploaded client documents and their storage usage.",
    functions: [
      { title: "Documents pass key window: Enter, unlock and Cancel", action: "Enter your 4-digit Pass Key 2 with the on-screen keypad, keyboard or numpad and choose Enter to unlock Submitted Documents. Cancel, Close or Escape returns to Dashboard. Reopening Submitted Documents asks for your pass key again. While Pass Key 2 is still 0000, a warning offers Cancel or Go to Settings to change it first.", data: "Only after unlocking does the section load its document list. Incorrect pass keys and request failures show an error for retry." },
      { title: "Browse, search and paginate document storage", action: tableSearch + " Retry reloads the list if document loading fails.", data: "Client Name, Documents Uploaded and Total Storage Used. Unknown file sizes are labelled unavailable; partial totals distinguish known storage from unavailable sizes. Review is disabled when a client has no documents.", note: "Completed clients appear only in the Records client table after final Compliance verification." },
      { title: "Document Viewer", action: "Choose Review for a client to open Document Viewer. Use the left sidebar to switch documents; Close or Back to Documents returns to the client list.", data: "The viewer lists document titles and file details on the left, with the selected document preview on the right." },
      { title: "Document Viewer: PDF, image and text previews", action: "PDF, supported images and plain text can be previewed. Use Retry Preview when loading fails, or Open Document in New Tab to open the full file when permitted.", data: "Client name, document name, file type, file size, upload time and the file preview. Plain-text previews show up to 200,000 characters and identify shortened content; Open Document provides the full file.", note: "Some file types and external PDF links do not have an inline preview. A preview message explains when to use Open Document. Missing or invalid file links cannot be opened." },
      { title: "Back to Documents and Close viewer", action: "Back to Documents or the viewer’s Close control returns to the client document table.", data: "The current client’s uploaded files and selected document. This section provides document review; it has no upload, edit or delete document action." },
    ],
  },
  {
    key: "profile", title: "Settings", icon: "settings",
    description: "Manage your personal details, company details and password.",
    functions: [
      { title: "Account summary and settings sections", action: "Read the four account cards across the top; on a narrow screen, scroll that row horizontally. Below them, choose Change Profile Password, Change Pass Key, Appearance, Language, Personal Information or Company Information to expand it. Opening a section closes the previous section; choose it again to collapse it.", data: "Account Status, Role, Company and Member Since, followed by the settings sections. Personal Information shows username, full name, phone, company, role, email, account status and account creation date." },
      { title: "Personal Information and Edit Personal Information window", action: "Expand Personal Information to view your details. Choose the Edit button in the bottom-right corner of the section, update your details and choose Save Changes. Cancel or Close dismisses the window.", data: "Full name, email and phone can be edited. The window does not change your username, role or company assignment. Saving errors appear within the window." },
      { title: "Company Information and Edit Company Information window", action: "Expand Company Information to view your company. Choose the Edit button in its bottom-right corner to open Edit Company Information, then Save Changes to save or Cancel to dismiss. If company details are unavailable, the section explains this and editing is disabled.", data: "Company details, primary contact and saved logo. Editable fields are Company Name, Legal Name, Website, Registration Number, Tax ID and Company logo.", note: "Choose Upload company logo or Replace company logo, select a PNG, JPEG or WebP image up to 2 MB and 4096 by 4096 pixels, then Save Changes. Google Drive must be connected by your Super Admin." },
      { title: "Change Profile Password", action: "Expand Change Profile Password, enter Current Password and New Password, then choose Change Password. Use the eye controls to show or hide each field. Read the success or error message before leaving the page.", data: "Your current and new passwords. Both are required; the new password must contain at least six characters and differ from the current password. The fields clear after a successful change." },
      { title: "Change Pass Key", action: "Expand Change Pass Key. For Pass Key 1 (Submitted Information) or Pass Key 2 (Submitted Documents), enter your account password and the new 4-digit pass key twice, then choose Change Pass Key 1 or Change Pass Key 2.", data: "Your account password and a new 4-digit pass key other than 0000. New accounts start with 0000 and must change it before the section opens. The fields clear after a successful change." },
      ...(FONT_SIZE_SETTINGS_ENABLED ? [{ title: "Appearance: Font size", action: "Expand Appearance and use the Headings and Text sliders under Font size. Each slider has four positions: Small, Default, Medium and Big. The change applies immediately and is saved to your account.", data: "Headings covers titles of pages, sections and windows; Text covers descriptions, tables, forms and all other text. Each step changes the size by 1.5 px and the default sits between Small and Medium." }] : []),
      { title: "Appearance: Light mode and Dark mode", action: "Expand Appearance and use the Dark mode toggle to switch between light and dark. The top-bar icon shows the active mode and opens this section.", data: "Your appearance preference, saved to your account and applied throughout the dashboard and its dialogs." },
      { title: "Language", action: "Expand Language to select your preferred interface language. The flag in the top bar opens this section directly.", data: "Language and appearance are saved to your account. All entered and displayed data stays in English." },
      { title: "Log Out", action: "Open the account menu and choose Log Out to end the session and return to the login page.", data: "The signed-in account. If logout fails, an error lets you retry." },
    ],
  },
  {
    key: "help", title: "Help", icon: "info",
    description: "Find dashboard functions, actions, window contents and current availability.",
    functions: [
      { title: "Search functions, actions, modals and data", action: "Type a section name, function, button, window or data field in Search Help. Matching functions appear under their sidebar section. Use Clear search to restore the complete guide.", data: "Documentation for every Compliance Officer sidebar section, including dialog windows (modals), their fields, actions and unavailable features. Search checks headings and descriptions; it does not search private client records." },
      { title: "Browse sidebar sections and open a page", action: "Choose a topic to smoothly scroll the information panel to its functions. Search and the section list stay in place. Choose Open section on a section card to navigate to that dashboard page.", data: "Dashboard, Investment Managers, Teams, Clients, Onboarding Status, Pending Approvals, Under Review, Reports, Notifications, Submitted Information, Submitted Documents, Settings and Help. Opening a protected section still requires its password check." },
      { title: "Back to top", action: "After scrolling down, choose the circular Back to top button in the bottom-right corner to smoothly return to the start of the information panel. If your device requests reduced motion, scrolling is immediate.", data: "The top of the Help information panel. Search and the section list stay in place. Keyboard focus returns to the information panel." },
      { title: "Text magnifier", action: "Choose the circular magnifying-glass button above Back to top, then move over Help text to read it through a circular lens at twice its usual size. On a touch screen, touch and move over the text. Left-click anywhere, choose the button again or press Escape to turn the lens off.", data: "An enlarged view of the Help text beneath the pointer. The underlying page layout and search results stay in place, and the button is highlighted while the lens is enabled." },
    ],
  },
];
