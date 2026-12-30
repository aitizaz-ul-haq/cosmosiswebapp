// Adapt scoped, server-recorded onboarding events to the shared notification UI.
// Source identity remains independent of timestamps so simultaneous phases never
// share a read receipt.
import { internalNotificationRows } from "@/lib/internalNotificationRows";

export function onboardingReportNotificationRows(events, tasks, role, translate = (text) => text) {
  const pending = new Map((tasks || []).map((task) => [task.completionId || task.id, task]));
  const reportPrompts = new Set((events || []).filter((event) => event.eventType === "phase_report_required").map((event) => event.completionId));
  return [...internalNotificationRows(events, translate), ...(events || []).flatMap((event) => {
    const type = event.eventType || event.type;
    if (!["phase_completed", "phase_report_submitted", "phase_report_required"].includes(type)
      || typeof event.key !== "string" || !event.profileId || !event.eventDate
      || !Number.isFinite(new Date(event.eventDate).getTime())) return [];
    const task = pending.get(event.completionId);
    const phase = event.phase;
    const values = { client: event.clientName || "", phase, phaseName: event.phaseName || "", manager: event.managerName || "" };
    const submitted = type === "phase_report_submitted";
    const required = type === "phase_report_required";
    const description = submitted
      ? translate("{manager} submitted the Phase {phase} completion report for {client}.", values)
      : required
        ? translate("{client} completed Phase {phase} ({phaseName}). Submit your phase completion report for Compliance.", values)
        : role === "rm" ? translate("{client} completed Phase {phase} ({phaseName}).", values)
        : translate("{client} completed Phase {phase} ({phaseName}) with {manager}. Review the phase report when the Investment Manager submits it.", values);
    return [{
      ...event,
      id: event.id || event.key,
      key: event.key,
      eventId: event.key,
      eventType: type,
      date: event.eventDate,
      userName: event.clientName || "",
      name: event.clientName || "",
      title: submitted ? translate("Phase completion report submitted") : required ? translate("Phase completion report required") : translate("Phase {phase} completed", { phase }),
      description,
      tone: submitted ? "violet" : "green",
      icon: submitted ? "file" : "checkCircle",
      menu: "notifications",
      phaseTask: role === "rm" && (required || (type === "phase_completed" && !reportPrompts.has(event.completionId)))
        && event.canSubmit === true && task?.canSubmit !== false ? task || {
        id: event.completionId, completionId: event.completionId, profileId: event.profileId,
        clientName: event.clientName, phase, phaseName: event.phaseName, completedAt: event.eventDate, canSubmit: true,
      } : null,
    }];
  })];
}
