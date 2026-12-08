"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UiText } from "@/app/context/LanguageContext";
import TeamAssessmentHistory from "./TeamAssessmentHistory";
import { DetailList, DetailRow, ModalButton, ModalSection, ModalShell } from "./modalkit/ModalKit";

export default function InvestmentManagerDetailsModal({ manager, onClose }) {
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef(null);
  const managerId = String(manager._id || manager.id);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const trigger = document.activeElement;
    const main = document.querySelector("main.site-main");
    const previousInert = main?.inert;
    if (main) main.inert = true;
    const focusables = () => [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = () => (focusables()[0] || dialog).focus({ preventScroll: true });
    const keepInside = (event) => { if (!dialog.contains(event.target)) first(); };
    const trapTab = (event) => {
      if (event.key !== "Tab") return;
      const elements = focusables(), firstElement = elements[0], lastElement = elements[elements.length - 1];
      if (!firstElement) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) { event.preventDefault(); lastElement.focus(); }
      else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) { event.preventDefault(); firstElement.focus(); }
    };
    document.addEventListener("focusin", keepInside, true);
    document.addEventListener("keydown", trapTab, true);
    first();
    return () => {
      document.removeEventListener("focusin", keepInside, true);
      document.removeEventListener("keydown", trapTab, true);
      if (main) main.inert = previousInert;
      requestAnimationFrame(() => {
        if (document.querySelector(".manager-details-overlay")) return;
        const replacement = [...document.querySelectorAll("[data-manager-details]")].find((element) => element.dataset.managerDetails === managerId);
        const target = trigger?.isConnected ? trigger : replacement;
        if (!target?.closest("[inert]")) target?.focus({ preventScroll: true });
      });
    };
  }, [managerId]);

  return createPortal(<ModalShell
    icon="user"
    title="Investment Manager Details"
    subtitle={manager.fullName || manager.username}
    size="lg"
    overlayClassName="manager-details-overlay"
    wrapperProps={{ ref: dialogRef, tabIndex: -1 }}
    onClose={busy ? undefined : onClose}
    dismissOnOverlay={!busy}
    closeLogTitle="Close Investment Manager details"
    footer={<ModalButton icon="x" onClick={onClose} disabled={busy} data-log-title="Close Investment Manager details"><UiText text="Close" /></ModalButton>}
  >
    <ModalSection icon="user" title="Investment Manager">
      <DetailList>
        <DetailRow label="Name" value={manager.fullName || manager.username} />
        <DetailRow label="Username" value={manager.username} />
        <DetailRow label="Email" value={manager.email} />
        <DetailRow label="Phone" value={manager.phone} />
        <DetailRow label="Company" value={manager.companyName} />
      </DetailList>
    </ModalSection>
    <ModalSection icon="file" title="Team Leader Assessment">
      <TeamAssessmentHistory memberId={managerId} onBusyChange={setBusy} />
    </ModalSection>
  </ModalShell>, document.body);
}
