"use client";
import { UiText } from "@/app/context/LanguageContext";


import { useDashboardPageLoading } from "../loading/DashboardPageLoading";
import "../styles/generictable.css";
import "../styles/managementtable.css";

export default function TablePageLayout({
  title = "Table",
  description,
  children,
  loading = false,
  className = "",
  panelClassName = "",
}) {
  useDashboardPageLoading(loading);

  return (
    <section className={`management-table-page ${className}`.trim()} data-table={title.toLowerCase()}>
      <header className="management-table-heading">
        <h1><UiText text={title} /></h1>
        {description && <p><UiText text={description} /></p>}
      </header>
      <div className={`generic-table-container management-table-panel ${panelClassName}`.trim()} aria-busy={loading}>
        {children}
      </div>
    </section>
  );
}
