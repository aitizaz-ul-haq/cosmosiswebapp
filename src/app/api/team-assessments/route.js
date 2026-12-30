import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import {
  isAssessmentObjectId, sameTeamAssessmentRequest, serializeTeamAssessment,
  validateComplianceRemarkInput, validateTeamAssessmentInput,
} from "@/lib/teamAssessments";
import Team from "@/models/Team";
import TeamAssessment from "@/models/TeamAssessment";
import User from "@/models/User";

export const dynamic = "force-dynamic";
const ASSESSMENT_FIELDS = "_id companyId teamId teamName memberId memberName leaderId leaderName requestId rating remarks createdAt complianceRemarks";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function authorize(req, role) {
  const actor = await verifyToken(req);
  if (!actor) return { response: json({ error: "Unauthorized" }, 401) };
  if (!(role ? actor.role === role : ["rm", "supervisor"].includes(actor.role))
    || !isAssessmentObjectId(actor.id) || !isAssessmentObjectId(actor.companyId)) {
    return { response: json({ error: "Forbidden" }, 403) };
  }
  return { user: { id: actor.id.toLowerCase(), companyId: actor.companyId.toLowerCase(), role: actor.role } };
}

function activeActor(user) {
  return User.findOne({ _id: user.id, companyId: user.companyId, role: user.role, isActive: { $ne: false } })
    .select("fullName username").lean();
}

const nameFor = (user, fallback) => user.fullName?.trim() || user.username?.trim() || fallback;
const conflict = () => json({ error: "This request ID was already used for a different assessment or remark." }, 409);
function failure(error) {
  console.error("Team assessment request failed:", error?.name || "Unknown error");
  return json({ error: "Unable to save or load team assessments. Please try again." }, 500);
}

export async function GET(req) {
  const auth = await authorize(req);
  if (auth.response) return auth.response;
  const params = new URL(req.url).searchParams;
  const teamId = params.get("teamId"), memberId = params.get("memberId");
  if ((!teamId && !memberId) || [...params.keys()].some((key) => !["teamId", "memberId"].includes(key))
    || (params.has("teamId") && (!isAssessmentObjectId(teamId) || params.getAll("teamId").length !== 1))
    || (params.has("memberId") && (!isAssessmentObjectId(memberId) || params.getAll("memberId").length !== 1))) {
    return json({ error: "A valid team or Investment Manager is required to load assessments." }, 400);
  }
  try {
    await connectToDatabase();
    if (!await activeActor(auth.user)) return json({ error: "Forbidden" }, 403);
    // Historical access follows authorship, so a later team change never exposes peer records.
    const scope = {
      companyId: auth.user.companyId,
      ...(teamId ? { teamId: teamId.toLowerCase() } : {}),
      ...(memberId ? { memberId: memberId.toLowerCase() } : {}),
      ...(auth.user.role === "rm" ? { leaderId: auth.user.id } : {}),
    };
    const assessments = await TeamAssessment.find(scope).select(ASSESSMENT_FIELDS).sort({ createdAt: -1, _id: -1 }).lean();
    return json({ assessments: assessments.map(serializeTeamAssessment) });
  } catch (error) { return failure(error); }
}

export async function POST(req) {
  const auth = await authorize(req, "rm");
  if (auth.response) return auth.response;
  const input = validateTeamAssessmentInput(await req.json().catch(() => null));
  if (input.error) return json({ error: input.error }, 400);
  const value = input.value;
  try {
    await connectToDatabase();
    const actor = await activeActor(auth.user);
    if (!actor) return json({ error: "Forbidden" }, 403);
    const requestScope = { companyId: auth.user.companyId, leaderId: auth.user.id, requestId: value.requestId };
    const existing = await TeamAssessment.findOne(requestScope).select(ASSESSMENT_FIELDS).lean();
    if (existing) return sameTeamAssessmentRequest(existing, value) ? json({ assessment: serializeTeamAssessment(existing) }) : conflict();
    if (value.memberId === auth.user.id) return json({ error: "Team leaders cannot evaluate themselves." }, 403);
    const team = await Team.findOne({
      _id: value.teamId, companyId: auth.user.companyId, deletedAt: null, leaderUserId: auth.user.id, memberUserIds: value.memberId,
    }).select("_id name").lean();
    if (!team) return json({ error: "Only the current team leader can evaluate a member of this team." }, 403);
    const member = await User.findOne({
      _id: value.memberId, companyId: auth.user.companyId, role: "rm", isActive: { $ne: false },
    }).select("fullName username").lean();
    if (!member) return json({ error: "This team member is unavailable." }, 404);
    const snapshot = {
      ...requestScope, teamId: team._id, teamName: team.name,
      memberId: value.memberId, memberName: nameFor(member, "Investment Manager"), leaderName: nameFor(actor, "Team Leader"),
      rating: value.rating, remarks: value.remarks, createdAt: new Date(), complianceRemarks: [],
    };
    await TeamAssessment.init();
    let assessment;
    let created = true;
    try { assessment = await TeamAssessment.create(snapshot); }
    catch (error) {
      if (error?.code !== 11000) throw error;
      assessment = await TeamAssessment.findOne(requestScope).select(ASSESSMENT_FIELDS).lean();
      if (!assessment) throw error;
      if (!sameTeamAssessmentRequest(assessment, value)) return conflict();
      created = false;
    }
    return json({ assessment: serializeTeamAssessment(assessment) }, created ? 201 : 200);
  } catch (error) { return failure(error); }
}

export async function PATCH(req) {
  const auth = await authorize(req, "supervisor");
  if (auth.response) return auth.response;
  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  if (!isAssessmentObjectId(id) || params.getAll("id").length !== 1 || [...params.keys()].some((key) => key !== "id")) {
    return json({ error: "A valid assessment is required." }, 400);
  }
  const input = validateComplianceRemarkInput(await req.json().catch(() => null));
  if (input.error) return json({ error: input.error }, 400);
  const value = input.value;
  try {
    await connectToDatabase();
    const officer = await activeActor(auth.user);
    if (!officer) return json({ error: "Forbidden" }, 403);
    const scope = { _id: id.toLowerCase(), companyId: auth.user.companyId };
    const existing = await TeamAssessment.findOne(scope).select(ASSESSMENT_FIELDS).lean();
    if (!existing) return json({ error: "This assessment is unavailable." }, 404);
    const requestKey = `${auth.user.id}:${value.requestId}`;
    const previous = existing.complianceRemarks?.find((note) => note.requestKey === requestKey);
    if (previous) return previous.remarks === value.remarks ? json({ assessment: serializeTeamAssessment(existing) }) : conflict();
    const note = { requestKey, officerId: auth.user.id, officerName: nameFor(officer, "Compliance Officer"), remarks: value.remarks, createdAt: new Date() };
    // The atomic predicate ensures simultaneous retries append this officer's note only once.
    let assessment = await TeamAssessment.findOneAndUpdate(
      { ...scope, "complianceRemarks.requestKey": { $ne: requestKey } },
      { $push: { complianceRemarks: note } }, { new: true, runValidators: true }
    ).select(ASSESSMENT_FIELDS).lean();
    if (!assessment) {
      assessment = await TeamAssessment.findOne(scope).select(ASSESSMENT_FIELDS).lean();
      if (!assessment) return json({ error: "This assessment is unavailable." }, 404);
      const saved = assessment.complianceRemarks?.find((item) => item.requestKey === requestKey);
      if (!saved || saved.remarks !== value.remarks) return conflict();
    }
    return json({ assessment: serializeTeamAssessment(assessment) });
  } catch (error) { return failure(error); }
}
