"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { safeDocumentUrl } from "@/lib/clientDocuments";


import {
  DetailList,
  DetailRow,
  ModalButton,
  ModalSection,
  ModalShell,
  StatusPill,
} from "../modalkit/ModalKit";
import { formatCompletedAt } from "./PhaseRow";
import "../styles/submissions.css";

export default function SubmissionViewModal({ clientName, submission, onClose, clientActions = false, loading = false, error = "", onRetry }) {
  const { t: tUi } = useTranslation();
  return (
    <ModalShell
      size="lg"
      overlayClassName={`mk-submission-overlay${submission.sections.length > 1 ? " has-multiple-sections" : ""}`}
      icon="file"
      title={submission.name}
      subtitle={tUi("{value0} - Phase {value1}", { value0: clientName, value1: submission.phase })}
      onClose={onClose}
      headerActions={
        clientActions ? (
            <ModalButton
              variant="primary"
              icon="pencil"
              onClick={() => window.location.assign(`/dashboard?menu=onboarding&phase=${submission.phase}&section=${submission.sections[0]?.index ?? 0}`)}
              data-log-title={`Edit submission clicked: Phase ${submission.phase}`}
            ><UiText text={"Edit"} /></ModalButton>
        ) : null
      }
      footer={
        <ModalButton variant="neutral" icon="x" onClick={onClose}><UiText text={"Close"} /></ModalButton>
      }
    >
      {loading ? <p role="status"><UiText text="Loading..." /></p> : error ? <div className="sub-error" role="alert"><UiText text={error} /> {onRetry && <ModalButton onClick={onRetry}><UiText text="Retry" /></ModalButton>}</div> : <div className="sub-details-grid">
        {submission.sections.map((section) => (
          <ModalSection key={section.id || section.title} icon="file" tone="green" title={section.title}>
            <div className="sub-section-save-meta">
              <StatusPill status={section.status === "completed" ? "completed" : "in_progress"}><UiText text={section.status === "completed" ? "Completed" : "Saved"} /></StatusPill>
              {(section.updatedAt || section.savedAt || section.completedAt) && <span><UiText text="Saved" /> · {formatCompletedAt(section.updatedAt || section.savedAt || section.completedAt)}</span>}
            </div>
            <DetailList>
              {section.fields.map((f, index) => {
                const url = safeDocumentUrl(f.url);
                return <DetailRow key={f.key || `${f.label}:${index}`} label={f.label}
                  value={url ? <>{f.value}<a className="sub-saved-document-link" href={url} target="_blank" rel="noopener noreferrer" data-log-title={`Open saved onboarding document: ${f.label}`}><UiText text="Open Document in New Tab" /></a></> : f.value} />;
              })}
            </DetailList>
          </ModalSection>
        ))}
      </div>}
    </ModalShell>
  );
}
