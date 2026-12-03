"use client";

import { createContext, useCallback, useContext, useEffect } from "react";
import { usePreferences } from "@/app/context/PreferencesContext";
import { FONT_SIZE_OFFSETS, FONT_SIZE_SETTINGS_ENABLED } from "@/lib/userPreferences";

export const DashboardThemeContext = createContext(null);
export const useDashboardThemeControls = () => useContext(DashboardThemeContext);

export default function useDashboardTheme() {
  const { theme, setTheme, saving, error, headingSize, textSize } = usePreferences();

  useEffect(() => {
    document.documentElement.dataset.dashboardTheme = theme;
    return () => { delete document.documentElement.dataset.dashboardTheme; };
  }, [theme]);

  // postcss-font-scale.cjs adds these offsets to every dashboard font-size declaration.
  useEffect(() => {
    const root = document.documentElement;
    const offset = (step) => (FONT_SIZE_SETTINGS_ENABLED ? FONT_SIZE_OFFSETS[step] ?? 0 : 0);
    root.style.setProperty("--fs-heading-offset", `${offset(headingSize)}px`);
    root.style.setProperty("--fs-text-offset", `${offset(textSize)}px`);
    return () => {
      root.style.removeProperty("--fs-heading-offset");
      root.style.removeProperty("--fs-text-offset");
    };
  }, [headingSize, textSize]);

  const toggleTheme = useCallback(() => setTheme(theme === "dark" ? "light" : "dark"), [theme, setTheme]);

  return { theme, toggleTheme, setTheme, saving, error };
}
