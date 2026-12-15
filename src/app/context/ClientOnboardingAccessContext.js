"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const ClientOnboardingAccessContext = createContext({ loading: false, status: null, assignedRm: null, onboarding: null, error: "", refresh: async () => {} });

export function ClientOnboardingAccessProvider({ user, children }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const refreshRef = useRef(null);
  const identity = `${user?.role || ""}:${user?.id || user?._id || ""}:${user?.companyId || ""}`;
  const refresh = useCallback(() => refreshRef.current?.(), []);

  useEffect(() => {
    let active = true, pending = false;
    setSnapshot(null); setError("");
    if (user?.role !== "client") return;
    const load = async () => {
      if (pending || !active) return;
      pending = true;
      try {
        const response = await fetch("/api/clients/me?view=status", { credentials: "include", cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) throw new Error(data.error || "Unable to check your onboarding status.");
        if (active) { setSnapshot({ ...data, status: data.status || data.profile?.status, identity }); setError(""); }
      } catch (failure) {
        if (active) setError(failure.message || "Unable to check your onboarding status.");
      } finally { pending = false; }
    };
    const visibleLoad = () => { if (document.visibilityState !== "hidden") load(); };
    refreshRef.current = load;
    load();
    const timer = window.setInterval(visibleLoad, 2000);
    window.addEventListener("focus", visibleLoad);
    window.addEventListener("cosmosis:onboarding-updated", visibleLoad);
    document.addEventListener("visibilitychange", visibleLoad);
    return () => {
      active = false; refreshRef.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", visibleLoad);
      window.removeEventListener("cosmosis:onboarding-updated", visibleLoad);
      document.removeEventListener("visibilitychange", visibleLoad);
    };
  }, [identity, user?.role]);

  const current = snapshot?.identity === identity ? snapshot : null;
  const value = useMemo(() => ({
    loading: user?.role === "client" && !current && !error,
    status: current?.status || null, assignedRm: current?.assignedRm || null,
    onboarding: current?.onboarding || null, error, refresh,
  }), [current, error, refresh, user?.role]);
  return <ClientOnboardingAccessContext.Provider value={value}>{children}</ClientOnboardingAccessContext.Provider>;
}

export const useClientOnboardingAccess = () => useContext(ClientOnboardingAccessContext);
