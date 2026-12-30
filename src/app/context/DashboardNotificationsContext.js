"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "./LanguageContext";
import { watchVisibleRefresh } from "@/lib/liveRefresh";
import { dashboardNotificationRows } from "@/lib/dashboardNotifications";

const EMPTY_DATA = { clients: [], notifications: [], pendingPhaseReports: [], reads: [] };
const NOOP = async () => {};
const DashboardNotificationsContext = createContext({ notifications: [], pendingPhaseReports: [], loading: false,
  error: "", refresh: NOOP, markRead: NOOP, readUpdates: {}, selectedKey: "", selectNotification: () => {},
  toasts: [], dismissToast: () => {} });

export const useDashboardNotifications = () => useContext(DashboardNotificationsContext);

export function DashboardNotificationsProvider({ user, children }) {
  const identity = `${user?.role}:${user?.companyId}:${user?.id || user?._id}`;
  return ["rm", "supervisor"].includes(user?.role)
    ? <NotificationSession key={identity} identity={identity} role={user.role}>{children}</NotificationSession>
    : <DashboardNotificationsContext.Provider value={{ notifications: [], pendingPhaseReports: [], loading: false,
      error: "", refresh: NOOP, markRead: NOOP, readUpdates: {}, selectedKey: "", selectNotification: () => {},
      toasts: [], dismissToast: () => {} }}>{children}</DashboardNotificationsContext.Provider>;
}

function NotificationSession({ identity, role, children }) {
  const { t: tUi } = useTranslation();
  const [data, setData] = useState(EMPTY_DATA), [readKeys, setReadKeys] = useState(() => new Set());
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [readUpdates, setReadUpdates] = useState({}), [selectedKey, setSelectedKey] = useState("");
  const [alerts, setAlerts] = useState([]);
  const active = useRef(false), requestVersion = useRef(0), pendingReads = useRef(new Map());
  const seen = useRef(new Set()), seeded = useRef(false), confirmedReads = useRef(new Set()), rowsRef = useRef([]);
  const dismissToast = useCallback((key) => setAlerts((current) => current.filter((entry) => entry !== key)), []);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const response = await fetch("/api/notifications", { credentials: "include", cache: "no-store" });
      const next = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(next.error || "Unable to load notifications. Please try again."), { status: response.status });
      if (![next.clients, next.notifications, next.pendingPhaseReports, next.reads].every(Array.isArray)) throw new Error("Unable to load notifications. Please try again.");
      if (!active.current || version !== requestVersion.current) return;
      const keys = dashboardNotificationRows(next, role).map((entry) => entry.key);
      const available = new Set(keys);
      const reads = new Set([...confirmedReads.current, ...next.reads.map((entry) => entry.key)]);
      for (const key of reads) confirmedReads.current.add(key);
      setReadUpdates((current) => {
        const nextUpdates = { ...current };
        for (const key of Object.keys(nextUpdates)) if (reads.has(key)) nextUpdates[key] = { pending: false, error: "", code: "" };
        return nextUpdates;
      });
      const additions = seeded.current ? keys.filter((key) => !seen.current.has(key) && !reads.has(key)) : [];
      for (const key of keys) seen.current.add(key);
      seeded.current = true;
      setAlerts((current) => [...current.filter((key) => available.has(key) && !reads.has(key)), ...additions]);
      setData(next); setReadKeys(reads); setError("");
    } catch (failure) {
      if (!active.current || version !== requestVersion.current) return;
      setError(failure.message || "Unable to load notifications. Please try again.");
      if ([401, 403].includes(failure.status)) { setData(EMPTY_DATA); setAlerts([]); setSelectedKey(""); }
    } finally { if (active.current && version === requestVersion.current) setLoading(false); }
  }, [role]);

  useEffect(() => {
    active.current = true;
    const pending = pendingReads.current;
    const stop = watchVisibleRefresh(refresh, 5000);
    return () => {
      active.current = false; requestVersion.current += 1; stop();
      pending.forEach((controller) => controller.abort()); pending.clear();
    };
  }, [identity, refresh]);

  const notifications = useMemo(() => dashboardNotificationRows(data, role, tUi)
    .map((entry) => ({ ...entry, status: readKeys.has(entry.key) ? "Read" : "Unread" })), [data, role, tUi, readKeys]);
  rowsRef.current = notifications;
  const markRead = useCallback(async (notification) => {
    if (!notification || confirmedReads.current.has(notification.key) || notification.status === "Read" || pendingReads.current.has(notification.key)) return;
    const key = notification.key, controller = new AbortController();
    pendingReads.current.set(key, controller);
    setReadUpdates((current) => ({ ...current, [key]: { pending: true, error: "", code: "" } }));
    try {
      const response = await fetch("/api/notification-reads", { method: "PATCH", credentials: "include", cache: "no-store",
        headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ profileId: notification.profileId, eventType: notification.eventType, eventDate: notification.date,
          ...(notification.eventId ? { eventId: notification.eventId } : {}) }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.read?.key !== key) throw Object.assign(new Error(result.error || "Unable to mark this notification as read. Please try again."), { code: result.code || "" });
      if (!active.current || controller.signal.aborted) return;
      confirmedReads.current.add(key); setReadKeys((current) => new Set(current).add(key)); dismissToast(key);
      setReadUpdates((current) => ({ ...current, [key]: { pending: false, error: "", code: "" } }));
    } catch (failure) {
      if (active.current && !controller.signal.aborted && !confirmedReads.current.has(key)) setReadUpdates((current) => ({ ...current,
        [key]: { pending: false, error: failure.message || "Unable to mark this notification as read. Please try again.", code: failure.code || "" } }));
    } finally { if (pendingReads.current.get(key) === controller) pendingReads.current.delete(key); }
  }, [dismissToast]);
  const selectNotification = useCallback((key) => {
    const notification = rowsRef.current.find((entry) => entry.key === key);
    setSelectedKey(notification?.key || "");
    if (notification) markRead(notification);
  }, [markRead]);
  const byKey = new Map(notifications.map((entry) => [entry.key, entry]));
  const toasts = [];
  for (const key of alerts) {
    const notification = byKey.get(key);
    if (notification && notification.status !== "Read") toasts.push(notification);
    if (toasts.length === 6) break;
  }
  return <DashboardNotificationsContext.Provider value={{ notifications, pendingPhaseReports: data.pendingPhaseReports,
    loading, error, refresh, markRead, readUpdates, selectedKey, selectNotification, toasts, dismissToast }}>
    {children}
  </DashboardNotificationsContext.Provider>;
}
