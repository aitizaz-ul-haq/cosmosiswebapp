"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { isReportClientEligible } from "@/lib/clientReports";
import GenericTable from "./GenericTable";
import OnboardingReportsModal from "./OnboardingReportsModal";
import { ClientStatusBadge, STATUS_LABELS } from "./clientStatusShared";
import { formatDate } from "./dashboard/data";
import { DetailList, DetailRow, Icon, ModalButton, ModalField, ModalSection, ModalShell, StatusPill } from "./modalkit/ModalKit";
import "./styles/clientreports.css";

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
        if (mode === "latest") { setSelected(data.reports[0] || null); setView("details"); }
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
    const trigger = document.activeElement;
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
  const openReport = useCallback((report) => { setSelected(report); setView("details"); }, []);
  const historyColumns = useMemo(() => [
    { accessorKey: "dateLabel", header: "Date and Time", meta: { filterInputType: "search" } },
    { accessorKey: "authorName", header: "Investment Manager" },
    { accessorKey: "progressLabel", header: "Progress", cell: ({ row }) => <Progress value={row.original.progress} available={row.original.phases?.length > 0} /> },
    { id: "actions", header: "Open", cell: ({ row }) => <button type="button" className="management-row-action is-info" onClick={() => openReport(row.original)} data-log-title={`Open client report: ${row.original.id}`} aria-label={tUi("Open report from {value0}", { value0: row.original.dateLabel })}><UiText text="Open" /></button> },
  ], [openReport, tUi]);
  const historyRows = useMemo(() => reports.map((report) => ({ ...report, dateLabel: formatDate(report.createdAt, true), progressLabel: report.phases?.length ? `${report.progress}%` : tUi("Unavailable") })), [reports, tUi]);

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
  const contactEmails = isManager ? complianceOfficerEmails : [view === "details" ? selected?.authorEmail : client.assignedToEmail];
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
    overlayClassName="client-report-overlay"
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
    </> : view === "history" ? reports.length ? <GenericTable title="Saved reports" description="Open a dated report to read its remarks and recorded onboarding progress." className="client-report-history" data={historyRows} columns={historyColumns} disableRowModal matchAllSearchTerms /> : <p className="client-report-empty"><UiText text="No reports have been saved for this client yet." /></p> : selected ? <>
      {saved && <p className="client-report-saved" role="status"><Icon name="checkCircle" size={18} /><UiText text="Report saved." /></p>}
      <ModalSection icon="file" title="Report information">
        <DetailList>
          <DetailRow icon="user" label="Client" value={selected.clientName} />
          <DetailRow icon="clock" label="Date and Time" value={<time dateTime={selected.createdAt}>{formatDate(selected.createdAt, true)}</time>} />
          <DetailRow icon="user" label="Investment Manager" value={selected.authorName} />
        </DetailList>
      </ModalSection>
      <ModalSection icon="pencil" title="Report remarks"><p className="client-report-remarks">{selected.remarks}</p></ModalSection>
      <ReportPhases snapshot={selected} />
    </> : <p className="client-report-empty"><UiText text="No reports have been saved for this client yet." /></p>}
  </ModalShell>, document.body);
}

export default function ClientReportsPage({ user }) {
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
        if (active) setClients(data.clients.filter(isReportClientEligible));
      } catch (error) {
        if (active) { setClients([]); setLoadError(error.message || "Unable to load client reports. Please try again."); }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [loadVersion]);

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
      <button type="button" className="management-row-action is-neutral" data-onboarding-report-client={row.original.profileId} onClick={() => setModal({ client: row.original, mode: "onboarding" })} data-log-title={`View onboarding history for ${row.original.fullName}`}><UiText text="Onboarding history" /></button>
    </div> },
  ], [isManager]);

  return <>
    <GenericTable title="Reports" description={isManager ? "Generate onboarding reports for clients who are In progress, On hold or Cancelled." : "Review onboarding reports for clients who are In progress, On hold or Cancelled."} className="client-reports-table" data={rows} columns={columns} loading={loading} disableRowModal matchAllSearchTerms filtersSlot={loadError && <div className="client-report-error"><p role="alert">{tUi(loadError)}</p><ModalButton icon="clock" onClick={() => setLoadVersion((version) => version + 1)} data-log-title="Retry loading report clients"><UiText text="Retry" /></ModalButton></div>} />
    {modal?.mode === "onboarding" ? <OnboardingReportsModal client={modal.client} user={user} onClose={close} />
      : modal && <ClientReportModal client={modal.client} mode={modal.mode} isManager={isManager} onClose={close} onSaved={saved} />}
  </>;
}
