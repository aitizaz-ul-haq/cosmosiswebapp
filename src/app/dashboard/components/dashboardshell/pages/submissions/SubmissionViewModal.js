"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { safeDocumentUrl } from "@/lib/clientDocuments";
import { useUser } from "@/app/context/UserContext";
import { hasImPermission } from "@/lib/imAccess";
import ImPermissionGate from "../ImPermissionGate";
import HelpMagnifier from "../HelpMagnifier";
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

const FIELD_GROUPS = {
  "1:0": [
    { prefix: "holder1.", title: "Account Holder 1" },
    { prefix: "holder2.", title: "Account Holder 2" },
  ],
  "1:4": [
    { prefix: "adviser1.", title: "Adviser 1" },
    { prefix: "adviser2.", title: "Adviser 2" },
  ],
};

export function groupSubmissionFields(phase, section) {
  const definitions = FIELD_GROUPS[`${phase}:${section.index}`];
  if (!definitions) return [{ id: "fields", fields: section.fields }];
  const groups = definitions.map(({ prefix, title }) => ({
    id: prefix,
    title,
    fields: section.fields.filter((field) => field.key?.startsWith(prefix)).map((field) => ({
      ...field,
      label: field.label.startsWith(`${title} — `) ? field.label.slice(title.length + 3) : field.label,
    })),
  })).filter((group) => group.fields.length);
  const otherFields = section.fields.filter((field) => !definitions.some(({ prefix }) => field.key?.startsWith(prefix)));
  if (otherFields.length) groups.push({ id: "fields", fields: otherFields });
  return groups;
}

const normalizeSearch = (value) => String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export default function SubmissionViewModal(props) {
  return <ImPermissionGate permission="submittedInformation" title="Submitted Information" onClose={props.onClose}><SubmissionViewContent {...props} /></ImPermissionGate>;
}

function SubmissionViewContent({ clientName, submission, onClose, clientActions = false, loading = false, error = "", onRetry }) {
  const { t: tUi, language } = useTranslation();
  const { user } = useUser();
  const canOpenDocuments = hasImPermission(user, "submittedDocuments") && hasImPermission(user, "downloadData");
  const [magnifying, setMagnifying] = useState(false);
  const [query, setQuery] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const bodyRef = useRef(null);
  const searchInput = useRef(null);
  const magnifierButton = useRef(null);
  const rowRefs = useRef(new Map());
  const searchHintId = useId();
  const searchStatusId = useId();
  const needle = normalizeSearch(query);
  const sections = useMemo(() => submission.sections.map((section, sectionIndex) => ({
    ...section,
    groups: groupSubmissionFields(submission.phase, section).map((group) => ({
      ...group,
      fields: group.fields.map((field, index) => ({ ...field, rowId: `${sectionIndex}:${group.id}:${field.key || index}` })),
    })),
  })), [submission.phase, submission.sections]);
  const matches = useMemo(() => !needle ? [] : sections.flatMap((section) => section.groups.flatMap((group) => group.fields
    .filter((field) => [
      [tUi(section.title), tUi(group.title || ""), tUi(field.label), field.value],
      [section.title, group.title, field.label, field.value],
    ].some((parts) => normalizeSearch(parts.join(" ")).includes(needle)))
    .map((field) => field.rowId))), [sections, needle, tUi]);
  const matchingRows = new Set(matches);
  const currentMatch = Math.min(matchIndex, Math.max(0, matches.length - 1));
  const activeMatchId = matches[currentMatch];
  const contentVersion = JSON.stringify({ submission, language, needle, activeMatchId });

  useEffect(() => { setMagnifying(false); }, [submission.phase, loading, error]);
  useEffect(() => { setQuery(""); setMatchIndex(0); }, [submission.phase, clientName]);

  useEffect(() => {
    if (!needle || !activeMatchId || loading || error) return;
    const timer = window.setTimeout(() => {
      const row = rowRefs.current.get(activeMatchId);
      const body = bodyRef.current?.closest(".mk-body");
      if (!row || !body) return;
      const rowBounds = row.getBoundingClientRect(), bodyBounds = body.getBoundingClientRect();
      body.scrollTo({
        top: body.scrollTop + rowBounds.top - bodyBounds.top - Math.max(0, (body.clientHeight - rowBounds.height) / 2),
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [needle, activeMatchId, loading, error]);

  useEffect(() => {
    if (!magnifying && !query) return;
    const dismissWithEscape = (event) => {
      if (event.key !== "Escape") return;
      if (magnifying) setMagnifying(false);
      else if (event.target === searchInput.current) {
        setQuery("");
        setMatchIndex(0);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const dismissWithClick = (event) => {
      if (event.button !== 0 || event.pointerType === "touch" || magnifierButton.current?.contains(event.target)) return;
      setMagnifying(false);
    };
    // Handle Escape before ModalShell's document listener can close the dialog.
    document.addEventListener("keydown", dismissWithEscape, true);
    if (magnifying) document.addEventListener("pointerdown", dismissWithClick, true);
    return () => {
      document.removeEventListener("keydown", dismissWithEscape, true);
      document.removeEventListener("pointerdown", dismissWithClick, true);
    };
  }, [magnifying, query]);

  return (
    <>
    <ModalShell
      size="lg"
      overlayClassName="mk-submission-overlay"
      icon="file"
      title={submission.name}
      subtitle={tUi("{value0} - Phase {value1}", { value0: clientName, value1: submission.phase })}
      onClose={onClose}
      headerActions={
        <>
          {clientActions && (
            <ModalButton
              variant="primary"
              icon="pencil"
              className="sub-edit-action"
              onClick={() => window.location.assign(`/dashboard?menu=onboarding&phase=${submission.phase}&section=${submission.sections[0]?.index ?? 0}`)}
              data-log-title={`Edit submission clicked: Phase ${submission.phase}`}
            ><UiText text={"Edit"} /></ModalButton>
          )}
          <div className="sub-data-search" data-help-magnifier-ignore>
            <input ref={searchInput} type="search" value={query} placeholder={tUi("Search data...")}
              aria-label={tUi("Search submitted data")} aria-describedby={`${searchHintId}${needle ? ` ${searchStatusId}` : ""}`}
              disabled={loading || Boolean(error)}
              onChange={(event) => { setQuery(event.target.value); setMatchIndex(0); }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && matches.length) {
                  event.preventDefault();
                  setMatchIndex((currentMatch + (event.shiftKey ? -1 : 1) + matches.length) % matches.length);
                }
              }} />
            {needle && <span id={searchStatusId} className="sub-data-search-count" role="status" aria-live="polite" aria-atomic="true"
              aria-label={matches.length ? tUi("Search result {value0} of {value1}", { value0: currentMatch + 1, value1: matches.length }) : tUi("No matching rows.")}
              title={matches.length ? tUi("Search result {value0} of {value1}", { value0: currentMatch + 1, value1: matches.length }) : tUi("No matching rows.")}>
              {matches.length ? `${currentMatch + 1}/${matches.length}` : "0/0"}
            </span>}
            <span id={searchHintId} className="sub-data-search-hint"><UiText text="Press Enter for the next match; Shift+Enter for the previous match." /></span>
          </div>
          <button ref={magnifierButton} type="button" className="mk-btn mk-btn-neutral sub-magnifier-toggle"
            aria-pressed={magnifying} disabled={loading || Boolean(error)}
            onClick={() => setMagnifying((value) => !value)} data-log-title="Toggle submitted information magnifier">
            <UiText text="Use Magnifier" />
          </button>
        </>
      }
      footer={
        <ModalButton variant="neutral" icon="x" onClick={onClose}><UiText text={"Close"} /></ModalButton>
      }
    >
      {loading ? <p role="status"><UiText text="Loading..." /></p> : error ? <div className="sub-error" role="alert"><UiText text={error} /> {onRetry && <ModalButton onClick={onRetry}><UiText text="Retry" /></ModalButton>}</div> : <div ref={bodyRef} className="sub-details-grid">
        {sections.map((section) => (
          <ModalSection key={section.id || section.title} icon="file" tone="green" title={section.title}>
            <div className="sub-section-save-meta">
              <StatusPill status={section.status === "completed" ? "completed" : "in_progress"}><UiText text={section.status === "completed" ? "Completed" : "Saved"} /></StatusPill>
              {(section.updatedAt || section.savedAt || section.completedAt) && <span><UiText text="Saved" /> · {formatCompletedAt(section.updatedAt || section.savedAt || section.completedAt)}</span>}
            </div>
            <div className="sub-field-groups">
              {section.groups.map((group) => (
                <div className="sub-field-group" key={group.id}>
                  {group.title && <h4 className="sub-field-group-title"><UiText text={group.title} /></h4>}
                  <DetailList>
                    {group.fields.map((f, index) => {
                      const url = canOpenDocuments ? safeDocumentUrl(f.url) : null;
                      return <DetailRow key={f.key || `${f.label}:${index}`} label={f.label}
                        className={matchingRows.has(f.rowId) ? `is-search-match${activeMatchId === f.rowId ? " is-current-search-match" : ""}` : ""}
                        rowRef={(node) => { if (node) rowRefs.current.set(f.rowId, node); else rowRefs.current.delete(f.rowId); }}
                        value={url ? <>{f.value}<a className="sub-saved-document-link" href={url} target="_blank" rel="noopener noreferrer" data-log-title={`Open saved onboarding document: ${f.label}`}><UiText text="Open Document in New Tab" /></a></> : f.value} />;
                    })}
                  </DetailList>
                </div>
              ))}
            </div>
          </ModalSection>
        ))}
      </div>}
    </ModalShell>
    <HelpMagnifier enabled={magnifying && !loading && !error} sourceRef={bodyRef} contentVersion={contentVersion}
      className="mk-submission-overlay sub-reading-lens" />
    </>
  );
}
