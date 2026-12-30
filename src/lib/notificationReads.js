const EVENT_DATE_FIELDS = Object.freeze({
  created: "createdAt",
  submitted: "onboarding.submittedAt",
  approved: "onboarding.approvedAt",
});

export const ONBOARDING_NOTIFICATION_TYPES = Object.freeze(["phase_completed", "phase_report_submitted", "phase_report_required"]);
export const isOnboardingNotificationType = (value) => ONBOARDING_NOTIFICATION_TYPES.includes(value);

export const isNotificationObjectId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

// Include the source timestamp so another submission of the same client's
// application is a new notification, independent of an earlier read receipt.
export function notificationEventKey(profileId, eventType, eventDate) {
  if (!isNotificationObjectId(profileId) || typeof eventType !== "string" || !Object.prototype.hasOwnProperty.call(EVENT_DATE_FIELDS, eventType)) return null;
  if (!(eventDate instanceof Date) && typeof eventDate !== "string") return null;
  const date = new Date(eventDate);
  if (!Number.isFinite(date.getTime())) return null;
  return `${profileId.toLowerCase()}:${eventType}:${date.toISOString()}`;
}

export function notificationSourceDate(profile, eventType) {
  if (typeof eventType !== "string") return null;
  const field = EVENT_DATE_FIELDS[eventType];
  if (!Object.prototype.hasOwnProperty.call(EVENT_DATE_FIELDS, eventType)) return null;
  return field.split(".").reduce((value, part) => value?.[part], profile) ?? null;
}

export function validateNotificationReadInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some((field) => !["profileId", "eventType", "eventDate", "eventId"].includes(field))) return null;
  const { profileId, eventType, eventDate, eventId } = body;
  if (typeof eventDate !== "string" || eventDate.length !== 24) return null;
  if (eventType === "internal") {
    if (profileId !== undefined && profileId !== null && !isNotificationObjectId(profileId)) return null;
    if (typeof eventId !== "string" || eventId.length > 128
      || !/^internal:[a-z_]+:[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(eventId)) return null;
    const date = new Date(eventDate);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== eventDate) return null;
    return { profileId: profileId?.toLowerCase() || null, eventType, eventDate, eventId, key: eventId };
  }
  if (isOnboardingNotificationType(eventType)) {
    const prefix = `onboarding:${eventType}:`;
    if (!isNotificationObjectId(profileId) || typeof eventId !== "string" || eventId.length > 128
      || !eventId.startsWith(prefix) || !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(eventId.slice(prefix.length))) return null;
    const date = new Date(eventDate);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== eventDate) return null;
    return { profileId: profileId.toLowerCase(), eventType, eventDate, eventId, key: eventId };
  }
  if (eventId !== undefined) return null;
  const key = notificationEventKey(profileId, eventType, eventDate);
  if (!key || new Date(eventDate).toISOString() !== eventDate) return null;
  return { profileId: profileId.toLowerCase(), eventType, eventDate, key };
}

export function notificationClientScope(user, profileId) {
  return {
    ...(profileId ? { _id: profileId } : {}),
    companyId: user.companyId,
    ...(user.role === "rm" ? { $or: [{ assignedToUserId: user.id }, { sharedWithUserIds: user.id }] } : {}),
  };
}
