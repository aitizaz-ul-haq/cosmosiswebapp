export const TEAM_ASSESSMENT_REMARKS_LIMIT = 5000;
export const isAssessmentObjectId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const isRequestId = (value) => typeof value === "string"
  && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);

function validateRemarks(input, allowed) {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some((key) => !allowed.includes(key))) {
    return { error: "Only the evaluation fields shown in the form may be submitted." };
  }
  if (typeof input.remarks !== "string" || !input.remarks.trim()) return { error: "Enter remarks for this assessment." };
  const remarks = input.remarks.trim();
  if (remarks.length > TEAM_ASSESSMENT_REMARKS_LIMIT) return { error: "Assessment remarks must be 5,000 characters or fewer." };
  if (!isRequestId(input.requestId)) return { error: "A valid assessment request ID is required." };
  return { value: { remarks, requestId: input.requestId.toLowerCase() } };
}

export function validateTeamAssessmentInput(input) {
  const parsed = validateRemarks(input, ["teamId", "memberId", "rating", "remarks", "requestId"]);
  if (parsed.error) return parsed;
  if (!isAssessmentObjectId(input.teamId) || !isAssessmentObjectId(input.memberId)) {
    return { error: "A valid team and Investment Manager are required." };
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return { error: "Choose an overall rating from 1 to 5." };
  }
  return { value: { ...parsed.value, teamId: input.teamId.toLowerCase(), memberId: input.memberId.toLowerCase(), rating: input.rating } };
}

export const validateComplianceRemarkInput = (input) => validateRemarks(input, ["remarks", "requestId"]);

export const sameTeamAssessmentRequest = (assessment, input) => String(assessment.teamId).toLowerCase() === input.teamId
  && String(assessment.memberId).toLowerCase() === input.memberId
  && assessment.rating === input.rating && assessment.remarks === input.remarks;

const dateString = (value) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

export function serializeTeamAssessment(assessment) {
  return {
    id: String(assessment._id || assessment.id),
    teamId: String(assessment.teamId),
    teamName: assessment.teamName,
    memberId: String(assessment.memberId),
    memberName: assessment.memberName,
    leaderId: String(assessment.leaderId),
    leaderName: assessment.leaderName,
    rating: assessment.rating,
    remarks: assessment.remarks,
    createdAt: dateString(assessment.createdAt),
    complianceRemarks: (assessment.complianceRemarks || []).map((note) => ({
      officerName: note.officerName, remarks: note.remarks, createdAt: dateString(note.createdAt),
    })),
  };
}
