"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useUser } from "@/app/context/UserContext";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { normalizeImPermissions } from "@/lib/imAccess";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import GenericTable from "./GenericTable";
import OnboardingReportDialog from "./OnboardingReportDialog";
import { Icon, ModalButton } from "./modalkit/ModalKit";
import "./styles/imaccesscontrol.css";

const API = "/api/users/im-access";
const GROUPS = [
  { title: "Profile access", icon: "user", controls: [
    { key: "isActive", title: "Profile activation", description: "Allow this Investment Manager to log in. Turning this off also ends access for existing sessions." },
  ] },
  { title: "Data access control", icon: "shield", controls: [
    { key: "submittedInformation", title: "Submitted information access", description: "Allow access to clients' submitted onboarding information." },
    { key: "submittedDocuments", title: "Submitted documents access", description: "Allow access to clients' submitted documents and document previews." },
  ] },
  { title: "Download access", icon: "file", controls: [
    { key: "downloadData", title: "Download submitted data", description: "Allow downloads of submitted information and documents when the related data access is enabled." },
  ] },
  { title: "Client creation", icon: "userPlus", controls: [
    { key: "addClients", title: "Add clients", description: "Allow this Investment Manager to add new clients." },
  ] },
];
const PERMISSION_COLUMNS = GROUPS.flatMap((group) => group.controls).filter((control) => control.key !== "isActive");

function PermissionIndicator({ enabled, permission }) {
  const { t: tUi } = useTranslation();
  const label = tUi(enabled ? "Enabled" : "Disabled");
  return <span className={`im-access-permission-value${enabled ? " is-enabled" : ""}`} role="img" aria-label={label} title={label}
    data-im-permission={permission}>
    {enabled ? <Icon name="check" size={19} /> : <span aria-hidden="true">—</span>}
  </span>;
}

async function accessRequest(url, options) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || "Unable to load IM access settings. Please try again."), { status: response.status, code: data.code });
  return data;
}

function PermissionToggle({ control, checked, disabled, onChange }) {
  const id = useId();
  return <div className="im-access-toggle-row">
    <div className="im-access-toggle-copy"><label id={`${id}-label`} htmlFor={id}><UiText text={control.title} /></label>
      <p id={`${id}-description`}><UiText text={control.description} /></p></div>
    <button id={id} type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-description`} className={`im-access-switch${checked ? " is-on" : ""}`}
      disabled={disabled} onClick={() => onChange(!checked)} data-log-title={`Toggle Investment Manager ${control.key}`}>
      <span aria-hidden="true" />
    </button>
  </div>;
}

function PermissionsModal({ manager, onClose, onSaved }) {
  const { t: tUi } = useTranslation();
  const [current, setCurrent] = useState(null), [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [conflict, setConflict] = useState(false), [attempt, setAttempt] = useState(0);
  const mounted = useRef(false), pending = useRef(false);
  const id = String(manager._id);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setConflict(false); setDraft(null); setCurrent(null);
    accessRequest(`${API}?id=${encodeURIComponent(id)}`).then(({ user }) => {
      if (!user || String(user._id) !== id || !Number.isSafeInteger(user.revision)) throw new Error("Invalid access settings");
      if (!active) return;
      setCurrent(user); setDraft({ isActive: user.isActive !== false, ...normalizeImPermissions(user.imPermissions) });
    }).catch(() => { if (active) setError("Unable to load IM access settings. Please try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, attempt]);

  const changed = draft && current && (draft.isActive !== (current.isActive !== false)
    || Object.entries(normalizeImPermissions(current.imPermissions)).some(([key, value]) => draft[key] !== value));
  const save = async (event) => {
    event.preventDefault();
    if (pending.current || !changed || conflict || !current) return;
    pending.current = true; setSaving(true); setError("");
    const { isActive, ...imPermissions } = draft;
    try {
      const data = await accessRequest(API, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, revision: current.revision, isActive, imPermissions }) });
      if (!data.user || String(data.user._id) !== id) throw new Error("Invalid access settings");
      if (mounted.current) onSaved(data.user);
    } catch (failure) {
      if (!mounted.current) return;
      if (failure.status === 409) { setConflict(true); setError("These permissions changed while you were editing. Reload the latest settings before saving."); }
      else setError("Unable to save IM access settings. Please try again.");
    } finally { pending.current = false; if (mounted.current) setSaving(false); }
  };

  return <OnboardingReportDialog title="IM permissions" icon="shield" className="im-access-permissions-overlay"
    subtitle={manager.fullName || manager.username} onClose={saving ? undefined : onClose} onSubmit={save}
    closeLogTitle={`Close Investment Manager permissions: ${id}`}
    footer={<>
      <ModalButton icon="x" onClick={onClose} disabled={saving}><UiText text="Cancel" /></ModalButton>
      <ModalButton icon="save" variant="primary" type="submit" disabled={loading || saving || conflict || !changed}
        data-log-title={`Save Investment Manager permissions: ${id}`}><UiText text={saving ? "Saving…" : "Save Changes"} /></ModalButton>
    </>}>
    {loading ? <p className="im-access-state" role="status"><UiText text="Loading access settings…" /></p> : <>
      {error && <div className="im-access-feedback is-error" role="alert"><p>{tUi(error)}</p>
        {(!draft || conflict) && <ModalButton icon="clock" onClick={() => setAttempt((value) => value + 1)}><UiText text={conflict ? "Reload settings" : "Retry"} /></ModalButton>}
      </div>}
      {draft && <><p className="im-access-intro"><UiText text="Changes take effect after you save. Each data permission is controlled separately." /></p>
        <div className="im-access-permission-groups">{GROUPS.map((group) => <section key={group.title} className="im-access-permission-group">
          <h3><Icon name={group.icon} size={19} /><UiText text={group.title} /></h3>
          {group.controls.map((control) => <PermissionToggle key={control.key} control={control} checked={draft[control.key]}
            disabled={saving || conflict} onChange={(value) => setDraft((previous) => ({ ...previous, [control.key]: value }))} />)}
        </section>)}</div>
      </>}
    </>}
  </OnboardingReportDialog>;
}

export default function IMAccessControlPage() {
  const { user } = useUser();
  const { t: tUi } = useTranslation();
  const [users, setUsers] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [selection, setSelection] = useState(null), [saved, setSaved] = useState(false);
  const identity = `${user?._id || user?.id || ""}:${user?.companyId || ""}:${user?.role || ""}`;
  const owner = useRef(identity), request = useRef(0);
  owner.current = identity;
  const load = useCallback(async () => {
    if (user?.role !== "supervisor") { setLoading(false); return; }
    const version = ++request.current;
    try {
      const data = await accessRequest(API);
      if (!Array.isArray(data.users)) throw new Error("Invalid access settings");
      if (owner.current !== identity || version !== request.current) return;
      setUsers(data.users); setError("");
    } catch {
      if (owner.current === identity && version === request.current) setError("Unable to load IM access settings. Please try again.");
    } finally { if (owner.current === identity && version === request.current) setLoading(false); }
  }, [identity, user?.role]);
  useEffect(() => {
    setUsers([]); setSelection(null); setSaved(false); setLoading(true); setError("");
    const stop = watchVisibleRefresh(load, 10000);
    return () => { stop(); request.current += 1; };
  }, [load]);
  if (user?.role !== "supervisor") return null;
  const selected = selection?.identity === identity ? selection.manager : null;
  const columns = [
    { accessorKey: "fullName", header: "Name", meta: { showTitle: true } },
    { accessorKey: "username", header: "Username", meta: { showTitle: true } },
    { accessorKey: "email", header: "Email", meta: { showTitle: true } },
    { accessorKey: "phone", header: "Phone", meta: { showTitle: true } },
    { accessorKey: "activation", header: "Profile activation", cell: ({ row }) => <span className={`im-access-status${row.original.isActive === false ? " is-inactive" : ""}`}><UiText text={row.original.isActive === false ? "Inactive" : "Active"} /></span> },
    ...PERMISSION_COLUMNS.map(({ key, title }) => ({ id: key, header: title,
      accessorFn: (manager) => tUi(normalizeImPermissions(manager.imPermissions)[key] ? "Enabled" : "Disabled"),
      cell: ({ row }) => <PermissionIndicator permission={key} enabled={normalizeImPermissions(row.original.imPermissions)[key]} /> })),
    { id: "actions", header: "Actions", cell: ({ row }) => <div className="management-row-actions"><button type="button" className="management-row-action is-info"
      data-log-title={`Open Investment Manager permissions: ${row.original._id}`} onClick={() => { setSaved(false); setSelection({ identity, manager: row.original }); }}>
      <Icon name="shield" size={16} /><UiText text="Permissions" /></button></div> },
  ];
  return <div className="im-access-page">
    {error && <div className="im-access-feedback is-error" role="alert"><p><UiText text={error} /></p><ModalButton icon="clock" onClick={load}><UiText text="Retry" /></ModalButton></div>}
    {saved && <p className="im-access-feedback is-success" role="status"><Icon name="checkCircle" size={18} /><UiText text="IM access settings saved." /></p>}
    <GenericTable title="IM Access Control" description="Manage login, submitted data, downloads and client creation for your company's Investment Managers."
      data={users.map((manager) => ({ ...manager, activation: manager.isActive === false ? "Inactive" : "Active" }))}
      columns={columns} filterableFields={["fullName", "username", "email", "phone", "activation", ...PERMISSION_COLUMNS.map((control) => control.key)]} loading={loading} disableRowModal />
    {selected && <PermissionsModal key={`${identity}:${selected._id}`} manager={selected} onClose={() => setSelection(null)} onSaved={(manager) => {
      setUsers((previous) => previous.map((entry) => entry._id === manager._id ? manager : entry));
      setSelection(null); setSaved(true);
    }} />}
  </div>;
}
