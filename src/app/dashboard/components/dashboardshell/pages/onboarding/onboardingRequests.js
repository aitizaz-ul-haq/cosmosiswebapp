export async function onboardingRequest(options = {}) {
  const response = await fetch("/api/client-onboarding", { credentials: "include", cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    const error = new Error(data.error || "Unable to save your onboarding. Please try again.");
    Object.assign(error, { status: response.status, code: data.code, current: data.current, errors: data.errors, missingFields: data.missingFields });
    throw error;
  }
  return data;
}

export function announceOnboardingUpdate() {
  window.dispatchEvent(new Event("cosmosis:onboarding-updated"));
}
