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

  const open = useCallback((client, mode) => { setNotice(""); setModal({ profileId: client.profileId, mode, client }); }, []);
  const close = useCallback(() => setModal(null), []);
  const saved = useCallback((data) => {
    if (!mounted.current) return;
    setClients((previous) => previous.map((client) => client.profileId === data.client?.profileId ? data.client : client));
    setModal((previous) => previous?.profileId === data.client?.profileId ? { ...previous, client: data.client } : previous);
    setNotice(data.client?.status === "completed"
      ? "Verification completed. Final Onboarding Report saved."
      : "IM verification complete. The client is now awaiting compliance verification.");
    window.dispatchEvent(new Event("cosmosis:onboarding-updated"));
  }, []);
  const selected = modal ? clients.find((client) => client.profileId === modal.profileId) || modal.client : null;
  const queueStatus = isManager ? "im_verification" : "compliance_verification";
  const rows = useMemo(() => clients.filter((client) =>
    client.status === queueStatus || (isManager && client.status === "awaiting_verification")
  ).map((client) => ({
    ...client, submittedLabel: formatCompletedAt(client.submittedAt || client.onboarding?.submittedAt),
    managerLabel: client.assignedRm?.name || "—", statusLabel: t(isManager ? "IM verification" : "Compliance verification"),
  })), [clients, isManager, queueStatus, t]);
  const columns = useMemo(() => [
    { accessorKey: "fullName", header: "Client", cell: ({ row }) => <span>{row.original.fullName || row.original.username || "—"}</span> },
    { accessorKey: "submittedLabel", header: "Submitted at" },
    { accessorKey: "managerLabel", header: "Investment Manager" },
    { accessorKey: "statusLabel", header: "Status", cell: ({ row }) => <ClientStatusBadge status={row.original.status} /> },
    { id: "actions", header: "Actions", cell: ({ row }) => {
      const client = row.original;
      return <div className="management-row-actions">
        <button type="button" className="management-row-action is-info" onClick={() => open(client, "review")} data-verification-client={client.profileId} data-verification-mode="review" data-log-title={`Verify onboarding: ${client.fullName || client.username}`}><UiText text="Verify" /></button>
        {!isManager && <button type="button" className="management-row-action is-neutral" onClick={() => contactVerificationManager(client)} disabled={!client.assignedRm?.email} title={client.assignedRm?.email || t("No email on file")} data-log-title={`Contact assigned Investment Manager about verification: ${client.fullName || client.username}`}><UiText text="Contact Investment Manager" /></button>}
        {client.finalReport?.id && <button type="button" className="management-row-action is-neutral" onClick={() => open(client, "report")} data-verification-client={client.profileId} data-verification-mode="report" data-log-title={`View final onboarding report: ${client.profileId}`}><UiText text="Final Onboarding Report" /></button>}
      </div>;
    } },
  ], [isManager, open, t]);

  return <>
    {notice && <p className="verification-notice" role="status"><UiText text={notice} /></p>}
    <GenericTable title={isManager ? "IM verification" : "Compliance verification"} description={isManager
      ? "Review submitted information and documents, then add your IM verification remarks."
      : "Review clients verified by their Investment Manager, then add your compliance verification remarks."}
      className="verification-table" data={rows} columns={columns} loading={loading} disableRowModal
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
