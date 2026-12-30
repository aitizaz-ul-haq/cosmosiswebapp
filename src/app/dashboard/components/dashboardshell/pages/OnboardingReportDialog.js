"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ModalShell } from "./modalkit/ModalKit";
import "./styles/clientreports.css";
import "./styles/onboardingreports.css";

export async function onboardingReportRequest(url, options) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Unable to load onboarding reports. Please try again.");
  return data;
}

export function reportDate(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "—";
  return new Date(value).toLocaleString("en-GB", {
    year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short",
  });
}

// Portaled staff dialogs share focus containment and release the page on unmount.
export default function OnboardingReportDialog({ children, onSubmit, className = "", initialFocus, returnFocusSelector, ...props }) {
  const dialogRef = useRef(null);
  const triggerRef = useRef(typeof document !== "undefined" ? document.activeElement : null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const trigger = triggerRef.current;
    const main = document.querySelector("main.site-main"), previousInert = main?.inert;
    if (main) main.inert = true;
    const focusables = () => [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = () => (focusables()[0] || dialog).focus({ preventScroll: true });
    const keepInside = (event) => { if (!dialog.contains(event.target)) first(); };
    const trap = (event) => {
      if (event.key !== "Tab") return;
      const elements = focusables(), firstElement = elements[0], lastElement = elements[elements.length - 1];
      if (!firstElement) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) { event.preventDefault(); lastElement.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) { event.preventDefault(); firstElement.focus(); }
    };
    document.addEventListener("focusin", keepInside, true);
    document.addEventListener("keydown", trap, true);
    const preferred = initialFocus ? dialog.querySelector(initialFocus) : null;
    if (preferred && !preferred.disabled) preferred.focus({ preventScroll: true });
    else first();
    return () => {
      document.removeEventListener("focusin", keepInside, true);
      document.removeEventListener("keydown", trap, true);
      if (main) main.inert = previousInert;
      requestAnimationFrame(() => {
        if (document.querySelector(".onboarding-report-overlay")) return;
        const fallback = returnFocusSelector?.split(",").map((selector) => document.querySelector(selector.trim())).find(Boolean);
        const target = trigger?.isConnected ? trigger : fallback;
        if (target && !target.closest("[inert]")) target.focus({ preventScroll: true });
      });
    };
  }, [initialFocus, returnFocusSelector]);
  return createPortal(<ModalShell icon="file" size="lg" {...props}
    overlayClassName={`client-report-overlay onboarding-report-overlay ${className}`.trim()}
    as={onSubmit ? "form" : "div"} wrapperProps={{ ref: dialogRef, tabIndex: -1, onSubmit }}>
    {children}
  </ModalShell>, document.body);
}
