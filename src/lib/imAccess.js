export const IM_PERMISSION_KEYS = Object.freeze([
  "submittedInformation", "submittedDocuments", "downloadData", "addClients",
]);

// Existing accounts retain access until Compliance explicitly switches it off.
export function normalizeImPermissions(value) {
  return Object.fromEntries(IM_PERMISSION_KEYS.map((key) => [key, value?.[key] !== false]));
}

export function hasImPermission(user, key) {
  if (user?.role !== "rm") return true;
  return user.isActive !== false && IM_PERMISSION_KEYS.includes(key)
    && normalizeImPermissions(user.imPermissions)[key];
}
