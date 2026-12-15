"use client";

import { useCallback, useEffect, useState } from "react";
import { watchVisibleRefresh } from "@/lib/liveRefresh";

// Reads finish naturally; account/visit guards reject late responses. Background
// refreshes never restart the blocking page loader or discard an open selection.
export default function useSavedOnboarding({ identity, enabled, staff = false, profileId = "" }) {
  const requestIdentity = `${identity}:${staff ? "list" : profileId || "own"}`;
  const [snapshot, setSnapshot] = useState({ identity: "", clients: [], own: null });
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState({ identity: "", message: "" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setSnapshot({ identity: "", clients: [], own: null });
    setFailure({ identity: requestIdentity, message: "" });
    setLoading(enabled);
    if (!enabled) return () => { active = false; };
    const load = async () => {
      try {
        const query = staff ? "?list=1" : profileId ? `?profileId=${encodeURIComponent(profileId)}` : "";
        const response = await fetch(`/api/client-onboarding${query}`, { credentials: "include", cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok || !data.success) {
          if ([401, 403, 404].includes(response.status)) setSnapshot({ identity: requestIdentity, clients: [], own: null });
          throw new Error(typeof data.error === "string" ? data.error : "Failed to fetch submissions");
        }
        setSnapshot({ identity: requestIdentity, clients: staff && Array.isArray(data.clients) ? data.clients : [], own: staff ? null : data });
        setFailure({ identity: requestIdentity, message: "" });
      } catch (failure) {
        if (active) setFailure({ identity: requestIdentity, message: failure?.message || "Failed to fetch submissions" });
      } finally {
        if (active) setLoading(false);
      }
    };
    const stopRefresh = watchVisibleRefresh(load);
    return () => {
      active = false;
      stopRefresh();
    };
  }, [requestIdentity, profileId, enabled, staff, attempt]);

  const current = enabled && snapshot.identity === requestIdentity;
  const error = failure.identity === requestIdentity ? failure.message : "";
  return { clients: current ? snapshot.clients : [], own: current ? snapshot.own : null, loading: enabled && (loading || (!error && !current)), error: enabled ? error : "", retry };
}
