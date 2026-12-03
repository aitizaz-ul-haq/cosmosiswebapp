export const LANGUAGE_CODES = Object.freeze(["en", "de", "fr", "es", "it", "pl", "nl", "pt", "sv", "tr"]);
export const THEME_MODES = Object.freeze(["light", "dark"]);
// Font size steps, in slider order. "default" sits between "small" and "medium".
export const FONT_SIZE_STEPS = Object.freeze(["small", "default", "medium", "big"]);
export const FONT_SIZE_STEP_PX = 1.5;
// Switch to true to show Settings → Appearance → Font size and apply saved sizes.
// While false the controls and Help entry are hidden and every size stays at Default.
export const FONT_SIZE_SETTINGS_ENABLED = false;
export const FONT_SIZE_OFFSETS = Object.freeze({ small: -FONT_SIZE_STEP_PX, default: 0, medium: FONT_SIZE_STEP_PX, big: FONT_SIZE_STEP_PX * 2 });
export const DEFAULT_PREFERENCES = Object.freeze({ language: "en", theme: "light", headingSize: "default", textSize: "default" });

const PREFERENCE_KEYS = Object.freeze(["language", "theme", "headingSize", "textSize"]);

export function normalizePreferences(preferences) {
  return {
    language: LANGUAGE_CODES.includes(preferences?.language) ? preferences.language : "en",
    theme: THEME_MODES.includes(preferences?.theme) ? preferences.theme : "light",
    headingSize: FONT_SIZE_STEPS.includes(preferences?.headingSize) ? preferences.headingSize : "default",
    textSize: FONT_SIZE_STEPS.includes(preferences?.textSize) ? preferences.textSize : "default",
  };
}

// Preference writes are intentionally separate from account and business data.
export function validatePreferencePatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => !PREFERENCE_KEYS.includes(key))) return null;
  if (keys.includes("language") && !LANGUAGE_CODES.includes(body.language)) return null;
  if (keys.includes("theme") && !THEME_MODES.includes(body.theme)) return null;
  if (keys.includes("headingSize") && !FONT_SIZE_STEPS.includes(body.headingSize)) return null;
  if (keys.includes("textSize") && !FONT_SIZE_STEPS.includes(body.textSize)) return null;
  return Object.fromEntries(keys.map((key) => [key, body[key]]));
}
