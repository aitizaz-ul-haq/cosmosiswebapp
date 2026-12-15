"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


// Form phases toggle their inline details; Phase 0 opens the document reader.
export default function OnboardingTimeline({ phases, activePhase, expandedPhase, onSelect, isPhaseSubmitted, isPhaseLocked = () => false }) {
  const { t: tUi } = useTranslation();
  return (
    <div className="onb-timeline-scroll" role="region" aria-label={tUi("Onboarding phases")} tabIndex={0}>
      <div className="onb-timeline">
        {phases.map((phase) => {
          const isActive = activePhase === phase.id;
          const isExpanded = expandedPhase === phase.id;
          const hasDetails = phase.id > 0;
          const submitted = isPhaseSubmitted(phase.id);
          return (
            <button
              type="button"
              key={phase.id}
              id={`onb-phase-trigger-${phase.id}`}
              className={`onb-tl-step ${submitted ? "submitted" : "pending"}${isActive ? " active" : ""}${isExpanded ? " expanded" : ""}`}
              onClick={() => onSelect(phase.id)}
              disabled={isPhaseLocked(phase.id)}
              aria-label={tUi("Phase {value0}: {value1} — {value2}", { value0: phase.id, value1: phase.name, value2: submitted ? "Submitted" : "Not submitted" })}
              aria-current={isActive ? "step" : undefined}
              aria-expanded={hasDetails ? isExpanded : undefined}
              aria-controls={hasDetails ? `onb-phase-details-${phase.id}` : undefined}
              data-log-title={hasDetails
                ? `${isExpanded ? "Collapse" : "Expand"} onboarding phase ${phase.id}: ${phase.name}`
                : "Open onboarding prerequisites"}
            >
              <span className="onb-tl-node">
                {phase.id}
                {submitted && (
                  <span className="onb-tl-complete" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16">
                      <path d="m4 8 2.5 2.5L12 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </span>
              <span className="onb-tl-label"><UiText text={"Phase "} />{phase.id}</span>
              <span className="onb-tl-name"><UiText text={phase.name} /></span>
              <svg className="onb-tl-chevron" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
