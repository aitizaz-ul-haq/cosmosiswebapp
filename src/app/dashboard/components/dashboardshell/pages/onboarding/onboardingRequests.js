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

export async function recordOnboardingActivity(activity) {
  // Milestones are deduplicated by the server. A retry after a lost response
  // cannot send the manager a second notification or block the client's form.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("/api/client-onboarding/activity", { method: "POST", credentials: "include", cache: "no-store", keepalive: true,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(activity) });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success) return true;
      if (![409, 429, 500, 502, 503, 504].includes(response.status)) return false;
    } catch { /* A transient read-milestone failure can retry once. */ }
  }
  return false;
}
