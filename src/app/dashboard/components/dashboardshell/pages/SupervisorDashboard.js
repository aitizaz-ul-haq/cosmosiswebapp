"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/context/UserContext";
import { useDashboardPageLoading } from "./loading/DashboardPageLoading";
import { DashboardHero, StatCard, Panel, Icon, Badge, StackedBarChart, EmptyState, ActivityTable, Avatar } from "./dashboard/DashboardUI";
import { clientBars, clientCompleted, clientId, clientInProgress, clientName, clientUnderReview, filterClients, formatDate, managerClients, monthlyTrend, relativeTime, submissionRows, withinPeriod } from "./dashboard/data";
import { watchVisibleRefresh } from "@/lib/liveRefresh";

const quickActions = [
  { title: "Review Pending Approvals", menu: "approvals", icon: "checkCircle", tone: "green" },
  { title: "View Under Review Cases", menu: "underreview", icon: "search", tone: "violet" },
  { title: "View Onboarding Status", menu: "onboardingstatus", icon: "pie", tone: "violet" },
  { title: "Generate Report", menu: "reports", icon: "chart", tone: "violet" },
  { title: "Manage Investment Managers", menu: "rms", icon: "users", tone: "green" },
  { title: "Manage Teams", menu: "teams", icon: "team", tone: "violet" },
  { title: "Open Client Documents", menu: "documents", icon: "file", tone: "green" },
  { title: "Open IM Attachments", menu: "imattachments", icon: "imattachments", tone: "violet" },
];

export default function SupervisorDashboard() {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const router = useRouter();
  const [clients, setClients] = useState([]);
  const [managers, setManagers] = useState([]);
  const [rmCount, setRmCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [teams, setTeams] = useState([]);
  const [documentClients, setDocumentClients] = useState([]);
  const [available, setAvailable] = useState({ clients: false, managers: false, teams: false, documents: false });
  const [progressFilter, setProgressFilter] = useState("all");
  const [performancePeriod, setPerformancePeriod] = useState("this_month");

  useDashboardPageLoading(loading);

  useEffect(() => {
    if (!user?.companyId) {
      setLoading(false);
      setError("A company is required to load your dashboard.");
      return;
    }
    let active = true;
    setLoading(true);
    const load = async () => {
      setError("");
      const options = { credentials: "include", cache: "no-store" };
      const company = encodeURIComponent(typeof user.companyId === "object" ? user.companyId._id : user.companyId);
      try {
        const requests = await Promise.allSettled([
          fetch("/api/clients", options).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Failed to load clients");
            return data.clients || [];
          }),
          fetch(`/api/users?role=rm&companyId=${company}`, options).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Failed to load investment managers");
            return data.users || [];
          }),
          fetch(`/api/users?role=rm&companyId=${company}&count=true`, options).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Failed to load investment manager count");
            return data.count || 0;
          }),
          fetch("/api/teams", options).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Failed to load teams");
            return data.teams || [];
          }),
          fetch("/api/client-documents", options).then(async (response) => {
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Failed to load client documents");
            return data.clients || [];
          }),
        ]);
        if (!active) return;
        const [clientResult, managerResult, countResult, teamResult, documentResult] = requests;
        setAvailable({ clients: clientResult.status === "fulfilled", managers: countResult.status === "fulfilled" || managerResult.status === "fulfilled", teams: teamResult.status === "fulfilled", documents: documentResult.status === "fulfilled" });
        if (teamResult.status === "fulfilled") setTeams(teamResult.value);
        if (documentResult.status === "fulfilled") setDocumentClients(documentResult.value);
        if (clientResult.status === "fulfilled") setClients(clientResult.value);
        if (managerResult.status === "fulfilled") setManagers(managerResult.value);
        if (countResult.status === "fulfilled") setRmCount(countResult.value);
        else if (managerResult.status === "fulfilled") setRmCount(managerResult.value.length);
        const failure = requests.find((request) => request.status === "rejected");
        if (failure) setError(failure.reason?.message || "Some dashboard data could not be loaded");
      } catch (err) {
        if (active && err?.name !== "AbortError") setError(err?.message || "Failed to load dashboard data");
      } finally {
        if (active) setLoading(false);
      }
    };
    const stop = watchVisibleRefresh(load, 3000);
    return () => { active = false; stop(); };
  }, [user]);

  const navigate = (menu) => router.push(`/dashboard?menu=${menu}`);
  const viewAll = (menu, label = "View all") => <button type="button" className="dsh-text-action" data-log-title={`Dashboard: ${label} ${menu}`} onClick={() => navigate(menu)}><UiText text={label} /></button>;
  const completed = clients.filter(clientCompleted);
  const inProgress = clients.filter(clientInProgress);
  const activeClients = clients.filter((client) => !["cancelled", "on_hold"].includes(client.status));
  const activeClientTrend = monthlyTrend(activeClients.map((client) => client.createdAt));
  const completedTrend = monthlyTrend(completed.map((client) => client.onboarding?.approvedAt));
  const pending = useMemo(() => clients.filter((client) => client.status === "approval_pending").sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), [clients]);
  const underReview = useMemo(() => clients.filter(clientUnderReview).sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)), [clients]);
  const submissions = useMemo(() => submissionRows(clients.filter((client) => client.status !== "completed")), [clients]);
  const progressClients = filterClients(clients, progressFilter);
  const value = (count, isAvailable = available.clients) => loading ? "…" : isAvailable ? count : "—";
  const documentCount = documentClients.reduce((total, client) => total + (Number(client.documentCount) || 0), 0);
  const clientsWithDocuments = documentClients.filter((client) => Number(client.documentCount) > 0).length;
  const performanceRows = useMemo(() => managers.map((manager) => {
    const assigned = managerClients(clients, manager);
    return {
      id: String(manager._id || manager.id),
      name: manager.fullName || manager.username || "Investment Manager",
      total: assigned.length,
      clients: assigned.filter((client) => withinPeriod(client.createdAt, performancePeriod)).length,
      completed: assigned.filter((client) => clientCompleted(client) && withinPeriod(client.onboarding?.approvedAt, performancePeriod)).length,
      inProgress: assigned.filter((client) => clientInProgress(client) && withinPeriod(client.createdAt, performancePeriod)).length,
    };
  }), [clients, managers, performancePeriod]);

  return (
    <div className="dashboard-page dsh-page--supervisor" aria-busy={loading}>
      <DashboardHero title="Compliance Officer Dashboard" subtitle="Monitor your team, review client onboarding progress, and manage approvals." tagline={<><UiText text={"Efficient Oversight."} /><br /><UiText text={"Successful Onboardings."} /></>} />
      {error && <div className="dsh-error" role="alert"><UiText text={error} /></div>}
      <div className="dsh-stats">
        <StatCard label="Investment Managers" value={value(rmCount, available.managers)} icon="users" tone="violet" description="Across your team" />
        <StatCard label="Active Clients" value={value(activeClients.length)} icon="users" tone="green" trend={activeClientTrend} description={activeClientTrend == null ? tUi("Across your company") : tUi("vs last month")} />
        <StatCard label="Completed Onboardings" value={value(completed.length)} icon="check" tone="green" trend={completedTrend} description={completedTrend == null ? tUi("Approved applications") : tUi("vs last month")} />
        <StatCard label="In-Progress Onboardings" value={value(inProgress.length)} icon="file" tone="slate" description="Currently onboarding" />
      </div>

      <Panel title="Quick Actions" icon="lightning" className="dsh-quick-panel">
        <div className="dsh-quick-row">{quickActions.map((action) => <button type="button" key={action.title} className={`dsh-quick dsh-tone--${action.tone}`} data-log-title={`Quick action: ${action.title}`} onClick={() => navigate(action.menu)}><span className="dsh-quick-icon"><Icon name={action.icon} size={24} /></span><strong><UiText text={action.title} /></strong></button>)}</div>
      </Panel>

      <div className="dsh-row-top dsh-grid dsh-grid--supervisor">
        <Panel title="Onboarding Progress by Client" icon="chart" action={<select className="dsh-select" aria-label={tUi("Filter onboarding progress by client")} value={progressFilter} onChange={(event) => setProgressFilter(event.target.value)}><option value="all"><UiText text="All Clients" /></option><option value="in_progress">In Progress</option><option value="completed">Completed</option><option value="under_review">Under Review</option></select>}>
          {progressClients.length ? <StackedBarChart bars={clientBars(progressClients)} max={6} /> : <EmptyState>{loading ? <UiText text={"Loading onboarding progress…"} /> : <UiText text={"No clients match this filter."} />}</EmptyState>}
        </Panel>
        <Panel title="Pending Approvals" icon="clock" action={viewAll("approvals")}>
          {pending.length ? <ul className="dsh-list dsh-approval-list">{pending.slice(0, 5).map((client) => <li className="dsh-list-row dsh-approval-row" key={clientId(client)}><span className="dsh-list-icon dsh-tone--slate"><Icon name="file" size={19} /></span><div className="dsh-list-copy"><strong>{clientName(client)}</strong><span>{client.companyName || "Client onboarding"}</span></div><div className="dsh-list-meta"><span>{relativeTime(client.createdAt)}</span><span><UiText text={"Client Approval"} /></span></div><button type="button" className="dsh-inline-action" data-log-title={`Dashboard: Review client ${clientName(client)}`} onClick={() => navigate("approvals")} aria-label={tUi("Review {value0}", { value0: clientName(client) })}><UiText text={"Review"} /></button></li>)}</ul> : <EmptyState>{loading ? <UiText text={"Loading pending approvals…"} /> : <UiText text={"No approvals are waiting for review."} />}</EmptyState>}
        </Panel>
        <Panel title="Under Review" icon="search" action={viewAll("underreview")}>
          {underReview.length ? <ul className="dsh-list dsh-approval-list">{underReview.slice(0, 5).map((client) => <li className="dsh-list-row dsh-approval-row" key={clientId(client)}><span className="dsh-list-icon dsh-tone--violet"><Icon name="search" size={19} /></span><div className="dsh-list-copy"><strong>{clientName(client)}</strong><span>{client.companyName || "Client onboarding"}</span></div><div className="dsh-list-meta"><span>{relativeTime(client.updatedAt || client.createdAt)}</span></div><button type="button" className="dsh-inline-action" data-log-title={`Dashboard: Open under review case ${clientName(client)}`} onClick={() => navigate("underreview")} aria-label={tUi("Review {value0}", { value0: clientName(client) })}><UiText text={"Review"} /></button></li>)}</ul> : <EmptyState>{loading ? <UiText text={"Loading under review cases…"} /> : <UiText text={"No cases are currently under review."} />}</EmptyState>}
        </Panel>
      </div>

      <div className="dsh-row-bottom dsh-grid dsh-grid--supervisor-bottom">
        <Panel title="Recent Client Information" icon="file" action={viewAll("submissions", "View client information")}>
          <ActivityTable columns={[{ key: "date", label: "Date & Time", render: (date) => formatDate(date, true) }, { key: "name", label: "Client Name" }, { key: "company", label: "Company" }, { key: "manager", label: "Assigned Investment Manager" }, { key: "stage", label: "Stage" }, { key: "status", label: "Status", render: (status, row) => <Badge tone={row.tone}>{status}</Badge> }]} rows={submissions.slice(0, 5)} emptyMessage={loading ? "Loading submitted information…" : "No applications have been submitted yet."} />
        </Panel>
        <Panel title="Investment Manager Performance" icon="users" action={<select className="dsh-select" aria-label={tUi("Investment manager performance period")} value={performancePeriod} onChange={(event) => setPerformancePeriod(event.target.value)}><option value="this_month"><UiText text="This Month" /></option><option value="last_month"><UiText text="Last Month" /></option><option value="all"><UiText text="All Time" /></option></select>}>
          <div className="dsh-performance-table"><ActivityTable columns={[{ key: "name", label: "Investment Manager", render: (name, row, index) => <div className="dsh-manager-cell"><Avatar name={name} tone={index % 2 ? "violet" : "green"} /><div><strong>{name}</strong><span>{row.total}<UiText text={" client"} />{row.total === 1 ? "" : "s"}</span></div></div> }, { key: "clients", label: "Clients", render: (count) => <strong className="dsh-performance-number">{count}</strong> }, { key: "completed", label: "Completed", render: (count) => <strong className="dsh-performance-number">{count}</strong> }, { key: "inProgress", label: "In Progress", render: (count) => <strong className="dsh-performance-number">{count}</strong> }]} rows={performanceRows} emptyMessage={loading ? "Loading investment managers…" : "No investment managers have been added yet."} /></div>
        </Panel>
      </div>

      <div className="dsh-grid dsh-grid--supervisor-sections">
        <Panel title="Teams" icon="team" action={viewAll("teams")}>
          {teams.length ? <ul className="dsh-list dsh-team-list">{teams.slice(0, 4).map((team) => {
            const memberCount = team.members?.length ?? team.memberUserIds?.length ?? 0;
            const leader = team.leader?.fullName || team.leader?.username;
            return <li className="dsh-list-row" key={String(team._id || team.id || team.name)}><span className="dsh-list-icon dsh-tone--violet"><Icon name="users" size={19} /></span><div className="dsh-list-copy"><strong>{team.name}</strong>{leader && <span>{tUi("Led by {value0}", { value0: leader })}</span>}</div><div className="dsh-list-meta"><span>{tUi(memberCount === 1 ? "{value0} member" : "{value0} members", { value0: memberCount })}</span></div></li>;
          })}</ul> : <EmptyState icon="users">{loading ? <UiText text={"Loading teams…"} /> : <UiText text={"No teams have been created yet."} />}</EmptyState>}
        </Panel>
        <Panel title="Client Documents" icon="file" action={viewAll("documents")}>
          <div className="dsh-figures">
            <div className="dsh-figure"><strong>{value(documentCount, available.documents)}</strong><span><UiText text={"Documents uploaded"} /></span></div>
            <div className="dsh-figure"><strong>{value(clientsWithDocuments, available.documents)}</strong><span><UiText text={"Clients with documents"} /></span></div>
          </div>
          <button type="button" className="dsh-report-button dsh-section-button" data-log-title="Dashboard: Open Client Documents" onClick={() => navigate("documents")}><UiText text={"Open Client Documents"} /></button>
        </Panel>
        <Panel title="IM Attachments" icon="imattachments" action={viewAll("imattachments")}>
          <EmptyState icon="imattachments">{"Attachments added by Investment Managers will appear here."}</EmptyState>
        </Panel>
      </div>
    </div>
  );
}
