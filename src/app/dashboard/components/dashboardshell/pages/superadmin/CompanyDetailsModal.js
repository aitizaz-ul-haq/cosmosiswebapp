"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { UiText } from "@/app/context/LanguageContext";
import { formatBytes } from "@/lib/clientDocuments";
import { DetailList, DetailRow, ModalButton, ModalGrid, ModalSection, ModalShell, StatusPill } from "../modalkit/ModalKit";
import { companyStorageStatusLabel } from "./CompanyDocumentStorage";

export default function CompanyDetailsModal({ company, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const main = document.querySelector("main.site-main");
    const wasInert = main?.inert;
    if (main) main.inert = true;
    const buttons = () => [...(dialog.current?.querySelectorAll("button") || [])].filter((button) => !button.disabled);
    buttons()[0]?.focus();
    const trapTab = (event) => {
      if (event.key !== "Tab") return;
      const items = buttons(), first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", trapTab);
    return () => {
      document.removeEventListener("keydown", trapTab);
      if (main) main.inert = wasInert;
    };
  }, []);

  const storage = company.documentStorage || {};
  const address = company.address || {};
  const addressLines = [address.line1, address.line2, [address.city, address.stateOrProvince, address.postalCode].filter(Boolean).join(", "), address.country].filter(Boolean);
  const status = company.status === "active" ? "Active" : company.status === "suspended" ? "Suspended" : "Unavailable";
  const quota = (bytes) => Number.isSafeInteger(bytes) && bytes >= 0 ? formatBytes(bytes) : <UiText text="Unavailable" />;

  return createPortal(
    <ModalShell icon="building" title="Company details" subtitle={company.name} size="lg"
      wrapperProps={{ ref: dialog }} onClose={onClose} closeLogTitle={`Close company details: ${company._id}`}
      footer={<ModalButton onClick={onClose}><UiText text="Close" /></ModalButton>}>
      <ModalGrid>
        <ModalSection icon="building" tone="green" title="Company details">
          <DetailList>
            <DetailRow label="Company Name" value={company.name} />
            <DetailRow label="Legal Name" value={company.legalName} />
            <DetailRow label="Tenant Key" value={company.tenantKey} />
            <DetailRow label="Status" value={<StatusPill status={company.status} tone={company.status === "suspended" ? "amber" : "slate"}><UiText text={status} /></StatusPill>} />
            <DetailRow label="Registration No." value={company.registrationNumber} />
            <DetailRow label="Tax ID" value={company.taxId} />
            <DetailRow label="Website" value={company.website} />
          </DetailList>
        </ModalSection>
        <ModalSection icon="user" tone="blue" title="Primary contact">
          <DetailList>
            <DetailRow label="Full name" value={company.primaryContact?.fullName} />
            <DetailRow label="Email" value={company.primaryContact?.email} />
            <DetailRow label="Phone" value={company.primaryContact?.phone} />
          </DetailList>
        </ModalSection>
        <ModalSection icon="pin" tone="violet" title="Company address">
          <DetailList><DetailRow label="Address" value={addressLines.length ? <>{addressLines.map((line, index) => <div key={index}>{line}</div>)}</> : null} /></DetailList>
        </ModalSection>
        <ModalSection icon="file" tone="blue" title="Document Storage Configuration">
          <DetailList>
            <DetailRow label="Storage Provider" value="Google Drive" />
            <DetailRow label="Connection Status" value={<UiText text={companyStorageStatusLabel(storage)} />} />
            <DetailRow label="Google Account Email" value={storage.accountEmail} />
            <DetailRow label="Root Folder Name" value={storage.rootFolderName} />
            <DetailRow label="Root Folder ID" value={storage.rootFolderId} />
            <DetailRow label="Total Google Account Capacity" value={quota(storage.totalStorage)} />
            <DetailRow label="Google Account Storage Used" value={quota(storage.usedStorage)} />
            <DetailRow label="Available Google Account Storage" value={quota(storage.availableStorage)} />
          </DetailList>
        </ModalSection>
      </ModalGrid>
      <ModalSection icon="file" title="Additional information"><DetailList><DetailRow label="Notes" value={company.notes} /></DetailList></ModalSection>
    </ModalShell>,
    document.body
  );
}
