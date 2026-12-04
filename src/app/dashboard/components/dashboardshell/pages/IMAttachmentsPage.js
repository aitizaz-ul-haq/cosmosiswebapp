"use client";
import { UiText } from "@/app/context/LanguageContext";

import { Icon } from "./dashboard/DashboardUI";
import "./modalkit/modalkit.css";
import "./styles/managementtable.css";
import "./styles/imattachments.css";

// Placeholder: Investment Managers will attach extra information to clients here; only Compliance Officers see it.
// The Investment Manager dashboard reuses the page with its own title, description and empty-state text.
export default function IMAttachmentsPage({
  title = "IM Attachments",
  description = "Additional information that Investment Managers attach to clients.",
  emptyText = "Attachments added by Investment Managers will appear here.",
}) {
  return (
    <div className="management-table-page im-attachments-page">
      <header className="management-table-heading">
        <h1><UiText text={title} /></h1>
        <p><UiText text={description} /></p>
      </header>
      <section className="im-attachments-empty" aria-live="polite">
        <Icon name="imattachments" size={30} />
        <h2><UiText text={"Nothing to show yet"} /></h2>
        <p><UiText text={emptyText} /></p>
      </section>
    </div>
  );
}
