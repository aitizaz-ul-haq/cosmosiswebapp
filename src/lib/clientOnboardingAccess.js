import { deriveOnboardingState } from "./onboarding/contract";

export const clientOnboardingBlocked = (status) => !["ongoing", "awaiting_verification", "completed"].includes(status);
export const clientOnboardingEditable = (profile) => profile?.status === "ongoing" && !profile.onboardingForms?.completedSnapshot?.submittedAt;
// Form amendments are distinct from upload permission: submitted evidence stays sealed.
export const clientOnboardingAnswersEditable = (profile) => clientOnboardingEditable(profile) || (
  ["ongoing", "awaiting_verification", "completed"].includes(profile?.status)
  && (profile.onboardingType || "individual") === "individual"
  && Boolean(profile.onboardingForms?.completedSnapshot?.submittedAt)
  && deriveOnboardingState(profile).completedSteps.length === 6
);
export function effectiveClientStatus(profile) {
  if (profile?.status === "ongoing" && profile.onboardingForms?.completedSnapshot?.submittedAt
    && deriveOnboardingState(profile).completedSteps.length === 6) return "awaiting_verification";
  return profile?.status || "ongoing";
}

export function blockedOnboardingResponse(status) {
  if (status === "awaiting_verification") return {
    code: "ONBOARDING_SUBMITTED", error: "Your onboarding has been submitted and is awaiting verification by your Investment Manager.",
  };
  if (status === "completed") return {
    code: "ONBOARDING_COMPLETED", error: "Your onboarding verification is complete.",
  };
  if (status === "on_hold") return {
    code: "ONBOARDING_HALTED",
    error: "Your onboarding process is halted by your Investment Manager. Please contact them.",
  };
  if (status === "cancelled") return {
    code: "ONBOARDING_CANCELLED",
    error: "Your onboarding process has been cancelled. Please contact your Investment Manager.",
  };
  return { code: "ONBOARDING_UNAVAILABLE", error: "Your onboarding is not available yet. Please contact your Investment Manager." };
}
