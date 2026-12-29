"use client";
import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { PreferencesProvider } from "./PreferencesContext";
import { watchVisibleRefresh } from "@/lib/liveRefresh";

const UserContext = createContext();

export function UserProvider({ children }) {
  const [user, setUser] = useState(null); // { id, username, role, companyId }
  const [loading, setLoading] = useState(true); // show loader on refresh
  const saveUserPreferences = useCallback((userId, preferences) => {
    setUser((current) => String(current?._id || current?.id || "") === String(userId)
      ? { ...current, preferences: { ...current.preferences, ...preferences } }
      : current);
  }, []);

  // 🔑 login function calls backend API
  async function login(username, password) {
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        credentials: "include", // ✅ ensures cookies are sent/received
      });

      const data = await res.json();

      if (!res.ok) {
        console.error("Login error:", data.error);
        return null;
      }

      // Fetch full user data including companyId from /api/me
      const meRes = await fetch("/api/me", { credentials: "include" });
      const meData = await meRes.json();

      if (meRes.ok && meData.success) {
        setUser(meData.user); // { id, username, role, companyId }
      } else {
        setUser(null);
        return null;
      }

      return data;
    } catch (err) {
      console.error("Login failed:", err);
      return null;
    }
  }

  // 🔓 logout clears state + cookie
  async function logout() {
    const res = await fetch("/api/logout", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error("Unable to clear the session");
    }
    setUser(null);
  }

  // 🌀 check if user is already logged in on refresh
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/me", { credentials: "include" });
        const data = await res.json();
        if (!active) return;

        if (res.ok && data.success) {
          setUser(data.user); // ✅ user: { id, username, role, companyId }
        } else {
          setUser(null);
        }
      } catch (err) {
        if (!active) return;
        console.error("Auto-login error:", err);
        setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const managerIdentity = user?.role === "rm" ? String(user._id || user.id || "") : "";
  useEffect(() => {
    if (!managerIdentity) return;
    let active = true;
    let requestVersion = 0;
    const refreshAccess = async () => {
      const version = ++requestVersion;
      try {
        const response = await fetch("/api/me", { credentials: "include", cache: "no-store" });
        const data = await response.json();
        if (!active || version !== requestVersion) return;
        if (response.ok && data.success && data.user?.role === "rm"
          && String(data.user._id || data.user.id || "") === managerIdentity) {
          setUser((current) => String(current?._id || current?.id || "") === managerIdentity ? data.user : current);
        } else if ([401, 403, 404].includes(response.status)) {
          setUser((current) => String(current?._id || current?.id || "") === managerIdentity ? null : current);
        }
      } catch { /* A transient connection error does not restore or expand access. */ }
    };
    const stop = watchVisibleRefresh(refreshAccess, 15000);
    return () => { active = false; requestVersion += 1; stop(); };
  }, [managerIdentity]);

  return (
    <UserContext.Provider value={{ user, login, logout, loading }}>
      <PreferencesProvider key={String(user?._id || user?.id || "anonymous")} user={user} onPreferencesSaved={saveUserPreferences}>
        {children}
      </PreferencesProvider>
    </UserContext.Provider>
  );
}

export function useUser() {
  return useContext(UserContext);
}
