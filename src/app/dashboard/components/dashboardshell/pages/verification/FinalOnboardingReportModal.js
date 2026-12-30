"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiText } from "@/app/context/LanguageContext";
import { formatBytes, safeDocumentUrl } from "@/lib/clientDocuments";
import { DetailList, DetailRow, Icon, ModalButton, ModalField, ModalSection, ModalShell } from "../modalkit/ModalKit";
import PhaseRow, { formatCompletedAt } from "../submissions/PhaseRow";
import SubmissionViewModal from "../submissions/SubmissionViewModal";
import { DocumentViewerModal } from "../SubmittedDocumentsPage";
import { ClientStatusBadge } from "../clientStatusShared";
import PhaseReportModal from "../PhaseReportModal";
import ImPermissionGate from "../ImPermissionGate";
import { verificationRequest } from "./requests";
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

function SavedVerificationRemarks({ report }) {
  const im = report?.imVerification;
  const compliance = report?.complianceVerification;
  const imRemarks = im?.remarks || report?.imVerificationRemarks;
  const complianceRemarks = compliance?.remarks || report?.complianceVerificationRemarks;
  if (!imRemarks && !complianceRemarks) return report?.remarks
    ? <ModalSection icon="pencil" title="Final onboarding remarks"><p className="client-report-remarks">{report.remarks}</p></ModalSection>
    : null;
  return <>
    {imRemarks && <VerificationRemarks title="IM verification remarks" remarks={imRemarks} review={im} />}
    {complianceRemarks && <VerificationRemarks title="Compliance verification remarks" remarks={complianceRemarks} review={compliance} />}
  </>;
}

function VerificationRemarks({ title, remarks, review }) {
  return <ModalSection icon="pencil" title={title}>
    <p className="client-report-remarks">{remarks}</p>
    {(review?.authorName || review?.verifiedAt || review?.createdAt) && <p className="verification-remarks-meta">
      {review.authorName && <span>{review.authorName}</span>}
      {(review.verifiedAt || review.createdAt) && <span>{formatCompletedAt(review.verifiedAt || review.createdAt)}</span>}
    </p>}
  </ModalSection>;
}

function PreviousReports({ reports, onViewDocument }) {
  if (!reports.length) return null;
  return <ModalSection icon="file" title="Previous final reports"><div className="verification-history">
    {reports.map((report) => <details key={report.id}>
      <summary><UiText text="Final Onboarding Report" /> · {formatCompletedAt(report.createdAt)}</summary>
      <p className="client-report-muted"><UiText text="This report records an earlier version. Open its filled PDF to review the information saved at that time." /></p>
      <DetailList>
        <DetailRow icon="user" label="Client" value={report.clientName} />
        <DetailRow icon="user" label={report.complianceVerification ? "Compliance Officer" : "Investment Manager"} value={report.authorName} />
        <DetailRow icon="clock" label="Submitted at" value={formatCompletedAt(report.submittedAt)} />
      </DetailList>
      <ul className="verification-history-phases">{(report.phases || []).map((phase) => <li key={phase.id}>
        <strong>{phase.id}. <UiText text={phase.title} /></strong><span><UiText text="Completed at" /> {formatCompletedAt(phase.completedAt)}</span>
      </li>)}</ul>
      <SavedVerificationRemarks report={report} />
      <DocumentRows documents={report.documents || []} onView={(document) => onViewDocument({ ...document,
        verificationClientName: report.clientName, verificationDocuments: (report.documents || []).map(previewDocument) })} />
    </details>)}
  </div></ModalSection>;
}

export default function FinalOnboardingReportModal(props) {
  return <ImPermissionGate permissions={["submittedInformation", "submittedDocuments"]} title={props.mode === "report" ? "Final Onboarding Report" : "IM Verification"} onClose={props.onClose}>
    <FinalOnboardingReportContent {...props} />
  </ImPermissionGate>;
}

function FinalOnboardingReportContent({ client, user, mode, onClose, onSaved }) {
  const [view, setView] = useState(mode === "report" ? "report" : "review");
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
  const [reportingTask, setReportingTask] = useState(null);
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
  const isManager = user.role === "rm";
  const isReview = view !== "report";
  const stageMatches = isManager
    ? ["im_verification", "awaiting_verification"].includes(latestClient.status)
    : user.role === "supervisor" && latestClient.status === "compliance_verification";
  const canVerify = stageMatches && (latestClient.canVerify ?? latestClient.canComplete);
  const remarksTitle = isManager ? "IM verification remarks" : "Compliance verification remarks";
  const remarksId = isManager ? "verification-im-remarks" : "verification-compliance-remarks";
  const imVerification = latestClient.imVerification || client.imVerification;
  const phases = details?.phases || [];
  const documents = view === "report" && report ? report.documents || [] : details?.uploads || [];
  const previousReports = latestClient.previousReports || client.previousReports || [];
  const pendingPhaseReports = latestClient.pendingPhaseReports || client.pendingPhaseReports || [];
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
    if (reportingTask) return undefined;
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
  }, [profileId, mode, viewingPhase, viewingDocument, reportingTask]);

  useEffect(() => {
    if (!loading && !loadError && isReview && !viewingPhase && !viewingDocument && !reportingTask) remarksRef.current?.focus({ preventScroll: true });
  }, [loading, loadError, isReview, viewingPhase, viewingDocument, reportingTask]);

  const save = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    if (savingRef.current || !isReview || !canVerify || loading || loadError || !text || text.length > 10000 || !Number.isSafeInteger(details?.revision)) return;
    savingRef.current = true;setSaving(true);setSaveError("");
    try {
      if (!draft.current || draft.current.remarks !== text || draft.current.revision !== details.revision) draft.current = { requestId: crypto.randomUUID(), remarks: text, revision: details.revision };
      const data = await verificationRequest("/api/onboarding-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId, ...draft.current }) });
      const completed = !isManager && data.client?.status === "completed" && data.report?.id;
      const advanced = isManager && ["compliance_verification", "completed"].includes(data.client?.status)
        && data.client?.imVerification?.requestId === draft.current.requestId
        && data.client.imVerification.remarks === text;
      if (!completed && !advanced) throw new Error("Unable to complete verification. Please try again.");
      if (!mounted.current) return;
      setLatestClient(data.client);
      if (completed) { setSavedReport(data.report);setView("report"); }
      onSaved(data);
      if (advanced) onClose();
    } catch (error) { if (mounted.current) setSaveError(error.message || "Unable to complete verification. Please try again."); }
    finally { savingRef.current = false;if (mounted.current) setSaving(false); }
  };

  if (reportingTask) return <PhaseReportModal task={reportingTask} onClose={() => setReportingTask(null)} onSaved={() => {
    setReportingTask(null); setReload((value) => value + 1);
  }} />;
  if (selectedPhase) return createPortal(<div ref={dialogRef} data-verification-dialog tabIndex={-1}>
    <SubmissionViewModal clientName={clientName} submission={selectedPhase} onClose={() => setViewingPhase(null)} />
  </div>, document.body);
  if (viewingDocument) return <><div data-verification-dialog /><DocumentViewerModal client={{ ...client, fullName: viewingDocument.verificationClientName || clientName }}
    document={viewingDocument} documents={viewingDocument.verificationDocuments || documents.map(previewDocument)} onClose={() => setViewingDocument(null)} /></>;

  const title = isReview ? isManager ? "IM verification" : "Compliance verification" : "Final Onboarding Report";
  const viewPhase = (phase) => setViewingPhase(phase.phase);
  return createPortal(<div data-verification-dialog>
    <ModalShell icon="file" size="lg" title={title} subtitle={clientName}
      overlayClassName="client-report-overlay verification-report-overlay" as="form"
      wrapperProps={{ ref: dialogRef, tabIndex: -1, onSubmit: save }} onClose={saving ? undefined : close}
      closeLogTitle={`Close onboarding verification: ${profileId}`}
      footer={<>
        <ModalButton icon="x" onClick={close} disabled={saving}><UiText text="Close" /></ModalButton>
        {isReview && !loading && !loadError && <ModalButton type="submit" icon="checkCircle" variant="primary" disabled={saving || !canVerify || !remarks.trim()} data-log-title={`Save ${isManager ? "IM" : "compliance"} verification: ${profileId}`}><UiText text={saving ? "Saving…" : saveError ? "Retry" : "Verify"} /></ModalButton>}
      </>}>
      {loading ? <p role="status"><UiText text="Loading..." /></p> : loadError ? <div className="client-report-error"><p role="alert"><UiText text={loadError} /></p><ModalButton onClick={() => setReload((value) => value + 1)}><UiText text="Retry" /></ModalButton></div> : <>
        {savedReport && <p className="client-report-saved" role="status"><Icon name="checkCircle" size={18} /><UiText text="Verification completed. Final Onboarding Report saved." /></p>}
        <ModalSection icon="file" title={isReview ? "Client information" : "Report information"}><DetailList>
          <DetailRow icon="user" label="Client" value={clientName} />
          <DetailRow icon="clock" label="Submitted at" value={formatCompletedAt(report?.submittedAt || client.submittedAt || details.onboarding?.submittedAt)} />
          <DetailRow icon="clock" label="Date and Time" value={formatCompletedAt(view === "report" ? report?.createdAt : serverTime)} />
          <DetailRow icon="user" label="Investment Manager" value={report?.imVerification?.authorName || client.assignedRm?.name || (report?.complianceVerification ? "—" : report?.authorName) || "—"} />
          {view === "report" && report?.complianceVerification && <DetailRow icon="user" label="Compliance Officer" value={report.complianceVerification.authorName} />}
        </DetailList>{isReview && <p className="client-report-muted"><UiText text="The verification date and time are recorded automatically when you verify." /></p>}</ModalSection>
        <ModalSection icon="listCheck" title="Submitted phases"><div className="verification-phase-list">
          {phases.map((phase) => <PhaseRow key={phase.phase} submission={phase} variant="staff" logLabel={clientName} onView={viewPhase} />)}
        </div></ModalSection>
        <ModalSection icon="file" title="Submitted Documents"><DocumentRows documents={documents} onView={setViewingDocument} /></ModalSection>
        {isReview && isManager && pendingPhaseReports.length > 0 && <ModalSection icon="listCheck" title="Phase reports awaiting submission">
          <p className="client-report-muted"><UiText text="Submit the required phase reports before IM verification." /></p>
          <ul className="onboarding-report-tasks">{pendingPhaseReports.map((task) => <li key={task.completionId || task.id}>
            <div className="onboarding-report-task-copy"><strong><UiText text="Phase {value0}" values={{ value0: task.phase }} /> · <UiText text={task.phaseName} /></strong>
              <time dateTime={task.completedAt}>{formatCompletedAt(task.completedAt)}</time>
            </div>
            {task.canSubmit && <ModalButton variant="primary" icon="pencil" onClick={() => setReportingTask({ ...task, profileId, clientName })}
              data-log-title={`Open required phase report from verification: ${task.completionId || task.id}`}><UiText text="Submit phase report" /></ModalButton>}
          </li>)}</ul>
        </ModalSection>}
        {isReview && !isManager && imVerification?.remarks && <VerificationRemarks title="IM verification remarks" remarks={imVerification.remarks} review={imVerification} />}
        {isReview ? <ModalSection icon="pencil" title={remarksTitle}><ModalField label={remarksTitle} required htmlFor={remarksId} hint="Record your review of the submitted information and documents.">
          <textarea id={remarksId} ref={remarksRef} rows={5} required maxLength={10000} disabled={saving || !canVerify} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
        </ModalField>{!canVerify && <p className="client-report-error" role="status"><UiText text={isManager ? pendingPhaseReports.some((task) => task.canSubmit) ? "Submit the required phase reports before IM verification." : "Only the assigned Investment Manager can verify this onboarding." : "This client must complete IM verification before compliance verification."} /></p>}</ModalSection>
          : report ? <SavedVerificationRemarks report={report} /> : null}
        {view === "report" && !report && <p className="client-report-empty"><UiText text="No final onboarding report is available." /></p>}
        <PreviousReports reports={previousReports} onViewDocument={setViewingDocument} />
        {isReview && <div className="verification-review-status"><ClientStatusBadge status={latestClient.status} /></div>}
        {saveError && <p className="client-report-error" role="alert"><UiText text={saveError} /></p>}
      </>}
    </ModalShell>
  </div>, document.body);
}
