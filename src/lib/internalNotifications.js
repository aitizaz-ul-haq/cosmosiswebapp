import User from "@/models/User";
import ClientProfile from "@/models/ClientProfile";
import Team from "@/models/Team";

const id = (value) => String(value?._id || value || "");
const date = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : null;
const text = (value, max = 300) => typeof value === "string" ? value.slice(0, max) : "";
const uuid = (value) => typeof value === "string" && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
const CLIENT_TYPES = new Set(["prerequisite_reviewed", "phase_started", "subsection_completed", "document_uploaded", "onboarding_submitted", "onboarding_amended"]);
const TEAM_TYPES = new Set(["team_member_added", "team_lead_assigned", "team_removed", "team_lead_removed", "team_updated"]);

function safeDetails(details = {}) {
  if (!details || typeof details !== "object" || Array.isArray(details)) details = {};
  const result = {};
  for (const key of ["phaseName", "sectionTitle", "prerequisite", "documentName", "category", "teamId", "teamName"]) {
    if (typeof details[key] === "string") result[key] = text(details[key]);
  }
  for (const key of ["phase", "section"]) if (Number.isSafeInteger(details[key])) result[key] = details[key];
  if (Array.isArray(details.changes)) result.changes = details.changes.filter((change) =>
    ["isActive", "submittedInformation", "submittedDocuments", "downloadData", "addClients"].includes(change?.permission)
    && typeof change.enabled === "boolean").map(({ permission, enabled }) => ({ permission, enabled }));
  return result;
}

export function internalNotificationDto(event, { profileId = null, clientName = "", reportId = null } = {}) {
  if (!uuid(event?.id) || !date(event.createdAt)) return null;
  const key = `internal:${event.type}:${event.id}`;
  return { id: key, key, eventId: key, eventType: "internal", type: event.type, eventDate: date(event.createdAt),
    profileId, clientName: text(event.clientName || clientName), actorName: text(event.actorName || event.authorName),
    actorRole: text(event.actorRole || event.authorRole), details: safeDetails(event.details),
    ...(reportId ? { reportId, remarks: text(event.remarks, 10000) } : {}) };
}

// Events live with their source mutation. Reads never need a second delivery
// write, and failed/retried business writes cannot create a phantom notification.
export async function readInternalNotifications(actor) {
  if (actor.role !== "rm") return [];
  const account = await User.findOne({ _id: actor.id, companyId: actor.companyId, role: "rm", isActive: { $ne: false } })
    .select("_id +internalNotificationEvents").lean();
  if (!account) return [];
  const [profiles, teams] = await Promise.all([
    ClientProfile.find({ companyId: actor.companyId, assignedToUserId: actor.id })
      .select("_id userId +internalNotificationEvents +onboardingReportEvents").lean(),
    Team.find({ companyId: actor.companyId, "internalNotificationEvents.recipientId": actor.id })
      .select("_id +internalNotificationEvents").lean(),
  ]);
  const people = profiles.length ? await User.find({ _id: { $in: profiles.map((profile) => profile.userId) }, companyId: actor.companyId, role: "client" })
    .select("_id fullName username").lean() : [];
  const names = new Map(people.map((person) => [id(person), person.fullName || person.username || ""]));
  const notifications = [];
  const append = (event, options) => { const dto = internalNotificationDto(event, options); if (dto) notifications.push(dto); };
  for (const event of account.internalNotificationEvents || []) {
    if (id(event.recipientId) === actor.id && event.type === "im_access_changed") append(event);
  }
  for (const profile of profiles) {
    const options = { profileId: id(profile), clientName: names.get(id(profile.userId)) || "Client" };
    for (const event of profile.internalNotificationEvents || []) {
      if (id(event.recipientId) === actor.id && CLIENT_TYPES.has(event.type)) append(event, options);
    }
    for (const event of profile.onboardingReportEvents || []) {
      if (["compliance_approval", "compliance_under_review"].includes(event.type)
        && ["supervisor", "superadmin"].includes(event.authorRole)) append(event, { ...options, reportId: event.id });
    }
  }
  for (const team of teams) for (const event of team.internalNotificationEvents || []) {
    if (id(event.recipientId) === actor.id && TEAM_TYPES.has(event.type)) append(event);
  }
  return [...new Map(notifications.map((event) => [event.key, event])).values()]
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.key.localeCompare(b.key));
}
