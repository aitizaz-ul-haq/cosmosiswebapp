"use client";

import { useEffect, useMemo, useState } from "react";
import { UiText } from "@/app/context/LanguageContext";
import { useUser } from "@/app/context/UserContext";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import GenericTable from "./GenericTable";
import { ClientStatusBadge } from "./clientStatusShared";
import Icon from "./modalkit/Icon";
import { formatCompletedAt } from "./submissions/PhaseRow";
import { verificationRequest } from "./verification/requests";
import OnboardingPortfolioModal from "./OnboardingPortfolioModal";
import OnboardingReportsModal from "./OnboardingReportsModal";
import "./styles/verification.css";

function RecordsWorkspace({ user }) {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [viewingPortfolio, setViewingPortfolio] = useState(null);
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
  useEffect(() => {
    if (!loading && viewingPortfolio && !rows.some((row) => row.profileId === viewingPortfolio.profileId)) setViewingPortfolio(null);
  }, [loading, rows, viewingPortfolio]);
  const columns = useMemo(() => [
    { accessorKey: "fullName", header: "Client", meta: { showTitle: true } },
    { accessorKey: "managerName", header: "Investment Manager", meta: { showTitle: true } },
    { accessorKey: "completedLabel", header: "Completed at" },
    { accessorKey: "statusLabel", header: "Status", cell: () => <ClientStatusBadge status="completed" /> },
    { id: "actions", header: "Actions", cell: ({ row }) => <div className="management-row-actions">
      <button type="button" className="management-row-action is-info" onClick={() => setViewingPortfolio({ ...row.original, initialSection: "information" })} data-log-title={`View onboarded client information: ${row.original.profileId}`}><Icon name="eye" size={16} /><UiText text="View information" /></button>
      <button type="button" className="management-row-action is-neutral" onClick={() => setViewingPortfolio({ ...row.original, initialSection: "documents" })} data-log-title={`View onboarded client documents: ${row.original.profileId}`}><Icon name="file" size={16} /><UiText text="View docs" /></button>
      <button type="button" className="management-row-action is-violet" onClick={() => setViewingReport(row.original)} data-onboarding-report-client={row.original.profileId} data-log-title={`View onboarding reports: ${row.original.profileId}`}><Icon name="file" size={16} /><UiText text="Reports" /></button>
      <button type="button" className="management-row-action is-violet" onClick={() => setViewingPortfolio(row.original)} data-portfolio-client={row.original.profileId} data-log-title={`View client portfolio: ${row.original.profileId}`}><Icon name="file" size={16} /><UiText text="Portfolio" /></button>
    </div> },
  ], []);
  return <><GenericTable title="Records" description="Onboarded clients whose IM and compliance verification are complete."
    className="verification-table records-table" data={rows} columns={columns}
    filterableFields={["fullName", "managerName", "completedLabel", "statusLabel"]} loading={loading} disableRowModal
    filtersSlot={error && <div className="verification-load-error"><p role="alert"><UiText text={error} /></p><button type="button" className="management-row-action is-neutral" onClick={() => setAttempt((value) => value + 1)}><UiText text="Retry" /></button></div>} />
    {viewingReport && <OnboardingReportsModal user={user} client={viewingReport} onClose={() => setViewingReport(null)} />}
    {viewingPortfolio && rows.some((row) => row.profileId === viewingPortfolio.profileId) && <OnboardingPortfolioModal client={viewingPortfolio} initialSection={viewingPortfolio.initialSection} onClose={() => setViewingPortfolio(null)} />}
  </>;
}

export default function RecordsPage() {
  const { user } = useUser();
  if (!["rm", "supervisor"].includes(user?.role)) return null;
  const identity = `${user.role}:${user.companyId || ""}:${user.id || user._id || ""}`;
  return <RecordsWorkspace key={identity} user={user} />;
}
