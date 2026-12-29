"use client";

import { useEffect, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { DetailList, DetailRow, ModalButton, ModalField, ModalSection } from "./modalkit/ModalKit";
import OnboardingReportDialog, { onboardingReportRequest } from "./OnboardingReportDialog";

export default function ComplianceDecisionModal({ client, action, onClose, onSaved }) {
  const { t: tUi } = useTranslation();
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false), pending = useRef(false), draft = useRef(null);
  const profileId = client.profileId || client.userId || client._id;
  const title = action === "review" ? "Under-review remarks" : "Approval remarks";
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const save = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    if (pending.current || !text || text.length > 10000) return;
    pending.current = true; setSaving(true); setError("");
    try {
      if (!draft.current || draft.current.remarks !== text) draft.current = { remarks: text, requestId: crypto.randomUUID() };
      const data = await onboardingReportRequest(`/api/clients?id=${encodeURIComponent(profileId)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...draft.current }),
      });
      if (!mounted.current) return;
      window.dispatchEvent(new Event("cosmosis:staff-reports-updated"));
      onSaved(data);
    } catch (failure) { if (mounted.current) setError(failure.message || "Unable to save the report. Please try again."); }
    finally { pending.current = false; if (mounted.current) setSaving(false); }
  };
  return <OnboardingReportDialog title={title} subtitle={client.fullName || client.username}
    className="compliance-decision-overlay" onClose={saving ? undefined : onClose} onSubmit={save} initialFocus="textarea"
    closeLogTitle={`Close compliance decision: ${profileId}`}
    footer={<>
      <ModalButton icon="x" onClick={onClose} disabled={saving}><UiText text="Cancel" /></ModalButton>
      <ModalButton variant={action === "review" ? "violet" : "primary"} icon="checkCircle" type="submit"
        disabled={saving || !remarks.trim()} data-log-title={`Save compliance ${action} remarks: ${profileId}`}>
        <UiText text={saving ? "Saving…" : error ? "Retry" : action === "review" ? "Move to Under review" : "Approve"} />
      </ModalButton>
    </>}>
    <ModalSection title="Report information" icon="file"><DetailList>
      <DetailRow icon="user" label="Client" value={client.fullName || client.username} />
      <DetailRow icon="user" label="Investment Manager" value={client.assignedToName || client.assignedRm?.name} />
    </DetailList><p className="client-report-muted"><UiText text="Your remarks, name and decision date will be saved in the client's report history." /></p></ModalSection>
    <ModalSection title={title} icon="pencil"><ModalField label={title} required htmlFor="compliance-decision-remarks">
      <textarea id="compliance-decision-remarks" rows={6} required maxLength={10000} disabled={saving}
        value={remarks} onChange={(event) => setRemarks(event.target.value)} />
    </ModalField></ModalSection>
    {error && <p className="client-report-error" role="alert">{tUi(error)}</p>}
  </OnboardingReportDialog>;
}
