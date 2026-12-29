"use client";

import { UiText } from "@/app/context/LanguageContext";
import { PHASE_CONFIG } from "./clientStatusShared";
import Icon from "./modalkit/Icon";

const STATUS_CONTENT = {
  on_hold: {
    tone: "hold", icon: "warning", title: "Onboarding on hold",
    message: "Your onboarding has been put on hold. Please contact your Investment Manager.",
  },
  cancelled: {
    tone: "cancelled", icon: "cross", title: "Onboarding cancelled",
    message: "Your onboarding has been cancelled. Please contact your Investment Manager.",
  },
  im_verification: {
    tone: "im", icon: "hourglass", title: "IM verification",
    message: "Your information and documents are under Investment Manager verification. Please wait while your submission is reviewed.",
  },
  compliance_verification: {
    tone: "compliance", icon: "officer", title: "Compliance verification",
    message: "Your information and documents are under Compliance Officer verification. Please wait while your submission is reviewed.",
  },
  completed: {
    tone: "complete", icon: "check", title: "Onboarding complete",
    message: "Your onboarding is complete. Your information and documents have been verified.",
  },
};

const COMPLETION_REQUIRED_CONTENT = {
  tone: "im", icon: "hourglass", title: "Onboarding not complete",
  message: "Your submitted information and documents will be available once your onboarding is complete.",
};

export const hasOnboardingStatusPanel = (status) => Boolean(STATUS_CONTENT[status === "awaiting_verification" ? "im_verification" : status]);

function StatusIcon({ name }) {
  return <svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-status-icon={name}>
    {name === "warning" && <><path d="M24 12v15" /><circle cx="24" cy="35" r="1.7" fill="currentColor" stroke="none" /></>}
    {name === "cross" && <path d="m15 15 18 18M33 15 15 33" />}
    {name === "hourglass" && <><path d="M14 6h20M14 42h20M16 6v8c0 5 5 7 8 10-3 3-8 5-8 10v8M32 6v8c0 5-5 7-8 10 3 3 8 5 8 10v8" /><path d="M17 14h14M17 36h14" /></>}
    {name === "officer" && <><circle cx="24" cy="12" r="7" /><path d="M7 43v-8a12 12 0 0 1 10-12l7 6 7-6a12 12 0 0 1 10 12v8M17 23l-3 9 10 11 10-11-3-9M21 27l3 6 3-6M24 33v10" /></>}
    {name === "check" && <path d="m12 24 8 8 17-18" />}
  </svg>;
}

// Blocked clients receive only a progress outline, never their form answers or uploads.
function ProgressPreview({ onboarding, title }) {
  const completed = new Set((onboarding?.completedSteps || []).map(Number));
  return <div className="client-onboarding-status-preview">
    <h1><UiText text={title} /></h1>
    <div className="client-onboarding-status-preview-card">
      <h2><UiText text="Onboarding Progress" /></h2>
      <div className="client-onboarding-status-preview-phases">
        {PHASE_CONFIG.map((phase) => <div key={phase.phase}>
          <span className={completed.has(phase.phase) ? "is-complete" : ""}>{completed.has(phase.phase) ? <Icon name="check" size={18} /> : phase.phase}</span>
          <strong><UiText text={phase.name} /></strong>
        </div>)}
      </div>
    </div>
  </div>;
}

export default function ClientOnboardingStatus({ status, assignedRm, onboarding, children, pageTitle = "Client Onboarding", completionRequired = false }) {
  const content = STATUS_CONTENT[status === "awaiting_verification" ? "im_verification" : status]
    || (completionRequired ? COMPLETION_REQUIRED_CONTENT : null);
  if (!content) return children || null;
  const email = assignedRm?.email?.trim();
  const contact = email && /^[^\s@]+@[^\s@]+$/.test(email)
    ? `mailto:${encodeURIComponent(email).replace(/%40/gi, "@")}?subject=${encodeURIComponent("Onboarding status enquiry")}` : null;

  return <section className={`client-onboarding-status client-onboarding-status--${content.tone}`}>
    <div className="client-onboarding-status-background" aria-hidden="true" inert="">
      {children || <ProgressPreview onboarding={onboarding} title={pageTitle} />}
    </div>
    <div className="client-onboarding-status-foreground">
      <div className="client-onboarding-status-panel" role="status" aria-live="polite" aria-atomic="true">
        <span className="client-onboarding-status-icon"><StatusIcon name={content.icon} /></span>
        <h1><UiText text={content.title} /></h1>
        <p><UiText text={content.message} /></p>
        <div className="client-onboarding-status-contact">
          {contact ? <a href={contact} className="dash-action-btn dash-btn-green" data-log-title={`Contact assigned Investment Manager: ${status}`}><Icon name="mail" size={18} /><UiText text="Contact Investment Manager" /></a>
            : <><button type="button" className="dash-action-btn dash-btn-green" disabled><Icon name="mail" size={18} /><UiText text="Contact Investment Manager" /></button><small><UiText text="Your Investment Manager's contact details are unavailable." /></small></>}
        </div>
      </div>
    </div>
  </section>;
}
