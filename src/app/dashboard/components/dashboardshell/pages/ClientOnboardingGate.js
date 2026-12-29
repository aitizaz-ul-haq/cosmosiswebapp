"use client";

import { UiText } from "@/app/context/LanguageContext";
import { useClientOnboardingAccess } from "@/app/context/ClientOnboardingAccessContext";
import { blockedOnboardingResponse, clientOnboardingBlocked } from "@/lib/clientOnboardingAccess";
import ClientOnboardingStatus, { hasOnboardingStatusPanel } from "./ClientOnboardingStatus";
import "./styles/client-onboarding-access.css";

export default function ClientOnboardingGate({ enabled, title, children, requireEditable = false, requireCompleted = false, onboardingPage = false }) {
  const { loading, status, assignedRm, onboarding, error, refresh } = useClientOnboardingAccess();
  if (enabled && requireCompleted && status && status !== "completed") return <ClientOnboardingStatus
    status={status} assignedRm={assignedRm} onboarding={onboarding} pageTitle={title} completionRequired
  />;
  if (enabled && onboardingPage && hasOnboardingStatusPanel(status)) return <ClientOnboardingStatus status={status} assignedRm={assignedRm} onboarding={onboarding}>
    {!clientOnboardingBlocked(status) ? children : null}
  </ClientOnboardingStatus>;
  if (!enabled || (!clientOnboardingBlocked(status) && (!requireEditable || status === "ongoing") && (!requireCompleted || status === "completed"))) return children;
  const email = assignedRm?.email;
  const contact = typeof email === "string" && email.includes("@") && !/[\r\n]/.test(email)
    ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Onboarding status enquiry")}` : null;
  return <section className="client-onboarding-access">
    <h1><UiText text={title} /></h1>
    <div className="client-onboarding-access-card" role="status" aria-live="polite">
      <p><UiText text={loading ? "Checking your onboarding status…" : !status && error ? error : blockedOnboardingResponse(status).error} /></p>
      {!loading && <div className="client-onboarding-access-actions">
        {status === "completed" && <>
          <a href="/dashboard?menu=submissions" className="dash-action-btn dash-btn-neutral"><UiText text="View submitted information" /></a>
          <a href="/dashboard?menu=documents" className="dash-action-btn dash-btn-neutral"><UiText text="View submitted documents" /></a>
        </>}
        {contact ? <a href={contact} className="dash-action-btn dash-btn-green" data-log-title="Contact assigned Investment Manager about onboarding"><UiText text="Contact Investment Manager" /></a>
          : <span><UiText text="Your Investment Manager's contact details are unavailable." /></span>}
        <button type="button" className="dash-action-btn dash-btn-neutral" onClick={refresh}><UiText text="Retry" /></button>
      </div>}
    </div>
  </section>;
}
