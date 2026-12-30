"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useDashboardNotifications } from "@/app/context/DashboardNotificationsContext";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import "./styles/dashboardnotifications.css";

function useNotificationAnchor() {
  const [position, setPosition] = useState({ top: 72, right: 24 });
  useEffect(() => {
    const header = document.querySelector(".dasboard-header-section");
    const account = header?.querySelector(".dashboard-account");
    const measure = () => setPosition({ top: Math.max(12, (header?.getBoundingClientRect().bottom || 60) + 10),
      right: Math.max(12, window.innerWidth - (account?.getBoundingClientRect().right || window.innerWidth - 24)) });
    measure();
    const observer = new ResizeObserver(measure);
    if (header) observer.observe(header);
    if (account) observer.observe(account);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  return position;
}

export function DashboardNotificationMenu({ onNavigate, onClose }) {
  const { notifications, loading, error, refresh, selectNotification } = useDashboardNotifications();
  const position = useNotificationAnchor();
  const open = (key) => { selectNotification(key); onNavigate?.("notifications"); onClose(); };
  return <div id="dashboard-notifications-popover" className="dashboard-notifications-popover dashboard-notification-menu" style={position}>
    <div className="dashboard-notification-menu-heading"><strong><UiText text="Notifications" /></strong>
      <span><UiText text="Unread notifications: {count}" values={{ count: notifications.filter((entry) => entry.status === "Unread").length }} /></span></div>
    {loading ? <p role="status"><UiText text="Checking notifications…" /></p>
      : error ? <div className="dashboard-notification-menu-error"><p role="alert"><UiText text={error} /></p><button type="button" onClick={refresh}><UiText text="Retry" /></button></div>
        : notifications.length ? <ul className="dashboard-notification-preview-list">{notifications.slice(0, 6).map((entry) => <li key={entry.key}>
          <button type="button" data-notification-preview={entry.key} className={entry.status === "Unread" ? "is-unread" : ""}
            onClick={() => open(entry.key)} data-log-title={`Open notification preview: ${entry.key}`}>
            <strong>{entry.title}</strong><span>{entry.description}</span>
          </button>
        </li>)}</ul> : <p role="status"><UiText text="No notifications yet." /></p>}
    <button type="button" className="dashboard-notification-view-all" onClick={() => { onNavigate?.("notifications"); onClose(); }}
      data-log-title="View all notifications"><UiText text="View all notifications" /></button>
  </div>;
}

function NotificationToast({ notification, onOpen, onDismiss }) {
  const { t } = useTranslation();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return undefined;
    const timer = window.setTimeout(() => onDismiss(notification.key), 8000);
    return () => window.clearTimeout(timer);
  }, [notification.key, onDismiss, paused]);
  return <div className="dashboard-notification-toast" data-notification-toast={notification.key}
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
    onFocusCapture={() => setPaused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }}>
    <button type="button" className="dashboard-notification-toast-open" onClick={() => onOpen(notification.key)}
      data-log-title={`Open notification toast: ${notification.key}`}><span>{notification.title}</span></button>
    <button type="button" className="dashboard-notification-toast-dismiss" aria-label={t("Dismiss notification")}
      onClick={() => onDismiss(notification.key)} data-log-title="Dismiss notification toast">×</button>
  </div>;
}

export function DashboardNotificationToasts({ onNavigate }) {
  const { t } = useTranslation();
  const { toasts, dismissToast, selectNotification } = useDashboardNotifications();
  const position = useNotificationAnchor();
  if (typeof document === "undefined" || !toasts.length) return null;
  const open = (key) => { dismissToast(key); selectNotification(key); onNavigate?.("notifications"); };
  return createPortal(<section className="dashboard-notification-toasts" style={position} aria-label={t("New notifications")}
    aria-live="polite" aria-relevant="additions text">
    {toasts.map((notification) => <NotificationToast key={notification.key} notification={notification} onOpen={open} onDismiss={dismissToast} />)}
  </section>, document.body);
}
