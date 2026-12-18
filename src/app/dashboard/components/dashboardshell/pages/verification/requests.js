export async function verificationRequest(url, options) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Unable to load verification. Please try again.");
  return data;
}

export function contactVerificationManager(client) {
  const email = client.assignedRm?.email?.trim();
  if (!email || /[\r\n]/.test(email)) return;
  const subject = `Onboarding verification: ${client.fullName || client.username}`;
  window.location.href = `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}`;
}
