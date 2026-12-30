import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { connectToDatabase } from "@/lib/mongodb";
import { verifyToken } from "@/lib/auth";
import { isTeamObjectId, validateTeamInput } from "@/lib/teamValidation";
import { assertInternalNotificationCapacity, createInternalNotificationEvent } from "@/lib/internalNotificationEvents";
import Team from "@/models/Team";
import User from "@/models/User";

export const dynamic = "force-dynamic";

// Compliance Officers manage teams; Investment Managers may only read the teams they lead or belong to.
async function authorize(req, { allowRm = false } = {}) {
  const user = await verifyToken(req);
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const roleAllowed = user.role === "supervisor" || (allowRm && user.role === "rm");
  if (!roleAllowed || !isTeamObjectId(user.companyId) || !isTeamObjectId(user.id)) {
    return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  try {
    await connectToDatabase();
    const account = await User.findOne({ _id: user.id, companyId: user.companyId, role: user.role, isActive: { $ne: false } })
      .select("_id fullName username").lean();
    if (!account) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    return { user: { ...user, fullName: account.fullName, username: account.username }, companyId: user.companyId.toLowerCase() };
  } catch (error) { return { response: failure(error) }; }
}

function teamId(req) {
  const id = new URL(req.url).searchParams.get("id");
  return isTeamObjectId(id) ? id.toLowerCase() : null;
}

async function readForm(req) {
  try {
    return { body: await req.json() };
  } catch {
    return { response: NextResponse.json({ error: "A valid JSON team form is required." }, { status: 400 }) };
  }
}

function managerQuery(companyId, ids) {
  return User.find({
    _id: { $in: ids },
    companyId,
    role: "rm",
    isActive: { $ne: false },
  }).select("_id fullName username email").lean();
}

function person(user) {
  return { _id: String(user._id), fullName: user.fullName || "", username: user.username || "", email: user.email || "" };
}

async function serializeTeams(teams, companyId) {
  const ids = [...new Set(teams.flatMap((team) => [String(team.leaderUserId), ...team.memberUserIds.map(String)]))];
  const managers = ids.length ? await managerQuery(companyId, ids) : [];
  const contacts = new Map(managers.map((manager) => [String(manager._id), person(manager)]));
  return teams.map((team) => ({
    _id: String(team._id),
    name: team.name,
    leaderUserId: String(team.leaderUserId),
    memberUserIds: team.memberUserIds.map(String),
    leader: contacts.get(String(team.leaderUserId)) || null,
    members: team.memberUserIds.map((id) => contacts.get(String(id))).filter(Boolean),
    createdAt: team.createdAt,
    updatedAt: team.updatedAt,
  }));
}

async function assignmentsAreValid(form, companyId) {
  const ids = [form.leaderUserId, ...form.memberUserIds];
  const managers = await managerQuery(companyId, ids);
  return managers.length === ids.length;
}

const hiddenTeamFields = "+teamRevision +internalNotificationEvents";
const teamRoles = (team) => new Map(team ? [[String(team.leaderUserId), "leader"],
  ...team.memberUserIds.map((id) => [String(id), "member"])] : []);
function teamEvents(before, after, actor, id, now = new Date()) {
  const oldRoles = teamRoles(before), nextRoles = teamRoles(after), events = [];
  const add = (type, recipientId, name) => events.push(createInternalNotificationEvent({
    type, actor, recipientId, details: { teamId: String(id), teamName: name },
  }, now));
  for (const recipientId of new Set([...oldRoles.keys(), ...nextRoles.keys()])) {
    const oldRole = oldRoles.get(recipientId), nextRole = nextRoles.get(recipientId);
    if (oldRole !== nextRole) {
      if (oldRole) add(oldRole === "leader" ? "team_lead_removed" : "team_removed", recipientId, before.name);
      if (nextRole) add(nextRole === "leader" ? "team_lead_assigned" : "team_member_added", recipientId, after.name);
    } else if (nextRole) add("team_updated", recipientId, after.name);
  }
  return events;
}

function sameTeam(before, after) {
  return before.name === after.name && String(before.leaderUserId) === after.leaderUserId
    && before.memberUserIds.map(String).sort().join(":") === [...after.memberUserIds].sort().join(":");
}

// Match the source state as well as a revision so a stale edit cannot publish
// membership notifications for an update that lost a concurrent change.
function currentTeamScope(team, companyId) {
  const revision = team.teamRevision || 0;
  return { _id: team._id, companyId, deletedAt: null, name: team.name, nameKey: team.nameKey,
    leaderUserId: team.leaderUserId, memberUserIds: team.memberUserIds,
    ...(revision ? { teamRevision: revision } : { $or: [{ teamRevision: 0 }, { teamRevision: { $exists: false } }] }) };
}
const changedTeam = () => NextResponse.json({ error: "The team changed while you were editing. Reload it and try again.", code: "TEAM_CONFLICT" }, { status: 409 });

function failure(error) {
  if (error?.code === "INTERNAL_NOTIFICATION_HISTORY_FULL") {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error?.code === 11000) {
    return NextResponse.json({ error: "A team with this name already exists in your company." }, { status: 409 });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return NextResponse.json({ error: "Please check the team details and try again." }, { status: 400 });
  }
  console.error("Teams request failed:", error?.message || "Unknown error");
  return NextResponse.json({ error: "Unable to save or load teams. Please try again." }, { status: 500 });
}

const invalidAssignments = () => NextResponse.json(
  { error: "Select active Investment Managers from your company for the leader and every team member." },
  { status: 400 }
);

export async function GET(req) {
  const auth = await authorize(req, { allowRm: true });
  if (auth.response) return auth.response;
  try {
    await connectToDatabase();
    const query = { companyId: auth.companyId, deletedAt: null };
    if (auth.user.role === "rm") {
      const id = auth.user.id.toLowerCase();
      query.$or = [{ leaderUserId: id }, { memberUserIds: id }];
    }
    const teams = await Team.find(query).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ teams: await serializeTeams(teams, auth.companyId) });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req) {
  const auth = await authorize(req);
  if (auth.response) return auth.response;
  const parsed = await readForm(req);
  if (parsed.response) return parsed.response;
  const validated = validateTeamInput(parsed.body);
  if (validated.error) return NextResponse.json({ error: validated.error }, { status: 400 });
  try {
    await connectToDatabase();
    if (!await assignmentsAreValid(validated.value, auth.companyId)) return invalidAssignments();
    // Wait for the new collection's unique name index before accepting writes.
    await Team.init();
    const id = new mongoose.Types.ObjectId().toHexString();
    const events = teamEvents(null, validated.value, auth.user, id);
    assertInternalNotificationCapacity([], events);
    const team = await Team.create({
      _id: id,
      ...validated.value,
      companyId: auth.companyId,
      createdByUserId: auth.user.id,
      deletedAt: null,
      teamRevision: 0,
      internalNotificationEvents: events,
    });
    return NextResponse.json({ team: (await serializeTeams([team], auth.companyId))[0] }, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req) {
  const auth = await authorize(req);
  if (auth.response) return auth.response;
  const id = teamId(req);
  if (!id) return NextResponse.json({ error: "A valid team ID is required." }, { status: 400 });
  const parsed = await readForm(req);
  if (parsed.response) return parsed.response;
  const patch = validateTeamInput(parsed.body, { partial: true });
  if (patch.error) return NextResponse.json({ error: patch.error }, { status: 400 });
  try {
    await connectToDatabase();
    const existing = await Team.findOne({ _id: id, companyId: auth.companyId, deletedAt: null }).select(hiddenTeamFields).lean();
    if (!existing) return NextResponse.json({ error: "Team not found." }, { status: 404 });
    const merged = validateTeamInput({
      name: patch.value.name ?? existing.name,
      leaderUserId: patch.value.leaderUserId ?? String(existing.leaderUserId),
      memberUserIds: patch.value.memberUserIds ?? existing.memberUserIds.map(String),
    });
    if (merged.error) return NextResponse.json({ error: merged.error }, { status: 400 });
    if (!await assignmentsAreValid(merged.value, auth.companyId)) return invalidAssignments();
    if (sameTeam(existing, merged.value)) return NextResponse.json({ team: (await serializeTeams([existing], auth.companyId))[0] });
    const events = teamEvents(existing, merged.value, auth.user, id);
    assertInternalNotificationCapacity(existing.internalNotificationEvents, events);
    await Team.init();
    const team = await Team.findOneAndUpdate(
      currentTeamScope(existing, auth.companyId),
      { $set: merged.value, $inc: { teamRevision: 1 }, $push: { internalNotificationEvents: { $each: events } } },
      { new: true, runValidators: true }
    ).lean();
    if (!team) return changedTeam();
    return NextResponse.json({ team: (await serializeTeams([team], auth.companyId))[0] });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(req) {
  const auth = await authorize(req);
  if (auth.response) return auth.response;
  const id = teamId(req);
  if (!id) return NextResponse.json({ error: "A valid team ID is required." }, { status: 400 });
  try {
    await connectToDatabase();
    const existing = await Team.findOne({ _id: id, companyId: auth.companyId }).select(hiddenTeamFields).lean();
    if (!existing) return NextResponse.json({ error: "Team not found." }, { status: 404 });
    if (existing.deletedAt) return NextResponse.json({ success: true });
    const now = new Date();
    const events = [...teamRoles(existing).keys()].map((recipientId) => createInternalNotificationEvent({
      type: "team_removed", actor: auth.user, recipientId, details: { teamId: id, teamName: existing.name },
    }, now));
    assertInternalNotificationCapacity(existing.internalNotificationEvents, events);
    const removed = await Team.findOneAndUpdate(currentTeamScope(existing, auth.companyId), {
      $set: { deletedAt: now, nameKey: `deleted:${id}:${randomUUID()}` },
      $inc: { teamRevision: 1 }, $push: { internalNotificationEvents: { $each: events } },
    }, { new: true, runValidators: true }).lean();
    if (!removed) {
      const latest = await Team.findOne({ _id: id, companyId: auth.companyId }).select("deletedAt").lean();
      if (!latest?.deletedAt) return changedTeam();
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
