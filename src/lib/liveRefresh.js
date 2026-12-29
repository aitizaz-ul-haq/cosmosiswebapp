// Refresh visible dashboards without overlapping requests or cancelling reads.
export function watchVisibleRefresh(refresh, interval = 3000) {
  let stopped = false, pending = false, queued = false;
  const run = async () => {
    if (stopped || document.visibilityState === "hidden") return;
    if (pending) { queued = true; return; }
    pending = true;
    try { await refresh(); }
    finally {
      pending = false;
      if (queued && !stopped) { queued = false; run(); }
    }
  };
  const timer = window.setInterval(run, interval);
  window.addEventListener("focus", run);
  window.addEventListener("cosmosis:onboarding-updated", run);
  window.addEventListener("cosmosis:staff-reports-updated", run);
  document.addEventListener("visibilitychange", run);
  run();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener("focus", run);
    window.removeEventListener("cosmosis:onboarding-updated", run);
    window.removeEventListener("cosmosis:staff-reports-updated", run);
    document.removeEventListener("visibilitychange", run);
  };
}
