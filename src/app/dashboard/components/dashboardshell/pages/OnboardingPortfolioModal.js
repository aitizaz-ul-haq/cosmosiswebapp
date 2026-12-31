"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { useUser } from "@/app/context/UserContext";
import { formatBytes, safeDocumentUrl } from "@/lib/clientDocuments";
import { hasImPermission } from "@/lib/imAccess";
import { getRoleLabel } from "@/lib/roles";
import { buildSavedSubmissions } from "@/lib/onboarding/contract";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import { DetailList, DetailRow, Icon, ModalButton, ModalSection, StatusPill } from "./modalkit/ModalKit";
import OnboardingReportDialog, { onboardingReportRequest, reportDate } from "./OnboardingReportDialog";
import { OnboardingReportContent, orderReports, reportTitle } from "./OnboardingReportsModal";
import { DocumentPreview } from "./SubmittedDocumentsPage";
import { groupSubmissionFields } from "./submissions/SubmissionViewModal";
import PassKeyGate from "./submissions/PassKeyGate";
import useSavedOnboarding from "./submissions/useSavedOnboarding";
import { formatCompletedAt } from "./submissions/PhaseRow";
import "./styles/onboardingportfolio.css";

const CATEGORIES = [
  { id: "information", title: "Information", icon: "user" },
  { id: "documents", title: "Documents", icon: "file" },
  { id: "reports", title: "Reports", icon: "listCheck" },
];
const normalize = (value) => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const profileKey = (client) => String(client?.profileId || client?._id || "");
const previewType = (document) => document.previewType || (document.mimeType === "application/pdf" ? "pdf"
  : document.mimeType?.startsWith("image/") ? "image" : document.mimeType === "text/plain" ? "text" : "unsupported");

// A visit owns its reads and ignores late results after a gate, identity or permission changes.
function usePortfolioResource({ identity, enabled = true, url, read }) {
  const [snapshot, setSnapshot] = useState({ identity: "", data: null, error: "", loading: true });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setSnapshot({ identity, data: null, error: "", loading: enabled });
    if (!enabled) return () => { active = false; };
    const load = async () => {
      try {
        const response = await onboardingReportRequest(url);
        const data = read(response);
        if (active) setSnapshot({ identity, data, error: "", loading: false });
      } catch (failure) {
        if (active) setSnapshot({ identity, data: null, error: failure.message || "Something went wrong. Please try again.", loading: false });
      }
    };
    const stop = watchVisibleRefresh(load, 3000);
    return () => { active = false; stop(); };
  }, [identity, enabled, url, read, attempt]);
  return enabled && snapshot.identity === identity ? { ...snapshot, retry } : { data: null, error: "", loading: enabled, retry };
}

function ResourceState({ resource, children, empty }) {
  return resource.loading ? <div className="onboarding-report-reader-state" role="status"><UiText text="Loading..." /></div>
    : resource.error ? <div className="onboarding-report-reader-state client-report-error"><p role="alert"><UiText text={resource.error} /></p>
      <ModalButton icon="clock" onClick={resource.retry} data-log-title="Retry portfolio records"><UiText text="Retry" /></ModalButton></div>
      : children || <div className="onboarding-report-reader-state" role="status"><UiText text={empty} /></div>;
}

function SavedInformation({ submission, section, canOpenDocuments }) {
  return <div className="sub-details-grid">
    <header className="portfolio-information-header"><h3><UiText text={submission.name} /></h3><p><UiText text="Phase {value0}" values={{ value0: submission.phase }} /></p></header>
    <ModalSection icon="file" tone="green" title={section.title}>
      <div className="sub-section-save-meta"><StatusPill status={section.status === "completed" ? "completed" : "in_progress"}><UiText text={section.status === "completed" ? "Completed" : "Saved"} /></StatusPill>
        {(section.updatedAt || section.savedAt || section.completedAt) && <span><UiText text="Saved" /> · {formatCompletedAt(section.updatedAt || section.savedAt || section.completedAt)}</span>}</div>
      <div className="sub-field-groups">{groupSubmissionFields(submission.phase, section).map((group) => <div className="sub-field-group" key={group.id}>
        {group.title && <h4 className="sub-field-group-title"><UiText text={group.title} /></h4>}
        <DetailList>{group.fields.map((field, index) => {
          const url = canOpenDocuments ? safeDocumentUrl(field.url) : null;
          return <DetailRow key={field.key || index} label={field.label} value={url ? <>{field.value}<a className="sub-saved-document-link" href={url} target="_blank" rel="noopener noreferrer" data-log-title={`Open portfolio document: ${field.label}`}><UiText text="Open Document in New Tab" /></a></> : field.value} />;
        })}</DetailList>
      </div>)}</div>
    </ModalSection>
  </div>;
}

export default function OnboardingPortfolioModal({ client, onClose, initialSection = "reports" }) {
  const { user } = useUser();
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}:${profileKey(client)}`;
  if (!["rm", "supervisor"].includes(user?.role) || user.isActive === false) return null;
  return <PortfolioWorkspace key={`${identity}:${initialSection}`} identity={identity} client={client} user={user} onClose={onClose} initialSection={initialSection} />;
}

function PortfolioWorkspace({ identity, client, user, onClose, initialSection }) {
  const { t: tUi } = useTranslation();
  const profileId = profileKey(client), titleId = useId();
  const [category, setCategory] = useState(() => CATEGORIES.some((entry) => entry.id === initialSection) ? initialSection : "reports");
  const [verified, setVerified] = useState({ information: false, documents: false });
  const [selection, setSelection] = useState({ information: "", documents: "", reports: "" });
  const [search, setSearch] = useState("");
  const [archiveReportId, setArchiveReportId] = useState("");
  const listRef = useRef(null), detailRef = useRef(null);
  const informationAllowed = hasImPermission(user, "submittedInformation");
  const documentsAllowed = hasImPermission(user, "submittedDocuments");
  const canDownload = hasImPermission(user, "downloadData");
  const informationUnlocked = informationAllowed && verified.information;
  const documentsUnlocked = documentsAllowed && verified.documents;

  useEffect(() => {
    if (!informationAllowed || !documentsAllowed) setVerified((previous) => ({
      information: informationAllowed && previous.information, documents: documentsAllowed && previous.documents,
    }));
  }, [informationAllowed, documentsAllowed]);

  const readReports = useCallback((data) => {
    if (!Array.isArray(data.reports)) throw new Error("Unable to load onboarding reports. Please try again.");
    return orderReports(data.reports);
  }, []);
  const reportsResource = usePortfolioResource({ identity, url: `/api/client-reports/onboarding?profileId=${encodeURIComponent(profileId)}`, read: readReports });
  const informationResource = useSavedOnboarding({ identity, profileId, enabled: informationUnlocked });
  const readDocuments = useCallback((data) => {
    if (!Array.isArray(data.clients)) throw new Error("Unable to load submitted documents. Please try again.");
    return data.clients.find((entry) => profileKey(entry) === profileId)?.documents || [];
  }, [profileId]);
  const documentsResource = usePortfolioResource({ identity, enabled: documentsUnlocked, url: "/api/client-documents", read: readDocuments });
  const readArchive = useCallback((data) => {
    if (!data.client || profileKey(data.client) !== profileId) throw new Error("Unable to load verification. Please try again.");
    return [data.client.finalReport, ...(data.client.previousReports || [])].filter(Boolean);
  }, [profileId]);
  const archiveResource = usePortfolioResource({ identity, enabled: Boolean(archiveReportId && informationUnlocked && documentsUnlocked),
    url: `/api/onboarding-verification?profileId=${encodeURIComponent(profileId)}`, read: readArchive });
  const archivedReport = archiveResource.data?.find((entry) => String(entry.id) === archiveReportId);
  const submissions = useMemo(() => informationUnlocked && informationResource.own ? buildSavedSubmissions(informationResource.own) : [], [informationUnlocked, informationResource.own]);
  const informationItems = useMemo(() => submissions.flatMap((submission) => submission.sections.map((section) => ({
    id: `information:${submission.phase}:${section.index}`, title: section.title, subtitle: `${tUi("Phase {value0}", { value0: submission.phase })} · ${tUi(submission.name)}`,
    searchText: [section.title, submission.name, ...section.fields.flatMap((field) => [field.label, tUi(field.label), field.value])].join(" "), submission, section,
  }))), [submissions, tUi]);
  const documents = documentsUnlocked ? archiveReportId ? (informationUnlocked ? archivedReport?.documents || [] : []) : documentsResource.data || [] : [];
  const documentItems = documents.map((document) => ({ id: `documents:${archiveReportId ? `${archiveReportId}:` : ""}${document.id}`, title: document.name || "Unnamed document",
    subtitle: `${formatBytes(document.sizeBytes)}${document.category ? ` · ${document.category}` : ""}`, date: document.uploadedAt, searchText: `${document.mimeType || ""} ${reportDate(document.uploadedAt)}`,
    document: { ...document, previewType: previewType(document) } }));
  const reportItems = (reportsResource.data || []).map((report) => ({ id: `reports:${report.id}`, title: reportTitle(report, tUi), date: report.createdAt,
    subtitle: reportDate(report.createdAt), report: { ...report, reportTitle: reportTitle(report, tUi), dateLabel: reportDate(report.createdAt), authorName: report.authorName || "—", roleLabel: report.authorRole ? tUi(getRoleLabel(report.authorRole)) : "—" } }));
  const groups = { information: informationItems, documents: documentItems, reports: reportItems };
  const items = groups[category];
  const selected = items.find((item) => item.id === selection[category]) || (category === "documents" ? items.find((item) => {
    const url = safeDocumentUrl(item.document.url);
    return url && (!url.startsWith("/api/client-onboarding/pdf") || informationUnlocked);
  }) : null) || items[0];
  const needle = normalize(search.trim());
  const matches = (item) => !needle || normalize([item.title, tUi(item.title), item.subtitle, item.searchText, item.report?.remarks, item.report?.authorName].join(" ")).includes(needle);
  const filtered = items.filter(matches);
  const selectedVisible = filtered.some((item) => item.id === selected?.id);
  const allowed = category === "information" ? informationAllowed : category === "documents" ? documentsAllowed && (!archiveReportId || informationAllowed) : true;
  const gate = category === "information" && !informationUnlocked ? "information" : category === "documents"
    ? !documentsUnlocked ? "documents" : archiveReportId && !informationUnlocked ? "information" : "" : "";
  const resource = category === "information" ? informationResource : category === "documents" ? archiveReportId ? archiveResource : documentsResource : reportsResource;
  const select = (item) => setSelection((previous) => ({ ...previous, [category]: item.id }));
  const changeCategory = (id) => { setCategory(id); if (id === "documents") setArchiveReportId(""); };
  const navigation = (event, index) => {
    const next = event.key === "Home" ? 0 : event.key === "End" ? filtered.length - 1 : event.key === "ArrowDown" ? Math.min(filtered.length - 1, index + 1) : event.key === "ArrowUp" ? Math.max(0, index - 1) : -1;
    if (next < 0 || !filtered[next]) return;
    event.preventDefault(); select(filtered[next]);
    listRef.current?.querySelectorAll("[data-portfolio-item]")[next]?.focus({ preventScroll: true });
    listRef.current?.querySelectorAll("[data-portfolio-item]")[next]?.scrollIntoView({ block: "nearest" });
  };
  useEffect(() => { if (detailRef.current) detailRef.current.scrollTop = 0; }, [category, selected?.id, gate]);

  const selectedDocument = category === "documents" ? selected?.document : null;
  const documentUrl = safeDocumentUrl(selectedDocument?.url);
  const canReadDocument = documentsUnlocked && (!documentUrl?.startsWith("/api/client-onboarding/pdf") || informationUnlocked);
  const openOriginalDocuments = () => { setArchiveReportId(String(selected.report.finalReportId)); setCategory("documents"); };
  return <OnboardingReportDialog title="Portfolio" subtitle={client.fullName || client.clientName || client.username}
    className="onboarding-reports-history-overlay onboarding-portfolio-overlay" returnFocusSelector={`[data-portfolio-client="${profileId}"], .records-table input[type="search"]`} onClose={onClose} closeLogTitle={`Close client portfolio: ${profileId}`}
    footer={<>
      {category === "documents" && documentUrl && canReadDocument && canDownload && <a className="mk-btn mk-btn-primary" href={documentUrl} target="_blank" rel="noopener noreferrer" data-log-title={`Open portfolio document: ${selectedDocument.id}`}><Icon name="file" size={17} /><UiText text="Open Document in New Tab" /></a>}
      <ModalButton icon="x" onClick={onClose}><UiText text="Close" /></ModalButton>
    </>}>
    <div className="onboarding-portfolio-reader">
      <aside className="portfolio-sidebar" aria-label={tUi("Portfolio")}>
        <label className="onboarding-report-reader-search portfolio-search"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg><input type="search" aria-label={tUi("Search portfolio")} placeholder={tUi("Search portfolio")} value={search} onChange={(event) => setSearch(event.target.value)} data-log-title="Search client portfolio" /></label>
        <div className="portfolio-groups">{CATEGORIES.map((group) => <section key={group.id} className={`portfolio-group${category === group.id ? " is-active" : ""}`}>
          <h3><button type="button" data-portfolio-section={group.id} aria-expanded={category === group.id} aria-controls={`${titleId}-${group.id}`} onClick={() => changeCategory(group.id)} data-log-title={`Open portfolio ${group.id}: ${profileId}`}><Icon name={group.icon} size={18} /><UiText text={group.title} /><Icon name="chevronDown" size={15} /></button></h3>
          {category === group.id && <div id={`${titleId}-${group.id}`}>
            {archiveReportId && category === "documents" && <div className="portfolio-archive-label"><strong><UiText text="Original report documents" /></strong><time>{reportDate(archivedReport?.createdAt)}</time><ModalButton onClick={() => setArchiveReportId("")}><UiText text="Back to Documents" /></ModalButton></div>}
            {allowed && !gate && !resource.loading && !resource.error && <ul ref={listRef} className="portfolio-items">{filtered.map((item, index) => <li key={item.id}><button type="button" data-portfolio-item={item.id} aria-pressed={item.id === selected?.id}
              className={`onboarding-report-reader-report${item.id === selected?.id ? " is-selected" : ""}`} tabIndex={item.id === selected?.id || (!selectedVisible && index === 0) ? 0 : -1}
              onClick={() => select(item)} onKeyDown={(event) => navigation(event, index)} aria-label={tUi("Open {value0}", { value0: item.document ? item.title : tUi(item.title) })} data-log-title={`Read portfolio item: ${item.id}`}>
              <span>{item.document ? item.title : <UiText text={item.title} />}</span><small>{item.subtitle}</small>
              {item.document && <><small>{item.document.mimeType || <UiText text="File type unavailable" />}</small><time dateTime={item.date || undefined}>{item.date ? reportDate(item.date) : <UiText text="Upload date unavailable" />}</time></>}
            </button></li>)}{!filtered.length && <li className="onboarding-report-reader-list-empty"><UiText text={items.length ? "No portfolio items match your search." : category === "information" ? "No phases submitted yet." : category === "documents" ? "No documents uploaded yet." : "No reports have been saved for this client yet."} /></li>}</ul>}
            {(!allowed || gate) && <p className="portfolio-group-status"><UiText text={!allowed ? "Access restricted" : category === "information" || gate === "information" ? "Unlock information" : "Unlock documents"} /></p>}
            {allowed && !gate && resource.loading && <p className="portfolio-group-status" role="status"><UiText text="Loading..." /></p>}
          </div>}
        </section>)}</div>
      </aside>
      <section ref={detailRef} className={`portfolio-detail${allowed && gate ? " portfolio-gate-detail" : category === "documents" ? " portfolio-document-detail" : ""}`} data-portfolio-detail={selected?.id || category} tabIndex={0} aria-label={tUi(CATEGORIES.find((entry) => entry.id === category).title)}>
        {!allowed ? <div className="onboarding-report-reader-state" role="status"><Icon name="lock" size={30} /><h3><UiText text="Access restricted" /></h3><p><UiText text="Your Compliance Officer has disabled this access. Contact your Compliance Officer to request access." /></p></div>
          : gate ? <PassKeyGate key={`${identity}:${gate}`} embedded section={gate} sectionLabel={gate === "information" ? "Submitted Information" : "Submitted Documents"} showKeypadOnDefault={user.role === "rm"} onVerified={() => setVerified((previous) => ({ ...previous, [gate]: true }))} onCancel={() => setCategory("reports")} />
            : <ResourceState resource={resource} empty={category === "information" ? "No phases submitted yet." : category === "documents" ? "No documents uploaded yet." : "No reports have been saved for this client yet."}>
              {selected && (category === "information" ? <SavedInformation submission={selected.submission} section={selected.section} canOpenDocuments={documentsUnlocked && canDownload} />
                : category === "reports" ? <article data-report-detail={selected.report.id} aria-labelledby={titleId}><OnboardingReportContent report={selected.report} titleId={titleId} />
                  {selected.report.finalReportId && <div className="portfolio-report-documents"><ModalButton icon="file" onClick={openOriginalDocuments} data-log-title={`Read original report documents: ${selected.report.finalReportId}`}><UiText text="Original report documents" /></ModalButton></div>}</article>
                  : <><h3 className="submitted-documents-reader-title">{selectedDocument.name}</h3>{archivedReport && <p className="portfolio-document-origin">{archivedReport.clientName} · <UiText text="Final Onboarding Report" /> · {reportDate(archivedReport.createdAt)}</p>}
                    {canReadDocument ? <DocumentPreview key={`${identity}:${selected.id}:${selectedDocument.url}:${canDownload}`} document={selectedDocument} canDownload={canDownload} /> : <div className="submitted-documents-preview-message"><p><UiText text="Unlock information" /></p><ModalButton icon="key" onClick={() => setCategory("information")}><UiText text="Enter" /></ModalButton></div>}
                    {!canDownload && <p className="submitted-documents-notice"><UiText text="Downloads are disabled by your Compliance Officer." /></p>}</>)}
            </ResourceState>}
      </section>
    </div>
  </OnboardingReportDialog>;
}
