"use client";

import { useEffect, useMemo, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import { useUser } from "@/app/context/UserContext";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import GenericTable from "./GenericTable";
import { ClientStatusBadge } from "./clientStatusShared";
import Icon from "./modalkit/Icon";
import { formatCompletedAt } from "./submissions/PhaseRow";
import { verificationRequest } from "./verification/requests";
import FinalOnboardingReportModal from "./verification/FinalOnboardingReportModal";
import "./styles/verification.css";

function RecordsWorkspace({ onNavigate, user }) {
  const { t } = useTranslation();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [viewingReport, setViewingReport] = useState(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await verificationRequest("/api/onboarding-verification?records=1");
        if (!Array.isArray(data.clients)) throw new Error("Unable to load records. Please try again.");
        if (active) { setClients(data.clients); setError(""); }
      } catch (failure) {
        if (active) setError(failure.message || "Unable to load records. Please try again.");
      } finally { if (active) setLoading(false); }
    };
    const stop = watchVisibleRefresh(load, 3000);
    return () => { active = false; stop(); };
  }, [attempt]);
  const rows = useMemo(() => clients.filter((client) => client.status === "completed").map((client) => ({
    ...client,
    fullName: client.fullName || client.username || "—",
    managerName: client.assignedRm?.name || "—",
    completedLabel: formatCompletedAt(client.finalReport?.createdAt || client.onboarding?.approvedAt),
    statusLabel: "Completed",
  })), [clients]);
  const columns = useMemo(() => [
    { accessorKey: "fullName", header: "Client", meta: { showTitle: true } },
    { accessorKey: "managerName", header: "Investment Manager", meta: { showTitle: true } },
    { accessorKey: "completedLabel", header: "Completed at" },
    { accessorKey: "statusLabel", header: "Status", cell: () => <ClientStatusBadge status="completed" /> },
    { id: "actions", header: "Actions", cell: ({ row }) => <div className="management-row-actions">
      <button type="button" className="management-row-action is-info" onClick={() => onNavigate("submissions", row.original.profileId)} data-log-title={`View onboarded client information: ${row.original.profileId}`}><Icon name="eye" size={16} /><UiText text="View information" /></button>
      <button type="button" className="management-row-action is-neutral" onClick={() => onNavigate("documents", row.original.profileId)} data-log-title={`View onboarded client documents: ${row.original.profileId}`}><Icon name="file" size={16} /><UiText text="View docs" /></button>
      {row.original.finalReport?.id && <button type="button" className="management-row-action is-violet" onClick={() => setViewingReport(row.original)} aria-label={t("Final Onboarding Report")} title={t("Final Onboarding Report")} data-log-title={`View final onboarding report: ${row.original.profileId}`}><Icon name="file" size={16} /><UiText text="Report" /></button>}
    </div> },
  ], [onNavigate, t]);
  return <><GenericTable title="Records" description="Onboarded clients whose IM and compliance verification are complete."
    className="verification-table records-table" data={rows} columns={columns}
    filterableFields={["fullName", "managerName", "completedLabel", "statusLabel"]} loading={loading} disableRowModal
    filtersSlot={error && <div className="verification-load-error"><p role="alert"><UiText text={error} /></p><button type="button" className="management-row-action is-neutral" onClick={() => setAttempt((value) => value + 1)}><UiText text="Retry" /></button></div>} />
    {viewingReport && <FinalOnboardingReportModal user={user} client={viewingReport} mode="report" onClose={() => setViewingReport(null)} />}
  </>;
}

export default function RecordsPage({ onNavigate }) {
  const { user } = useUser();
  if (!["rm", "supervisor"].includes(user?.role)) return null;
  const identity = `${user.role}:${user.companyId || ""}:${user.id || user._id || ""}`;
  return <RecordsWorkspace key={identity} onNavigate={onNavigate} user={user} />;
}
