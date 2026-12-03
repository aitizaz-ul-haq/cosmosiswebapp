export const LANGUAGE_CODES = Object.freeze(["en", "de", "fr", "es", "it", "pl", "nl", "pt", "sv", "tr"]);
export const THEME_MODES = Object.freeze(["light", "dark"]);
export const DEFAULT_PREFERENCES = Object.freeze({ language: "en", theme: "light" });

export function normalizePreferences(preferences) {
  return {
    language: LANGUAGE_CODES.includes(preferences?.language) ? preferences.language : "en",
    theme: THEME_MODES.includes(preferences?.theme) ? preferences.theme : "light",
  };
}

// Preference writes are intentionally separate from account and business data.
export function validatePreferencePatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => key !== "language" && key !== "theme")) return null;
  if (keys.includes("language") && !LANGUAGE_CODES.includes(body.language)) return null;
  if (keys.includes("theme") && !THEME_MODES.includes(body.theme)) return null;
  return Object.fromEntries(keys.map((key) => [key, body[key]]));
}
