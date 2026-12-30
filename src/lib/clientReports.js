import { deriveOnboardingState } from "./onboarding/contract";

// Report completion comes from persisted validated subsections.
export const CLIENT_REPORT_PHASES = Object.freeze([
  Object.freeze({ id: 1, title: "Personal Details", weight: 20 }),
  Object.freeze({ id: 2, title: "Source of Wealth", weight: 15 }),
  Object.freeze({ id: 3, title: "Financial Profile", weight: 15 }),
  Object.freeze({ id: 4, title: "Risk Profile", weight: 15 }),
  Object.freeze({ id: 5, title: "Signature", weight: 15 }),
  Object.freeze({ id: 6, title: "Documentation Checklist", weight: 20 }),
]);

export const CLIENT_REPORT_REMARKS_LIMIT = 10000;
export const CLIENT_REPORT_STATUSES = Object.freeze(["ongoing", "on_hold", "cancelled", "awaiting_verification", "im_verification", "compliance_verification", "completed"]);
export const isReportClientEligible = (client) => CLIENT_REPORT_STATUSES.includes(client?.status);
export const isReportClientListed = (client) => isReportClientEligible(client) && client.status !== "completed";
const CLIENT_REPORT_LIST_STATUSES = CLIENT_REPORT_STATUSES.filter((status) => status !== "completed");
export const isClientReportObjectId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const isRequestId = (value) => typeof value === "string"
  && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);

export function validateClientReportInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some((key) => !["profileId", "remarks", "requestId"].includes(key))) {
    return { error: "Only a client, remarks and request ID may be submitted." };
  }
  if (!isClientReportObjectId(body.profileId)) return { error: "A valid client is required." };
  if (typeof body.remarks !== "string" || !body.remarks.trim()) return { error: "Enter remarks for this report." };
  const remarks = body.remarks.trim();
  if (remarks.length > CLIENT_REPORT_REMARKS_LIMIT) return { error: "Remarks must be 10,000 characters or fewer." };
  if (!isRequestId(body.requestId)) return { error: "A valid report request ID is required." };
  return { value: { profileId: body.profileId.toLowerCase(), remarks, requestId: body.requestId.toLowerCase() } };
}

export function clientReportScope(user, profileId) {
  return {
    companyId: user.companyId,
    status: { $in: [...(profileId ? CLIENT_REPORT_STATUSES : CLIENT_REPORT_LIST_STATUSES)] },
    ...(profileId ? { _id: profileId } : {}),
    ...(user.role === "rm" ? { $or: [{ assignedToUserId: user.id }, { sharedWithUserIds: user.id }] } : {}),
  };
}

export function clientReportSnapshot(profile) {
  const onboardingType = profile?.onboardingType || "individual";
  if (onboardingType !== "individual") return { onboardingType, progress: 0, phases: [] };
  const onboarding = deriveOnboardingState(profile);
  const allComplete = onboarding.status === "submitted";
  const completed = new Set((Array.isArray(onboarding.completedSteps) ? onboarding.completedSteps : [])
    .map(Number).filter((id) => Number.isInteger(id) && id >= 1 && id <= 6));
  const phases = CLIENT_REPORT_PHASES.map(({ id, title }) => ({ id, title, completed: allComplete || completed.has(id) }));
  const progress = onboarding.progress;
  return { onboardingType, progress, phases };
}

const dateString = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

export function serializeClientReport(report, authorEmail = "") {
  return {
    id: String(report._id || report.id),
    profileId: String(report.profileId),
    createdAt: dateString(report.createdAt),
    authorName: report.authorName,
    authorEmail: typeof authorEmail === "string" ? authorEmail.trim() : "",
    remarks: report.remarks,
    onboardingType: report.onboardingType,
    progress: report.progress,
    phases: (report.phases || []).map(({ id, title, completed }) => ({ id, title, completed })),
    clientName: report.clientName,
  };
}

export function serializeReportClient(profile, people, summary = {}) {
  const client = people.get(String(profile.userId));
  const manager = people.get(String(profile.assignedToUserId));
  return {
    profileId: String(profile._id),
    fullName: client?.fullName || client?.username || "Client",
    username: client?.username || "",
    email: client?.email || "",
    status: profile.status,
    assignedToName: manager?.fullName || manager?.username || "",
    assignedToEmail: manager?.role === "rm" && manager.isActive !== false ? manager.email?.trim() || "" : "",
    onboarding: deriveOnboardingState(profile),
    ...clientReportSnapshot(profile),
    reportCount: summary.reportCount || 0,
    latestReportAt: dateString(summary.latestReportAt),
  };
}

export const sameClientReportRequest = (report, input) => String(report.profileId).toLowerCase() === input.profileId
  && report.remarks === input.remarks;
