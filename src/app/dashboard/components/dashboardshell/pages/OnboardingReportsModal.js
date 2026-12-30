"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { getRoleLabel } from "@/lib/roles";
import { Icon, ModalButton } from "./modalkit/ModalKit";
import OnboardingReportDialog, { onboardingReportRequest, reportDate } from "./OnboardingReportDialog";
import PhaseReportModal from "./PhaseReportModal";
import FinalOnboardingReportModal from "./verification/FinalOnboardingReportModal";

export const reportTitle = (report, translate) => report.type === "phase_report"
  ? translate("Phase {phase} completion report", { phase: report.phase }) : translate(report.title);
export const orderReports = (reports) => [...reports].sort((left, right) =>
  new Date(left.createdAt || 0) - new Date(right.createdAt || 0) || String(left.id).localeCompare(String(right.id)));

export default function OnboardingReportsModal({ client, user, onClose, initialReportId = "" }) {
  const { t: tUi } = useTranslation();
  const [reports, setReports] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState(String(initialReportId));
  const [search, setSearch] = useState("");
  const [phaseTask, setPhaseTask] = useState(null);
  const [finalReportOpen, setFinalReportOpen] = useState(false);
  const listRef = useRef(null), detailRef = useRef(null);
  const titleId = useId();
  const profileId = client.profileId || client._id;

  useEffect(() => {
    setSelectedId(String(initialReportId));
    setSearch("");
  }, [profileId, initialReportId]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    onboardingReportRequest(`/api/client-reports/onboarding?profileId=${encodeURIComponent(profileId)}`)
      .then((data) => {
        if (!Array.isArray(data.reports) || !Array.isArray(data.pendingPhaseReports)) throw new Error("Unable to load onboarding reports. Please try again.");
        if (!active) return;
        const ordered = orderReports(data.reports);
        setReports(ordered);
        setTasks(data.pendingPhaseReports);
        setSelectedId((current) => ordered.some((report) => String(report.id) === current)
          ? current : String(ordered.find((report) => String(report.id) === String(initialReportId))?.id || ordered[0]?.id || ""));
      }).catch((failure) => { if (active) setError(failure.message || "Unable to load onboarding reports. Please try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profileId, attempt, initialReportId]);

  const rows = useMemo(() => reports.map((report) => ({
    ...report, reportTitle: reportTitle(report, tUi), dateLabel: reportDate(report.createdAt),
    authorName: report.authorName || "—", roleLabel: report.authorRole ? tUi(getRoleLabel(report.authorRole)) : "—",
  })), [reports, tUi]);
  const selected = rows.find((report) => String(report.id) === selectedId) || rows[0] || null;
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return needle ? rows.filter((report) => [report.reportTitle, report.remarks, report.authorName, report.roleLabel,
      report.dateLabel, report.phaseName].some((value) => String(value || "").toLocaleLowerCase().includes(needle))) : rows;
  }, [rows, search]);
  const selectedVisible = filtered.some((report) => String(report.id) === String(selected?.id));

  useEffect(() => { if (detailRef.current) detailRef.current.scrollTop = 0; }, [selected?.id]);

  const navigateReports = (event, index) => {
    const offsets = { ArrowDown: 1, ArrowUp: -1 };
    let next;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = filtered.length - 1;
    else if (Object.prototype.hasOwnProperty.call(offsets, event.key)) next = Math.max(0, Math.min(filtered.length - 1, index + offsets[event.key]));
    else return;
    event.preventDefault();
    const report = filtered[next];
    if (!report) return;
    setSelectedId(String(report.id));
    listRef.current?.querySelectorAll("button[data-report-id]")[next]?.focus();
  };

  if (phaseTask) return <PhaseReportModal task={phaseTask} onClose={() => setPhaseTask(null)} onSaved={() => {
    setPhaseTask(null); setAttempt((value) => value + 1);
  }} />;
  if (finalReportOpen && user) return <FinalOnboardingReportModal client={client} user={user} mode="report" onClose={() => setFinalReportOpen(false)} />;

  return <OnboardingReportDialog title="Reports" subtitle={client.fullName || client.clientName || client.username}
    className="onboarding-reports-history-overlay" onClose={onClose} closeLogTitle={`Close onboarding report history: ${profileId}`}
    footer={<>
      {user && client.finalReport?.id && <ModalButton icon="file" variant="info" onClick={() => setFinalReportOpen(true)}><UiText text="Final Onboarding Report" /></ModalButton>}
      <ModalButton icon="x" onClick={onClose}><UiText text="Close" /></ModalButton>
    </>}>
    {loading ? <div className="onboarding-report-reader-state" role="status"><UiText text="Loading reports…" /></div>
      : error ? <div className="onboarding-report-reader-state client-report-error">
        <p role="alert">{tUi(error)}</p><ModalButton icon="clock" onClick={() => setAttempt((value) => value + 1)}><UiText text="Retry" /></ModalButton>
      </div> : <div className="onboarding-report-reader">
        <aside className="onboarding-report-reader-sidebar" aria-label={tUi("Reports")}>
          <div className="onboarding-report-reader-sidebar-header">
            <div className="onboarding-report-reader-list-heading"><h3><UiText text="Reports" /></h3><span aria-hidden="true">{filtered.length}{search.trim() ? ` / ${rows.length}` : ""}</span></div>
            <label className="onboarding-report-reader-search">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
              <input type="search" aria-label={tUi("Search reports")} placeholder={tUi("Search reports")}
                value={search} onChange={(event) => setSearch(event.target.value)} data-log-title="Search onboarding reports" />
            </label>
          </div>
          <ul ref={listRef} className="onboarding-report-reader-list">
            {filtered.map((report, index) => {
              const active = String(report.id) === String(selected?.id);
              return <li key={report.id}><button type="button" data-report-id={report.id} aria-pressed={active}
                className={`onboarding-report-reader-report${active ? " is-selected" : ""}`}
                tabIndex={active || (!selectedVisible && index === 0) ? 0 : -1}
                aria-label={tUi("Open {value0}", { value0: report.reportTitle })}
                onClick={() => setSelectedId(String(report.id))} onKeyDown={(event) => navigateReports(event, index)}
                data-log-title={`Read onboarding report: ${report.id}`}>
                <span>{report.reportTitle}</span><time dateTime={report.createdAt || undefined}>{report.dateLabel}</time>
              </button></li>;
            })}
            {!filtered.length && <li className="onboarding-report-reader-list-empty"><UiText text={rows.length ? "No reports match your search." : "No reports have been saved for this client yet."} /></li>}
          </ul>
          {tasks.length > 0 && <section className="onboarding-report-reader-pending">
            <h4><UiText text="Phase reports awaiting submission" /></h4>
            <ul className="onboarding-report-tasks">{tasks.map((task) => <li key={task.completionId || task.id}>
              <div className="onboarding-report-task-copy"><strong><UiText text="Phase {value0}" values={{ value0: task.phase }} /> · <UiText text={task.phaseName} /></strong>
                <time dateTime={task.completedAt}><UiText text="Completed at" /> {reportDate(task.completedAt)}</time>
              </div>
              {task.canSubmit && <ModalButton variant="primary" icon="pencil" onClick={() => setPhaseTask({ ...task, profileId, clientName: task.clientName || client.fullName })}
                data-log-title={`Open required phase report: ${task.completionId || task.id}`}><UiText text="Submit phase report" /></ModalButton>}
            </li>)}</ul>
          </section>}
        </aside>
        {selected ? <article ref={detailRef} className="onboarding-report-reader-detail" data-report-detail={selected.id}
          aria-labelledby={titleId} tabIndex={0}>
          <OnboardingReportContent report={selected} titleId={titleId} />
        </article> : <div className="onboarding-report-reader-detail onboarding-report-reader-state"><p className="client-report-empty"><UiText text="No reports have been saved for this client yet." /></p></div>}
      </div>}
  </OnboardingReportDialog>;
}

// Shared report text stays in its owning reader, including the Portfolio preview pane.
export function OnboardingReportContent({ report: selected, titleId }) {
  return <>
          <header className="onboarding-report-reader-report-header">
            <h3 id={titleId} className="onboarding-report-reader-title">{selected.reportTitle}</h3>
            {selected.phase && <p><UiText text="Phase {value0}" values={{ value0: selected.phase }} /> · <UiText text={selected.phaseName} /></p>}
          </header>
          <div className="onboarding-report-reader-remarks client-report-remarks">{selected.remarks}</div>
          {selected.phases?.length > 0 && <section className="onboarding-report-reader-snapshot">
            <h4><UiText text="Onboarding progress" />{Number.isFinite(selected.progress) && <span>{selected.progress}%</span>}</h4>
            <ul>{selected.phases.map((phase) => <li key={phase.id}><span><UiText text="Phase {value0}" values={{ value0: phase.id }} /> · <UiText text={phase.title} /></span><UiText text={phase.completed ? "Completed" : "Remaining"} /></li>)}</ul>
          </section>}
          <footer className="onboarding-report-reader-metadata">
            <div><Icon name="user" size={19} /><dl><dt><UiText text="Submitted by" /></dt><dd>{selected.authorName}</dd></dl></div>
            <div><Icon name="users" size={19} /><dl><dt><UiText text="Role" /></dt><dd>{selected.roleLabel}</dd></dl></div>
            <div><Icon name="clock" size={19} /><dl><dt><UiText text="Date and Time" /></dt><dd><time dateTime={selected.createdAt || undefined}>{selected.dateLabel}</time></dd></dl></div>
          </footer>
  </>;
}
