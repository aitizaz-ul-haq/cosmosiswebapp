"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


export const formatCompletedAt = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

function TickIcon() {
  return (
    <svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true">
      <path
        d="M2.5 6.2l2.2 2.2 4.8-4.8"
        fill="none"
        stroke="#17b89b"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// One submitted phase: tick, number, name, completion time, sub-section count and View button.
export default function PhaseRow({ submission: s, focusable = true, logLabel, onView, variant = "default" }) {
  const { t: tUi } = useTranslation();
  const staffLayout = variant === "staff";
  const completedSections = s.sections.filter((section) => section.status === "completed" || Boolean(section.completedAt)).length;
  return (
    <div className={`sub-phase${staffLayout ? " sub-phase-staff" : ""}`}>
      {!staffLayout && (
        <span className="sub-phase-tick" aria-label={s.completed ? tUi("Completed") : tUi("In progress")}>
          {s.completed ? <TickIcon /> : null}
        </span>
      )}
      <span className="sub-phase-num">{s.phase}</span>
      <span className="sub-phase-name"><UiText text={s.name} /></span>
      {staffLayout && (
        <span className={`sub-phase-status ${s.completed ? "is-complete" : "is-pending"}`}>
          <UiText text={s.completed ? "Completed" : "In progress"} />
        </span>
      )}
      <span className="sub-phase-when">
        {s.completedAt ? (
          <>
            <span className="sub-acc-label"><UiText text={"Completed at"} /></span> {formatCompletedAt(s.completedAt)}
          </>
        ) : (
          <span className="sub-phase-pending"><UiText text={"Still in progress"} /></span>
        )}
      </span>
      <span className="sub-phase-done">
        {completedSections === s.totalSections
          ? tUi("All sub-sections completed ({value0})", { value0: s.totalSections })
          : tUi("{value0} of {value1} sub-sections completed", { value0: completedSections, value1: s.totalSections })}
      </span>
      <button
        type="button"
        className="management-row-action is-edit"
        tabIndex={focusable ? 0 : -1}
        onClick={() => onView(s)}
        data-log-title={`View submission clicked: ${logLabel} - Phase ${s.phase}`}
      ><UiText text={"View"} /></button>
    </div>
  );
}
