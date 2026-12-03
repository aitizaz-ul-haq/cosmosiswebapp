"use client";

import { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { usePreferences } from "./PreferencesContext";
import { translate } from "@/lib/i18n/catalog";

const LanguageContext = createContext({ language: "en", t: (text, values) => translate(text, "en", values) });

export function LanguageProvider({ children }) {
  const { language } = usePreferences();
  const t = useCallback((text, values) => translate(text, language, values), [language]);
  const value = useMemo(() => ({ language, t }), [language, t]);

  useEffect(() => {
    document.documentElement.lang = language;
    // UI is translated explicitly. Browser translators must leave English data alone.
    document.documentElement.setAttribute("translate", "no");
  }, [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useTranslation = () => useContext(LanguageContext);

// Returns a text node so existing inline layout, SVG text and semantics are preserved.
export function UiText({ text, values }) {
  const { t } = useTranslation();
  return typeof text === "string" ? t(text, values) : text ?? null;
}
