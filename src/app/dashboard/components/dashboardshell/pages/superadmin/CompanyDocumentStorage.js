"use client";

import { useEffect, useRef, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { formatBytes } from "@/lib/clientDocuments";
import { ModalButton, ModalGrid, ModalInput, ModalSection } from "../modalkit/ModalKit";
import "./company-document-storage.css";

export const EMPTY_COMPANY_STORAGE = { provider: "google_drive", accountEmail: "", refreshToken: "", rootFolderName: "Cosmosis Documents", rootFolderId: "" };

const STATUS_LABELS = {
  not_configured: "Not Configured", connected: "Connected", disconnected: "Disconnected",
  authentication_expired: "Authentication Expired", auth_expired: "Authentication Expired",
  storage_full: "Storage Full", connection_error: "Connection Error",
};
const SAFE_ERRORS = {
  STORAGE_ACCOUNT_MISMATCH: "The Google account does not match the configured email.",
  STORAGE_ACCOUNT_IN_USE: "This Google account is already connected to another company.",
  STORAGE_ACCOUNT_ALREADY_CONNECTED: "This Google account is already connected to another company.",
  STORAGE_MIGRATION_REQUIRED: "Changing the Google account requires a storage migration.",
  STORAGE_AUTH_REQUIRED: "Google authentication expired. Enter a replacement token for the same account.",
};
const safeStatus = (storage) => STATUS_LABELS[storage?.connectionStatus] || "Not Configured";
const validBytes = (value) => Number.isSafeInteger(value) && value >= 0;
const draftFrom = (storage) => ({ ...EMPTY_COMPANY_STORAGE, accountEmail: storage?.accountEmail || "", rootFolderName: storage?.rootFolderName || "Cosmosis Documents", rootFolderId: storage?.rootFolderId || "" });

export function companyStorageStatusLabel(storage) { return safeStatus(storage); }

function StorageValue({ label, children }) {
  return <div className="company-storage-value"><dt><UiText text={label} /></dt><dd>{children}</dd></div>;
}

export default function CompanyDocumentStorage({ mode = "create", companyId, value, onChange, onUpdated, onBusyChange }) {
  const { t } = useTranslation();
  const editing = mode === "edit";
  const [saved, setSaved] = useState(value || null);
  const [draft, setDraft] = useState(() => draftFrom(value));
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const operation = useRef(0);
  const mounted = useRef(false);
  const dirty = useRef(false);
  const onUpdatedRef = useRef(onUpdated);
  const onBusyRef = useRef(onBusyChange);
  onUpdatedRef.current = onUpdated;
  onBusyRef.current = onBusyChange;
  const current = editing ? draft : { ...EMPTY_COMPANY_STORAGE, ...value };
  // A successful test is a credential preview, not a saved connection. Keep
  // the persisted status visible until Connect/Update/Reconnect succeeds.
  const storage = editing ? saved || value : preview || saved || value;
  const configured = Boolean(storage?.storageConnectionId || storage?.connectionId || storage?.rootFolderId);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    if (editing && companyId) {
      const load = async () => {
        const version = operation.current;
        try {
          const response = await fetch(`/api/companies/${encodeURIComponent(companyId)}/storage`, { credentials: "include", cache: "no-store" });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.documentStorage || !active || version !== operation.current) return;
          setSaved(data.documentStorage);
          if (!dirty.current) setDraft(draftFrom(data.documentStorage));
          onUpdatedRef.current?.(data.documentStorage);
        } catch { /* The safe company-list snapshot remains available for retry. */ }
      };
      load();
    }
    return () => {
      active = false;
      mounted.current = false;
      operation.current += 1;
      onBusyRef.current?.(false);
    };
  }, [editing, companyId]);

  const change = (key) => (event) => {
    dirty.current = true;
    const next = event.target.value;
    setMessage(""); setError(""); setPreview(null);
    if (editing) setDraft((previous) => ({ ...previous, [key]: next,
      ...(!configured && ["accountEmail", "refreshToken"].includes(key) ? { rootFolderId: "" } : {}),
    }));
    else {
      onChange?.(`documentStorage.${key}`)(event);
      if (key === "accountEmail" || key === "refreshToken") onChange?.("documentStorage.rootFolderId")({ target: { value: "" } });
    }
  };

  const run = async (action) => {
    if (busy) return;
    const version = ++operation.current;
    const isCurrent = () => mounted.current && operation.current === version;
    setBusy(action); onBusyRef.current?.(true); setMessage(""); setError("");
    const replacementToken = current.refreshToken?.trim() || "";
    const payload = ["disconnect", "refresh"].includes(action) ? { action } : {
      provider: "google_drive", accountEmail: current.accountEmail.trim(),
      rootFolderName: current.rootFolderName.trim() || "Cosmosis Documents", rootFolderId: current.rootFolderId || undefined,
      ...(replacementToken ? { refreshToken: replacementToken } : {}), ...(editing ? { action } : {}),
    };
    try {
      const response = await fetch(editing ? `/api/companies/${encodeURIComponent(companyId)}/storage` : "/api/storage/test-connection", {
        method: "POST", credentials: "include", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!isCurrent()) return;
      if (!response.ok || !data.documentStorage) {
        setError(SAFE_ERRORS[data.code] || "Unable to update document storage. Check the account and try again.");
        if (editing && data.code === "STORAGE_AUTH_REQUIRED") {
          // Current-token failures can update connection health on the server;
          // replacement-token failures preserve it. Read the safe snapshot so
          // neither case leaves a guessed or stale connection status on screen.
          try {
            const refreshed = await fetch(`/api/companies/${encodeURIComponent(companyId)}/storage`, { credentials: "include", cache: "no-store" });
            const existing = await refreshed.json().catch(() => ({}));
            if (isCurrent() && refreshed.ok && existing.documentStorage) {
              setSaved(existing.documentStorage); setPreview(null); onUpdatedRef.current?.(existing.documentStorage);
            }
          } catch { /* Retain the last safe snapshot and actionable error. */ }
        }
        return;
      }
      if (editing) {
        if (action === "test") {
          setPreview(data.documentStorage);
          setDraft((previous) => ({ ...previous, rootFolderId: data.documentStorage.rootFolderId || previous.rootFolderId }));
        }
        else {
          setSaved(data.documentStorage); setPreview(null);
          if (action !== "refresh") { setDraft(draftFrom(data.documentStorage)); dirty.current = false; }
          onUpdatedRef.current?.(data.documentStorage);
        }
      } else {
        setPreview(data.documentStorage);
        onChange?.("documentStorage.rootFolderId")({ target: { value: data.documentStorage.rootFolderId || "" } });
      }
      setMessage(action === "disconnect" ? "Google Drive disconnected. Existing documents have not been deleted."
        : editing && action === "test" && replacementToken ? "Connection verified. Use Update Refresh Token to save this token."
        : editing && action === "test" ? "Connection verified. Storage settings have not been changed."
        : editing ? "Document storage information updated." : "Connection verified. Save the company to connect this account.");
    } catch {
      if (isCurrent()) setError("Unable to update document storage. Check the account and try again.");
    } finally {
      if (isCurrent()) { setBusy(""); onBusyRef.current?.(false); }
    }
  };

  const tokenPresent = Boolean(current.refreshToken?.trim());
  const emailPresent = Boolean(current.accountEmail?.trim());
  const utilization = typeof storage?.utilizationPercent === "number" ? storage.utilizationPercent
    : validBytes(storage?.totalStorage) && storage.totalStorage > 0 && validBytes(storage?.usedStorage) ? storage.usedStorage / storage.totalStorage * 100 : null;
  const threshold = utilization === null ? null : [95, 90, 80].find((number) => utilization >= number);
  const checked = storage?.lastSuccessfulConnectionCheck || storage?.lastConnectionCheck;
  const checkedDate = checked ? new Date(checked) : null;
  const quota = (bytes) => validBytes(bytes) ? formatBytes(bytes) : <UiText text="Unavailable" />;

  return <ModalSection icon="file" tone="blue" title="Document Storage Configuration" className="mk-span-all company-document-storage"
    description="Connect this company's own Google Drive account for document uploads and access.">
    <ModalGrid>
      <ModalInput label="Storage Provider" icon="file" value="Google Drive" readOnly />
      <ModalInput label="Google Account Email" icon="mail" type="email" autoComplete="off" value={current.accountEmail} onChange={change("accountEmail")} disabled={Boolean(busy)} readOnly={editing && configured}
        hint={editing && configured ? "A different Google account requires an explicit storage migration." : undefined} />
      <ModalInput label={editing ? "Replacement Google Refresh Token" : "Google Refresh Token"} icon="lock" type="password" autoComplete="new-password" data-log-ignore="true" value={current.refreshToken || ""} onChange={change("refreshToken")} disabled={Boolean(busy)}
        hint={editing ? "Leave empty to keep the current token. The stored token is never displayed." : "Confidential. Use a refresh token from the existing Cosmosis Google OAuth application."} />
      <ModalInput label="Root Folder Name" icon="file" value={current.rootFolderName} onChange={change("rootFolderName")} disabled={Boolean(busy)} readOnly={editing && configured} />
      <ModalInput label="Root Folder ID" icon="id" value={current.rootFolderId || storage?.rootFolderId || ""} placeholder="Automatically generated" readOnly />
      <ModalInput label="Connection Status" icon="checkCircle" value={t(safeStatus(storage))} readOnly />
    </ModalGrid>
    <div className="company-storage-actions" aria-busy={Boolean(busy)}>
      <ModalButton icon="checkCircle" onClick={() => run("test")} disabled={Boolean(busy) || !emailPresent || (!editing && !tokenPresent)} data-log-title="Test company Google Drive connection"><UiText text="Test Connection" /></ModalButton>
      {editing && <>
        <ModalButton icon="clock" onClick={() => run("refresh")} disabled={Boolean(busy) || !configured} data-log-title="Refresh company storage information"><UiText text="Refresh Storage Information" /></ModalButton>
        <ModalButton icon="key" onClick={() => run("update_token")} disabled={Boolean(busy) || !emailPresent || !tokenPresent} data-log-title="Update company Google refresh token"><UiText text="Update Refresh Token" /></ModalButton>
        <ModalButton icon="checkCircle" variant="primary" onClick={() => run(configured ? "reconnect" : "connect")} disabled={Boolean(busy) || !emailPresent || (!configured && !tokenPresent)} data-log-title="Reconnect company Google Drive"><UiText text="Reconnect Google Drive" /></ModalButton>
        <ModalButton icon="x" variant="danger" onClick={() => run("disconnect")} disabled={Boolean(busy) || !configured || storage?.connectionStatus === "disconnected"} data-log-title="Disconnect company Google Drive"><UiText text="Disconnect Google Drive" /></ModalButton>
      </>}
    </div>
    {busy && <p role="status" className="company-storage-notice"><UiText text="Checking document storage…" /></p>}
    {error && <p role="alert" className="company-storage-notice is-error"><UiText text={error} /></p>}
    {message && <p role="status" className="company-storage-notice"><UiText text={message} /></p>}
    {!configured && <p className="company-storage-notice"><UiText text="Company registration is allowed without storage. Document uploads remain unavailable until Google Drive is connected." /></p>}
    {["authentication_expired", "auth_expired"].includes(storage?.connectionStatus) && <p role="alert" className="company-storage-notice is-warning"><UiText text="Google authentication expired. Enter a replacement token for the same account." /></p>}
    {(threshold || storage?.connectionStatus === "storage_full") && <p role="status" className="company-storage-notice is-warning">{storage?.connectionStatus === "storage_full" ? <UiText text="Google account storage is full." /> : <UiText text="Google account storage has reached {value0}% utilisation." values={{ value0: threshold }} />}</p>}
    <dl className="company-storage-metrics">
      <StorageValue label="Total Google Account Capacity">{quota(storage?.totalStorage)}</StorageValue>
      <StorageValue label="Google Account Storage Used">{quota(storage?.usedStorage)}</StorageValue>
      <StorageValue label="Available Google Account Storage">{quota(storage?.availableStorage)}</StorageValue>
      <StorageValue label="Google Account Utilisation">{utilization === null ? <UiText text="Unavailable" /> : `${Math.round(utilization * 100) / 100}%`}</StorageValue>
      <StorageValue label="Cosmosis Document Storage">{quota(storage?.cosmosisStorageBytes)}</StorageValue>
      <StorageValue label="Cosmosis Logical Document Size">{quota(storage?.cosmosisLogicalStorageBytes)}</StorageValue>
      <StorageValue label="Last Successful Connection Check">{checkedDate && !Number.isNaN(checkedDate.getTime()) ? checkedDate.toLocaleString() : <UiText text="Unavailable" />}</StorageValue>
    </dl>
    {configured && !validBytes(storage?.totalStorage) && <p className="company-storage-notice"><UiText text="Google has not reported a fixed storage limit for this account. Capacity and utilisation may be unavailable for pooled storage." /></p>}
    <p className="company-storage-notice"><UiText text="Google account usage includes files outside Cosmosis. Cosmosis document storage is shown separately." /></p>
    <p className="company-storage-notice"><UiText text="Cosmosis totals cover active recorded documents and shared copies. Historical versions or files awaiting cleanup may still use Google account storage." /></p>
    {storage?.cosmosisUnknownSizeCount > 0 && <p className="company-storage-notice"><UiText text="Some Cosmosis document sizes are unavailable; shown totals include known sizes only." /></p>}
    <p className="company-storage-notice"><UiText text="Testing-mode refresh tokens may expire after approximately seven days. Reconnect with a replacement token when needed." /></p>
  </ModalSection>;
}
