"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { isReportClientListed } from "@/lib/clientReports";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import GenericTable from "./GenericTable";
import { ClientStatusBadge, STATUS_LABELS } from "./clientStatusShared";
import { formatDate } from "./dashboard/data";
import { DetailList, DetailRow, Icon, ModalButton, ModalField, ModalSection, ModalShell, StatusPill } from "./modalkit/ModalKit";
import "./styles/clientreports.css";
import "./styles/onboardingreports.css";

async function getReports(url, options) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Unable to load client reports. Please try again.");
  return data;
}

function Progress({ value, available = true }) {
  return available ? <StatusPill tone="slate">{value ?? 0}%</StatusPill> : <UiText text="Unavailable" />;
}

function ReportPhases({ snapshot }) {
  const phases = snapshot?.phases || [];
  return <ModalSection icon="listCheck" title="Onboarding progress">
    {phases.length ? <>
      <div className="client-report-progress"><UiText text="Progress" /><Progress value={snapshot.progress} /></div>
      <ul className="client-report-phases">
        {phases.map((phase) => <li key={phase.id} className={phase.completed ? "is-complete" : "is-remaining"}>
          <Icon name={phase.completed ? "check" : "x"} size={18} />
          <span>
            <span><UiText text="Phase {value0}" values={{ value0: phase.id }} /> · <UiText text={phase.title} /></span>
            <span className="client-report-phase-status"><UiText text={phase.completed ? "Completed" : "Remaining"} /></span>
          </span>
        </li>)}
      </ul>
    </> : <p className="client-report-muted"><UiText text="Onboarding phases are not available for this client type." /></p>}
  </ModalSection>;
}

function ClientReportContent({ report }) {
  return <>
    <ModalSection icon="file" title="Report information">
      <DetailList>
        <DetailRow icon="user" label="Client" value={report.clientName} />
        <DetailRow icon="clock" label="Date and Time" value={<time dateTime={report.createdAt}>{formatDate(report.createdAt, true)}</time>} />
        <DetailRow icon="user" label="Investment Manager" value={report.authorName} />
      </DetailList>
    </ModalSection>
    <ModalSection icon="pencil" title="Report remarks"><p className="client-report-remarks">{report.remarks}</p></ModalSection>
    <ReportPhases snapshot={report} />
  </>;
}

function SavedReportReader({ reports, selected, onSelect }) {
  const { t: tUi } = useTranslation();
  const [search, setSearch] = useState("");
  const listRef = useRef(null), detailRef = useRef(null);
  const titleId = useId();
  const rows = useMemo(() => reports.map((report) => ({ ...report, dateLabel: formatDate(report.createdAt, true),
    progressLabel: report.phases?.length ? `${report.progress}%` : tUi("Unavailable") })), [reports, tUi]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return needle ? rows.filter((report) => [tUi("Onboarding report"), report.dateLabel, report.authorName,
      report.remarks, report.progressLabel].some((value) => String(value || "").toLocaleLowerCase().includes(needle))) : rows;
  }, [rows, search, tUi]);
  const selectedVisible = filtered.some((report) => report.id === selected?.id);
  useEffect(() => { if (detailRef.current) detailRef.current.scrollTop = 0; }, [selected?.id]);
  const navigate = (event, index) => {
    let next;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = filtered.length - 1;
    else if (event.key === "ArrowDown") next = Math.min(filtered.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else return;
    event.preventDefault();
    if (!filtered[next]) return;
    onSelect(filtered[next]);
    listRef.current?.querySelectorAll("button[data-report-id]")[next]?.focus({ preventScroll: true });
    listRef.current?.querySelectorAll("button[data-report-id]")[next]?.scrollIntoView({ block: "nearest" });
  };
  return <div className="onboarding-report-reader client-report-history">
    <aside className="onboarding-report-reader-sidebar" aria-label={tUi("Saved reports")}>
      <div className="onboarding-report-reader-sidebar-header">
        <div className="onboarding-report-reader-list-heading"><h3><UiText text="Saved reports" /></h3><span aria-hidden="true">{filtered.length}{search.trim() ? ` / ${rows.length}` : ""}</span></div>
        <label className="onboarding-report-reader-search">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
            aria-label={tUi("Search reports")} placeholder={tUi("Search reports")} data-log-title="Search saved client reports" />
        </label>
      </div>
      <ul ref={listRef} className="onboarding-report-reader-list">
        {filtered.map((report, index) => {
          const active = report.id === selected?.id;
          return <li key={report.id}><button type="button" data-report-id={report.id} aria-pressed={active}
            className={`onboarding-report-reader-report${active ? " is-selected" : ""}`}
            tabIndex={active || (!selectedVisible && index === 0) ? 0 : -1}
            aria-label={tUi("Open report from {value0}", { value0: report.dateLabel })}
            data-log-title={`Read client report: ${report.id}`} onClick={() => onSelect(report)} onKeyDown={(event) => navigate(event, index)}>
            <span><UiText text="Onboarding report" /></span>
            <time dateTime={report.createdAt || undefined}>{report.dateLabel}</time>
            <small className="client-report-reader-summary">{report.authorName || "—"} · {report.progressLabel}</small>
          </button></li>;
        })}
        {!filtered.length && <li className="onboarding-report-reader-list-empty"><UiText text={rows.length ? "No reports match your search." : "No reports have been saved for this client yet."} /></li>}
      </ul>
    </aside>
    {selected ? <article ref={detailRef} className="onboarding-report-reader-detail" data-report-detail={selected.id} aria-labelledby={titleId} tabIndex={0}>
      <h3 id={titleId} className="onboarding-report-reader-title client-report-reader-title"><UiText text="Onboarding report" /></h3>
      <ClientReportContent report={selected} />
    </article> : <div className="onboarding-report-reader-detail onboarding-report-reader-state"><p className="client-report-empty"><UiText text="No reports have been saved for this client yet." /></p></div>}
  </div>;
}

function ClientReportModal({ client: initialClient, mode, isManager, onClose, onSaved }) {
  const { t: tUi } = useTranslation();
  const [view, setView] = useState(mode);
  const [client, setClient] = useState(initialClient);
  const [reports, setReports] = useState([]);
  const [complianceOfficerEmails, setComplianceOfficerEmails] = useState([]);
  const [selected, setSelected] = useState(null);
  const [serverTime, setServerTime] = useState("");
  const [remarks, setRemarks] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const dialogRef = useRef(null);
  const triggerRef = useRef(typeof document !== "undefined" ? document.activeElement : null);
  const remarksRef = useRef(null);
  const mounted = useRef(false);
  const savingRef = useRef(false);
  const draft = useRef(null);
  const profileId = initialClient.profileId;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    const load = async () => {
      try {
        const suffix = mode === "latest" ? "&latest=true" : "";
        const data = await getReports(`/api/client-reports?profileId=${encodeURIComponent(profileId)}${suffix}`);
        if (!data.client || !Array.isArray(data.reports) || !data.serverTime) throw new Error("Unable to load client reports. Please try again.");
        if (!active) return;
        setClient(data.client);
        setReports(data.reports);
        setComplianceOfficerEmails(data.complianceOfficerEmails || []);
        setServerTime(data.serverTime);
        setSelected((current) => data.reports.find((report) => report.id === current?.id) || data.reports[0] || null);
        if (mode === "latest") setView("details");
      } catch (error) {
        if (active) setLoadError(error.message || "Unable to load client reports. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [profileId, mode, loadVersion]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const trigger = triggerRef.current;
    const main = document.querySelector("main.site-main");
    const previousInert = main?.inert;
    if (main) main.inert = true;
    const focusables = () => [...dialog.querySelectorAll('button, input, select, textarea, [tabindex]')]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = () => (focusables()[0] || dialog).focus({ preventScroll: true });
    const keepInside = (event) => { if (!dialog.contains(event.target)) first(); };
    const trapTab = (event) => {
      if (event.key !== "Tab") return;
      const elements = focusables(), firstElement = elements[0], lastElement = elements[elements.length - 1];
      if (!firstElement) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) { event.preventDefault(); lastElement.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) { event.preventDefault(); firstElement.focus(); }
    };
    document.addEventListener("focusin", keepInside, true);
    document.addEventListener("keydown", trapTab, true);
    first();
    return () => {
      document.removeEventListener("focusin", keepInside, true);
      document.removeEventListener("keydown", trapTab, true);
      if (main) main.inert = previousInert;
      requestAnimationFrame(() => {
        if (document.querySelector(".client-report-overlay")) return;
        const replacement = [...document.querySelectorAll("[data-report-client]")].find((element) => element.dataset.reportClient === profileId && element.dataset.reportMode === mode);
        const target = trigger?.isConnected ? trigger : replacement || document.querySelector('.client-reports-table input[type="search"]');
        if (!target?.closest("[inert]")) target?.focus({ preventScroll: true });
      });
    };
  }, [profileId, mode]);

  useEffect(() => {
    if (loading || loadError) return;
    if (view === "generate") remarksRef.current?.focus({ preventScroll: true });
    else dialogRef.current?.focus({ preventScroll: true });
  }, [view, loading, loadError]);

  const close = useCallback(() => { if (!savingRef.current) onClose(); }, [onClose]);

  const save = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    if (savingRef.current || !text || text.length > 10000 || loading || loadError) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      if (!draft.current || draft.current.remarks !== text) draft.current = { requestId: crypto.randomUUID(), remarks: text };
      const data = await getReports("/api/client-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId, remarks: text, requestId: draft.current.requestId }) });
      if (!data.report?.id) throw new Error("Unable to save the report. Please try again.");
      if (!mounted.current) return;
      const history = [data.report, ...reports.filter((report) => report.id !== data.report.id)].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setReports(history);
      setSelected(data.report);
      setSaved(true);
      setView("details");
      onSaved(data.report, history.length);
    } catch (error) {
      if (mounted.current) setSaveError(error.message || "Unable to save the report. Please try again.");
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const contactLabel = isManager ? "Contact Compliance Officer" : "Contact Investment Manager";
  const contactEmails = isManager ? complianceOfficerEmails : [selected ? selected.authorEmail : client.assignedToEmail];
  const recipients = [...new Set(contactEmails.filter((email) => typeof email === "string" && email.trim()).map((email) => email.trim()))];
  const contact = () => {
    if (!recipients.length) return;
    const addresses = recipients.map((email) => encodeURIComponent(email).replace(/%40/g, "@")).join(",");
    const subject = `Client report: ${selected?.clientName || client.fullName || client.username}`;
    window.location.href = `mailto:${addresses}?subject=${encodeURIComponent(subject)}`;
  };
  const title = view === "generate" ? "Generate report" : view === "history" ? "View reports" : mode === "latest" ? "Latest report" : "Report details";
  const footer = <>
    {view === "details" && mode !== "latest" && <ModalButton icon="file" onClick={() => { setView("history"); setSaved(false); }} data-log-title="Back to client reports"><UiText text="Back to reports" /></ModalButton>}
    <ModalButton icon="x" onClick={close} disabled={saving} data-log-title="Close client reports"><UiText text={view === "generate" ? "Cancel" : "Close"} /></ModalButton>
    {view === "generate" && !loading && !loadError && <ModalButton variant="primary" icon="save" type="submit" disabled={saving || !remarks.trim()} data-log-title="Save client report"><UiText text={saving ? "Saving…" : saveError ? "Retry" : "Save report"} /></ModalButton>}
    {view !== "generate" && !loading && !loadError && <ModalButton variant="primary" icon="mail" onClick={contact} disabled={!recipients.length} title={recipients.length ? recipients.join(", ") : tUi("No email on file")} data-log-title={`${contactLabel} about client report: ${selected?.id || profileId}`}><UiText text={contactLabel} /></ModalButton>}
  </>;

  return createPortal(<ModalShell
    icon="file"
    size="lg"
    title={title}
    subtitle={client.fullName || client.username}
    overlayClassName={`client-report-overlay${view === "history" ? " onboarding-report-overlay onboarding-reports-history-overlay" : ""}`}
    wrapperProps={{ ref: dialogRef, tabIndex: -1, onSubmit: view === "generate" ? save : (event) => event.preventDefault() }}
    as="form"
    onClose={saving ? undefined : close}
    closeLogTitle="Close client reports"
    footer={footer}
  >
    {loading ? <p role="status"><UiText text="Loading reports…" /></p> : loadError ? <div className="client-report-error"><p role="alert">{tUi(loadError)}</p><ModalButton icon="clock" onClick={() => setLoadVersion((version) => version + 1)} data-log-title="Retry loading client reports"><UiText text="Retry" /></ModalButton></div> : view === "generate" ? <>
      <ModalSection icon="calendar" title="Report information">
        <DetailList><DetailRow icon="user" label="Client" value={client.fullName || client.username} /><DetailRow icon="clock" label="Date and Time" value={<time dateTime={serverTime}>{formatDate(serverTime, true)}</time>} /></DetailList>
        <p className="client-report-muted"><UiText text="The report date and time are recorded automatically when you save." /></p>
      </ModalSection>
      <ModalSection icon="pencil" title="Report remarks">
        <ModalField label="Report remarks" required htmlFor="client-report-remarks" hint="Describe the client's onboarding progress and any follow-up needed.">
          <textarea ref={remarksRef} id="client-report-remarks" rows={5} required maxLength={10000} value={remarks} onChange={(event) => setRemarks(event.target.value)} disabled={saving} />
        </ModalField>
      </ModalSection>
      <ReportPhases snapshot={client} />
      {saveError && <p className="client-report-error" role="alert">{tUi(saveError)}</p>}
    </> : view === "history" ? <SavedReportReader reports={reports} selected={selected} onSelect={setSelected} /> : selected ? <>
      {saved && <p className="client-report-saved" role="status"><Icon name="checkCircle" size={18} /><UiText text="Report saved." /></p>}
      <ClientReportContent report={selected} />
    </> : <p className="client-report-empty"><UiText text="No reports have been saved for this client yet." /></p>}
  </ModalShell>, document.body);
}

export default function ClientReportsPage({ user }) {
  if (!["rm", "supervisor"].includes(user?.role)) return null;
  const identity = `${user.role}:${user.companyId || ""}:${user.id || user._id || ""}`;
  return <ClientReportsWorkspace key={identity} user={user} />;
}

function ClientReportsWorkspace({ user }) {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [modal, setModal] = useState(null);
  const isManager = user.role === "rm";
  const { t: tUi } = useTranslation();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    const load = async () => {
      try {
        const data = await getReports("/api/client-reports");
        if (!Array.isArray(data.clients)) throw new Error("Unable to load client reports. Please try again.");
        if (active) { setClients(data.clients.filter(isReportClientListed)); setLoadError(""); }
      } catch (error) {
        if (active) setLoadError(error.message || "Unable to load client reports. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    };
    const stop = watchVisibleRefresh(load, 3000);
    return () => { active = false; stop(); };
  }, [loadVersion]);

  useEffect(() => {
    if (!loading && modal && !clients.some((client) => client.profileId === modal.client.profileId)) setModal(null);
  }, [clients, loading, modal]);

  const close = useCallback(() => setModal(null), []);
  const saved = useCallback((report, count) => setClients((previous) => previous.map((client) => client.profileId === report.profileId ? {
    ...client,
    reportCount: Math.max(client.reportCount || 0, count),
    latestReportAt: !client.latestReportAt || new Date(report.createdAt) >= new Date(client.latestReportAt) ? report.createdAt : client.latestReportAt,
  } : client)), []);
  const rows = useMemo(() => clients.map((client) => ({ ...client, progressLabel: client.phases?.length ? `${client.progress}%` : tUi("Unavailable"), latestReportLabel: client.latestReportAt ? formatDate(client.latestReportAt, true) : "—" })), [clients, tUi]);
  const columns = useMemo(() => [
    { accessorKey: "fullName", header: "Client", meta: { searchValue: (client) => [client.fullName, client.username, client.email].join(" "), showTitle: true } },
    { accessorKey: "email", header: "Email", meta: { showTitle: true } },
    { id: "status", accessorFn: (client) => STATUS_LABELS[client.status] || client.status, header: "Status", cell: ({ row }) => <ClientStatusBadge status={row.original.status} /> },
    { accessorKey: "progressLabel", header: "Progress", cell: ({ row }) => <Progress value={row.original.progress} available={row.original.phases?.length > 0} /> },
    { accessorKey: "reportCount", header: "Reports" },
    { accessorKey: "latestReportLabel", header: "Latest report", meta: { filterInputType: "search" } },
    { id: "actions", header: "Actions", cell: ({ row }) => <div className="management-row-actions">
      {isManager && <button type="button" className="management-row-action is-edit" data-report-client={row.original.profileId} data-report-mode="generate" onClick={() => setModal({ client: row.original, mode: "generate" })} data-log-title={`Generate report for ${row.original.fullName}`}><UiText text="Generate report" /></button>}
      <button type="button" className="management-row-action is-info" data-report-client={row.original.profileId} data-report-mode="history" onClick={() => setModal({ client: row.original, mode: "history" })} data-log-title={`View reports for ${row.original.fullName}`}><UiText text="View reports" /></button>
      <button type="button" className="management-row-action is-violet" data-report-client={row.original.profileId} data-report-mode="latest" onClick={() => setModal({ client: row.original, mode: "latest" })} data-log-title={`Latest report for ${row.original.fullName}`}><UiText text="Latest report" /></button>
    </div> },
  ], [isManager]);

  return <>
    <GenericTable title="Reports" description={isManager ? "Generate onboarding reports for clients who are In progress, On hold or Cancelled." : "Review onboarding reports for clients who are In progress, On hold or Cancelled."} className="client-reports-table" data={rows} columns={columns} loading={loading} disableRowModal matchAllSearchTerms filtersSlot={loadError && <div className="client-report-error"><p role="alert">{tUi(loadError)}</p><ModalButton icon="clock" onClick={() => setLoadVersion((version) => version + 1)} data-log-title="Retry loading report clients"><UiText text="Retry" /></ModalButton></div>} />
    {modal && clients.some((client) => client.profileId === modal.client.profileId) && <ClientReportModal client={modal.client} mode={modal.mode} isManager={isManager} onClose={close} onSaved={saved} />}
  </>;
}
