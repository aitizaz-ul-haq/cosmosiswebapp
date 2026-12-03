"use client";

import { createContext, useContext } from "react";

export const SettingsNavigationContext = createContext(null);
export const useSettingsNavigation = () => useContext(SettingsNavigationContext);
