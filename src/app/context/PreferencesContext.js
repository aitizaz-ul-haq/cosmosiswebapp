"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { DEFAULT_PREFERENCES, normalizePreferences, validatePreferencePatch } from "@/lib/userPreferences";

const PreferencesContext = createContext({
  ...DEFAULT_PREFERENCES,
  setLanguage: async () => false,
  setTheme: async () => false,
  setHeadingSize: async () => false,
  setTextSize: async () => false,
  saving: false,
  error: "",
  clearError: () => {},
});

export const usePreferences = () => useContext(PreferencesContext);

// UserProvider keys this provider by account ID, so no state or queued writes cross accounts.
export function PreferencesProvider({ user, onPreferencesSaved, children }) {
  const [preferences, setPreferences] = useState(() => normalizePreferences(user?.preferences));
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const confirmed = useRef(preferences);
  const revisions = useRef({ language: 0, theme: 0, headingSize: 0, textSize: 0 });
  const queue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const userId = user?._id || user?.id;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Setters resolve false on a failed save; the latest failed choice rolls back to its saved value.
  const savePreference = useCallback((key, value) => {
    if (!validatePreferencePatch({ [key]: value }) || !userId) {
      setError("Unable to save your preferences. Please try again.");
      return Promise.resolve(false);
    }
    const revision = ++revisions.current[key];
    setPreferences((current) => ({ ...current, [key]: value }));
    setPending((current) => current + 1);
    setError("");

    const save = async () => {
      if (!mounted.current) return false;
      try {
        const response = await fetch("/api/me/preferences", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [key]: value }),
        });
        const result = await response.json();
        if (!response.ok || !result.success || result.preferences?.[key] !== value) {
          throw new Error("Preference save failed");
        }
        if (!mounted.current) return false;
        confirmed.current = { ...confirmed.current, [key]: value };
        onPreferencesSaved?.(userId, { [key]: value });
        return true;
      } catch {
        if (mounted.current && revisions.current[key] === revision) {
          setPreferences((current) => ({ ...current, [key]: confirmed.current[key] }));
          setError("Unable to save your preferences. Please try again.");
        }
        return false;
      } finally {
        if (mounted.current) setPending((current) => current - 1);
      }
    };
    // Serialize writes so quick language/theme changes cannot arrive at the server out of order.
    queue.current = queue.current.then(save, save);
    return queue.current;
  }, [userId, onPreferencesSaved]);

  const setLanguage = useCallback((value) => savePreference("language", value), [savePreference]);
  const setTheme = useCallback((value) => savePreference("theme", value), [savePreference]);
  const setHeadingSize = useCallback((value) => savePreference("headingSize", value), [savePreference]);
  const setTextSize = useCallback((value) => savePreference("textSize", value), [savePreference]);
  const clearError = useCallback(() => setError(""), []);

  return (
    <PreferencesContext.Provider value={{ ...preferences, setLanguage, setTheme, setHeadingSize, setTextSize, saving: pending > 0, error, clearError }}>
      {children}
    </PreferencesContext.Provider>
  );
}
