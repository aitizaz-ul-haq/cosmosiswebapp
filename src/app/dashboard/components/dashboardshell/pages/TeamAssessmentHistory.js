"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { useUser } from "@/app/context/UserContext";
import GenericTable from "./GenericTable";
import { formatDate } from "./dashboard/data";
import { DetailList, DetailRow, Icon, ModalButton, ModalSection, ModalTextarea, StatusPill } from "./modalkit/ModalKit";
import "./styles/teamassessments.css";

async function requestAssessments(url, options) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Unable to load assessments. Please try again.");
  return data;
}

function AssessmentHistory({ user, teamId, memberId, refreshKey, onBusyChange }) {
  const { t: tUi } = useTranslation();
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const mounted = useRef(false);
  const savingRef = useRef(false);
  const draft = useRef(null);
  const containerRef = useRef(null);
  const detailRef = useRef(null);
  const isOfficer = user?.role === "supervisor";
  const selected = assessments.find((assessment) => assessment.id === selectedId);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; onBusyChange?.(false); };
  }, [onBusyChange]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    setSelectedId(null);
    const params = new URLSearchParams();
    if (teamId) params.set("teamId", teamId);
    if (memberId) params.set("memberId", memberId);
    const load = async () => {
      try {
        const data = await requestAssessments(`/api/team-assessments?${params}`);
        if (!Array.isArray(data.assessments)) throw new Error("Unable to load assessments. Please try again.");
        if (active) setAssessments(data.assessments);
      } catch (error) {
        if (active) { setAssessments([]); setLoadError(error.message || "Unable to load assessments. Please try again."); }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [teamId, memberId, refreshKey, loadVersion]);

  useEffect(() => {
    if (selectedId) {
      detailRef.current?.focus({ preventScroll: true });
      detailRef.current?.scrollIntoView({ block: "start" });
    }
  }, [selectedId]);

  const columns = useMemo(() => [
    { accessorKey: "dateLabel", header: "Date and Time", meta: { filterInputType: "search" } },
    { accessorKey: "teamName", header: "Team Name" },
    { accessorKey: "leaderName", header: "Team Leader" },
    { accessorKey: "ratingLabel", header: "Overall rating" },
    { id: "actions", header: "Actions", cell: ({ row }) => <button type="button" className="management-row-action is-info" data-assessment-open={row.original.id} onClick={() => {
      setSelectedId(row.original.id); setRemarks(""); setSaveError(""); setSaved(false); draft.current = null;
    }} data-log-title={`View team leader assessment: ${row.original.id}`}><UiText text="Details" /></button> },
  ], []);
  const rows = useMemo(() => assessments.map((assessment) => ({ ...assessment, dateLabel: formatDate(assessment.createdAt, true), ratingLabel: `${assessment.rating}/5` })), [assessments]);

  const back = () => {
    if (savingRef.current) return;
    const id = selectedId;
    setSelectedId(null);
    requestAnimationFrame(() => [...(containerRef.current?.querySelectorAll("[data-assessment-open]") || [])]
      .find((element) => element.dataset.assessmentOpen === id)?.focus({ preventScroll: true }));
  };

  const saveRemarks = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    if (!isOfficer || !selected || savingRef.current || !text || text.length > 5000) return;
    savingRef.current = true;
    setSaving(true);
    onBusyChange?.(true);
    setSaveError("");
    setSaved(false);
    try {
      if (!draft.current || draft.current.remarks !== text) draft.current = { remarks: text, requestId: crypto.randomUUID() };
      const data = await requestAssessments(`/api/team-assessments?id=${encodeURIComponent(selected.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft.current),
      });
      if (data.assessment?.id !== selected.id || !Array.isArray(data.assessment.complianceRemarks)) throw new Error("Unable to save remarks. Please try again.");
      if (!mounted.current) return;
      setAssessments((previous) => previous.map((assessment) => assessment.id === data.assessment.id ? data.assessment : assessment));
      setRemarks("");
      setSaved(true);
      draft.current = null;
    } catch (error) {
      if (mounted.current) setSaveError(error.message || "Unable to save remarks. Please try again.");
    } finally {
      savingRef.current = false;
      if (mounted.current) { setSaving(false); onBusyChange?.(false); }
    }
  };

  return <div className="team-assessment-history" ref={containerRef}>
    {loading ? <p role="status"><UiText text="Loading assessments…" /></p> : loadError ? <div className="team-assessment-error"><p role="alert">{tUi(loadError)}</p><ModalButton icon="clock" onClick={() => setLoadVersion((value) => value + 1)} data-log-title="Retry team leader assessments"><UiText text="Retry" /></ModalButton></div> : selected ? <>
      <div className="team-assessment-toolbar"><ModalButton icon="file" onClick={back} disabled={saving} data-log-title="Back to team leader assessments"><UiText text="Back to assessments" /></ModalButton></div>
      <div ref={detailRef} tabIndex={-1} className="team-assessment-detail" aria-label={tUi("Team Leader Assessment")}>
        <ModalSection icon="file" title="Team Leader Assessment">
          <DetailList>
            <DetailRow label="Investment Manager" value={selected.memberName} />
            <DetailRow label="Team Name" value={selected.teamName} />
            <DetailRow label="Team Leader" value={selected.leaderName} />
            <DetailRow label="Date and Time" value={<time dateTime={selected.createdAt}>{formatDate(selected.createdAt, true)}</time>} />
            <DetailRow label="Overall rating" value={<StatusPill tone="slate">{selected.rating}/5</StatusPill>} />
          </DetailList>
        </ModalSection>
        <ModalSection icon="pencil" title="Team leader remarks"><p className="team-assessment-text">{selected.remarks}</p></ModalSection>
        <ModalSection icon="file" title="Compliance Officer Remarks">
          {selected.complianceRemarks?.length ? <ol className="team-assessment-notes">{selected.complianceRemarks.map((note, index) => <li key={`${note.createdAt}:${index}`}>
            <p className="team-assessment-text">{note.remarks}</p>
            <p className="team-assessment-note-meta">{note.officerName} · <time dateTime={note.createdAt}>{formatDate(note.createdAt, true)}</time></p>
          </li>)}</ol> : <p className="team-assessment-muted"><UiText text="No Compliance Officer remarks yet." /></p>}
          {isOfficer && <form className="team-assessment-remarks-form" onSubmit={saveRemarks}>
            <ModalTextarea label="Add Compliance Officer remarks" required rows={4} maxLength={5000} value={remarks} onChange={(event) => { setRemarks(event.target.value); setSaved(false); }} disabled={saving} />
            {saveError && <p className="team-assessment-error" role="alert">{tUi(saveError)}</p>}
            {saved && <p className="team-assessment-saved" role="status"><Icon name="checkCircle" size={18} /><UiText text="Remarks saved." /></p>}
            <div className="team-assessment-form-actions"><ModalButton type="submit" variant="primary" icon="save" disabled={saving || !remarks.trim()} data-log-title={`Add Compliance Officer remarks: ${selected.id}`}><UiText text={saving ? "Saving…" : saveError ? "Retry" : "Save remarks"} /></ModalButton></div>
          </form>}
        </ModalSection>
      </div>
    </> : assessments.length ? <GenericTable title="Assessment history" description="Saved evaluations and Compliance Officer remarks." data={rows} columns={columns} disableRowModal matchAllSearchTerms /> : <p className="team-assessment-muted"><UiText text="No team leader assessments have been submitted." /></p>}
  </div>;
}

export default function TeamAssessmentHistory({ teamId, memberId, refreshKey = 0, onBusyChange }) {
  const { user } = useUser();
  return <AssessmentHistory key={`${user?.id || user?._id}:${user?.companyId}:${user?.role}:${teamId || ""}:${memberId || ""}`} user={user} teamId={teamId} memberId={memberId} refreshKey={refreshKey} onBusyChange={onBusyChange} />;
}
