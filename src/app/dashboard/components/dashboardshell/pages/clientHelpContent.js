// Client-only Help. These instructions describe the available client controls,
// including saved form answers, progress and document availability.
export const clientHelpSections = [
  {
    key: "dashboard", title: "Dashboard", icon: "chart",
    description: "See your onboarding progress, pending tasks and recent document uploads.",
    functions: [
      {
        title: "Onboarding summary cards",
        action: "Read Onboarding Status, Current Phase, Overall Completion and Last Updated at the top of your dashboard.",
        data: "Your saved status, current phase, completed phases, progress and last updated date. Final submission shows IM verification, followed by Compliance verification. Onboarding is complete after both reviews.",
        note: "Opening a phase does not mark it completed. Progress reflects validated, saved subsections and completed phases.",
      },
      {
        title: "Onboarding Phase Progress and Pending Actions",
        action: "Choose View all phases, a pending action or View all to open Onboarding. Expand the phase you need and choose Start Phase N.",
        data: "The six phase names and their recorded status, together with outstanding actions such as providing proof of address, uploading identification and reviewing signatures.",
      },
      {
        title: "Recent Submissions",
        action: "Read your four most recent document uploads. View all submissions opens Submitted Information. To review saved files, expand Submissions in the sidebar and choose Submitted Documents.",
        data: "Upload date and time, document name, Onboarding Document type and Uploaded status.",
        note: "Uploaded confirms that a file was stored. It does not confirm that the file or your application has been approved.",
      },
      {
        title: "Profile Completion and View Profile",
        action: "Read the Profile Completion indicator. Choose View Profile to open Settings and review your account details.",
        data: "An estimate based on ten personal and address fields in your onboarding profile. It is separate from the six-phase completion count.",
      },
      {
        title: "Header search, account menu and navigation",
        action: "Type a page name in the top search bar and choose a result, or press Enter to open the first match. Escape closes the results. Choose your name for Settings or Log Out. Use the sidebar arrow to collapse navigation; on a phone, use Open navigation to show the menu.",
        data: "The client pages available to your account: Dashboard, Onboarding, Submitted Information, Submitted Documents, Settings, User Guide and Help. Expand the Submissions sidebar group for its two pages. Header search finds pages rather than your private form entries.",
      },
      {
        title: "Top-bar appearance, language and notifications",
        action: "Choose the sun or moon for Appearance, the flag for Language, or the gear for Settings. The bell opens the notifications menu.",
        data: "Appearance and language shortcuts for your account. The client notifications menu currently displays an availability message.",
      },
    ],
  },
  {
    key: "onboarding", title: "Onboarding", icon: "chart",
    description: "Read the prerequisites, explore the six phases and upload supporting documents.",
    functions: [
      {
        title: "Onboarding status notices",
        action: "Read the centered status notice and choose Contact Investment Manager for help. The sidebar remains available while the onboarding page is blurred.",
        data: "On hold uses a yellow warning, Cancelled a red cross, IM verification a green hourglass, Compliance verification a purple officer, and completed onboarding a green tick.",
      },
      {
        title: "Expand a phase or open a subsection",
        action: "Select Phase 1–6 in Onboarding Progress to expand its sections. Select the same phase again to collapse it. Choose Start Phase N to open the full form, or choose a subsection to open the form at that heading.",
        data: "Personal Details, Source of Wealth, Financial Profile, Risk Profile, Signature and Documentation Checklist. Each subsection shows its own saved completion status. Complete the current subsection and phase to unlock the next.",
        note: "The individual account form is available. Joint, corporate and trust onboarding currently show a coming-soon message.",
      },
      {
        title: "Phase 0: Prerequisites reader",
        action: "Select Phase 0: Prerequisites. Scroll to the end of Charges and Regulatory Information to enable Next. Read Terms and Conditions and scroll to the end to enable the final Close. Back returns to the previous document; the header Close or Escape leaves the reader.",
        data: "Your company's charges, regulatory information and terms. Reading the documents does not create a saved phase submission.",
      },
      {
        title: "Phase 1: Personal Details",
        action: "Expand Phase 1 and choose Start Phase 1, or select the subsection you want to inspect.",
        data: "Account Holders, National Client Identifier (NCI), Non-US Person Status Declaration, Investment Services, External Advisers and Daily News Wrap-Up.",
      },
      {
        title: "Phases 2 and 3: wealth and financial profile",
        action: "Open Phase 2 for Source of Wealth. Open Phase 3 for Financial Profile and use the scrollable form body to reach each section.",
        data: "Sources of wealth and funds; portfolio purpose, employment, assets, liabilities, net worth, proposed investment, annual income, annual expenditure, financial dependents, and investment knowledge and experience.",
      },
      {
        title: "Phases 4 and 5: risk and signature",
        action: "Open Phase 4 to explore the risk questions and strategy choices. Open Phase 5 to review the signature fields.",
        data: "Risk Questionnaire, Investment Strategy, Non-Standard Investments and Signatures.",
      },
      {
        title: "Saving answers and completing phases",
        action: "Before final submission, answers save automatically. Complete every applicable field to enable Next subsection; Complete phase validates the phase and returns to the timeline. After submission, use Save Changes to save valid answers and the updated PDF together.",
        data: "Complete onboarding submits all six phases and creates Filled Onboarding Form.pdf in Submitted Documents.",
        note: "Auto Fill supplies new random examples for the current subsection; review them before continuing. Use Magnifier enlarges the form. Phase 6 requires Identity and Proof of Address uploads and both checklist confirmations before Complete onboarding.",
      },
      {
        title: "Contact Investment Manager",
        action: "Choose Contact Investment Manager on the onboarding status notice or inside a phase to open your email application. Write and send your message there.",
        data: "Your assigned Investment Manager's email address. The button is disabled when their email is unavailable.",
      },
      {
        title: "Phase 6: choose and upload documents",
        action: "Open Phase 6: Documentation Checklist. Read the checklist and notes on the left, and use Upload Documents on the right. Choose documents selects files; Upload Documents saves them. On smaller screens, uploads appear below the checklist and notes.",
        data: "The selected file names and sizes, upload progress and saved document list. Supported files are PDF, JPG, PNG, GIF, WebP and TXT, with a maximum of 20 MB per nonempty file.",
        note: "Upload controls are available only while your account and onboarding permit uploads. Read the availability message if they are disabled and contact your Investment Manager for help.",
      },
      {
        title: "Uploaded Documents and upload errors",
        action: "Read Uploaded Documents and Storage used below the upload controls. Choose Open Document in New Tab to open a saved file. If loading fails, choose Retry. If an upload fails, check how many files were saved and upload the remaining selection again.",
        data: "Your stored document names, file sizes, document count and storage total. Missing file links or sizes are identified. Files already saved remain in the list if a later file fails.",
        note: "Choosing a file alone does not upload it. Uploaded files persist after a successful upload; this page currently has no delete or replace action.",
      },
    ],
  },
  {
    key: "submissions", title: "Submitted Information", icon: "file",
    description: "Expand Submissions in the sidebar and choose Submitted Information to explore your phase summaries.",
    functions: [
      {
        title: "Search your phase submissions",
        action: "Use All Fields, Phase number, Phase name or Status in the search dropdown. Type a phase number, name or status to narrow the list; clear the search text to restore it.",
        data: "Your phase number and name, completion time when shown, subsection progress and View action. Status search accepts Completed or In progress.",
        note: "Submitted Information becomes available after onboarding is complete. Continue saving and completing draft answers in Onboarding; Phase 6 uploads remain available while onboarding is in progress.",
      },
      {
        title: "View phase information window",
        action: "Choose View next to a phase to read its available subsections. Choose Close, the X or Escape to return to Submitted Information.",
        data: "Your name, phase number, phase name, exact saved answers and each subsection's save time and completion status.",
        note: "Only Completed clients can open Submitted Information and Submitted Documents. On hold and Cancelled show the same notice as Onboarding; IM and Compliance verification show review notices. Saving edited answers returns onboarding to IM verification and closes both pages until onboarding is complete again. Previous final reports remain saved; uploads remain read-only.",
      },
      {
        title: "Edit saved answers and contact your manager",
        action: "Choose Edit in a phase window to update saved answers. Contact Investment Manager opens your email app.",
        data: "Save Changes updates your form and PDF together. Moving to another subsection also saves your changes. Saved changes return your onboarding to IM verification. Cancel discards unsaved changes.",
      },
    ],
  },
  {
    key: "documents", title: "Submitted Documents", icon: "file",
    description: "Review your uploaded documents and the storage they use.",
    functions: [
      {
        title: "Browse your document storage",
        action: "Expand Submissions in the sidebar and choose Submitted Documents. Search the document choices by Name, Type, Size or Upload Date. Clear the search to restore all choices. If loading fails, choose Retry.",
        data: "Your saved uploads and Filled Onboarding Form.pdf appear here with their document count and storage usage. The PDF is created after final submission.",
        note: "Only Completed clients can open Submitted Information and Submitted Documents. On hold and Cancelled show the same notice as Onboarding; IM and Compliance verification show review notices. Saving edited answers returns onboarding to IM verification and closes both pages until onboarding is complete again. Previous final reports remain saved; uploads remain read-only.",
      },
      {
        title: "Review Documents on the page",
        action: "Choose an available document on the page to open Document Viewer. Each option shows the file name, size, upload date and availability. Unavailable documents cannot be opened.",
        data: "Client name, total document count and storage; each file’s name, size, upload date and availability. Missing dates, sizes or file links are identified.",
      },
      {
        title: "Document Viewer: PDF, image and text previews",
        action: "Choosing a document opens a read-only preview. PDF, supported images and plain text can be previewed. Use Retry Preview when a PDF or text load fails, or Open Document in New Tab to open the full file.",
        data: "The viewer shows your name, document name, type, size, upload time and preview. Text previews show up to 200,000 characters and identify shortened content. Open Document in New Tab provides the full file.",
        note: "Some file types and external PDF links have no inline preview. Use Open Document in New Tab when the preview message recommends it. Missing or invalid links cannot be opened.",
      },
      {
        title: "Back to Documents and Close viewer",
        action: "Back to Documents or Close returns to the document choices on the page. Your search and selected document are retained.",
        data: "The current client’s uploaded files and selected document. This section provides document review; it has no upload, edit or delete document action.",
      },
    ],
  },
  {
    key: "profile", title: "Settings", icon: "settings",
    description: "Review your account, update personal details and choose your preferences.",
    functions: [
      {
        title: "Account summary and client settings sections",
        action: "Read Account Status, Role, Company and Member Since across the top. Choose Change Profile Password, Appearance, Language or Personal Information to expand a section. Choose it again to collapse it.",
        data: "Your account summary and settings. Client accounts do not use the staff Change Pass Key sections.",
      },
      {
        title: "Personal Information and Edit Personal Information window",
        action: "Expand Personal Information to view your details. Choose the Edit button in the bottom-right corner of the section, update your details and choose Save Changes. Cancel or Close dismisses the window.",
        data: "Full name, email and phone can be edited. The window does not change your username, role or company assignment. Saving errors appear within the window.",
      },
      {
        title: "Change Profile Password",
        action: "Expand Change Profile Password, enter Current Password and New Password, then choose Change Password. Use the eye controls to show or hide each field. Read the success or error message before leaving the page.",
        data: "Your current and new passwords. Both are required; the new password must contain at least six characters and differ from the current password. The fields clear after a successful change.",
      },
      {
        title: "Appearance: Light mode and Dark mode",
        action: "Expand Appearance and use the Dark mode toggle to switch between light and dark. The top-bar icon shows the active mode and opens this section.",
        data: "Your appearance preference, saved to your account and applied throughout the dashboard and its dialogs.",
      },
      {
        title: "Language",
        action: "Expand Language to select your preferred interface language. The flag in the top bar opens this section directly.",
        data: "Language and appearance are saved to your account. All entered and displayed data stays in English.",
      },
      {
        title: "Log Out",
        action: "Open the account menu and choose Log Out to end the session and return to the login page.",
        data: "The signed-in account. If logout fails, an error lets you retry.",
      },
    ],
  },
  {
    key: "userguide", title: "User Guide", icon: "userguide",
    description: "Follow client tutorials with screenshots and step-by-step instructions.",
    functions: [
      {
        title: "Find and open a guide topic",
        action: "Open User Guide and search for a task such as opening a phase, uploading documents or changing your password. Choose a matching topic from the suggestions.",
        data: "Client tutorials grouped by dashboard section. The guide searches its instructions rather than your personal records.",
      },
      {
        title: "Read a tutorial and move between steps",
        action: "Read the screenshot and selected instruction. Choose Next or Back, select an instruction, or use the step dots to move through the tutorial. Start over returns to its first step.",
        data: "The topic name, section, screenshot and current step number. Screenshots use example records; they are not your account details.",
      },
    ],
  },
  {
    key: "help", title: "Help", icon: "info",
    description: "Find client dashboard controls, actions, fields and current availability.",
    functions: [
      {
        title: "Search functions, actions, modals and data",
        action: "Type a page name, button, window or field in Search Help. Matching functions appear under their sidebar section. Choose Clear search to restore all topics.",
        data: "Documentation for Dashboard, Onboarding, Submitted Information, Submitted Documents, Settings, User Guide and Help. Search checks this documentation and does not search your private records.",
      },
      {
        title: "Browse sidebar sections and open a page",
        action: "Choose a topic to scroll the information panel to that section while search and the section list stay in place. Choose Open section to open the page, or Go to guide to open the tutorials.",
        data: "The client sections and their available actions. Help explains current form, submission and notification limitations alongside the relevant controls.",
      },
      {
        title: "Back to top",
        action: "After scrolling down, choose the circular Back to top button in the bottom-right corner to smoothly return to the start of the information panel. If your device requests reduced motion, scrolling is immediate.",
        data: "The top of the Help information panel. Search and the section list stay in place. Keyboard focus returns to the information panel.",
      },
      {
        title: "Text magnifier",
        action: "Choose the circular magnifying-glass button above Back to top, then move over Help text to read it through a circular lens at twice its usual size. On a touch screen, touch and move over the text. Left-click anywhere, choose the button again or press Escape to turn the lens off.",
        data: "An enlarged view of the Help text beneath the pointer. The underlying page layout and search results stay in place, and the button is highlighted while the lens is enabled.",
      },
    ],
  },
];
