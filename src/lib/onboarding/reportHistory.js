import { randomUUID } from "node:crypto";
import { ONBOARDING_PHASES, deriveOnboardingState, formsFromProfile } from "./contract";

export const REPORT_REMARKS_LIMIT = 10000;
export const reportId = (value) => String(value?._id || value || "");
export const reportDate = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : null;
export const validReportObjectId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
export const validReportRequestId = (value) => typeof value === "string" && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
export function validateReportRemarks(value) {
  if (typeof value !== "string" || !value.trim()) return { error: "Enter remarks for this report." };
  const remarks = value.trim();
  if (remarks.length > REPORT_REMARKS_LIMIT || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(remarks)) return { error: "Report remarks must be valid text of no more than 10,000 characters." };
  return { remarks };
}

export function assertReportHistoryCapacity(profile, additions) {
  const events = [...(profile.onboardingReportEvents || []), ...additions];
  if (events.length > 2000 || Buffer.byteLength(JSON.stringify(events), "utf8") > 4 * 1024 * 1024) {
    throw Object.assign(new Error("This client's report history needs archival before another report can be saved. Please contact your administrator."),
      { status: 413, code: "ONBOARDING_REPORT_HISTORY_FULL" });
  }
}

export function createOnboardingReportEvent({ type, actor, remarks = "", phase = null, completionId = "", revision = null, requestId = "", managerId = "", managerName = "", completedAt = null }, now = new Date()) {
  return { id: randomUUID(), type, authorId: actor?.id || null, authorName: actor?.fullName || actor?.username || "",
    authorRole: actor?.role || "", remarks, phase, phaseName: ONBOARDING_PHASES.find((entry) => entry.phase === phase)?.name || "",
    completionId, revision, requestId, createdAt: now, completedAt, managerId: managerId || null, managerName };
}

// Completion obligations are recorded in the same profile CAS as the validated
// answers. A changed phase receives a new identity while old reports stay intact.
export function phaseCompletionEvents(profile, prepared, actor, manager = null) {
  const before = formsFromProfile(profile);
  const events = ONBOARDING_PHASES.flatMap(({ phase }) => {
    const completedAt = reportDate(prepared.forms?.[String(phase)]?.completedAt);
    if (!completedAt || completedAt === reportDate(before[String(phase)]?.completedAt)
      || !prepared.onboarding?.completedSteps?.includes(phase)) return [];
    const event = createOnboardingReportEvent({ type: "phase_completed", actor, phase, completedAt: new Date(completedAt),
      revision: prepared.record.revision, managerId: reportId(profile.assignedToUserId), managerName: manager?.fullName || manager?.username || "" }, new Date(completedAt));
    event.completionId = event.id;
    return [event];
  });
  if (events.length) assertReportHistoryCapacity(profile, events);
  return events;
}

export function currentPhaseCompletions(profile) {
  const forms = formsFromProfile(profile), completed = new Set(deriveOnboardingState(profile).completedSteps);
  return (profile.onboardingReportEvents || []).filter((event) => event.type === "phase_completed"
    && completed.has(event.phase) && reportDate(event.completedAt) === reportDate(forms[String(event.phase)]?.completedAt));
}

export function pendingPhaseReports(profile, actor = {}, clientName = "") {
  const reported = new Set((profile.onboardingReportEvents || []).filter((event) => event.type === "phase_report").map((event) => event.completionId));
  const seen = new Set();
  return currentPhaseCompletions(profile).filter((event) => !reported.has(event.id) && !seen.has(event.id) && seen.add(event.id)).map((event) => ({
    id: event.id, completionId: event.id, profileId: reportId(profile._id), clientName,
    phase: event.phase, phaseName: event.phaseName, completedAt: reportDate(event.completedAt), revision: event.revision,
    canSubmit: actor.role === "rm" && reportId(profile.assignedToUserId) === actor.id && !["on_hold", "cancelled", "completed"].includes(profile.status),
  }));
}

function eventTitle(event) {
  if (event.type === "initial_submission") return event.authorRole === "rm" ? "Initial IM report" : "Initial Compliance Officer report";
  if (event.type === "compliance_under_review") return "Compliance under-review report";
  if (event.type === "compliance_approval") return "Compliance approval report";
  if (event.type === "phase_report") return `Phase ${event.phase} completion report`;
  return "Onboarding report";
}
const serializeEvent = (event, profileId) => ({ id: event.id, profileId, type: event.type, title: eventTitle(event),
  phase: event.phase || null, phaseName: event.phaseName || "", authorId: reportId(event.authorId), authorName: event.authorName || "",
  authorRole: event.authorRole, createdAt: reportDate(event.createdAt), remarks: event.remarks, revision: event.revision ?? null,
  completionId: event.completionId || null, completedAt: reportDate(event.completedAt) });

// Merge existing immutable records without fabricating missing past decisions.
// Verification copies embedded in final reports are deduplicated by original request.
export function onboardingReportHistory(profile, manualReports = []) {
  const profileId = reportId(profile._id), reports = [], seen = new Set();
  const add = (entry) => {
    if (!entry || !entry.createdAt || !entry.remarks?.trim() || !["rm", "supervisor"].includes(entry.authorRole) || seen.has(entry.id)) return;
    seen.add(entry.id); reports.push(entry);
  };
  for (const event of profile.onboardingReportEvents || []) if (event.type !== "phase_completed") add(serializeEvent(event, profileId));
  const hasInitial = (profile.onboardingReportEvents || []).some((entry) => entry.type === "initial_submission");
  if (!hasInitial && profile.rmRemarks?.trim() && profile.createdByNameSnapshot && reportDate(profile.createdAt) && validReportObjectId(reportId(profile.createdByUserId))) {
    // rmRemarks existed only on the manager's pending-client creation path.
    // Require the saved creator role when known; never borrow current assignee identity.
    const role = profile.createdByRoleSnapshot || "rm";
    if (role === "rm" || role === "supervisor") add({ id: `legacy-initial:${profileId}`, profileId, type: "initial_submission", title: role === "rm" ? "Initial IM report" : "Initial Compliance Officer report",
      authorId: reportId(profile.createdByUserId), authorName: profile.createdByNameSnapshot, authorRole: role,
      createdAt: reportDate(profile.createdAt), remarks: profile.rmRemarks, legacy: true, phase: null, phaseName: "" });
  }
  const imEntries = [...(profile.onboardingImVerificationHistory || []), profile.onboardingImVerification].filter(Boolean);
  const finalEntries = [...(profile.onboardingVerificationHistory || []), profile.onboardingVerification].filter(Boolean);
  for (const report of finalEntries) if (report.imVerification) imEntries.push(report.imVerification);
  for (const review of imEntries) if (review.requestId) add({ id: `im-verification:${review.requestId}`, profileId, type: "im_verification", title: "IM verification report",
    authorId: reportId(review.authorId), authorName: review.authorName || "", authorRole: "rm", remarks: review.remarks,
    createdAt: reportDate(review.verifiedAt), revision: review.revision, phase: null, phaseName: "" });
  for (const report of finalEntries) if (report.reportId) add({ id: `final-verification:${reportId(report.reportId)}`, profileId,
    type: report.imVerification ? "compliance_verification" : "legacy_verification", title: report.imVerification ? "Compliance verification report" : "Legacy final verification report",
    authorId: reportId(report.authorId), authorName: report.authorName || "", authorRole: report.imVerification ? "supervisor" : "rm",
    remarks: report.remarks, createdAt: reportDate(report.completedAt), revision: report.revision, finalReportId: reportId(report.reportId), phase: null, phaseName: "" });
  for (const report of manualReports) add({ id: `manual:${reportId(report._id || report.id)}`, profileId, type: "manual_report", title: "IM onboarding report",
    authorId: reportId(report.authorId), authorName: report.authorName || "", authorRole: "rm", remarks: report.remarks,
    createdAt: reportDate(report.createdAt), progress: report.progress, phases: report.phases || [], phase: null, phaseName: "" });
  return reports.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
}

export function onboardingPhaseNotifications(profile, actor, clientName = "", managerName = "") {
  const obligations = new Map(pendingPhaseReports(profile, actor, clientName).map((entry) => [entry.id, entry]));
  const events = (profile.onboardingReportEvents || []).filter((event) => event.type === "phase_completed"
    || (actor.role === "supervisor" && event.type === "phase_report"));
  const notifications = events.filter((event) => actor.role === "supervisor" || reportId(profile.assignedToUserId) === actor.id).map((event) => {
    const type = event.type === "phase_completed" ? "phase_completed" : "phase_report_submitted";
    const key = `onboarding:${type}:${event.id}`;
    return { id: key, key, type, eventType: type, profileId: reportId(profile._id), clientName, phase: event.phase, phaseName: event.phaseName,
      actorName: event.authorName || "", actorRole: event.authorRole || "",
      eventDate: reportDate(event.createdAt), managerName: event.managerName || (!event.managerId || reportId(event.managerId) === reportId(profile.assignedToUserId) ? managerName : ""),
      completionId: event.completionId || event.id, reportId: event.type === "phase_report" ? event.id : null,
      canSubmit: obligations.get(event.id)?.canSubmit === true, remarks: event.type === "phase_report" ? event.remarks : "" };
  }).filter((event) => event.eventDate);
  return actor.role === "rm" ? notifications.flatMap((event) => event.eventType === "phase_completed"
    ? [event, { ...event, id: `onboarding:phase_report_required:${event.completionId}`,
      key: `onboarding:phase_report_required:${event.completionId}`, type: "phase_report_required", eventType: "phase_report_required" }] : [event]) : notifications;
}
