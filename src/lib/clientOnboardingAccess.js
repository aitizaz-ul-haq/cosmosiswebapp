export const clientOnboardingBlocked = (status) => status !== "ongoing";

export function blockedOnboardingResponse(status) {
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
