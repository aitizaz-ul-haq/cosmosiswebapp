import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import ClientProfile from "@/models/ClientProfile";
import ClientReport from "@/models/ClientReport";
import User from "@/models/User";
import { readInternalNotifications } from "@/lib/internalNotifications";
import {
  assertReportHistoryCapacity, createOnboardingReportEvent, currentPhaseCompletions, onboardingPhaseNotifications,
  onboardingReportHistory, pendingPhaseReports, reportId, validReportObjectId, validReportRequestId, validateReportRemarks,
} from "./reportHistory";

const PROFILE_FIELDS = "_id userId companyId assignedToUserId sharedWithUserIds status onboardingType onboarding documents.uploads accountHolders.isJoint rmRemarks createdAt createdByUserId createdByNameSnapshot createdByRoleSnapshot +onboardingForms +onboardingReportEvents +onboardingVerification +onboardingVerificationHistory +onboardingImVerification +onboardingImVerificationHistory";
export class ReportHistoryError extends Error {
  constructor(message, status = 400, code = "ONBOARDING_REPORT_INVALID_REQUEST") { super(message); this.status = status; this.code = code; }
}
const fail = (message, status, code) => { throw new ReportHistoryError(message, status, code); };
export async function reportHistoryActor(actor, write = false) {
  if (!actor) fail("Unauthorized", 401, "ONBOARDING_REPORT_UNAUTHORIZED");
  if (!(write ? actor.role === "rm" : ["rm", "supervisor"].includes(actor.role)) || !validReportObjectId(actor.id) || !validReportObjectId(actor.companyId)) fail("Forbidden", 403, "ONBOARDING_REPORT_FORBIDDEN");
  await connectToDatabase();
  const account = await User.findOne({ _id: actor.id, companyId: actor.companyId, role: actor.role, isActive: { $ne: false } }).select("_id fullName username role companyId").lean();
  if (!account) fail("Your account is unavailable.", 403, "ONBOARDING_REPORT_FORBIDDEN");
  return { id: actor.id.toLowerCase(), companyId: actor.companyId.toLowerCase(), role: actor.role, fullName: account.fullName || account.username || "" };
}
export const reportHistoryScope = (actor, profileId) => ({ companyId: actor.companyId, ...(profileId ? { _id: profileId } : {}),
  ...(actor.role === "rm" ? { $or: [{ assignedToUserId: actor.id }, { sharedWithUserIds: actor.id }] } : {}) });
async function peopleFor(profiles, companyId) {
  const ids = [...new Set(profiles.flatMap((profile) => [profile.userId, profile.assignedToUserId,
    ...(profile.onboardingReportEvents || []).map((event) => event.managerId)]).filter(Boolean).map(reportId))];
  const people = ids.length ? await User.find({ _id: { $in: ids }, companyId }).select("_id fullName username role isActive").lean() : [];
  return new Map(people.map((person) => [reportId(person._id), person]));
}
function clientDto(profile, people) {
  const person = people.get(reportId(profile.userId)), manager = people.get(reportId(profile.assignedToUserId));
  return { profileId: reportId(profile._id), fullName: person?.fullName || person?.username || "Client", status: profile.status,
    assignedToName: manager?.fullName || manager?.username || "", assignedToUserId: reportId(profile.assignedToUserId) };
}
export async function readOnboardingReportTasks(actor) {
  const account = await reportHistoryActor(actor);
  const profiles = await ClientProfile.find(reportHistoryScope(account)).select(PROFILE_FIELDS).lean();
  const people = await peopleFor(profiles, account.companyId);
  const tasks = [], notifications = [];
  for (const profile of profiles) {
    const client = clientDto(profile, people);
    tasks.push(...pendingPhaseReports(profile, account, client.fullName).filter((task) => task.canSubmit));
    notifications.push(...onboardingPhaseNotifications(profile, account, client.fullName, client.assignedToName));
  }
  notifications.push(...await readInternalNotifications(account));
  return { pendingPhaseReports: tasks.sort((left, right) => left.completedAt.localeCompare(right.completedAt)),
    notifications: notifications.sort((left, right) => right.eventDate.localeCompare(left.eventDate) || left.key.localeCompare(right.key)), serverTime: new Date().toISOString() };
}
export async function readOnboardingReportHistory(req) {
  const params = new URL(req.url).searchParams;
  if ([...params.keys()].some((key) => !["profileId", "tasks"].includes(key)) || (params.has("tasks") && params.get("tasks") !== "1")
    || (params.has("tasks") && params.has("profileId"))) fail("A valid client or task query is required.");
  if (params.get("tasks") === "1") return readOnboardingReportTasks(await verifyToken(req));
  const profileId = params.get("profileId");
  if (!validReportObjectId(profileId)) fail("A valid client profile is required.");
  const actor = await reportHistoryActor(await verifyToken(req));
  const profile = await ClientProfile.findOne(reportHistoryScope(actor, profileId.toLowerCase())).select(PROFILE_FIELDS).lean();
  if (!profile) fail("This client is unavailable.", 404, "ONBOARDING_REPORT_NOT_FOUND");
  const [manual, people] = await Promise.all([
    ClientReport.find({ companyId: actor.companyId, profileId: profile._id }).select("_id profileId authorId authorName remarks createdAt progress phases").lean(),
    peopleFor([profile], actor.companyId),
  ]);
  const client = clientDto(profile, people);
  return { client, reports: onboardingReportHistory(profile, manual), pendingPhaseReports: pendingPhaseReports(profile, actor, client.fullName), serverTime: new Date().toISOString() };
}
export function validatePhaseReportInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !["profileId", "completionId", "remarks", "requestId"].includes(key))) fail("Only the client, phase completion, remarks and request ID may be submitted.");
  if (!validReportObjectId(body.profileId) || !validReportRequestId(body.completionId) || !validReportRequestId(body.requestId)) fail("A valid client, phase completion and request ID are required.");
  const validated = validateReportRemarks(body.remarks);
  if (validated.error) fail(validated.error);
  return { profileId: body.profileId.toLowerCase(), completionId: body.completionId.toLowerCase(), requestId: body.requestId.toLowerCase(), remarks: validated.remarks };
}
export async function submitOnboardingPhaseReport(req, body) {
  const input = validatePhaseReportInput(body), actor = await reportHistoryActor(await verifyToken(req), true);
  const profile = await ClientProfile.findOne(reportHistoryScope(actor, input.profileId)).select(PROFILE_FIELDS).lean();
  if (!profile) fail("This client is unavailable.", 404, "ONBOARDING_REPORT_NOT_FOUND");
  if (reportId(profile.assignedToUserId) !== actor.id) fail("Only the assigned Investment Manager can submit this phase report.", 403, "ONBOARDING_REPORT_FORBIDDEN");
  const existingProfile = await ClientProfile.findOne({ companyId: actor.companyId,
    onboardingReportEvents: { $elemMatch: { type: "phase_report", authorId: actor.id, requestId: input.requestId } },
  }).select("_id +onboardingReportEvents").lean();
  if (existingProfile) {
    const event = existingProfile.onboardingReportEvents.find((entry) => entry.type === "phase_report" && reportId(entry.authorId) === actor.id && entry.requestId === input.requestId);
    if (reportId(existingProfile._id) !== input.profileId || event.completionId !== input.completionId || event.remarks !== input.remarks) fail("This request ID was already used for a different report.", 409, "ONBOARDING_REPORT_CONFLICT");
    return { created: false, body: { report: onboardingReportHistory({ ...profile, onboardingReportEvents: [event] })[0], serverTime: new Date().toISOString() } };
  }
  if (["on_hold", "cancelled", "completed"].includes(profile.status)) fail("This onboarding is not accepting phase reports.", 409, "ONBOARDING_REPORT_UNAVAILABLE");
  const completion = currentPhaseCompletions(profile).find((event) => event.id === input.completionId);
  if (!completion || (profile.onboardingReportEvents || []).some((event) => event.type === "phase_report" && event.completionId === input.completionId)) fail("This phase completion no longer needs a report. Reload the current tasks.", 409, "ONBOARDING_REPORT_CONFLICT");
  const event = createOnboardingReportEvent({ type: "phase_report", actor, remarks: input.remarks, phase: completion.phase, completionId: completion.id,
    revision: completion.revision, requestId: input.requestId, completedAt: completion.completedAt, managerId: actor.id, managerName: actor.fullName });
  assertReportHistoryCapacity(profile, [event]);
  await ClientProfile.init();
  const updated = await ClientProfile.findOneAndUpdate({ _id: profile._id, companyId: actor.companyId, assignedToUserId: actor.id, status: profile.status,
    "onboardingForms.revision": profile.onboardingForms?.revision || 0,
    $and: [
      { onboardingReportEvents: { $elemMatch: { id: completion.id, type: "phase_completed" } } },
      { onboardingReportEvents: { $not: { $elemMatch: { type: "phase_report", completionId: completion.id } } } },
      { onboardingReportEvents: { $not: { $elemMatch: { authorId: actor.id, requestId: input.requestId } } } },
    ],
  }, { $push: { onboardingReportEvents: event, onboardingReportRequestKeys: `${actor.id}:${input.requestId}` } }, { new: true, runValidators: true }).select(PROFILE_FIELDS).lean().catch((error) => {
    if (error.code === 11000) return null;
    throw error;
  });
  if (!updated) {
    // A lost/parallel identical save is successful; a different phase/author
    // decision cannot be overwritten by this retry.
    const current = await ClientProfile.findOne(reportHistoryScope(actor, input.profileId)).select(PROFILE_FIELDS).lean();
    const prior = current?.onboardingReportEvents?.find((entry) => entry.type === "phase_report" && reportId(entry.authorId) === actor.id && entry.requestId === input.requestId);
    if (prior && prior.completionId === input.completionId && prior.remarks === input.remarks) return { created: false, body: { report: onboardingReportHistory({ ...current, onboardingReportEvents: [prior] })[0], serverTime: new Date().toISOString() } };
    fail("This phase or its assignment changed. Reload the current tasks before submitting.", 409, "ONBOARDING_REPORT_CONFLICT");
  }
  return { created: true, body: { report: onboardingReportHistory({ ...updated, onboardingReportEvents: [event] })[0], serverTime: new Date().toISOString() } };
}
