"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@/app/context/UserContext";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import GenericTable from "./GenericTable";
import { ClientStatusBadge } from "./clientStatusShared";
import { formatCompletedAt } from "./submissions/PhaseRow";
import FinalOnboardingReportModal from "./verification/FinalOnboardingReportModal";
import { contactVerificationManager, verificationRequest } from "./verification/requests";
import "./styles/verification.css";

function VerificationWorkspace({ user, identity }) {
  const { t } = useTranslation();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [status, setStatus] = useState("awaiting_verification");
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const mounted = useRef(false);
  const isManager = user.role === "rm";

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const refresh = async () => {
      try {
        const data = await verificationRequest("/api/onboarding-verification");
        if (!Array.isArray(data.clients)) throw new Error("Unable to load verification. Please try again.");
        if (active) { setClients(data.clients); setError(""); }
      } catch (failure) {
        if (active) setError(failure.message || "Unable to load verification. Please try again.");
      } finally { if (active) setLoading(false); }
    };
    const stop = watchVisibleRefresh(refresh, 3000);
    return () => { active = false; stop(); };
  }, [identity, reload]);

  const open = useCallback((client, mode) => { setNotice(""); setModal({ profileId: client.profileId, mode }); }, []);
  const close = useCallback(() => setModal(null), []);
  const saved = useCallback((data) => {
    if (!mounted.current) return;
    setClients((previous) => previous.map((client) => client.profileId === data.client?.profileId ? data.client : client));
    setNotice("Verification completed. Final Onboarding Report saved.");
    window.dispatchEvent(new Event("cosmosis:onboarding-updated"));
  }, []);
  const selected = modal ? clients.find((client) => client.profileId === modal.profileId) : null;
  const rows = useMemo(() => clients.filter((client) => status === "all" || client.status === status).map((client) => ({
    ...client, submittedLabel: formatCompletedAt(client.submittedAt || client.onboarding?.submittedAt),
    managerLabel: client.assignedRm?.name || "—", statusLabel: t(client.status === "completed" ? "Completed" : "Awaiting verification"),
  })), [clients, status, t]);
  const columns = useMemo(() => [
    { accessorKey: "fullName", header: "Client", cell: ({ row }) => <span className="verification-client-name"><strong>{row.original.fullName || row.original.username}</strong><small>{row.original.username}</small></span> },
    { accessorKey: "submittedLabel", header: "Submitted at" },
    { accessorKey: "managerLabel", header: "Investment Manager" },
    { accessorKey: "statusLabel", header: "Status", cell: ({ row }) => <ClientStatusBadge status={row.original.status} /> },
    { id: "actions", header: "Actions", cell: ({ row }) => {
      const client = row.original;
      return <div className="management-row-actions">
        <button type="button" className="management-row-action is-info" onClick={() => open(client, "review")} data-verification-client={client.profileId} data-verification-mode="review" data-log-title={`Verify onboarding: ${client.fullName || client.username}`}><UiText text="Verify" /></button>
        {isManager && client.status === "awaiting_verification" && <button type="button" className="management-row-action is-edit" onClick={() => open(client, "complete")} disabled={!client.canComplete} title={!client.canComplete ? t("Only the assigned Investment Manager can complete verification.") : undefined} data-verification-client={client.profileId} data-verification-mode="complete" data-log-title={`Complete verification: ${client.fullName || client.username}`}><UiText text="Complete" /></button>}
        {!isManager && <button type="button" className="management-row-action is-neutral" onClick={() => contactVerificationManager(client)} disabled={!client.assignedRm?.email} title={client.assignedRm?.email || t("No email on file")} data-log-title={`Contact assigned Investment Manager about verification: ${client.fullName || client.username}`}><UiText text="Contact Investment Manager" /></button>}
        {client.finalReport?.id && <button type="button" className="management-row-action is-neutral" onClick={() => open(client, "report")} data-verification-client={client.profileId} data-verification-mode="report" data-log-title={`View final onboarding report: ${client.profileId}`}><UiText text="Final Onboarding Report" /></button>}
      </div>;
    } },
  ], [isManager, open, t]);

  return <>
    {notice && <p className="verification-notice" role="status"><UiText text={notice} /></p>}
    <GenericTable title="Verification" description={isManager
      ? "Review completed onboarding forms and documents, then save your final onboarding remarks."
      : "Review completed onboarding forms and documents, and contact the assigned Investment Manager."}
      className="verification-table" data={rows} columns={columns} loading={loading} disableRowModal
      resetPaginationKey={status} leadingFiltersSlot={<div className="verification-status-filter"><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label={t("Filter verification by status")}>
        <option value="awaiting_verification"><UiText text="Awaiting verification" /></option>
        <option value="completed"><UiText text="Completed" /></option>
        <option value="all"><UiText text="All statuses" /></option>
      </select></div>}
      filtersSlot={error && <div className="verification-load-error"><p role="alert"><UiText text={error} /></p><button type="button" className="management-row-action is-neutral" onClick={() => setReload((value) => value + 1)}><UiText text="Retry" /></button></div>} />
    {modal && selected && <FinalOnboardingReportModal key={`${identity}:${modal.profileId}:${modal.mode}`} user={user} client={selected} mode={modal.mode} onClose={close} onSaved={saved} />}
  </>;
}

export default function VerificationPage() {
  const { user } = useUser();
  const identity = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
  if (!["rm", "supervisor"].includes(user?.role)) return null;
  return <VerificationWorkspace key={identity} user={user} identity={identity} />;
}
