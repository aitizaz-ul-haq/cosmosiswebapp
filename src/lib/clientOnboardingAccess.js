import { deriveOnboardingState } from "./onboarding/contract";

export const clientOnboardingBlocked = (status) => !["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(status);
export const clientOnboardingEditable = (profile) => profile?.status === "ongoing" && !profile.onboardingForms?.completedSnapshot?.submittedAt;
// Form amendments are distinct from upload permission: submitted evidence stays sealed.
export const clientOnboardingAnswersEditable = (profile) => clientOnboardingEditable(profile) || (
  ["ongoing", "awaiting_verification", "im_verification", "compliance_verification", "completed"].includes(profile?.status)
  && (profile.onboardingType || "individual") === "individual"
  && Boolean(profile.onboardingForms?.completedSnapshot?.submittedAt)
  && deriveOnboardingState(profile).completedSteps.length === 6
);
export function effectiveClientStatus(profile) {
  if (profile?.status === "ongoing" && profile.onboardingForms?.completedSnapshot?.submittedAt
    && deriveOnboardingState(profile).completedSteps.length === 6) return "im_verification";
  return profile?.status === "awaiting_verification" ? "im_verification" : profile?.status || "ongoing";
}

export function blockedOnboardingResponse(status) {
  if (["awaiting_verification", "im_verification"].includes(status)) return {
    code: "ONBOARDING_SUBMITTED", error: "Your information and documents are under Investment Manager verification. Please wait while your submission is reviewed.",
  };
  if (status === "compliance_verification") return {
    code: "ONBOARDING_COMPLIANCE_VERIFICATION", error: "Your information and documents are under Compliance Officer verification. Please wait while your submission is reviewed.",
  };
  if (status === "completed") return {
    code: "ONBOARDING_COMPLETED", error: "Your onboarding is complete.",
  };
  if (status === "on_hold") return {
    code: "ONBOARDING_HALTED",
    error: "Your onboarding has been put on hold. Please contact your Investment Manager.",
  };
  if (status === "cancelled") return {
    code: "ONBOARDING_CANCELLED",
    error: "Your onboarding process has been cancelled. Please contact your Investment Manager.",
  };
  return { code: "ONBOARDING_UNAVAILABLE", error: "Your onboarding is not available yet. Please contact your Investment Manager." };
}
