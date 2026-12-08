"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { useUser } from "@/app/context/UserContext";
import GenericTable from "./GenericTable";
import TeamAssessmentHistory from "./TeamAssessmentHistory";
import { DetailList, DetailRow, Icon, ModalButton, ModalField, ModalSection, ModalSelect, ModalShell } from "./modalkit/ModalKit";
import "./styles/teamevaluations.css";

const personId = (person) => String(person?._id || person?.id || "");
const personName = (person) => person?.fullName || person?.username || "";
const nameValue = (person) => personName(person) || <UiText text="Unavailable investment manager" />;
const MEMBER_FILTERS = ["fullName", "email"];

export default function TeamEvaluationModal({ team, onClose }) {
  const { user } = useUser();
  const { t: tUi } = useTranslation();
  const teamId = String(team._id || team.id);
  const userId = String(user?.id || user?._id || "");
  const canEvaluate = user?.role === "rm" && Boolean(userId) && String(team.leaderUserId) === userId;
  const [view, setView] = useState("details");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [rating, setRating] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const dialogRef = useRef(null);
  const savingRef = useRef(false);
  const mounted = useRef(false);
  const requestDraft = useRef(null);
  const memberTrigger = useRef(null);

  const members = useMemo(() => {
    const contacts = new Map((team.members || []).map((member) => [personId(member), member]));
    const ids = team.memberUserIds || [...contacts.keys()];
    return [...new Set(ids.map(String))].filter((id) => id !== String(team.leaderUserId)).map((id) => {
      const person = contacts.get(id);
      return { id, fullName: personName(person) || tUi("Unavailable investment manager"), email: person?.email || "", available: Boolean(person) && person.isActive !== false };
    });
  }, [team.members, team.memberUserIds, team.leaderUserId, tUi]);
  const selectedMember = members.find((member) => member.id === selectedMemberId);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const trigger = document.activeElement;
    const main = document.querySelector("main.site-main");
    const previousInert = main?.inert;
    if (main) main.inert = true;
    const focusables = () => [...dialog.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = () => (focusables()[0] || dialog).focus({ preventScroll: true });
    const keepInside = (event) => { if (!dialog.contains(event.target)) first(); };
    const trapTab = (event) => {
      if (event.key !== "Tab") return;
      const elements = focusables();
      const firstElement = elements[0], lastElement = elements[elements.length - 1];
      if (!firstElement) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) { event.preventDefault(); lastElement.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) { event.preventDefault(); firstElement.focus(); }
    };
    document.addEventListener("focusin", keepInside, true);
    document.addEventListener("keydown", trapTab, true);
    dialog.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("focusin", keepInside, true);
      document.removeEventListener("keydown", trapTab, true);
      if (main) main.inert = previousInert;
      requestAnimationFrame(() => {
        if (document.querySelector(".team-evaluation-overlay")) return;
        const replacement = [...document.querySelectorAll("[data-rm-team-id]")].find((element) => element.dataset.rmTeamId === teamId);
        const target = trigger?.isConnected ? trigger : replacement || document.querySelector('.rm-teams-page input[type="search"]');
        if (!target?.closest("[inert]")) target?.focus({ preventScroll: true });
      });
    };
  }, [teamId]);

  useEffect(() => {
    if (view === "evaluate") dialogRef.current?.querySelector("#team-evaluation-rating")?.focus({ preventScroll: true });
    else if (view === "members") {
      const previous = memberTrigger.current;
      const target = previous && [...dialogRef.current.querySelectorAll("[data-evaluation-member]")].find((element) => element.dataset.evaluationMember === previous.id && element.dataset.evaluationAction === previous.action);
      (target || dialogRef.current)?.focus({ preventScroll: true });
    } else if (view === "details") (dialogRef.current?.querySelector("[data-evaluation-open-members]") || dialogRef.current)?.focus({ preventScroll: true });
    else dialogRef.current?.focus({ preventScroll: true });
  }, [view, selectedMemberId]);

  const close = useCallback(() => { if (!savingRef.current) onClose(); }, [onClose]);
  const chooseMember = useCallback((member, nextView) => {
    if (!canEvaluate || savingRef.current || (nextView === "evaluate" && !member.available)) return;
    memberTrigger.current = { id: member.id, action: nextView };
    setSelectedMemberId(member.id);
    setRating("");
    setRemarks("");
    setSaveError("");
    setSubmitted(false);
    requestDraft.current = null;
    setView(nextView);
  }, [canEvaluate]);

  const memberColumns = useMemo(() => [
    { accessorKey: "fullName", header: "Name", meta: { showTitle: true } },
    { accessorKey: "email", header: "Email", meta: { showTitle: true } },
    { id: "actions", header: "Actions", cell: ({ row }) => <div className="management-row-actions team-evaluation-row-actions">
      <button type="button" className="management-row-action is-edit" disabled={!canEvaluate || !row.original.available} onClick={() => chooseMember(row.original, "evaluate")} data-evaluation-member={row.original.id} data-evaluation-action="evaluate" data-log-title={`Evaluate team member: ${row.original.fullName}`}><UiText text="Evaluate" /></button>
      <button type="button" className="management-row-action is-info" disabled={!canEvaluate} onClick={() => chooseMember(row.original, "history")} data-evaluation-member={row.original.id} data-evaluation-action="history" data-log-title={`View team leader assessments: ${row.original.fullName}`}><UiText text="Team Leader Assessment" /></button>
    </div> },
  ], [canEvaluate, chooseMember]);

  const submit = async (event) => {
    event.preventDefault();
    const text = remarks.trim();
    const value = Number(rating);
    if (!canEvaluate || !selectedMember?.available || savingRef.current || !text || text.length > 5000 || !Number.isInteger(value) || value < 1 || value > 5) return;
    const payload = { teamId, memberId: selectedMember.id, rating: value, remarks: text };
    const signature = JSON.stringify(payload);
    if (requestDraft.current?.signature !== signature) requestDraft.current = { signature, requestId: crypto.randomUUID() };
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch("/api/team-assessments", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, requestId: requestDraft.current.requestId }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.assessment?.id) throw new Error(data.error || "Unable to submit the assessment. Please try again.");
      if (!mounted.current) return;
      setSubmitted(true);
      setHistoryVersion((version) => version + 1);
      setView("history");
    } catch (error) {
      if (mounted.current) setSaveError(error.message || "Unable to submit the assessment. Please try again.");
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const showLeadershipView = canEvaluate && view !== "details";
  const title = !showLeadershipView ? "Team Details" : view === "members" ? "Evaluate team members" : view === "evaluate" ? "Evaluate team member" : "Team Leader Assessment";
  const footer = <>
    {showLeadershipView && <ModalButton icon="file" onClick={() => { if (!savingRef.current) setView(view === "members" ? "details" : "members"); }} disabled={saving} data-log-title={view === "members" ? "Back to Investment Manager team details" : "Back to evaluation team members"}><UiText text={view === "members" ? "Back to team" : "Back to members"} /></ModalButton>}
    <ModalButton icon="x" onClick={close} disabled={saving} data-log-title="Close Investment Manager team details"><UiText text="Close" /></ModalButton>
    {view === "details" && canEvaluate && <ModalButton variant="primary" icon="users" onClick={() => setView("members")} data-evaluation-open-members data-log-title={`Evaluate members of team: ${team.name}`}><UiText text="Evaluate team members" /></ModalButton>}
    {showLeadershipView && view === "evaluate" && <ModalButton variant="primary" icon="save" type="submit" form="team-evaluation-form" disabled={saving || !rating || !remarks.trim() || !selectedMember?.available} data-log-title={`Submit team leader assessment: ${selectedMemberId}`}><UiText text={saving ? "Saving…" : saveError ? "Retry" : "Submit assessment"} /></ModalButton>}
    {showLeadershipView && view === "history" && selectedMember?.available && <ModalButton variant="primary" icon="pencil" onClick={() => chooseMember(selectedMember, "evaluate")} data-log-title={`Start another team leader assessment: ${selectedMemberId}`}><UiText text="New assessment" /></ModalButton>}
  </>;

  return createPortal(<ModalShell
    icon="users"
    title={title}
    subtitle={selectedMember && showLeadershipView && view !== "members" ? <>{selectedMember.fullName} · {team.name}</> : <>{team.name}</>}
    size="lg"
    overlayClassName="team-evaluation-overlay"
    wrapperProps={{ ref: dialogRef, tabIndex: -1, "aria-busy": saving }}
    onClose={saving ? undefined : close}
    dismissOnOverlay={!saving}
    closeLogTitle="Close Investment Manager team details"
    footer={footer}
  >
    {!showLeadershipView ? <>
      <ModalSection icon="users" title="Team" tone="green"><DetailList><DetailRow label="Team Name" value={team.name} /><DetailRow label="Team Size" value={members.length + 1} /></DetailList></ModalSection>
      <ModalSection icon="user" title="Team Leader" tone="blue"><DetailList><DetailRow label="Name" value={nameValue(team.leader)} /><DetailRow label="Email" value={team.leader?.email || <UiText text="Email unavailable" />} /></DetailList></ModalSection>
      <ModalSection icon="users" title="Team Members" tone="violet"><ul className="teams-member-list">{members.map((member) => <li key={member.id}><strong>{member.fullName}</strong><span>{member.email || <UiText text="Email unavailable" />}</span></li>)}</ul></ModalSection>
    </> : view === "members" ? <GenericTable title="Team Members" description="Choose a member to evaluate or read your submitted assessments." className="team-evaluation-members" data={members} columns={memberColumns} filterableFields={MEMBER_FILTERS} disableRowModal /> : selectedMember && view === "evaluate" ? <form id="team-evaluation-form" onSubmit={submit}>
      <ModalSection icon="pencil" title="Team Leader Assessment" description="Submitted assessments are saved to this member's record.">
        <ModalSelect id="team-evaluation-rating" label="Overall rating" required value={rating} onChange={(event) => setRating(event.target.value)} disabled={saving} hint="Choose a rating from 1 (lowest) to 5 (highest)."><option value=""><UiText text="Select a rating" /></option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}/5</option>)}</ModalSelect>
        <ModalField label="Team leader remarks" required htmlFor="team-evaluation-remarks" hint="Describe performance and any follow-up needed."><textarea id="team-evaluation-remarks" name="remarks" rows={5} required maxLength={5000} value={remarks} onChange={(event) => setRemarks(event.target.value)} disabled={saving} /></ModalField>
      </ModalSection>
      {saveError && <p className="teams-error" role="alert">{tUi(saveError)}</p>}
    </form> : selectedMember ? <>
      {submitted && <p className="team-evaluation-submitted" role="status"><Icon name="checkCircle" size={18} /><UiText text="Assessment submitted." /></p>}
      <TeamAssessmentHistory teamId={teamId} memberId={selectedMember.id} refreshKey={historyVersion} />
    </> : <p className="teams-notice"><UiText text="Unavailable investment manager" /></p>}
  </ModalShell>, document.body);
}
