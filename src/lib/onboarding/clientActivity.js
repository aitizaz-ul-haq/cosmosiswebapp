import ClientProfile from "@/models/ClientProfile";
import { assertInternalNotificationCapacity, createInternalNotificationEvent } from "@/lib/internalNotificationEvents";
import { clientOnboardingEditable } from "@/lib/clientOnboardingAccess";
import { deriveOnboardingState, getPhaseDefinition } from "./contract";
import { onboardingAccount, onboardingScope, OnboardingError } from "./server";

const fail = (message, status = 400, code = "ONBOARDING_ACTIVITY_INVALID") => { throw new OnboardingError(message, status, code); };
const prerequisites = new Set(["charges", "terms"]);

function activityInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("A valid onboarding activity is required.");
  if (body.type === "prerequisite_reviewed" && Object.keys(body).every((key) => ["type", "prerequisite"].includes(key))
    && prerequisites.has(body.prerequisite)) return { type: body.type, details: { prerequisite: body.prerequisite } };
  if (body.type === "phase_started" && Object.keys(body).every((key) => ["type", "phase"].includes(key))
    && Number.isInteger(body.phase) && body.phase >= 1 && body.phase <= 6) {
    return { type: body.type, details: { phase: body.phase, phaseName: getPhaseDefinition(body.phase).name } };
  }
  fail("Only a known prerequisite review or available phase start may be recorded.");
}

// These reader milestones have no form mutation to attach to. The client can
// report only its own first milestone; recipient/name/time are server-derived.
export async function recordClientOnboardingActivity(req, body) {
  const input = activityInput(body), actor = await onboardingAccount(req, ["client"]);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const profile = await ClientProfile.findOne(onboardingScope(actor)).select("+onboardingForms +internalNotificationEvents _id userId companyId status onboardingType assignedToUserId documents.uploads accountHolders.isJoint").lean();
    if (!profile) fail("Client profile not found.", 404, "ONBOARDING_NOT_FOUND");
    if (!clientOnboardingEditable(profile) || (profile.onboardingType || "individual") !== "individual") {
      fail("Your onboarding is not accepting new activity.", 409, "ONBOARDING_ACTIVITY_UNAVAILABLE");
    }
    if (input.type === "phase_started" && input.details.phase > deriveOnboardingState(profile).currentStep) {
      fail("Complete the previous phase before continuing.", 409, "ONBOARDING_PHASE_LOCKED");
    }
    const milestone = input.type === "phase_started" ? { "details.phase": input.details.phase } : { "details.prerequisite": input.details.prerequisite };
    const events = profile.internalNotificationEvents || [];
    const exists = events.some((event) => event.type === input.type && (input.type === "phase_started"
      ? event.details?.phase === input.details.phase : event.details?.prerequisite === input.details.prerequisite));
    if (exists) return { success: true, recorded: false };
    const event = createInternalNotificationEvent({ ...input, actor, recipientId: profile.assignedToUserId,
      clientName: actor.fullName || actor.username || "" });
    if (!event) return { success: true, recorded: false };
    try { assertInternalNotificationCapacity(events, [event]); }
    catch (error) { fail(error.message, error.status, error.code); }
    const revision = profile.onboardingForms?.revision || 0;
    const filter = { _id: profile._id, companyId: actor.companyId, userId: actor.id, status: "ongoing",
      onboardingType: profile.onboardingType || { $exists: false }, assignedToUserId: profile.assignedToUserId,
      [`internalNotificationEvents.${events.length}`]: { $exists: false },
      ...(events.length ? { [`internalNotificationEvents.${events.length - 1}`]: { $exists: true } } : {}),
      $and: [{ internalNotificationEvents: { $not: { $elemMatch: { type: input.type, ...milestone } } } },
        revision ? { "onboardingForms.revision": revision } : { $or: [{ "onboardingForms.revision": 0 }, { "onboardingForms.revision": { $exists: false } }] }],
      "onboardingForms.completedSnapshot.submittedAt": { $exists: false },
    };
    const updated = await ClientProfile.findOneAndUpdate(filter, { $push: { internalNotificationEvents: event } }, { new: true, runValidators: true }).select("_id").lean();
    if (updated) return { success: true, recorded: true };
  }
  fail("Your onboarding changed. Please try again.", 409, "ONBOARDING_ACTIVITY_CONFLICT");
}
