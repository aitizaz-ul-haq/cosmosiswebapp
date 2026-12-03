"use client";

import { createContext, useCallback, useContext, useEffect } from "react";
import { usePreferences } from "@/app/context/PreferencesContext";

export const DashboardThemeContext = createContext(null);
export const useDashboardThemeControls = () => useContext(DashboardThemeContext);

export default function useDashboardTheme() {
  const { theme, setTheme, saving, error } = usePreferences();

  useEffect(() => {
    document.documentElement.dataset.dashboardTheme = theme;
    return () => { delete document.documentElement.dataset.dashboardTheme; };
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme(theme === "dark" ? "light" : "dark"), [theme, setTheme]);

  return { theme, toggleTheme, setTheme, saving, error };
}
