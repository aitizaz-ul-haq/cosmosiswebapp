"use client";

import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getPhaseDefinition, getSectionDefinition, isFieldApplicable, isJointAnswers, sectionValidation } from "@/lib/onboarding/contract";
import { FormAnswerProvider } from "./FormAnswerContext";
import { randomSectionAnswers } from "./randomAnswers";
import { announceOnboardingUpdate, onboardingRequest, recordOnboardingActivity } from "./onboardingRequests";
import HelpMagnifier from "../HelpMagnifier";

const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
const sameValue = (left, right) => left === right;

export default function PhaseModal({ id, name, totalPhases, onClose, onCompleted, onSaved, onBlocked, initialSection, snapshot, children }) {
  const { t } = useTranslation();
  const definition = getPhaseDefinition(id);
  const initialForm = snapshot?.forms?.[String(id)] || {};
  const allowedInitially = initialForm.completedAt ? definition.sections.length - 1 : Number(initialForm.currentSection) || 0;
  const requestedSection = initialSection == null ? snapshot?.isSubmitted ? 0 : Number(initialForm.currentSection) || 0 : Number(initialSection) || 0;
  const [section, setSection] = useState(Math.min(Math.max(requestedSection, 0), allowedInitially));
  const [answers, setAnswers] = useState(initialForm.answers || {});
  const [saving, setSaving] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedAt, setSavedAt] = useState(null);
  const [dirtyVersion, setDirtyVersion] = useState(0);
  const [magnifying, setMagnifying] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const bodyRef = useRef(null), magnifierButton = useRef(null);
  const answersRef = useRef(answers), dirtyRef = useRef({}), revisionRef = useRef(snapshot?.revision || 0);
  const requestRef = useRef(null), mounted = useRef(true), sectionRef = useRef(section);
  const navigationPending = useRef(false);
  const reportedPhase = useRef(null);
  const callbacks = useRef({ onSaved, onCompleted, onBlocked });
  callbacks.current = { onSaved, onCompleted, onBlocked };
  answersRef.current = answers; sectionRef.current = section;
  const subsection = getSectionDefinition(id, section);
  const fields = useMemo(() => new Map(definition.sections.flatMap((entry) => entry.fields).map((entry) => [entry.name, entry])), [definition]);
  const context = useMemo(() => ({ uploads: snapshot?.uploads || [], isJoint: snapshot?.isJoint === true || isJointAnswers(snapshot?.forms?.["1"]?.answers || {}) }), [snapshot]);
  const validationAnswers = useMemo(() => {
    const result = { ...answers };
    for (const field of subsection.fields) {
      if (field.type === "checkbox" && result[field.name] === undefined && (field.holder !== 2 || isJointAnswers(answers, context))) result[field.name] = false;
    }
    return result;
  }, [answers, subsection, context]);
  const validation = sectionValidation(id, section, validationAnswers, context);
  const missing = validation.missingFields || [];
  const lastSection = section === definition.sections.length - 1;
  const isLast = id >= totalPhases;
  const amendment = snapshot?.isSubmitted === true;
  const notifyPhaseStart = !amendment && snapshot?.canEditAnswers !== false;

  useEffect(() => {
    if (notifyPhaseStart && reportedPhase.current !== id) {
      reportedPhase.current = id;
      recordOnboardingActivity({ type: "phase_started", phase: id });
    }
  }, [id, notifyPhaseStart]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // A later server snapshot refreshes untouched fields without losing edits made
  // while an autosave was in flight (including a revision-conflict retry).
  useEffect(() => {
    if (!snapshot || snapshot.revision <= revisionRef.current || requestRef.current) return;
    revisionRef.current = snapshot.revision;
    const merged = { ...(snapshot.forms?.[String(id)]?.answers || {}), ...dirtyRef.current };
    answersRef.current = merged; setAnswers(merged);
  }, [snapshot, id]);

  const change = useCallback((fieldName, value) => {
    if (navigationPending.current || !fields.has(fieldName)) return;
    const patch = { [fieldName]: value };
    const primary = /^holder([12])\.nci\.primary([12])$/.exec(fieldName);
    if (primary && value === true) patch[`holder${primary[1]}.nci.primary${primary[2] === "1" ? 2 : 1}`] = false;
    Object.assign(dirtyRef.current, patch);
    setAnswers((current) => ({ ...current, ...patch }));
    setDirtyVersion((version) => version + 1); setSaveError(""); setServerErrors({});
  }, [fields]);

  const persist = useCallback(async (options = {}) => {
    if (requestRef.current) {
      try { await requestRef.current; } catch { /* A fresh retry below retains the unsaved draft. */ }
    }
    if (!mounted.current) return null;
    const currentSection = sectionRef.current;
    const currentDefinition = getSectionDefinition(id, currentSection);
    const patch = Object.fromEntries(currentDefinition.fields.filter((field) => own(dirtyRef.current, field.name)).map((field) => [field.name, dirtyRef.current[field.name]]));
    if (options.completeSection || options.completePhase) {
      for (const field of currentDefinition.fields) {
        if (field.type === "checkbox" && !own(answersRef.current, field.name) && (field.holder !== 2 || isJointAnswers(answersRef.current, context))) patch[field.name] = false;
      }
    }
    if (!Object.keys(patch).length && !options.completeSection && !options.completePhase) return true;
    setSaving(true); setSaveError("");
    const work = async () => {
      let result;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          result = await onboardingRequest({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phase: id, section: currentSection, answers: patch, revision: revisionRef.current, ...options }) });
          break;
        } catch (error) {
          if (attempt === 0 && error.code === "ONBOARDING_CONFLICT" && error.current?.forms) {
            revisionRef.current = error.current.revision;
            const merged = { ...(error.current.forms[String(id)]?.answers || {}), ...dirtyRef.current };
            answersRef.current = merged;
            if (mounted.current) setAnswers(merged);
            continue;
          }
          throw error;
        }
      }
      revisionRef.current = result.revision;
      for (const [key, value] of Object.entries(patch)) if (sameValue(dirtyRef.current[key], value)) delete dirtyRef.current[key];
      const merged = { ...(result.forms?.[String(id)]?.answers || {}), ...dirtyRef.current };
      answersRef.current = merged;
      if (mounted.current) {
        setAnswers(merged); setSavedAt(new Date()); setServerErrors({});
        callbacks.current.onSaved?.(result);
      }
      announceOnboardingUpdate();
      return result;
    };
    const pending = work(); requestRef.current = pending;
    try { return await pending; }
    catch (error) {
      if (mounted.current) {
        setSaveError(error.message || "Unable to save your onboarding. Please try again.");
        setServerErrors(error.errors || {});
        if ([401, 403, 423].includes(error.status) || ["ONBOARDING_PAUSED", "ONBOARDING_HALTED", "ONBOARDING_CANCELLED", "ONBOARDING_UNAVAILABLE"].includes(error.code)) callbacks.current.onBlocked?.();
      }
      return null;
    } finally {
      if (requestRef.current === pending) requestRef.current = null;
      if (mounted.current) { setSaving(false); setDirtyVersion((version) => version + 1); }
    }
  }, [id, context]);
  const persistRef = useRef(persist); persistRef.current = persist;

  useEffect(() => {
    if (amendment || !Object.keys(dirtyRef.current).length || saving || saveError) return;
    const timer = window.setTimeout(() => { persistRef.current(); }, 650);
    return () => window.clearTimeout(timer);
  }, [dirtyVersion, saving, saveError, amendment]);

  const navigateAfterSave = useCallback(async (options, move) => {
    if (navigationPending.current) return;
    navigationPending.current = true;
    setNavigating(true);
    try {
      const saved = await persistRef.current(options);
      if (saved && mounted.current) move(saved);
    } finally {
      navigationPending.current = false;
      if (mounted.current) setNavigating(false);
    }
  }, []);
  const requestClose = useCallback(() => {
    if (amendment) {
      if (!requestRef.current && !navigationPending.current) onClose();
      return;
    }
    navigateAfterSave({}, onClose);
  }, [navigateAfterSave, onClose, amendment]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (magnifying) setMagnifying(false);
        else requestClose();
      }
    };
    const beforeUnload = (event) => {
      if (!Object.keys(dirtyRef.current).length && !requestRef.current) return;
      event.preventDefault(); event.returnValue = "";
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", beforeUnload);
    return () => { document.removeEventListener("keydown", onKey); window.removeEventListener("beforeunload", beforeUnload); };
  }, [requestClose, magnifying]);

  useEffect(() => {
    if (!magnifying) return;
    const dismiss = (event) => {
      if (event.button !== 0 || event.pointerType === "touch" || magnifierButton.current?.contains(event.target)) return;
      setMagnifying(false);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [magnifying]);

  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; setMagnifying(false); setServerErrors({}); }, [section]);

  const autoFill = () => {
    if (navigationPending.current) return;
    const patch = randomSectionAnswers(subsection, answersRef.current, context);
    Object.assign(dirtyRef.current, patch);
    setAnswers((current) => ({ ...current, ...patch }));
    setDirtyVersion((version) => version + 1); setSaveError(""); setServerErrors({});
  };
  const advance = async () => {
    if (!validation.valid || saving) return;
    await navigateAfterSave({ completeSection: true, ...(lastSection ? { completePhase: true } : {}) }, (saved) => {
      if (lastSection) callbacks.current.onCompleted?.(saved);
      else setSection((index) => index + 1);
    });
  };
  const previous = () => navigateAfterSave({}, () => setSection((index) => Math.max(0, index - 1)));
  const saveAmendment = () => {
    if (!validation.valid || saving || !Object.keys(dirtyRef.current).length) return;
    navigateAfterSave({}, (saved) => callbacks.current.onCompleted?.(saved));
  };
  const nextAmendment = () => {
    if (!validation.valid || saving) return;
    navigateAfterSave({}, () => setSection((index) => Math.min(definition.sections.length - 1, index + 1)));
  };
  const formContext = {
    answers, section, change, disabled: navigating || (amendment && saving), errors: { ...validation.errors, ...serverErrors },
    required: (fieldName) => {
      const field = fields.get(fieldName);
      return Boolean(field && field.required !== false && isFieldApplicable(field, validationAnswers, context));
    },
    inapplicable: (fieldName) => {
      const field = fields.get(fieldName);
      return Boolean(field?.when && !isFieldApplicable(field, answers, context));
    },
  };
  const fieldLabel = (key) => fields.get(key)?.label || validation.errors[key] || key;

  return createPortal(
    <div className="onb-modal-backdrop onb-v2" onClick={requestClose}>
      <div className={`onb-modal onb-saving-modal${id === 6 ? " onb-documentation-modal" : ""}`} onClick={(event) => event.stopPropagation()}>
        <div className="onb-modal-header">
          <span className="onb-modal-badge">{id}</span>
          <div className="onb-modal-titles">
            <p className="onb-modal-title"><UiText text="Phase " />{id}: <UiText text={name} /></p>
            <p className="onb-modal-sub"><UiText text="Subsection " />{section + 1} / {definition.sections.length} · <UiText text={subsection.title} /></p>
          </div>
          <div className="onb-modal-text-actions" data-help-magnifier-ignore>
            {!amendment && <button type="button" className="onb-modal-btn neutral" onClick={autoFill} disabled={saving} data-log-title={`Auto fill onboarding phase ${id} subsection ${section + 1}`}><UiText text="Auto Fill" /></button>}
            <button ref={magnifierButton} type="button" className="onb-modal-btn neutral" aria-pressed={magnifying} onClick={() => setMagnifying((value) => !value)} data-log-title="Toggle onboarding form magnifier"><UiText text="Use Magnifier" /></button>
          </div>
          <button type="button" className="onb-modal-close" onClick={requestClose} disabled={amendment && saving} aria-label={t("Close")}>×</button>
        </div>
        <div className="onb-modal-body" ref={bodyRef}>
          <p className="onb-form-instructions"><UiText text={amendment ? "Save Changes updates your form and PDF together. Moving to another subsection also saves your changes. Saved changes return your onboarding to IM verification. Cancel discards unsaved changes." : "Required fields are marked with an asterisk. Complete this subsection before continuing. Auto Fill inserts random example answers for this subsection; review them before saving completion."} /></p>
          <FormAnswerProvider value={formContext}><fieldset disabled={navigating || (amendment && saving)} style={{ display: "contents" }}>{children}</fieldset></FormAnswerProvider>
          {missing.length > 0 && <details className="onb-incomplete-fields"><summary><UiText text="Fields remaining: {value0}" values={{ value0: missing.length }} /></summary><ul>{missing.map((key) => <li key={key}><UiText text={fieldLabel(key)} /></li>)}</ul></details>}
          {saveError && <div className="onb-form-save-error" role="alert"><p><UiText text={saveError} /></p><button type="button" className="onb-modal-btn neutral" disabled={saving} onClick={amendment ? saveAmendment : () => persist()}><UiText text="Retry saving" /></button></div>}
        </div>
        <div className="onb-modal-footer">
          <span className="onb-form-save-status" role="status" aria-live="polite">{saving ? <UiText text="Saving…" /> : Object.keys(dirtyRef.current).length ? <UiText text="Unsaved changes" /> : savedAt ? <UiText text={amendment ? "Saved" : "Saved automatically"} /> : <UiText text="Your saved answers appear here." />}</span>
          <button type="button" className="onb-modal-btn neutral" disabled={amendment && saving} onClick={requestClose}><UiText text={amendment ? "Cancel" : "Close"} /></button>
          {section > 0 && <button type="button" className={`onb-modal-btn neutral${amendment ? " onb-amendment-nav" : ""}`} aria-label={amendment ? t("Previous subsection") : undefined} title={amendment ? t("Previous subsection") : undefined} onClick={previous} disabled={saving || (amendment && !validation.valid)}>{amendment ? <span aria-hidden="true">←</span> : <UiText text="Previous subsection" />}</button>}
          {amendment ? <>
            {!lastSection && <button type="button" className="onb-modal-btn neutral onb-amendment-nav" aria-label={t("Next subsection")} title={t("Next subsection")} onClick={nextAmendment} disabled={!validation.valid || saving}><span aria-hidden="true">→</span></button>}
            <button type="button" className="onb-modal-btn primary" onClick={saveAmendment} disabled={!validation.valid || saving || !Object.keys(dirtyRef.current).length} data-log-title={`Save onboarding and PDF changes: phase ${id} subsection ${section + 1}`}><UiText text="Save Changes" /></button>
          </> : <button type="button" className="onb-modal-btn primary" onClick={advance} disabled={!validation.valid || saving} data-log-title={`Complete onboarding phase ${id} subsection ${section + 1}`}>
            <UiText text={lastSection ? isLast ? "Complete onboarding" : "Complete phase" : "Next subsection"} />
          </button>}
        </div>
      </div>
      <HelpMagnifier enabled={magnifying} sourceRef={bodyRef} contentVersion={`${id}:${section}:${dirtyVersion}`} ignoredTargets="button, a, [data-help-magnifier-ignore]" className="onb-reading-lens" includeFormValues />
    </div>, document.body
  );
}
