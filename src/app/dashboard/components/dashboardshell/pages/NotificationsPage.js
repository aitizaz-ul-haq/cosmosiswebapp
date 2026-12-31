"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/context/UserContext";
import { getDashboardPageSize } from "@/lib/dashboardPagination";
import { getRoleLabel } from "@/lib/roles";
import { useDashboardNotifications } from "@/app/context/DashboardNotificationsContext";
import { useDashboardPageLoading } from "./loading/DashboardPageLoading";
import GenericTable from "./GenericTable";
import PhaseReportModal from "./PhaseReportModal";
import OnboardingReportsModal from "./OnboardingReportsModal";
import { ModalButton, StatusPill } from "./modalkit/ModalKit";
import ManagementTablePagination from "./pagecomponents/ManagementTablePagination";
import ManagementTableToolbar from "./pagecomponents/ManagementTableToolbar";
import TablePageLayout from "./pagecomponents/TablePageLayout";
import { DashboardHero, EmptyState, Icon, Panel } from "./dashboard/DashboardUI";
import { clientEvents, formatDate, relativeTime } from "./dashboard/data";
import "./styles/generictable.css";
import "./styles/notifications.css";
import "./styles/notificationreader.css";

const NOTIFICATION_FILTER_COLUMNS = [
  { accessorKey: "title", header: "Title" },
  { accessorKey: "description", header: "Description" },
  { accessorKey: "dateLabel", header: "Date", meta: { filterInputType: "search" } },
  { accessorKey: "status", header: "Status" },
];
const NOTIFICATION_FILTER_FIELDS = NOTIFICATION_FILTER_COLUMNS.map((column) => column.accessorKey);
const NOTIFICATION_PERMISSION_LABELS = {
  isActive: "Profile activation", submittedInformation: "Submitted information access",
  submittedDocuments: "Submitted documents access", downloadData: "Download submitted data", addClients: "Add clients",
};

function notificationSubject(notification, user, translate) {
  return notification.profileId
    ? notification.clientName || notification.userName || notification.username || translate("Unavailable user")
    : user.fullName || user.username || translate(getRoleLabel(user.role));
}

function notificationSidebarSubject(notification, user, translate) {
  return user.role === "supervisor" && notification.senderRole === "rm"
    ? notification.senderName || notification.managerName || notificationSubject(notification, user, translate)
    : notificationSubject(notification, user, translate);
}

function notificationSenderBadge(notification) {
  const role = notification.senderRole || notification.actorRole;
  return { label: role === "rm" ? "IM" : getRoleLabel(role) || "Unavailable",
    designation: getRoleLabel(role) || "Unavailable",
    tone: role === "client" ? "green" : role === "supervisor" ? "violet" : role === "rm" ? "blue" : "slate" };
}

function notificationDetailRows(notification, translate) {
  const details = notification.details && typeof notification.details === "object" && !Array.isArray(notification.details) ? notification.details : {};
  const rows = [];
  const phase = details.phase || notification.phase;
  if (phase) rows.push(["Phase", translate("Phase {value0}", { value0: phase })]);
  const phaseName = details.phaseName || notification.phaseName;
  if (phaseName) rows.push(["Phase name", translate(phaseName)]);
  if (details.section !== undefined) rows.push(["Subsection", String(Number(details.section) + 1)]);
  if (details.sectionTitle) rows.push(["Subsection title", translate(details.sectionTitle)]);
  if (details.prerequisite) rows.push(["Prerequisite", translate(details.prerequisite === "charges" ? "Charges and Regulatory Information" : "Terms and Conditions")]);
  if (details.documentName) rows.push(["Document", details.documentName]);
  if (details.category) rows.push(["Category", translate(details.category)]);
  if (details.teamName) rows.push(["Team", details.teamName]);
  for (const change of details.changes || []) {
    rows.push([NOTIFICATION_PERMISSION_LABELS[change.permission] || change.permission, translate(change.enabled ? "Enabled" : "Disabled")]);
  }
  return rows;
}

function StaffNotifications({ user }) {
  const { t: tUi } = useTranslation();
  const { notifications, pendingPhaseReports, loading, error, refresh, markRead, readUpdates, selectedKey, selectNotification } = useDashboardNotifications();
  const [phaseTask, setPhaseTask] = useState(null);
  const [reportClient, setReportClient] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [filterField, setFilterField] = useState("all");
  const [filterValue, setFilterValue] = useState("");
  const listRef = useRef(null), detailRef = useRef(null), selectionFocusRef = useRef("");
  const titleId = useId(), listId = useId();

  const filtered = useMemo(() => {
    const terms = filterValue.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return notifications.filter((notification) => {
      if (statusFilter !== "all" && notification.status.toLowerCase() !== statusFilter) return false;
      if (!terms.length) return true;
      const fields = {
        title: notification.title, description: notification.description,
        dateLabel: notification.dateLabel, status: tUi(notification.status),
      };
      const values = filterField === "all" ? [...Object.values(fields), notification.date, notification.remarks,
        notification.userName, notification.clientName, notification.username, notification.userEmail,
        notificationSubject(notification, user, tUi), notification.senderName,
        notification.actorName, notification.managerName, tUi(getRoleLabel(notification.senderRole || notification.actorRole)),
        tUi(notificationSenderBadge(notification).label),
        ...notificationDetailRows(notification, tUi).flat(), typeof notification.details === "string" ? tUi(notification.details) : ""] : [fields[filterField]];
      return terms.every((term) => values.some((value) => String(value || "").toLocaleLowerCase().includes(term)));
    });
  }, [notifications, statusFilter, filterField, filterValue, user, tUi]);

  const selected = notifications.find((notification) => notification.key === selectedKey) || null;
  const selectedVisible = filtered.some((notification) => notification.key === selectedKey);
  const selectedUpdate = selected ? readUpdates[selected.key] : null;
  const detailRows = selected ? notificationDetailRows(selected, tUi) : [];
  const senderName = selected?.senderName || selected?.actorName || "";
  const senderRole = selected?.senderRole || selected?.actorRole;
  const recipientName = user.fullName || user.username || "";
  const tasks = user.role === "rm" ? pendingPhaseReports.filter((task) => task.canSubmit !== false) : [];

  useEffect(() => {
    if (detailRef.current) detailRef.current.scrollTop = 0;
  }, [selected?.key]);

  useEffect(() => {
    if (selectionFocusRef.current && !filtered.some((notification) => notification.key === selectionFocusRef.current)
      && document.activeElement === document.body) {
      detailRef.current?.focus({ preventScroll: true });
    }
    selectionFocusRef.current = "";
  }, [filtered]);

  useEffect(() => {
    if (loading) return;
    if (phaseTask && !pendingPhaseReports.some((task) => (task.completionId || task.id) === (phaseTask.completionId || phaseTask.id))) setPhaseTask(null);
    if (reportClient && !notifications.some((notification) => notification.profileId === reportClient.profileId)) setReportClient(null);
  }, [notifications, pendingPhaseReports, loading, phaseTask, reportClient]);

  const openNotification = useCallback((notification) => {
    selectionFocusRef.current = notification.key;
    selectNotification(notification.key);
  }, [selectNotification]);

  const openPhaseAction = useCallback((notification) => {
    markRead(notification);
    if (notification.phaseTask) setPhaseTask(notification.phaseTask);
    else setReportClient({ profileId: notification.profileId, fullName: notification.userName || notification.clientName, reportId: notification.reportId });
  }, [markRead]);

  const retryRead = () => {
    if (selectedUpdate?.code === "EVENT_CHANGED") {
      selectNotification("");
      refresh();
    } else if (selected) markRead(selected);
  };

  const navigateNotifications = (event, index) => {
    let next;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = filtered.length - 1;
    else if (event.key === "ArrowDown") next = Math.min(filtered.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else return;
    event.preventDefault();
    const notification = filtered[next];
    if (!notification) return;
    openNotification(notification);
    listRef.current?.querySelectorAll("button[data-notification-key]")[next]?.focus();
  };

  return <>
    <TablePageLayout title="Notifications" className="notifications-table-page notifications-reader-page" loading={loading}
      panelClassName="notification-reader-panel"
      description={user.role === "rm"
        ? "Review client activity and Compliance updates. Select a notification to read its full message."
        : "Review client activity across your company. Select a notification to read its full message."}>
      <ManagementTableToolbar title="Notifications" columns={NOTIFICATION_FILTER_COLUMNS} filterableFields={NOTIFICATION_FILTER_FIELDS}
        filterField={filterField} setFilterField={setFilterField} filterValue={filterValue} setFilterValue={setFilterValue}
        leadingFilters={<div className="notifications-filters">
          <label className="notifications-filter notifications-status-filter"><select aria-label={tUi("Filter notifications by read status")}
            value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} data-log-title="Filter notification read status">
            <option value="all"><UiText text="All notifications" /></option><option value="unread"><UiText text="Unread" /></option><option value="read"><UiText text="Read" /></option>
          </select></label>
        </div>}
        customFilters={<ModalButton icon="clock" onClick={refresh} disabled={loading} data-log-title="Refresh notifications"><UiText text="Refresh" /></ModalButton>} />
      {error && <div className="notifications-load-error"><p role="alert">{tUi(error)}</p>
        <ModalButton icon="clock" onClick={refresh} disabled={loading} data-log-title="Retry loading notifications"><UiText text="Retry" /></ModalButton>
      </div>}
      <div className="notification-reader" aria-busy={loading}>
        <aside className="notification-reader-sidebar" aria-labelledby={listId}>
          <div className="notification-reader-sidebar-header"><h2 id={listId}><UiText text="Notifications" /></h2>
            <span className="notification-reader-count" aria-label={tUi("{value0} notifications", { value0: filtered.length })}>{filtered.length}{filterValue.trim() || statusFilter !== "all" ? ` / ${notifications.length}` : ""}</span>
          </div>
          <ul ref={listRef} className="notification-reader-list" aria-label={tUi("Notifications")}>
            {filtered.map((notification, index) => {
              const active = notification.key === selectedKey;
              const sender = notificationSenderBadge(notification);
              const subject = notificationSidebarSubject(notification, user, tUi);
              const unread = notification.status === "Unread";
              return <li key={notification.key}><button type="button" data-notification-key={notification.key} aria-pressed={active}
                className={`notification-reader-item${active ? " is-selected" : ""}${notification.status === "Unread" ? " is-unread" : ""}`}
                tabIndex={active || (!selectedVisible && index === 0) ? 0 : -1}
                aria-label={`${tUi("Open {value0} for {value1}", { value0: notification.title, value1: subject })} · ${tUi(sender.designation)} · ${tUi(notification.status)}`}
                onClick={() => openNotification(notification)} onKeyDown={(event) => navigateNotifications(event, index)}
                data-log-title={`Open notification: ${notification.title} for ${notificationSubject(notification, user, tUi)}`}>
                <span className="notification-reader-item-heading"><span className="notification-reader-item-title">{notification.title}</span>
                  <span className={`notification-reader-read-icon${unread ? " is-unread" : " is-read"}`} role="img"
                    aria-label={tUi(notification.status)} title={tUi(notification.status)} data-read-status={notification.status}>
                    <Icon name={unread ? "mail" : "checkCircle"} size={15} />
                  </span>
                </span>
                <span className="notification-reader-item-meta" title={`${notification.dateLabel} · ${subject} · ${tUi(sender.designation)}`}>
                  <time dateTime={notification.date}>{notification.dateLabel}</time><span className="notification-reader-meta-divider" aria-hidden="true">·</span>
                  <span className="notification-reader-subject">{subject}</span>
                  <StatusPill className="notification-reader-sender-pill" tone={sender.tone} title={tUi(sender.designation)}>{tUi(sender.label)}</StatusPill>
                </span>
              </button></li>;
            })}
            {!filtered.length && <li className="notification-reader-list-empty" role="status"><UiText text={loading ? "Loading notifications…" : error && !notifications.length ? "Notifications are unavailable." : notifications.length ? "No notifications match your filters." : "No notifications yet."} /></li>}
          </ul>
          {tasks.length > 0 && <section className="notification-reader-pending">
            <h3><UiText text="Phase reports awaiting submission" /></h3>
            <ul>{tasks.map((task) => <li key={task.completionId || task.id}>
              <strong>{task.clientName}</strong><span><UiText text="Phase {value0}" values={{ value0: task.phase }} /> · <UiText text={task.phaseName} /></span>
              <ModalButton variant="primary" icon="file" onClick={() => setPhaseTask(task)} data-log-title={`Open required phase report: ${task.completionId || task.id}`}><UiText text="Submit report" /></ModalButton>
            </li>)}</ul>
          </section>}
        </aside>
        {selected ? <article ref={detailRef} className="notification-reader-detail" data-notification-detail={selected.key} aria-labelledby={titleId} tabIndex={0}>
          <header className="notification-reader-detail-header"><h2 id={titleId} className="notification-reader-title">{selected.title || tUi("Untitled notification")}</h2>
            <div className="notification-reader-heading-meta"><time dateTime={selected.date}>{selected.dateLabel}</time><StatusPill tone={selected.status === "Read" ? "green" : "blue"}>{selected.status}</StatusPill></div>
          </header>
          <p className="notification-reader-message">{selected.description || tUi("No description available.")}</p>
          {selected.remarks && <section className="notification-reader-remarks"><h3><UiText text="Remarks" /></h3><p>{selected.remarks}</p></section>}
          {(detailRows.length > 0 || typeof selected.details === "string") && <section className="notification-reader-details"><h3><UiText text="Details" /></h3>
            {typeof selected.details === "string" ? <p>{tUi(selected.details)}</p> : <dl>{detailRows.map(([label, value], index) => <div key={`${label}:${index}`}><dt><UiText text={label} /></dt><dd>{value}</dd></div>)}</dl>}
          </section>}
          <dl className="notification-reader-metadata">
            <div><dt><UiText text="Sender" /></dt><dd>{senderName || tUi(getRoleLabel(senderRole) || "Unavailable")}{senderName && senderRole && <span>{tUi(getRoleLabel(senderRole))}</span>}</dd></div>
            {selected.profileId && <div><dt><UiText text="Client" /></dt><dd>{notificationSubject(selected, user, tUi)}{selected.userEmail && <span>{selected.userEmail}</span>}</dd></div>}
            <div><dt><UiText text="Recipient" /></dt><dd>{recipientName || tUi(getRoleLabel(user.role) || "Unavailable")}{recipientName && user.role && <span>{tUi(getRoleLabel(user.role))}</span>}</dd></div>
          </dl>
          {selectedUpdate?.pending && <p className="notification-details-pending" role="status"><UiText text="Marking as read…" /></p>}
          {selectedUpdate?.error && <div className="notification-details-read-error"><p role="alert">{tUi(selectedUpdate.error)}</p>
            <ModalButton variant="primary" icon="clock" onClick={retryRead} disabled={selectedUpdate.pending} data-log-title="Retry marking notification as read"><UiText text="Retry" /></ModalButton>
          </div>}
          {(selected.phaseTask || selected.reportId || selected.eventType?.startsWith("phase_")) && <div className="notification-reader-actions">
            <ModalButton variant={selected.phaseTask ? "primary" : "violet"} icon="file" onClick={() => openPhaseAction(selected)}
              data-log-title={`Open phase report action: ${selected.key}`} title={tUi(selected.phaseTask ? "Submit phase completion report" : "View onboarding reports")}>
              <UiText text={selected.phaseTask ? "Submit report" : "Reports"} />
            </ModalButton>
          </div>}
        </article> : <div className="notification-reader-detail notification-reader-empty" role="status"><UiText text={loading ? "Loading notifications…" : error && !notifications.length ? "Notifications are unavailable." : notifications.length ? "Select a notification to read its full message." : "No notifications yet."} /></div>}
      </div>
    </TablePageLayout>
    {phaseTask && <PhaseReportModal task={phaseTask} onClose={() => setPhaseTask(null)} onSaved={() => { setPhaseTask(null); refresh(); }} />}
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
