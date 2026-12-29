"use client";

import { useEffect, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { DetailList, DetailRow, ModalButton, ModalField, ModalSection } from "./modalkit/ModalKit";
import OnboardingReportDialog, { onboardingReportRequest, reportDate } from "./OnboardingReportDialog";

export default function PhaseReportModal({ task, onClose, onSaved }) {
  const { t: tUi } = useTranslation();
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false), pending = useRef(false), draft = useRef(null);
  const completionId = task.completionId || task.id;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const save = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    if (pending.current || !text || text.length > 10000 || task.canSubmit === false) return;
    pending.current = true; setSaving(true); setError("");
    try {
      if (!draft.current || draft.current.remarks !== text) draft.current = { remarks: text, requestId: crypto.randomUUID() };
      const data = await onboardingReportRequest("/api/client-reports/onboarding", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: task.profileId, completionId, ...draft.current }),
      });
      if (!data.report?.id) throw new Error("Unable to save the report. Please try again.");
      if (!mounted.current) return;
      window.dispatchEvent(new Event("cosmosis:staff-reports-updated"));
      onSaved?.(data.report);
      onClose();
    } catch (failure) { if (mounted.current) setError(failure.message || "Unable to save the report. Please try again."); }
    finally { pending.current = false; if (mounted.current) setSaving(false); }
  };
  return <OnboardingReportDialog title="Phase completion report" subtitle={task.clientName}
    className="phase-report-overlay" onClose={saving ? undefined : onClose} onSubmit={save} initialFocus="textarea"
    closeLogTitle={`Close phase completion report: ${completionId}`}
    footer={<>
      <ModalButton icon="x" onClick={onClose} disabled={saving}><UiText text="Cancel" /></ModalButton>
      <ModalButton variant="primary" icon="save" type="submit" disabled={saving || !remarks.trim() || task.canSubmit === false}
        data-log-title={`Submit phase completion report: ${completionId}`}><UiText text={saving ? "Saving…" : error ? "Retry" : "Submit phase report"} /></ModalButton>
    </>}>
    <ModalSection title="Report information" icon="file"><DetailList>
      <DetailRow icon="user" label="Client" value={task.clientName} />
      <DetailRow icon="listCheck" label="Phase" value={<><UiText text="Phase {value0}" values={{ value0: task.phase }} /> · <UiText text={task.phaseName} /></>} />
      <DetailRow icon="clock" label="Completed at" value={<time dateTime={task.completedAt}>{reportDate(task.completedAt)}</time>} />
    </DetailList><p className="client-report-muted"><UiText text="The report date and time are recorded automatically when you save." /></p></ModalSection>
    <ModalSection title="Phase report remarks" icon="pencil"><ModalField label="Phase report remarks" required htmlFor="phase-report-remarks"
      hint="Describe your review of the completed phase and any follow-up needed.">
      <textarea id="phase-report-remarks" rows={6} required maxLength={10000} disabled={saving || task.canSubmit === false}
        value={remarks} onChange={(event) => setRemarks(event.target.value)} />
    </ModalField></ModalSection>
    {task.canSubmit === false && <p className="client-report-error" role="status"><UiText text="Only the assigned Investment Manager can submit this phase report." /></p>}
    {error && <p className="client-report-error" role="alert">{tUi(error)}</p>}
  </OnboardingReportDialog>;
}
