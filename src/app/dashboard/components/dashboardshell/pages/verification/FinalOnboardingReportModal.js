"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { formatBytes, safeDocumentUrl } from "@/lib/clientDocuments";
import { DetailList, DetailRow, Icon, ModalButton, ModalField, ModalSection, ModalShell, StatusPill } from "../modalkit/ModalKit";
import PhaseRow, { formatCompletedAt } from "../submissions/PhaseRow";
import SubmissionViewModal from "../submissions/SubmissionViewModal";
import { DocumentViewerModal } from "../SubmittedDocumentsPage";
import { contactVerificationManager, verificationRequest } from "./requests";
import "../styles/clientreports.css";
import "../styles/verification.css";

function previewDocument(document) {
  const mime = document.mimeType?.toLowerCase();
  const previewType = mime === "application/pdf" ? "pdf" : mime?.startsWith("image/") && mime !== "image/svg+xml" ? "image" : mime === "text/plain" ? "text" : "unsupported";
  return { ...document, previewType };
}

function DocumentRows({ documents, onView }) {
  return <div className="verification-document-list">
    {documents.length ? documents.map((document) => <div className="verification-document" key={document.id}>
      <span className="verification-document-icon"><Icon name="file" size={20} /></span>
      <div><strong>{document.name}</strong><small>{document.category} · {formatBytes(document.sizeBytes)}</small></div>
      <ModalButton icon="eye" onClick={() => onView(previewDocument(document))} disabled={!safeDocumentUrl(document.url)} data-log-title={`Review verification document: ${document.name}`}><UiText text="View Doc" /></ModalButton>
    </div>) : <p className="client-report-empty"><UiText text="No documents uploaded yet." /></p>}
  </div>;
}

function PreviousReports({ reports, onViewDocument }) {
  if (!reports.length) return null;
  return <ModalSection icon="file" title="Previous final reports"><div className="verification-history">
    {reports.map((report) => <details key={report.id}>
      <summary><UiText text="Final Onboarding Report" /> · {formatCompletedAt(report.createdAt)}</summary>
      <p className="client-report-muted"><UiText text="This report records an earlier version. Open its filled PDF to review the information saved at that time." /></p>
      <DetailList>
        <DetailRow icon="user" label="Client" value={report.clientName} />
        <DetailRow icon="user" label="Investment Manager" value={report.authorName} />
        <DetailRow icon="clock" label="Submitted at" value={formatCompletedAt(report.submittedAt)} />
      </DetailList>
      <ul className="verification-history-phases">{(report.phases || []).map((phase) => <li key={phase.id}>
        <strong>{phase.id}. <UiText text={phase.title} /></strong><span><UiText text="Completed at" /> {formatCompletedAt(phase.completedAt)}</span>
      </li>)}</ul>
      <p className="client-report-remarks">{report.remarks}</p>
      <DocumentRows documents={report.documents || []} onView={(document) => onViewDocument({ ...document, verificationClientName: report.clientName })} />
    </details>)}
  </div></ModalSection>;
}

export default function FinalOnboardingReportModal({ client, user, mode, onClose, onSaved }) {
  const { t } = useTranslation();
  const [view, setView] = useState(mode);
  const [details, setDetails] = useState(null);
  const [latestClient, setLatestClient] = useState(client);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedReport, setSavedReport] = useState(null);
  const [viewingPhase, setViewingPhase] = useState(null);
  const [viewingDocument, setViewingDocument] = useState(null);
  const [serverTime, setServerTime] = useState("");
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const remarksRef = useRef(null);
  const mounted = useRef(false);
  const savingRef = useRef(false);
  const draft = useRef(null);
  const profileId = client.profileId;
  const report = savedReport || client.finalReport || latestClient.finalReport;
  const clientName = (view === "report" && report?.clientName) || client.fullName || client.username;
  const canComplete = user.role === "rm" && client.canComplete && client.status === "awaiting_verification" && latestClient.canComplete && latestClient.status === "awaiting_verification";
  const phases = details?.phases || [];
  const documents = view === "report" && report ? report.documents || [] : details?.uploads || [];
  const previousReports = latestClient.previousReports || client.previousReports || [];
  const selectedPhase = phases.find((phase) => phase.phase === viewingPhase);
  const close = useCallback(() => { if (!savingRef.current) onClose(); }, [onClose]);

  useEffect(() => { mounted.current = true; triggerRef.current = document.activeElement; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);setLoadError("");
    Promise.all([
      verificationRequest(`/api/client-onboarding?profileId=${encodeURIComponent(profileId)}`),
      verificationRequest(`/api/onboarding-verification?profileId=${encodeURIComponent(profileId)}`),
    ]).then(([snapshot, verification]) => {
      if (!Array.isArray(snapshot.phases) || !Array.isArray(snapshot.uploads) || !verification.client) throw new Error("Unable to load verification. Please try again.");
      if (!active) return;
      setDetails(snapshot);setLatestClient(verification.client);setServerTime(verification.serverTime || "");
    }).catch((error) => { if (active) setLoadError(error.message || "Unable to load verification. Please try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profileId, reload]);

  useEffect(() => {
    const dialog = viewingDocument ? document.querySelector(".submitted-documents-viewer-overlay .mk-card") : dialogRef.current;
    if (!dialog) return undefined;
    const main = document.querySelector("main.site-main"), previousInert = main?.inert;
    if (main) main.inert = true;
    const focusables = () => [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = () => (focusables()[0] || dialog).focus({ preventScroll: true });
    const keepInside = (event) => { if (!dialog.contains(event.target)) first(); };
    const trap = (event) => {
      if (event.key !== "Tab") return;
      const elements = focusables(), firstElement = elements[0], lastElement = elements[elements.length - 1];
      if (!firstElement) { event.preventDefault();dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) { event.preventDefault();lastElement.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) { event.preventDefault();firstElement.focus(); }
    };
    document.addEventListener("focusin", keepInside, true);document.addEventListener("keydown", trap, true);first();
    return () => {
      document.removeEventListener("focusin", keepInside, true);document.removeEventListener("keydown", trap, true);
      if (main) main.inert = previousInert;
      requestAnimationFrame(() => {
        if (document.querySelector("[data-verification-dialog]")) return;
        const replacement = [...document.querySelectorAll("[data-verification-client]")].find((element) => element.dataset.verificationClient === profileId && element.dataset.verificationMode === mode);
        const target = triggerRef.current?.isConnected ? triggerRef.current : replacement || document.querySelector('.verification-table input[type="search"]');
        if (!target?.closest("[inert]")) target?.focus({ preventScroll: true });
      });
    };
  }, [profileId, mode, viewingPhase, viewingDocument]);

  useEffect(() => {
    if (!loading && !loadError && view === "complete" && !viewingPhase && !viewingDocument) remarksRef.current?.focus({ preventScroll: true });
  }, [loading, loadError, view, viewingPhase, viewingDocument]);

  const save = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    if (savingRef.current || !canComplete || loading || loadError || !text || text.length > 10000 || !Number.isSafeInteger(details?.revision)) return;
    savingRef.current = true;setSaving(true);setSaveError("");
    try {
      if (!draft.current || draft.current.remarks !== text || draft.current.revision !== details.revision) draft.current = { requestId: crypto.randomUUID(), remarks: text, revision: details.revision };
      const data = await verificationRequest("/api/onboarding-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId, ...draft.current }) });
      if (!data.report?.id || data.client?.status !== "completed") throw new Error("Unable to complete verification. Please try again.");
      if (!mounted.current) return;
      setSavedReport(data.report);setLatestClient(data.client);setView("report");onSaved(data);
    } catch (error) { if (mounted.current) setSaveError(error.message || "Unable to complete verification. Please try again."); }
    finally { savingRef.current = false;if (mounted.current) setSaving(false); }
  };

  if (selectedPhase) return createPortal(<div ref={dialogRef} data-verification-dialog tabIndex={-1}>
    <SubmissionViewModal clientName={clientName} submission={selectedPhase} onClose={() => setViewingPhase(null)} />
  </div>, document.body);
  if (viewingDocument) return <><div data-verification-dialog /><DocumentViewerModal client={{ ...client, fullName: viewingDocument.verificationClientName || clientName }} document={viewingDocument} onClose={() => setViewingDocument(null)} /></>;

  const title = view === "review" ? "Verify onboarding" : view === "complete" ? "Complete verification" : "Final Onboarding Report";
  const viewPhase = (phase) => setViewingPhase(phase.phase);
  return createPortal(<div data-verification-dialog>
    <ModalShell icon="file" size="lg" title={title} subtitle={clientName}
      overlayClassName="client-report-overlay verification-report-overlay" as="form"
      wrapperProps={{ ref: dialogRef, tabIndex: -1, onSubmit: save }} onClose={saving ? undefined : close}
      closeLogTitle={`Close onboarding verification: ${profileId}`}
      footer={<>
        <ModalButton icon="x" onClick={close} disabled={saving}><UiText text={view === "complete" ? "Cancel" : "Close"} /></ModalButton>
        {view === "complete" && !loading && !loadError && <ModalButton type="submit" icon="save" variant="primary" disabled={saving || !canComplete || !remarks.trim()} data-log-title={`Save final onboarding report: ${profileId}`}><UiText text={saving ? "Saving…" : saveError ? "Retry" : "Complete verification"} /></ModalButton>}
        {user.role === "supervisor" && <ModalButton icon="mail" variant="primary" onClick={() => contactVerificationManager(client)} disabled={!client.assignedRm?.email} data-log-title={`Contact assigned Investment Manager about verification: ${profileId}`}><UiText text="Contact Investment Manager" /></ModalButton>}
      </>}>
      {loading ? <p role="status"><UiText text="Loading..." /></p> : loadError ? <div className="client-report-error"><p role="alert"><UiText text={loadError} /></p><ModalButton onClick={() => setReload((value) => value + 1)}><UiText text="Retry" /></ModalButton></div> : <>
        {savedReport && <p className="client-report-saved" role="status"><Icon name="checkCircle" size={18} /><UiText text="Verification completed. Final Onboarding Report saved." /></p>}
        {view !== "review" && <ModalSection icon="file" title="Report information"><DetailList>
          <DetailRow icon="user" label="Client" value={clientName} />
          <DetailRow icon="clock" label="Submitted at" value={formatCompletedAt(report?.submittedAt || client.submittedAt || details.onboarding?.submittedAt)} />
          <DetailRow icon="clock" label="Date and Time" value={formatCompletedAt(view === "report" ? report?.createdAt : serverTime)} />
          <DetailRow icon="user" label="Investment Manager" value={view === "report" ? report?.authorName : client.assignedRm?.name || user.fullName || user.username} />
        </DetailList>{view === "complete" && <p className="client-report-muted"><UiText text="The report date and time are recorded automatically when you save." /></p>}</ModalSection>}
        <ModalSection icon="listCheck" title="Submitted phases"><div className="verification-phase-list">
          {phases.map((phase) => <PhaseRow key={phase.phase} submission={phase} variant="staff" logLabel={clientName} onView={viewPhase} />)}
        </div></ModalSection>
        <ModalSection icon="file" title="Submitted Documents"><DocumentRows documents={documents} onView={setViewingDocument} /></ModalSection>
        {view === "complete" ? <ModalSection icon="pencil" title="Final onboarding remarks"><ModalField label="Final onboarding remarks" required htmlFor="verification-final-remarks" hint="Record your final review of the submitted phases and documents.">
          <textarea id="verification-final-remarks" ref={remarksRef} rows={5} required maxLength={10000} disabled={saving} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
        </ModalField>{!canComplete && <p className="client-report-error" role="status"><UiText text="Only the assigned Investment Manager can complete verification." /></p>}</ModalSection>
          : view === "report" && report ? <ModalSection icon="pencil" title="Final onboarding remarks"><p className="client-report-remarks">{report.remarks}</p></ModalSection> : null}
        {view === "report" && !report && <p className="client-report-empty"><UiText text="No final onboarding report is available." /></p>}
        <PreviousReports reports={previousReports} onViewDocument={setViewingDocument} />
        {view === "review" && <div className="verification-review-status"><StatusPill status={client.status}><UiText text={client.status === "completed" ? "Completed" : "Awaiting verification"} /></StatusPill></div>}
        {saveError && <p className="client-report-error" role="alert"><UiText text={saveError} /></p>}
      </>}
    </ModalShell>
  </div>, document.body);
}
