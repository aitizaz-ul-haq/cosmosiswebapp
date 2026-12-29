// Adapt scoped, server-recorded onboarding events to the shared notification UI.
// Source identity remains independent of timestamps so simultaneous phases never
// share a read receipt.
export function onboardingReportNotificationRows(events, tasks, role, translate = (text) => text) {
  const pending = new Map((tasks || []).map((task) => [task.completionId || task.id, task]));
  return (events || []).flatMap((event) => {
    const type = event.eventType || event.type;
    if (!["phase_completed", "phase_report_submitted"].includes(type)
      || typeof event.key !== "string" || !event.profileId || !event.eventDate
      || !Number.isFinite(new Date(event.eventDate).getTime())) return [];
    const task = pending.get(event.completionId);
    const phase = event.phase;
    const values = { client: event.clientName || "", phase, phaseName: event.phaseName || "", manager: event.managerName || "" };
    const submitted = type === "phase_report_submitted";
    const description = submitted
      ? translate("{manager} submitted the Phase {phase} completion report for {client}.", values)
      : role === "rm"
        ? translate("{client} completed Phase {phase} ({phaseName}). Submit your phase completion report for Compliance.", values)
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
      title: submitted ? translate("Phase completion report submitted") : translate("Phase {phase} completed", { phase }),
      description,
      tone: submitted ? "violet" : "green",
      icon: submitted ? "file" : "checkCircle",
      menu: "notifications",
      phaseTask: role === "rm" && event.canSubmit === true && task?.canSubmit !== false ? task || {
        id: event.completionId, completionId: event.completionId, profileId: event.profileId,
        clientName: event.clientName, phase, phaseName: event.phaseName, completedAt: event.eventDate, canSubmit: true,
      } : null,
    }];
  });
}
