import { notificationEventKey } from "./notificationReads";
import { onboardingReportNotificationRows } from "./onboarding/reportNotifications";
import { clientEvents, formatDate } from "@/app/dashboard/components/dashboardshell/pages/dashboard/data";

const DASHBOARDS = { client: "Client dashboard", rm: "Investment Manager dashboard", supervisor: "Compliance Officer dashboard", superadmin: "Superadmin dashboard" };

export function dashboardNotificationRows(data, role, translate = (value) => value) {
  const source = data.notifications || [], clients = data.clients || [];
  const profiles = new Map(clients.map((client) => [String(client.profileId || client._id), client]));
  const events = [...clientEvents(clients).filter((event) => event.eventType !== "submitted"
    || !source.some((entry) => entry.type === "onboarding_submitted" && entry.profileId === event.profileId)),
  ...onboardingReportNotificationRows(source, data.pendingPhaseReports || [], role, translate)];
  const rows = events.flatMap((event) => {
    const key = event.key || notificationEventKey(event.profileId, event.eventType, event.date);
    if (!key || !Number.isFinite(new Date(event.date).getTime())) return [];
    const profile = profiles.get(event.profileId);
    // Legacy approval timestamps do not identify the original verifier's role.
    const senderRole = event.actorRole || (event.eventType === "phase_report_submitted" ? "rm"
      : ["submitted", "phase_completed", "phase_report_required"].includes(event.eventType) ? "client" : "");
    const senderName = event.actorName || (event.eventType === "created" ? profile?.createdByNameSnapshot
      : event.eventType === "phase_report_submitted" ? event.managerName : senderRole === "client" ? event.userName : "") || "";
    const roleCode = senderRole || (event.eventType === "created" ? profile?.createdByRoleSnapshot : "");
    return [{ ...event, key, date: new Date(event.date).toISOString(), dateLabel: formatDate(event.date, true),
      senderName, senderRole: roleCode || "", senderDashboard: DASHBOARDS[roleCode] || "Unavailable" }];
  });
  return [...new Map(rows.map((row) => [row.key, row])).values()]
    .sort((left, right) => new Date(right.date) - new Date(left.date) || left.key.localeCompare(right.key));
}
