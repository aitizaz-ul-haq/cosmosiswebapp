"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/context/UserContext";
import { getDashboardPageSize } from "@/lib/dashboardPagination";
import { getRoleLabel } from "@/lib/roles";
import { notificationEventKey } from "@/lib/notificationReads";
import { onboardingReportNotificationRows } from "@/lib/onboarding/reportNotifications";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import { useDashboardPageLoading } from "./loading/DashboardPageLoading";
import GenericTable from "./GenericTable";
import NotificationDetailsModal from "./NotificationDetailsModal";
import PhaseReportModal from "./PhaseReportModal";
import OnboardingReportsModal from "./OnboardingReportsModal";
import { ModalButton, StatusPill } from "./modalkit/ModalKit";
import ManagementTablePagination from "./pagecomponents/ManagementTablePagination";
import { DashboardHero, EmptyState, Icon, Panel } from "./dashboard/DashboardUI";
import { clientEvents, formatDate, relativeTime } from "./dashboard/data";
import "./styles/generictable.css";
import "./styles/notifications.css";

function StaffNotifications({ user }) {
  const { t: tUi } = useTranslation();
  const [clients, setClients] = useState([]);
  const [phaseEvents, setPhaseEvents] = useState([]);
  const [pendingPhaseReports, setPendingPhaseReports] = useState([]);
  const [phaseTask, setPhaseTask] = useState(null);
  const [reportClient, setReportClient] = useState(null);
  const [readKeys, setReadKeys] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [readUpdates, setReadUpdates] = useState({});
  const mounted = useRef(false);
  const requests = useRef(new Map());

  useEffect(() => {
    mounted.current = true;
    const pending = requests.current;
    return () => {
      mounted.current = false;
      pending.forEach((controller) => controller.abort());
      pending.clear();
    };
  }, []);

  useEffect(() => {
    let active = true;
    requests.current.forEach((request) => request.abort());
    requests.current.clear();
    setLoading(true);
    setLoadError("");
    setClients([]);
    setPhaseEvents([]);
    setPendingPhaseReports([]);
    setReadKeys(new Set());
    setReadUpdates({});
    setSelected(null);
    const load = async () => {
      try {
        const get = async (url) => {
          const response = await fetch(url, { credentials: "include", cache: "no-store" });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "Unable to load notifications. Please try again.");
          return data;
        };
        const [clientData, receiptData, phaseData] = await Promise.all([
          get("/api/clients"), get("/api/notification-reads"), get("/api/client-reports/onboarding?tasks=1"),
        ]);
        if (!Array.isArray(clientData.clients) || !Array.isArray(receiptData.reads)
          || !Array.isArray(phaseData.notifications) || !Array.isArray(phaseData.pendingPhaseReports)) throw new Error("Unable to load notifications. Please try again.");
        if (active) {
          setClients(clientData.clients);
          setPhaseEvents(phaseData.notifications);
          setPendingPhaseReports(phaseData.pendingPhaseReports);
          setReadKeys((previous) => new Set([...previous, ...receiptData.reads.map((read) => read?.key).filter((key) => typeof key === "string")]));
          setLoadError("");
        }
      } catch (error) {
        if (active && error?.name !== "AbortError") setLoadError(error?.message || "Unable to load notifications. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    };
    const stopRefresh = watchVisibleRefresh(load);
    return () => {
      // Let in-flight loads finish; inactive effects ignore their results.
      active = false;
      stopRefresh();
    };
  }, [loadVersion]);

  const notifications = useMemo(() => [
    ...clientEvents(clients), ...onboardingReportNotificationRows(phaseEvents, pendingPhaseReports, user.role, tUi),
  ].flatMap((event) => {
    const key = event.key || notificationEventKey(event.profileId, event.eventType, event.date);
    if (!key) return [];
    return [{ ...event, key, date: new Date(event.date).toISOString(), dateLabel: formatDate(event.date, true), status: readKeys.has(key) ? "Read" : "Unread" }];
  }).sort((left, right) => new Date(right.date) - new Date(left.date) || left.key.localeCompare(right.key)), [clients, phaseEvents, pendingPhaseReports, user.role, tUi, readKeys]);

  const filtered = useMemo(() => notifications.filter((notification) =>
    statusFilter === "all" || notification.status.toLowerCase() === statusFilter
  ), [notifications, statusFilter]);

  const markRead = useCallback(async (notification) => {
    if (readKeys.has(notification.key) || requests.current.has(notification.key)) return;
    const controller = new AbortController();
    requests.current.set(notification.key, controller);
    setReadUpdates((previous) => ({ ...previous, [notification.key]: { pending: true, error: "", code: "" } }));
    try {
      const response = await fetch("/api/notification-reads", {
        method: "PATCH",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ profileId: notification.profileId, eventType: notification.eventType, eventDate: notification.date,
          ...(notification.eventId ? { eventId: notification.eventId } : {}) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.read?.key !== notification.key) {
        const error = new Error(data.error || "Unable to mark this notification as read. Please try again.");
        error.code = data.code;
        throw error;
      }
      if (mounted.current && !controller.signal.aborted) {
        setReadKeys((previous) => new Set(previous).add(notification.key));
        setReadUpdates((previous) => ({ ...previous, [notification.key]: { pending: false, error: "", code: "" } }));
      }
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) setReadUpdates((previous) => ({ ...previous, [notification.key]: { pending: false, error: error.message, code: error.code || "" } }));
    } finally {
      if (requests.current.get(notification.key) === controller) requests.current.delete(notification.key);
    }
  }, [readKeys]);

  const openNotification = useCallback((notification) => {
    setSelected(notification);
    markRead(notification);
  }, [markRead]);
  const closeNotification = useCallback(() => setSelected(null), []);
  const openPhaseAction = useCallback((notification) => {
    markRead(notification);
    setSelected(null);
    if (notification.phaseTask) setPhaseTask(notification.phaseTask);
    else setReportClient({ profileId: notification.profileId, fullName: notification.userName, reportId: notification.reportId });
  }, [markRead]);
  const selectedUpdate = selected ? readUpdates[selected.key] : null;
  const selectedNotification = selected ? { ...selected, status: readKeys.has(selected.key) ? "Read" : "Unread", recipientName: user.fullName || user.username || getRoleLabel(user.role) } : null;
  const retryRead = () => {
    if (selectedUpdate?.code === "EVENT_CHANGED") {
      setSelected(null);
      setLoadVersion((version) => version + 1);
    } else if (selected) markRead(selected);
  };

  const columns = useMemo(() => [
    { accessorKey: "title", header: "Title", cell: ({ row }) => <span className={`notifications-title${row.original.status === "Unread" ? " is-unread" : ""}`} title={row.original.title}>{row.original.title}</span> },
    { accessorKey: "description", header: "Description", meta: { searchValue: (notification) => [notification.description, notification.userName, notification.username, notification.userEmail].join(" ") }, cell: ({ getValue }) => <span className="notifications-description" title={getValue()}>{getValue()}</span> },
    { accessorKey: "dateLabel", header: "Date", meta: { filterInputType: "search", searchValue: (notification) => `${notification.dateLabel} ${notification.date}` }, cell: ({ row }) => <time className="notifications-date" dateTime={row.original.date}>{row.original.dateLabel}</time> },
    { accessorKey: "status", header: "Status", cell: ({ getValue }) => <span className="notifications-status"><StatusPill tone={getValue() === "Read" ? "green" : "blue"}>{getValue()}</StatusPill></span> },
    { id: "actions", header: "Open", cell: ({ row }) => <div className="management-row-actions">
      <button type="button" className="management-row-action is-info" data-notification-key={row.original.key} data-log-title={`Open notification: ${row.original.title} for ${row.original.userName}`} aria-label={tUi("Open {value0} for {value1}", { value0: row.original.title.toLowerCase(), value1: row.original.userName })} onClick={() => openNotification(row.original)}><UiText text={"Open"} /></button>
      {row.original.eventId && <button type="button" className={`management-row-action ${row.original.phaseTask ? "is-edit" : "is-violet"}`} title={tUi(row.original.phaseTask ? "Submit phase completion report" : "View onboarding reports")} data-log-title={`Open phase report action: ${row.original.key}`} onClick={() => openPhaseAction(row.original)}><UiText text={row.original.phaseTask ? "Submit report" : "Reports"} /></button>}
    </div> },
  ], [openNotification, openPhaseAction, tUi]);

  return <>
    <GenericTable
      title="Notifications"
      description={user.role === "rm"
        ? "Review activity from your clients. Open a notification to see its details and mark it as read."
        : "Review client activity across your company. Open a notification to see its details and mark it as read."}
      className="notifications-table-page"
      data={filtered}
      columns={columns}
      loading={loading}
      disableRowModal
      matchAllSearchTerms
      resetPaginationKey={statusFilter}
      leadingFiltersSlot={
        <div className="notifications-filters">
          <label className="notifications-filter notifications-status-filter"><select aria-label={tUi("Filter notifications by read status")} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} data-log-title="Filter notification read status"><option value="all"><UiText text="All notifications" /></option><option value="unread">Unread</option><option value="read">Read</option></select></label>
        </div>
      }
      filtersSlot={loadError && <div className="notifications-load-error"><p role="alert">{loadError}</p><ModalButton icon="clock" onClick={() => setLoadVersion((version) => version + 1)} data-log-title="Retry loading notifications"><UiText text={"Retry"} /></ModalButton></div>}
    />
    {selectedNotification && <NotificationDetailsModal notification={selectedNotification} onClose={closeNotification} readError={selectedUpdate?.error || ""} markingRead={Boolean(selectedUpdate?.pending)} onRetryRead={retryRead}
      action={selectedNotification.eventId ? <ModalButton variant="primary" icon="file" onClick={() => openPhaseAction(selectedNotification)}><UiText text={selectedNotification.phaseTask ? "Submit phase completion report" : "View onboarding reports"} /></ModalButton> : null} />}
    {phaseTask && <PhaseReportModal task={phaseTask} onClose={() => setPhaseTask(null)} onSaved={() => {
      setPhaseTask(null); setSelected(null);
    }} />}
    {reportClient && <OnboardingReportsModal client={reportClient} user={user} initialReportId={reportClient.reportId} onClose={() => setReportClient(null)} />}
  </>;
}

const notificationColumns = [
  { accessorKey: "title", header: "Notification" },
  { accessorKey: "message", header: "Message" },
  { accessorKey: "companyName", header: "Company" },
  { accessorKey: "recipient", header: "Recipient" },
  { accessorKey: "createdDate", header: "Date" },
  { accessorKey: "status", header: "Status" },
];

function PlatformNotifications() {
  return (
    <GenericTable
      title="Notifications"
      description="View platform notifications and updates. Search and filter by notification, message, company, recipient, date, or status."
      data={[]}
      columns={notificationColumns}
      filterableFields={notificationColumns.map((column) => column.accessorKey)}
      disableRowModal
    />
  );
}

function ClientActivityNotifications({ user }) {
  const { t: tUi } = useTranslation();
  const router = useRouter();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = getDashboardPageSize(user.role);
  const paginate = user.role === "supervisor" || user.role === "rm";

  useDashboardPageLoading(loading);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      setClients([]);
      try {
        const response = await fetch("/api/clients", { credentials: "include", cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Failed to load client activity");
        if (active) setClients(data.clients || []);
      } catch (err) {
        if (active) {
          setClients([]);
          if (err?.name !== "AbortError") setError(err?.message || "Failed to load client activity");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [user]);

  const events = useMemo(() => error ? [] : clientEvents(clients), [clients, error]);
  const pageCount = Math.max(1, Math.ceil(events.length / pageSize));
  const currentIndex = Math.min(pageIndex, pageCount - 1);
  const visibleEvents = paginate ? events.slice(currentIndex * pageSize, (currentIndex + 1) * pageSize) : events;

  useEffect(() => {
    setPageIndex(0);
  }, [events, pageSize, user.id, user._id, user.companyId, user.role]);

  useEffect(() => {
    setPageIndex((previous) => Math.min(previous, pageCount - 1));
  }, [pageCount]);

  return (
    <div className="dashboard-page" aria-busy={loading}>
      <DashboardHero title="Notifications" subtitle={user.role === "supervisor" ? tUi("Recent client activity across your company.") : tUi("Recent activity from your clients.")} />
      {error && <div className="dsh-error" role="alert"><UiText text={error} /></div>}
      <Panel title="Client Activity" icon="bell">
        {!loading && visibleEvents.length > 0 && !error ? <ul className="dsh-list dsh-notification-list">{visibleEvents.map((event) => (
          <li className="dsh-list-row" key={event.id}>
            <span className={`dsh-list-icon dsh-tone--${event.tone}`}><Icon name={event.icon} size={21} /></span>
            <div className="dsh-list-copy"><strong>{event.title}</strong><span>{event.description}</span><span title={formatDate(event.date, true)}>{relativeTime(event.date)}</span></div>
            <button type="button" className="dsh-chevron" data-log-title={`Notifications: ${event.title} for ${event.name}`} aria-label={tUi("View {value0} for {value1}", { value0: event.title.toLowerCase(), value1: event.name })} onClick={() => router.push(`/dashboard?menu=${event.menu}`)}><Icon name="chevronRight" size={18} /></button>
          </li>
        ))}</ul> : <EmptyState>{loading ? <UiText text={"Loading client activity…"} /> : error ? <UiText text={"Client activity is unavailable."} /> : <UiText text={"No recent client activity."} />}</EmptyState>}
        {paginate && !loading && <ManagementTablePagination pagination={{ pageIndex: currentIndex, pageSize }} total={events.length} onPageChange={setPageIndex} />}
      </Panel>
    </div>
  );
}

export default function NotificationsPage() {
  const { user } = useUser();
  if (!user) return null;
  if (user.role === "superadmin") return <PlatformNotifications />;
  if (user.role === "supervisor" || user.role === "rm") return <StaffNotifications key={`${user.role}:${user.companyId}:${user.id || user._id}`} user={user} />;
  return <ClientActivityNotifications user={user} />;
}
