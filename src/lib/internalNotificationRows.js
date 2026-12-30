const COPY = {
  prerequisite_reviewed: ["Prerequisite reviewed", "{client} reviewed {prerequisite}."],
  phase_started: ["Phase {phase} started", "{client} started Phase {phase} ({phaseName})."],
  subsection_completed: ["Subsection completed", "{client} completed Phase {phase}, subsection {section}: {sectionTitle}."],
  document_uploaded: ["Document uploaded", "{client} successfully uploaded {documentName} ({category})."],
  onboarding_submitted: ["Application submitted", "{client} submitted their onboarding application."],
  onboarding_amended: ["Submitted information amended", "{client} amended their submitted onboarding information. Fresh verification is required."],
  compliance_approval: ["Client registration approved", "{officer} approved {client}'s registration. Review the approval report."],
  compliance_under_review: ["Client moved under review", "{officer} moved {client} under review. Review the under-review report."],
  im_access_changed: ["IM access changed", "{officer} changed your access: {changes}."],
  team_member_added: ["Added to a team", "{officer} added you to {team}."],
  team_lead_assigned: ["Team leader role assigned", "{officer} assigned you as team leader of {team}."],
  team_removed: ["Removed from a team", "{officer} removed you from {team}."],
  team_lead_removed: ["Team leader role removed", "{officer} removed your team leader role in {team}."],
  team_updated: ["Team updated", "{officer} updated your team, {team}."],
};
const PERMISSIONS = { isActive: "Profile activation", submittedInformation: "Submitted information access",
  submittedDocuments: "Submitted documents access", downloadData: "Download submitted data", addClients: "Add clients" };

export function internalNotificationRows(events, translate = (value) => value) {
  return (events || []).flatMap((event) => {
    const copy = event.eventType === "internal" && COPY[event.type];
    if (!copy || !event.key || !event.eventDate || !Number.isFinite(new Date(event.eventDate).getTime())) return [];
    const details = event.details || {};
    const changes = (details.changes || []).map((change) => translate("{permission}: {state}", {
      permission: translate(PERMISSIONS[change.permission] || change.permission), state: translate(change.enabled ? "Enabled" : "Disabled"),
    })).join("; ");
    const values = { client: event.clientName || "", officer: event.actorName || translate("Compliance Officer"),
      prerequisite: translate(details.prerequisite === "charges" ? "Charges and Regulatory Information" : "Terms and Conditions"),
      phase: details.phase, phaseName: translate(details.phaseName || ""), section: Number(details.section) + 1,
      sectionTitle: translate(details.sectionTitle || ""), documentName: details.documentName || "", category: translate(details.category || "Unavailable"),
      team: details.teamName || "", changes };
    return [{ ...event, id: event.key, eventId: event.key, date: event.eventDate, title: translate(copy[0], values), description: translate(copy[1], values),
      userName: event.clientName || event.actorName || translate("Compliance Officer"), name: event.clientName || event.actorName || "",
      actorName: event.actorName || "", remarks: event.remarks || "", tone: event.type.startsWith("team_") ? "violet" : "green", icon: "file", menu: "notifications" }];
  });
}
