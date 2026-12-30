"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useUser } from "@/app/context/UserContext";
import { logUIAction } from "@/lib/logUIAction";
import { hasImPermission } from "@/lib/imAccess";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import ImPermissionGate from "./ImPermissionGate";
import { formatBytes, safeDocumentUrl } from "@/lib/clientDocuments";
import GenericTable from "./GenericTable";
import TablePageLayout from "./pagecomponents/TablePageLayout";
import ManagementTableToolbar from "./pagecomponents/ManagementTableToolbar";
import PassKeyGate from "./submissions/PassKeyGate";
import { Icon, ModalButton, ModalShell } from "./modalkit/ModalKit";
import "./styles/submitted-documents.css";

const RASTER_MIME_TYPES = new Set(["image/avif", "image/bmp", "image/gif", "image/jpeg", "image/png", "image/webp", "image/x-icon", "image/vnd.microsoft.icon"]);
const RASTER_EXTENSIONS = new Set(["avif", "bmp", "gif", "ico", "jpeg", "jpg", "png", "webp"]);
const ACTIVE_EXTENSIONS = new Set(["htm", "html", "shtml", "svg", "svgz", "xhtml", "xml", "js", "mjs"]);
const TEXT_PREVIEW_LIMIT = 200000;
const clientName = (client) => client?.fullName || client?.username || "Unavailable client";
const clientId = (client) => String(client?.profileId || client?._id || "");
const validSize = (value) => Number.isSafeInteger(value) && value >= 0;
const DOCUMENT_FILTER_COLUMNS = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "type", header: "Type" },
  { accessorKey: "size", header: "Size" },
  { accessorKey: "uploadDate", header: "Upload Date", meta: { filterInputType: "date" } },
];

function matchesDocument(document, field, query) {
  if (!query.trim()) return true;
  const date = document.uploadedAt ? new Date(document.uploadedAt) : null;
  const dateKey = date && !Number.isNaN(date.getTime())
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` : "";
  const values = {
    name: document.name || "",
    type: `${document.mimeType || ""} ${fileExtension(document.name || "")}`,
    size: formatBytes(document.sizeBytes),
    uploadDate: `${uploadDate(document.uploadedAt)} ${dateKey}`,
  };
  const text = field === "all" ? Object.values(values).join(" ") : values[field] || "";
  return text.toLowerCase().includes(query.trim().toLowerCase());
}

function ownDocumentsRow(data, userId, fullName, username) {
  const documents = Array.isArray(data.documents) ? data.documents : [];
  const sizes = documents.map((document) => validSize(document.sizeBytes) ? document.sizeBytes : null);
  const derivedUnknownCount = sizes.filter((size) => size === null).length;
  const sum = sizes.reduce((total, size) => total + (size ?? 0), 0);
  const unknownSizeCount = Math.max(validSize(data.unknownSizeCount) ? data.unknownSizeCount : 0, derivedUnknownCount);
  const knownSizeBytes = validSize(data.knownSizeBytes) ? data.knownSizeBytes : validSize(sum) ? sum : null;
  // The own-documents response omits client details. Document IDs contain the
  // profile ID when available; the account ID provides a stable empty-row key.
  const profileId = /^([a-f\d]{24}):document:/i.exec(String(documents[0]?.id || ""))?.[1] || userId;
  return {
    _id: profileId, profileId, userId, fullName, username, documents,
    documentCount: validSize(data.documentCount) ? data.documentCount : documents.length,
    knownSizeBytes, unknownSizeCount,
    totalSizeBytes: unknownSizeCount ? null : validSize(data.totalSizeBytes) ? data.totalSizeBytes : knownSizeBytes,
  };
}

function storageLabel(client) {
  if (client.unknownSizeCount > 0) {
    return typeof client.knownSizeBytes === "number" && client.knownSizeBytes > 0
      ? `${formatBytes(client.knownSizeBytes)} known · ${client.unknownSizeCount} size${client.unknownSizeCount === 1 ? "" : "s"} unavailable`
      : "Size unavailable";
  }
  return typeof client.totalSizeBytes === "number" ? formatBytes(client.totalSizeBytes) : "Size unavailable";
}

function uploadDate(value) {
  if (!value) return "Upload date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Upload date unavailable" : date.toLocaleString("en-GB");
}

function fileExtension(value) {
  return /\.([a-z\d]+)$/i.exec(value)?.[1].toLowerCase() || "";
}

function inlinePreviewType(document) {
  const url = safeDocumentUrl(document?.url);
  if (!url) return "unsupported";
  let urlExtension = "";
  try { urlExtension = fileExtension(decodeURIComponent(new URL(url, "https://documents.invalid").pathname)); } catch { /* An unrecognized filename uses the stored type only. */ }
  const nameExtension = fileExtension(document.name || "");
  if (ACTIVE_EXTENSIONS.has(nameExtension) || ACTIVE_EXTENSIONS.has(urlExtension)) return "unsupported";
  const mimeType = String(document.mimeType || "").toLowerCase().split(";", 1)[0].trim();
  const inferFromName = !mimeType || mimeType === "application/octet-stream";
  const extension = nameExtension || urlExtension;
  if (document.previewType === "pdf" && (mimeType === "application/pdf" || (inferFromName && extension === "pdf"))) return "pdf";
  if (document.previewType === "image" && (RASTER_MIME_TYPES.has(mimeType) || (inferFromName && RASTER_EXTENSIONS.has(extension)))) return "image";
  if (document.previewType === "text" && (mimeType === "text/plain" || (inferFromName && extension === "txt"))) return "text";
  return "unsupported";
}

function restoreReviewFocus(trigger) {
  const replacement = trigger?.dataset.documentClientId
    ? [...document.querySelectorAll('[data-document-client-id]')].find((element) => element.dataset.documentClientId === trigger.dataset.documentClientId)
    : null;
  const target = trigger?.isConnected ? trigger : replacement || document.querySelector('.submitted-documents-page input[type="search"]');
  target?.focus();
}

function TextDocumentPreview({ url }) {
  const { t: tUi } = useTranslation();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let pendingReader = null;
    setLoading(true);
    setFailed(false);
    setText("");
    setTruncated(false);
    const load = async () => {
      try {
        const sameOrigin = new URL(url, window.location.origin).origin === window.location.origin;
        const response = await fetch(url, { credentials: sameOrigin ? "include" : "omit", cache: "no-store" });
        if (!active) {
          await response.body?.cancel().catch(() => {});
          return;
        }
        if (!response.ok) throw new Error("Preview unavailable");
        // Read only the displayed part of a text file. Legacy document links can
        // point to files larger than the current upload limit.
        const reader = response.body?.getReader();
        pendingReader = reader;
        let content = "";
        if (reader) {
          const decoder = new TextDecoder();
          try {
            while (active && content.length <= TEXT_PREVIEW_LIMIT) {
              const { value, done } = await reader.read();
              if (done) { content += decoder.decode(); break; }
              content += decoder.decode(value, { stream: true });
            }
          } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
            pendingReader = null;
          }
        } else {
          content = await response.text();
        }
        if (active) {
          setText(content.slice(0, TEXT_PREVIEW_LIMIT));
          setTruncated(content.length > TEXT_PREVIEW_LIMIT);
        }
      } catch (error) {
        if (active && error?.name !== "AbortError") setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      // Ignore late responses without aborting fetch during preview cleanup.
      active = false;
      pendingReader?.cancel().catch(() => {});
    };
  }, [url, attempt]);
  if (loading) return <p className="submitted-documents-preview-message" role="status"><UiText text={"Loading document…"} /></p>;
  if (failed) return <div className="submitted-documents-preview-message"><p role="alert"><UiText text={"This document could not be previewed. Retry or use Open Document to view it in a new tab."} /></p><ModalButton icon="clock" onClick={() => setAttempt((value) => value + 1)} data-log-title="Retry submitted text preview"><UiText text={"Retry Preview"} /></ModalButton></div>;
  return <>
    <pre className="submitted-documents-text-preview" tabIndex={0} aria-label={tUi("Document text")}>{text || "This text document is empty."}</pre>
    {truncated && <p className="submitted-documents-help"><UiText text={"The preview shows the first "} />{TEXT_PREVIEW_LIMIT.toLocaleString("en-GB")}<UiText text={" characters. Open Document to read the full file."} /></p>}
  </>;
}

function PdfDocumentPreview({ url, name, allowDownload = true }) {
  const { t: tUi } = useTranslation();
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    const check = async () => {
      try {
        // Check the authenticated file endpoint before embedding it, so a
        // removed file or an expired session does not become a blank viewer.
        const response = await fetch(url, { method: "HEAD", credentials: "include", cache: "no-store" });
        if (!response.ok || response.headers.get("content-type")?.split(";", 1)[0] !== "application/pdf") throw new Error("Preview unavailable");
        if (active) setStatus("ready");
      } catch (error) {
        if (active) setStatus("failed");
      }
    };
    check();
    return () => { active = false; };
  }, [url, attempt]);
  if (status === "loading") return <p className="submitted-documents-preview-message" role="status"><UiText text={"Loading PDF preview…"} /></p>;
  if (status === "failed") return <div className="submitted-documents-preview-message"><p role="alert"><UiText text={"This PDF could not be previewed. Retry or use Open Document to view it in a new tab."} /></p><ModalButton icon="clock" onClick={() => setAttempt((value) => value + 1)} data-log-title="Retry submitted PDF preview"><UiText text={"Retry Preview"} /></ModalButton></div>;
  const [fileUrl, fragment = ""] = url.split("#", 2);
  const view = new URLSearchParams(fragment);
  view.set("view", "Fit");
  view.set("navpanes", "0");
  if (!allowDownload) view.set("toolbar", "0");
  return <div className="submitted-documents-preview"><iframe title={tUi("PDF document: {value0}", { value0: name })} src={`${fileUrl}#${view}`} referrerPolicy="no-referrer" tabIndex={-1} onError={() => setStatus("failed")} /></div>;
}

export function DocumentViewerModal({ client, document, documents, onSelectDocument, onClose }) {
  return <ImPermissionGate permission="submittedDocuments" title="Document Viewer" onClose={onClose}>
    <DocumentViewerContent client={client} document={document} documents={documents} onSelectDocument={onSelectDocument} onClose={onClose} />
  </ImPermissionGate>;
}

function DocumentViewerContent({ client, document: initialDocument, documents: suppliedDocuments, onSelectDocument, onClose }) {
  const { t: tUi } = useTranslation();
  const documents = useMemo(() => Array.isArray(suppliedDocuments) ? suppliedDocuments
    : Array.isArray(client.documents) ? client.documents : initialDocument ? [initialDocument] : [], [suppliedDocuments, client.documents, initialDocument]);
  const [selectedId, setSelectedId] = useState(initialDocument?.id || documents[0]?.id || "");
  const [search, setSearch] = useState("");
  const listRef = useRef(null);
  const titleId = useId();
  const selectedDocument = documents.find((entry) => entry.id === selectedId) || documents[0] || null;
  const filtered = documents.filter((entry) => matchesDocument(entry, "all", search));
  const selectedVisible = filtered.some((entry) => entry.id === selectedDocument?.id);
  useEffect(() => { if (initialDocument?.id) setSelectedId(initialDocument.id); }, [initialDocument?.id]);
  const selectDocument = (entry) => {
    setSelectedId(entry.id);
    onSelectDocument?.(entry);
    logUIAction("document_viewed", { title: `Viewed submitted document: ${clientName(client)}`, entityType: "client_document", clientProfileId: clientId(client), documentId: entry.id });
  };
  const navigateDocuments = (event, index) => {
    let next;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = filtered.length - 1;
    else if (event.key === "ArrowDown") next = Math.min(filtered.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else return;
    event.preventDefault();
    if (!filtered[next]) return;
    selectDocument(filtered[next]);
    listRef.current?.querySelectorAll("button[data-document-reader-id]")[next]?.focus();
  };
  const { user } = useUser();
  const canDownload = hasImPermission(user, "downloadData");
  const url = safeDocumentUrl(selectedDocument?.url);
  const canReadDocument = !url?.startsWith("/api/client-onboarding/pdf") || hasImPermission(user, "submittedInformation");
  return createPortal(
    <ModalShell
      icon="file"
      title="Document Viewer"
      subtitle={clientName(client)}
      size="lg"
      overlayClassName="submitted-documents-overlay submitted-documents-viewer-overlay"
      onClose={onClose}
      closeLogTitle="Close Document Viewer"
      footer={<>
        <ModalButton variant="neutral" onClick={onClose} autoFocus><UiText text={"Back to Documents"} /></ModalButton>
        {url && canDownload && canReadDocument ? <a className="mk-btn mk-btn-primary" href={url} target="_blank" rel="noopener noreferrer" data-log-title="Open submitted document in a new tab"><Icon name="file" size={17} /><UiText text={"Open Document in New Tab"} /></a> : <ModalButton variant="primary" icon="file" disabled><UiText text={"Open Document in New Tab"} /></ModalButton>}
      </>}
    >
      <div className="submitted-documents-reader">
        <aside className="submitted-documents-reader-sidebar" aria-label={tUi("Submitted Documents")}>
          <div className="submitted-documents-reader-sidebar-header">
            <div className="submitted-documents-reader-list-heading"><h3><UiText text="Submitted Documents" /></h3><span>{filtered.length}{search.trim() ? ` / ${documents.length}` : ""}</span></div>
            <label className="submitted-documents-reader-search"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
              <input type="search" aria-label={tUi("Search documents")} placeholder={tUi("Search documents")} value={search}
                onChange={(event) => setSearch(event.target.value)} data-log-title="Search submitted documents" />
            </label>
          </div>
          <ul ref={listRef} className="submitted-documents-reader-list">
            {filtered.map((entry, index) => {
              const active = entry.id === selectedDocument?.id;
              const available = Boolean(safeDocumentUrl(entry.url));
              return <li key={entry.id}><button type="button" data-document-reader-id={entry.id} aria-pressed={active}
                className={`submitted-documents-reader-document${active ? " is-selected" : ""}`}
                tabIndex={active || (!selectedVisible && index === 0) ? 0 : -1}
                aria-label={tUi("Open {value0}", { value0: entry.name || "Unnamed document" })}
                onClick={() => selectDocument(entry)} onKeyDown={(event) => navigateDocuments(event, index)}
                data-log-title={`Read submitted document: ${entry.id}`}>
                <strong>{entry.name || "Unnamed document"}</strong>
                <span className="submitted-documents-reader-file-type">{entry.mimeType || fileExtension(entry.name || "").toUpperCase() || <UiText text="File type unavailable" />}</span>
                <span>{formatBytes(entry.sizeBytes)}{entry.category ? ` · ${entry.category}` : ""}</span>
                <span>{uploadDate(entry.uploadedAt)}</span>
                {!available && <span className="submitted-documents-reader-unavailable"><UiText text="Unavailable" /></span>}
              </button></li>;
            })}
            {!filtered.length && <li className="submitted-documents-reader-empty"><UiText text={documents.length ? "No documents match this filter." : "No documents uploaded yet."} /></li>}
          </ul>
        </aside>
        <section className="submitted-documents-reader-detail" aria-labelledby={titleId} data-document-detail={selectedDocument?.id}>
          <h3 id={titleId} className="submitted-documents-reader-title">{selectedDocument?.name || <UiText text="Choose a document" />}</h3>
          {selectedDocument ? !canReadDocument ? <div className="submitted-documents-preview-message" role="status"><h4><UiText text="Access restricted" /></h4><p><UiText text="Your Compliance Officer has disabled this access. Contact your Compliance Officer to request access." /></p></div>
            : <DocumentPreview key={`${selectedDocument.id}:${selectedDocument.url}:${canDownload}`} document={selectedDocument} canDownload={canDownload} />
            : <p className="submitted-documents-preview-message" role="status"><UiText text="No documents uploaded yet." /></p>}
          {!canDownload && <p className="submitted-documents-notice"><UiText text="Downloads are disabled by your Compliance Officer." /></p>}
        </section>
      </div>
    </ModalShell>,
    window.document.body
  );
}

export function DocumentPreview({ document, canDownload }) {
  const [imageFailed, setImageFailed] = useState(false);
  const url = safeDocumentUrl(document.url);
  const preview = inlinePreviewType(document);
  const pdfPath = url?.startsWith("/") ? new URL(url, "https://documents.invalid").pathname : "";
  const privatePdf = preview === "pdf" && (/^\/api\/client-documents\/file\/[a-f\d]{24}$/i.test(pdfPath) || pdfPath === "/api/client-onboarding/pdf");
  return !url ? <p className="submitted-documents-preview-message" role="status"><UiText text="This document is unavailable. Its stored file link is missing or cannot be opened safely." /></p>
    : !canDownload && (!url.startsWith("/api/") || preview === "unsupported") ? <p className="submitted-documents-preview-message" role="status"><UiText text="Preview unavailable while downloads are disabled." /></p>
      : privatePdf ? <PdfDocumentPreview url={url} name={document.name} allowDownload={canDownload} />
        : preview === "image" && !imageFailed ? <div className="submitted-documents-preview submitted-documents-image-preview"><Image src={url} alt={document.name || "Submitted document"} width={1200} height={1600} unoptimized onError={() => setImageFailed(true)} referrerPolicy="no-referrer" /></div>
          : preview === "text" ? <TextDocumentPreview url={url} />
            : <p className="submitted-documents-preview-message" role="status">{imageFailed ? <UiText text="This image could not be previewed." /> : <UiText text="An inline preview is not available for this file type." />}{canDownload && <UiText text=" Use Open Document to view it in a new tab." />}</p>;
}

function DocumentSelection({ client, documents, selectedId, onSelect, onOpen }) {
  const allDocuments = Array.isArray(client.documents) ? client.documents : [];
  return <>
    <div className="submitted-documents-review-summary"><span>{allDocuments.length}<UiText text={" document"} />{allDocuments.length === 1 ? "" : "s"}<UiText text={" uploaded"} /></span><span>{storageLabel(client)}</span></div>
    <p className="submitted-documents-help" id="submitted-documents-selection-help"><UiText text={"Select one document to open it in Document Viewer."} /></p>
    {documents.length ? <fieldset className={`submitted-documents-list${onOpen ? " is-inline" : ""}`} aria-describedby="submitted-documents-selection-help">
      <legend className="submitted-documents-sr-only"><UiText text={"Choose a document"} /></legend>
      {documents.map((document, index) => {
        const available = Boolean(safeDocumentUrl(document.url));
        const contents = <>
          <span className="submitted-documents-option-icon"><Icon name="file" size={21} /></span>
          <span className="submitted-documents-option-copy">
            <strong title={document.name || "Unnamed document"}>{document.name || "Unnamed document"}</strong>
            {onOpen ? <>
              <span className="submitted-documents-option-date">{uploadDate(document.uploadedAt)}</span>
              <span className="submitted-documents-option-type" title={document.mimeType || undefined}>{fileExtension(document.name || "").toUpperCase() || document.mimeType || <UiText text={"Unavailable"} />}</span>
              <span className="submitted-documents-option-size">{formatBytes(document.sizeBytes)}</span>
            </> : <span>{formatBytes(document.sizeBytes)} · {uploadDate(document.uploadedAt)}</span>}
          </span>
          <span className={`submitted-documents-file-status${available ? "" : " is-unavailable"}`}>{available ? <UiText text={"Available"} /> : <UiText text={"Unavailable"} />}</span>
        </>;
        const className = `submitted-documents-option${selectedId === document.id ? " is-selected" : ""}`;
        return onOpen ? <button key={document.id} type="button" className={className} disabled={!available}
          onClick={(event) => onOpen(document, event)} data-document-option-id={document.id}
          data-log-title="View selected submitted document">{contents}</button>
          : <label key={document.id} className={className}>
            <input type="radio" name="submittedDocument" value={document.id} checked={selectedId === document.id} onChange={() => onSelect(document.id)} autoFocus={selectedId === document.id || (!selectedId && index === 0)} />
            {contents}
          </label>;
      })}
    </fieldset> : <p className="submitted-documents-notice" role="status"><UiText text={allDocuments.length ? "No results found" : onOpen ? "No documents uploaded yet." : "This client has no uploaded documents."} /></p>}
  </>;
}

export default function SubmittedDocumentsPage(props) {
  return <ImPermissionGate permission="submittedDocuments" title="Submitted Documents"><SubmittedDocumentsContent {...props} /></ImPermissionGate>;
}

function SubmittedDocumentsContent({ onCancel, selectedProfileId = "", onShowAll }) {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
  const ownUserId = String(user?.id || user?._id || "");
  const ownFullName = user?.fullName || user?.username || "Unavailable client";
  const ownUsername = user?.username || "";
  const isClient = user?.role === "client";
  const [verifiedFor, setVerifiedFor] = useState(null);
  const allowedRole = isClient || user?.role === "supervisor" || user?.role === "rm";
  const unlocked = isClient || (allowedRole && verifiedFor === identity);
  const [clients, setClients] = useState([]);
  const [loadedFor, setLoadedFor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [reviewId, setReviewId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [viewingId, setViewingId] = useState(null);
  const [filterField, setFilterField] = useState("all");
  const [filterValue, setFilterValue] = useState("");
  const returnFocus = useRef(null);
  const visibleClients = unlocked && loadedFor === identity ? clients.filter((client) => isClient ||
    (client.status !== "completed" && (!selectedProfileId || clientId(client) === selectedProfileId))) : [];
  const reviewClient = isClient ? visibleClients[0] : visibleClients.find((client) => clientId(client) === reviewId);
  const viewedDocument = reviewClient?.documents?.find((document) => document.id === viewingId);
  const activeModal = reviewedModalKey(isClient && !viewedDocument ? null : reviewClient, viewedDocument);
  const filteredDocuments = (reviewClient?.documents || []).filter((document) => matchesDocument(document, filterField, filterValue));

  useEffect(() => {
    setVerifiedFor(null);
    setClients([]);
    setLoadedFor(null);
    setError("");
    setReviewId(null);
    setSelectedId(null);
    setViewingId(null);
    setFilterField("all");
    setFilterValue("");
  }, [identity]);

  useEffect(() => {
    let active = true;
    if (!unlocked) return () => { active = false; };
    setLoading(true);
    setError("");
    setClients([]);
    setLoadedFor(null);
    setReviewId(null);
    setSelectedId(null);
    setViewingId(null);
    const load = async () => {
      try {
        const response = await fetch(isClient ? "/api/client-documents/mine" : "/api/client-documents", { credentials: "include", cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (active && [401, 403, 404].includes(response.status)) setClients([]);
          throw new Error(data.error || "Failed to load submitted documents");
        }
        if (active) {
          setClients(isClient ? [ownDocumentsRow(data, ownUserId, ownFullName, ownUsername)] : Array.isArray(data.clients) ? data.clients : []);
          setLoadedFor(identity);
          setError("");
        }
      } catch (failure) {
        if (active) { setLoadedFor(identity); setError(failure?.message || "Failed to load submitted documents"); }
      } finally {
        if (active) setLoading(false);
      }
    };
    let stop = () => {};
    if (isClient) load();
    else stop = watchVisibleRefresh(load, 3000);
    return () => { active = false; stop(); };
  }, [unlocked, identity, isClient, loadVersion, ownUserId, ownFullName, ownUsername]);

  useEffect(() => {
    if (!isClient && loadedFor === identity && reviewId && !reviewClient) {
      setReviewId(null); setSelectedId(null); setViewingId(null);
    }
  }, [isClient, loadedFor, identity, reviewId, reviewClient]);

  useEffect(() => {
    if (!activeModal) return;
    const dialog = document.querySelector('.submitted-documents-overlay [role="dialog"]');
    if (!dialog) return;
    const main = document.querySelector("main.site-main");
    const previousInert = main?.inert;
    dialog.tabIndex = -1;
    if (main) main.inert = true;
    const focusables = () => [...dialog.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
    const focusFirst = () => (focusables()[0] || dialog).focus();
    const keepInside = (event) => { if (!dialog.contains(event.target)) focusFirst(); };
    const trapTab = (event) => {
      if (event.key !== "Tab") return;
      const elements = focusables();
      const first = elements[0], last = elements[elements.length - 1];
      if (!first) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", trapTab, true);
    document.addEventListener("focusin", keepInside, true);
    if (!dialog.contains(document.activeElement)) focusFirst();
    return () => {
      document.removeEventListener("keydown", trapTab, true);
      document.removeEventListener("focusin", keepInside, true);
      if (main) main.inert = previousInert;
      requestAnimationFrame(() => {
        if (!document.querySelector('.submitted-documents-overlay [role="dialog"]')) restoreReviewFocus(returnFocus.current);
      });
    };
  }, [activeModal]);

  const openReview = (client, event) => {
    const firstDocument = client.documents?.find((entry) => safeDocumentUrl(entry.url)
      && (!entry.url.startsWith("/api/client-onboarding/pdf") || hasImPermission(user, "submittedInformation"))) || client.documents?.[0];
    returnFocus.current = event.currentTarget;
    setReviewId(clientId(client));
    setSelectedId(firstDocument?.id || null);
    setViewingId(firstDocument?.id || null);
    logUIAction("document_review_opened", { title: `Reviewed submitted documents: ${clientName(client)}`, entityType: "client_documents", clientProfileId: clientId(client), documentCount: client.documentCount });
  };
  const openDocument = (selectedDocument) => {
    if (!selectedDocument || !safeDocumentUrl(selectedDocument.url)) return;
    setViewingId(selectedDocument.id);
    logUIAction("document_viewed", { title: `Viewed submitted document: ${clientName(reviewClient)}`, entityType: "client_document", clientProfileId: clientId(reviewClient), documentId: selectedDocument.id });
  };
  const openOwnDocument = (selectedDocument, event) => {
    returnFocus.current = event.currentTarget;
    setSelectedId(selectedDocument.id);
    openDocument(selectedDocument);
  };
  const changeDocumentFilter = (field) => {
    setFilterValue("");
    setFilterField(field);
  };
  const closeReview = () => { setViewingId(null); setReviewId(null); setSelectedId(null); };
  const columns = [
    { id: "clientName", header: "Client Name", accessorFn: clientName, meta: { showTitle: true }, cell: ({ getValue }) => <span className="submitted-documents-cell">{getValue()}</span> },
    { accessorKey: "documentCount", header: "Documents Uploaded" },
    { id: "storage", header: "Total Storage Used", accessorFn: storageLabel, meta: { showTitle: true }, cell: ({ getValue }) => <span className="submitted-documents-cell">{getValue()}</span> },
    { id: "actions", header: "Actions", cell: ({ row }) => <button type="button" className="management-row-action is-edit" disabled={!row.original.documents?.length} title={row.original.documents?.length ? tUi("Review documents for {value0}", { value0: clientName(row.original) }) : tUi("No documents uploaded")} onClick={(event) => openReview(row.original, event)} data-document-client-id={clientId(row.original)} data-log-title={`Review submitted documents: ${clientName(row.original)}`}><Icon name="eye" size={16} /><UiText text={"Review"} /></button> },
  ];

  if (!allowedRole) return <p className="submitted-documents-notice"><UiText text={"Submitted documents are reviewed by your Compliance Officer."} /></p>;
  return <>
    <div className="submitted-documents-protected" aria-hidden={!unlocked} inert={!unlocked ? "" : undefined}>
      {unlocked && loadedFor === identity && error && <div className="submitted-documents-load-error"><p role="alert"><UiText text={error} /></p><ModalButton icon="clock" onClick={() => setLoadVersion((value) => value + 1)} data-log-title="Retry submitted documents"><UiText text={"Retry"} /></ModalButton></div>}
      {isClient ? <TablePageLayout title="Submitted Documents" description="Review your uploaded documents and the storage they use."
        className="submitted-documents-page submitted-documents-client-page" loading={loading || loadedFor !== identity}>
        <ManagementTableToolbar title="Submitted Documents" columns={DOCUMENT_FILTER_COLUMNS}
          filterableFields={DOCUMENT_FILTER_COLUMNS.map((column) => column.accessorKey)}
          filterField={filterField} setFilterField={changeDocumentFilter} filterValue={filterValue} setFilterValue={setFilterValue} />
        <div className="submitted-documents-inline-review">
          {loading || loadedFor !== identity ? <p className="submitted-documents-notice" role="status"><UiText text={"Loading..."} /></p>
            : reviewClient && <DocumentSelection client={reviewClient} documents={filteredDocuments} selectedId={selectedId} onOpen={openOwnDocument} />}
        </div>
      </TablePageLayout> : <GenericTable title="Submitted Documents" description="Review your clients’ uploaded documents and the storage they use." className="submitted-documents-page" data={visibleClients} columns={columns} filterableFields={["clientName", "documentCount", "storage"]} loading={unlocked && (loading || loadedFor !== identity)} disableRowModal filtersSlot={selectedProfileId && <button type="button" className="management-row-action is-neutral" onClick={onShowAll}><UiText text="Show all clients" /></button>} />}
    </div>
    {!unlocked && <PassKeyGate key={identity} section="documents" showKeypadOnDefault={user?.role === "rm"} onVerified={() => setVerifiedFor(identity)} onCancel={onCancel} sectionLabel="Submitted Documents" />}
    {reviewClient && (!isClient || viewedDocument) && <DocumentViewerModal client={reviewClient} document={viewedDocument}
      onSelectDocument={(entry) => setSelectedId(entry.id)} onClose={isClient ? () => setViewingId(null) : closeReview} />}
  </>;
}

function reviewedModalKey(client, document) {
  return client ? `${clientId(client)}:${document ? document.id : "review"}` : null;
}
