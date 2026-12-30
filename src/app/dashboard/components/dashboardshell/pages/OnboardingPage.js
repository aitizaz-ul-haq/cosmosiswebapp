"use client";

import { UiText } from "@/app/context/LanguageContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@/app/context/UserContext";
import { useClientOnboardingAccess } from "@/app/context/ClientOnboardingAccessContext";
import { useDashboardPageLoading } from "./loading/DashboardPageLoading";
import "./onboarding/onboarding.css";
import { ONBOARDING_PHASES } from "@/lib/onboarding/contract";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import OnboardingTimeline from "./onboarding/OnboardingTimeline";
import PhaseDetails from "./onboarding/PhaseDetails";
import PhaseModal from "./onboarding/PhaseModal";
import PrerequisitesModal from "./onboarding/PrerequisitesModal";
import { onboardingRequest, recordOnboardingActivity } from "./onboarding/onboardingRequests";
import Phase1PersonalDetails from "./onboarding/phases/Phase1PersonalDetails";
import Phase2SourceOfWealth from "./onboarding/phases/Phase2SourceOfWealth";
import Phase3FinancialProfile from "./onboarding/phases/Phase3FinancialProfile";
import Phase4RiskProfile from "./onboarding/phases/Phase4RiskProfile";
import Phase5Signature from "./onboarding/phases/Phase5Signature";
import Phase6DocumentationChecklist from "./onboarding/phases/Phase6DocumentationChecklist";

const PREREQUISITES_PHASE = { id: 0, name: "Prerequisites" };
const PHASE_COMPONENTS = { 1: Phase1PersonalDetails, 2: Phase2SourceOfWealth, 3: Phase3FinancialProfile, 4: Phase4RiskProfile, 5: Phase5Signature, 6: Phase6DocumentationChecklist };
const PHASES = ONBOARDING_PHASES.map(({ phase, name }) => ({ id: phase, name, Component: PHASE_COMPONENTS[phase] }));
const TIMELINE_PHASES = [PREREQUISITES_PHASE, ...PHASES];

export default function OnboardingPage() {
  const { user } = useUser();
  const access = useClientOnboardingAccess();
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
  const ownerRef = useRef(identity); ownerRef.current = identity;
  const [snapshot, setSnapshot] = useState(null);
  const [loadedFor, setLoadedFor] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedPhase, setExpandedPhase] = useState(null);
  const [openPhase, setOpenPhase] = useState(null);
  const [initialSection, setInitialSection] = useState(null);
  const [prerequisitesOpen, setPrerequisitesOpen] = useState(false);
  const requestVersion = useRef(0), phaseReturnFocus = useRef(null), firstLoad = useRef(true);
  const visible = loadedFor === identity ? snapshot : null;
  useDashboardPageLoading(loading);

  const refresh = useCallback(async (initial = false) => {
    const owner = identity, version = ++requestVersion.current;
    if (initial) setLoading(true);
    try {
      const data = await onboardingRequest();
      if (ownerRef.current !== owner || requestVersion.current !== version) return;
      setSnapshot((current) => current && current.revision > data.revision ? current : data);
      setLoadedFor(owner); setError("");
      if (firstLoad.current) {
        firstLoad.current = false;
        const current = Number(data.onboarding?.currentStep) || 1;
        const params = new URLSearchParams(window.location.search);
        const requested = Number(params.get("phase"));
        const requestedPhaseAllowed = Number.isInteger(requested) && requested >= 1 && requested <= current;
        const phase = requestedPhaseAllowed ? requested : current;
        setExpandedPhase(phase);
        if (requestedPhaseAllowed && data.canEditAnswers !== false && ["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(data.status)) {
          setOpenPhase(phase);
          setInitialSection(/^\d+$/.test(params.get("section") || "") ? Number(params.get("section")) : null);
        }
      }
    } catch (failure) {
      if (ownerRef.current === owner && requestVersion.current === version) setError(failure.message || "Unable to load your onboarding. Please try again.");
    } finally {
      if (ownerRef.current === owner && requestVersion.current === version) setLoading(false);
    }
  }, [identity]);

  useEffect(() => {
    firstLoad.current = true;
    setSnapshot(null); setLoadedFor(""); setError(""); setOpenPhase(null); setExpandedPhase(null); setPrerequisitesOpen(false);
    let initial = true;
    const stopRefresh = watchVisibleRefresh(() => {
      const showLoading = initial;
      initial = false;
      return refresh(showLoading);
    }, 2000);
    return () => {
      requestVersion.current += 1;
      stopRefresh();
    };
  }, [refresh]);

  const saved = (data) => {
    requestVersion.current += 1;
    setSnapshot(data); setLoadedFor(identity); setLoading(false); setError("");
    access.refresh();
  };
  const currentStep = Math.min(Math.max(Number(visible?.onboarding?.currentStep) || 1, 1), PHASES.length);
  const completedPhases = new Set((visible?.onboarding?.completedSteps || []).map(Number));
  const isPhaseSubmitted = (phase) => phase === 0 ? Boolean(visible?.onboarding?.prerequisitesCompletedAt) : completedPhases.has(phase);
  const isPhaseLocked = (phase) => phase > currentStep && !completedPhases.has(phase);
  const selectPhase = (phase) => {
    if (phase === 0) { setPrerequisitesOpen(true); return; }
    if (!isPhaseLocked(phase)) setExpandedPhase((current) => current === phase ? null : phase);
  };
  const startPhase = (phase, sectionIndex = null) => {
    if (!visible || visible.canEditAnswers === false || !["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(visible.status) || isPhaseLocked(phase)) return;
    const form = visible.forms?.[String(phase)];
    const allowed = form?.completedAt ? (form.sections?.length || 1) - 1 : Number(form?.currentSection) || 0;
    if (sectionIndex !== null && sectionIndex > allowed) return;
    phaseReturnFocus.current = document.activeElement;
    setExpandedPhase(phase); setInitialSection(sectionIndex); setOpenPhase(phase);
  };
  const closePhase = () => {
    const closingPhase = openPhase;
    setOpenPhase(null);
    requestAnimationFrame(() => {
      const trigger = phaseReturnFocus.current;
      if (trigger?.isConnected && !trigger.closest("[inert]")) trigger.focus();
      else document.getElementById(`onb-start-phase-${closingPhase}`)?.focus();
    });
  };
  const completePhase = (data) => {
    saved(data); setOpenPhase(null); setInitialSection(null);
    const next = data.isSubmitted && openPhase ? openPhase : Number(data.onboarding?.currentStep) || 6;
    setExpandedPhase(next);
    requestAnimationFrame(() => document.getElementById(`onb-phase-trigger-${next}`)?.focus());
  };
  const blocked = () => { access.refresh(); refresh(); };
  const companyName = visible?.companyName || user?.companyName;
  const activePhase = PHASES.find((phase) => phase.id === openPhase);
  const ActiveComponent = activePhase?.Component;

  if (loading && !visible) return <div className="onb-wrap onb-client-onboarding"><div className="onb-container"><div className="onb-loading"><UiText text="Loading your onboarding…" /></div></div></div>;
  if (!visible) return <div className="onb-wrap onb-client-onboarding"><div className="onb-container"><p role="alert"><UiText text={error || "Unable to load your onboarding. Please try again."} /></p><button type="button" className="onb-modal-btn neutral" onClick={() => refresh(true)}><UiText text="Retry" /></button></div></div>;
  if (!["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(visible.status)) return null; // The common client access gate displays the status message.
  if (visible.onboardingType && visible.onboardingType !== "individual") return <div className="onb-wrap onb-client-onboarding"><div className="onb-container"><h1 className="onb-heading"><UiText text="Client Onboarding" /></h1><p><UiText text="Onboarding for the " /><strong>{visible.onboardingType}</strong><UiText text=" account type is coming soon." /></p></div></div>;

  return <div className="onb-wrap onb-client-onboarding">
    <div className="onb-container">
      {error && <p className="onb-form-save-error" role="alert"><UiText text={error} /></p>}
      <div className="onb-progress-card">
        <h2 className="onb-card-heading"><UiText text="Onboarding Progress" /></h2>
        <p className="onb-card-sub"><UiText text={visible.isSubmitted ? "You can review and update your answers in Submitted Information. Saved changes update your PDF and return onboarding to IM verification." : "Complete each subsection to save your progress and unlock the next phase."} /></p>
        <OnboardingTimeline phases={TIMELINE_PHASES} activePhase={currentStep} expandedPhase={expandedPhase} onSelect={selectPhase} isPhaseSubmitted={isPhaseSubmitted} isPhaseLocked={isPhaseLocked} />
        {visible.isSubmitted && <p className="onb-form-completed" role="status"><UiText text={visible.status === "completed" ? "Your onboarding verification is complete." : visible.status === "compliance_verification" ? "Your information and documents are under Compliance Officer verification. Please wait while your submission is reviewed." : "Your information and documents are under Investment Manager verification. Please wait while your submission is reviewed."} /></p>}
      </div>
      {PHASES.map((phase) => <PhaseDetails key={phase.id} phase={phase} expanded={expandedPhase === phase.id} submitted={isPhaseSubmitted(phase.id)} editingSubmitted={visible.isSubmitted === true} locked={visible.canEditAnswers === false || isPhaseLocked(phase.id)} sectionProgress={visible.forms?.[String(phase.id)]?.sections || []} currentSection={visible.forms?.[String(phase.id)]?.currentSection || 0} assignedRm={visible.assignedRm || access.assignedRm} onStart={startPhase} />)}
    </div>
    {prerequisitesOpen && <PrerequisitesModal companyName={companyName} onClose={() => setPrerequisitesOpen(false)}
      onReviewed={(prerequisite) => { if (!visible?.isSubmitted) recordOnboardingActivity({ type: "prerequisite_reviewed", prerequisite }); }} />}
    {activePhase && ActiveComponent && <PhaseModal key={`${identity}:${activePhase.id}`} id={activePhase.id} name={activePhase.name} totalPhases={PHASES.length} onClose={closePhase} onCompleted={completePhase} onSaved={saved} onBlocked={blocked} initialSection={initialSection} snapshot={visible}><ActiveComponent companyName={companyName} /></PhaseModal>}
  </div>;
}
