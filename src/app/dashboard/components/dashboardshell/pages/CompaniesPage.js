"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useRef, useState } from "react";
import { useUser } from "@/app/context/UserContext";
import GenericTable from "./GenericTable";
import DeleteConfirmModal from "./DeleteConfirmModal";
import { Icon, ModalButton, ModalShell } from "./modalkit/ModalKit";
import { CompanyFormFields } from "./superadmin/SuperadminForms";
import { logUIAction } from "@/lib/logUIAction";
import { companyStorageStatusLabel } from "./superadmin/CompanyDocumentStorage";
import CompanyDetailsModal from "./superadmin/CompanyDetailsModal";
import { uploadCompanyLogo } from "@/lib/clientCompanyLogo";

export default function CompaniesPage() {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const identity = `${user?.role || ""}:${user?.id || user?._id || ""}`;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editCompanyId, setEditCompanyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewSelection, setViewSelection] = useState(null);
  const viewTrigger = useRef(null);
  const viewedCompany = user?.role === "superadmin" && viewSelection?.identity === identity
    ? companies.find((company) => company._id === viewSelection.id) : null;
  const [editSaving, setEditSaving] = useState(false);
  const [editLogoFile, setEditLogoFile] = useState(null);
  const [editSaveMessage, setEditSaveMessage] = useState("");
  const [editSaveDetail, setEditSaveDetail] = useState("");
  const [storageBusy, setStorageBusy] = useState(false);
  const editOperation = useRef(0);
  const editPending = useRef(false);
  const [editForm, setEditForm] = useState({
    name: "",
    legalName: "",
    tenantKey: "",
    status: "active",
    primaryContact: { fullName: "", email: "", phone: "" },
    address: {
      line1: "",
      line2: "",
      city: "",
      stateOrProvince: "",
      postalCode: "",
      country: "",
    },
    registrationNumber: "",
    taxId: "",
    website: "",
    logoUrl: "",
    notes: "",
  });

  const openView = (company, event) => {
    if (!company?._id) return;
    viewTrigger.current = event.currentTarget;
    setViewSelection({ id: company._id, identity });
    logUIAction("record_viewed", { title: `Viewed company: ${company.name || company._id}`, entityType: "company", entity: { id: company._id, name: company.name } });
  };

  const closeView = () => {
    const owner = identity;
    const companyId = viewSelection?.id;
    setViewSelection(null);
    requestAnimationFrame(() => {
      if (identityRef.current !== owner) return;
      // Table cells may remount when opening/closing the dialog. Resolve the
      // current View button instead of relying on the original DOM element.
      const trigger = viewTrigger.current?.isConnected ? viewTrigger.current
        : [...document.querySelectorAll(".company-management-page [data-company-view-id]")]
          .find((element) => element.dataset.companyViewId === companyId);
      trigger?.focus();
    });
  };

  const handleDelete = (id) => {
    if (!id) return;
    const target = companies.find((c) => c._id === id) || null;
    setDeleteTarget(target || { _id: id });
  };

  const performDelete = async (target) => {
    const id = target?._id;
    if (!id) return;
    await fetch(`/api/companies?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setCompanies((prev) => prev.filter((c) => c._id !== id));
    // 🔒 Audit log: company deleted (store the removed entry)
    logUIAction("record_deleted", {
      title: `Deleted company: ${target?.name || id}`,
      entityType: "company",
      entity: {
        id,
        name: target?.name || null,
        tenantKey: target?.tenantKey || null,
        email: target?.primaryContact?.email || null,
      },
    });
  };

  const handleEmail = (email) => {
    if (email) {
      window.location.href = `mailto:${email}`;
    }
  };

  const setNestedValue = (obj, path, value) => {
    const keys = path.split(".");
    const next = { ...obj };
    let cur = next;
    for (let i = 0; i < keys.length - 1; i++) {
      cur[keys[i]] = { ...cur[keys[i]] };
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
    return next;
  };

  const handleEditChange = (path) => (e) => {
    const value = e?.target?.type === "checkbox" ? e.target.checked : e.target.value;
    setEditForm((prev) => setNestedValue(prev, path, value));
  };

  const openEditModal = (company) => {
    if (!company?._id) return;
    setEditCompanyId(company._id);
    setEditForm({
      name: company.name || "",
      legalName: company.legalName || "",
      tenantKey: company.tenantKey || "",
      status: company.status || "active",
      primaryContact: {
        fullName: company.primaryContact?.fullName || "",
        email: company.primaryContact?.email || "",
        phone: company.primaryContact?.phone || "",
      },
      address: {
        line1: company.address?.line1 || "",
        line2: company.address?.line2 || "",
        city: company.address?.city || "",
        stateOrProvince: company.address?.stateOrProvince || "",
        postalCode: company.address?.postalCode || "",
        country: company.address?.country || "",
      },
      registrationNumber: company.registrationNumber || "",
      taxId: company.taxId || "",
      website: company.website || "",
      logoUrl: company.logoUrl || "",
      logo: company.logo || null,
      notes: company.notes || "",
      documentStorage: company.documentStorage || null,
    });
    setShowEditModal(true);
    setStorageBusy(false);
    setEditLogoFile(null); setEditSaveMessage(""); setEditSaveDetail("");
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editCompanyId || editPending.current || storageBusy) return;
    const owner = identity, companyId = editCompanyId, operation = ++editOperation.current;
    const isCurrent = () => identityRef.current === owner && editOperation.current === operation;
    editPending.current = true; setEditSaving(true);
    setEditSaveMessage(""); setEditSaveDetail("");
    const payload = { ...editForm };
    delete payload.documentStorage;
    delete payload.logoUrl;
    delete payload.logo;
    let detailsSaved = false;
    try {
    const res = await fetch(`/api/companies?id=${encodeURIComponent(companyId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await res.json().catch(() => ({}));
    if (!isCurrent()) return;
    if (!res.ok || !result.company?._id) {
      setEditSaveMessage(result?.error || "Failed to update company");
      return;
    }
    detailsSaved = true;
    if (result?.company?._id) {
      setCompanies((prev) => prev.map((c) => (c._id === result.company._id ? result.company : c)));
      setEditForm((current) => ({ ...current, logo: result.company.logo || null, logoUrl: result.company.logoUrl || "" }));
    }
    // 🔒 Audit log: company edited (store the updated entry)
    logUIAction("record_updated", {
      title: `Edited company: ${result?.company?.name || editForm.name}`,
      entityType: "company",
      entity: {
        id: editCompanyId,
        name: result?.company?.name || editForm.name,
        tenantKey: editForm.tenantKey,
        email: editForm.primaryContact?.email,
        status: editForm.status,
      },
    });
    if (editLogoFile) {
      const company = await uploadCompanyLogo(companyId, editLogoFile);
      if (!isCurrent()) return;
      setCompanies((current) => current.map((entry) => entry._id === company._id ? company : entry));
    }
    setShowEditModal(false);
    setEditCompanyId(null);
    setEditLogoFile(null);
    } catch (error) {
      if (isCurrent()) {
        setEditSaveMessage(detailsSaved && editLogoFile
          ? "Company details were saved, but the logo could not be uploaded. Please try again."
          : "Failed to update company");
        setEditSaveDetail(detailsSaved && editLogoFile ? error.message : "");
      }
    } finally {
      if (isCurrent()) { editPending.current = false; setEditSaving(false); }
    }
  };

  const closeEditModal = () => {
    editOperation.current += 1; editPending.current = false;
    setEditSaving(false); setStorageBusy(false);
    setShowEditModal(false);
    setEditCompanyId(null);
    setEditLogoFile(null); setEditSaveMessage(""); setEditSaveDetail("");
  };

  useEffect(() => {
    let active = true;
    setCompanies([]); setLoading(true); setShowEditModal(false); setEditCompanyId(null); setDeleteTarget(null);
    setViewSelection(null);
    setEditLogoFile(null); setEditSaveMessage(""); setEditSaveDetail("");
    editOperation.current += 1; editPending.current = false; setEditSaving(false); setStorageBusy(false);
    if (user?.role !== "superadmin") { setLoading(false); return () => { active = false; }; }
    fetch("/api/companies", { credentials: "include", cache: "no-store" })
      .then((res) => res.json())
      .then((data) => { if (active) setCompanies(data.companies || []); })
      .catch(() => { if (active) setCompanies([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; editOperation.current += 1; };
  }, [identity, user?.role]);

  const tableTitle ="Companies";
  const tableDescription = "All companies in the system. Search, filter, and manage companies here.";

  // Use fixed columns for the companies table
  const columns = [
    { accessorKey: "name", header: "Name" },
    { accessorKey: "legalName", header: "Legal Name" },
    { accessorKey: "primaryContact.fullName", header: "Primary Contact" },
    { accessorKey: "primaryContact.email", header: "Email" },
    { id: "documentStorage", header: "Document Storage", accessorFn: (company) => `${companyStorageStatusLabel(company.documentStorage)} ${company.documentStorage?.accountEmail || ""}`,
      cell: ({ row }) => <span className="company-storage-table"><span><UiText text={companyStorageStatusLabel(row.original.documentStorage)} /></span><small>{row.original.documentStorage?.accountEmail || ""}</small></span> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="management-row-actions">
          <button type="button" onClick={(event) => openView(row.original, event)}
            title={tUi("Company details")} className="management-row-action is-info"
            data-company-view-id={row.original._id} data-log-title={`View company details: ${row.original._id}`}>
            <Icon name="eye" size={16} /><UiText text="View" />
          </button>
          <button
            type="button"
            onClick={() => handleEmail(row?.original?.primaryContact?.email)}
            title={tUi("Send email now")}
            className="management-row-action is-neutral"
          >
            <Icon name="mail" size={16} /><UiText text={"Email"} /></button>
          <button
            type="button"
            onClick={() => openEditModal(row?.original)}
            title={tUi("Edit company details")}
            className="management-row-action is-edit"
          >
            <Icon name="pencil" size={16} /><UiText text={"Edit"} /></button>
          <button
            type="button"
            onClick={() => handleDelete(row?.original?._id)}
            title={tUi("Delete company")}
            className="management-row-action is-danger"
          >
            <Icon name="trash" size={16} /><UiText text={"Delete"} /></button>
        </div>
      ),
    },
  ];

  return (
    <div className="company-management-page">
      <GenericTable
        title={tableTitle}
        description={tableDescription}
        data={companies}
        columns={columns}
        filterableFields={columns.filter((col) => col.accessorKey).map((col) => col.accessorKey)}
        actions={[]}
        loading={loading}
        onCompanyCreated={(newCompany) => setCompanies((prev) => prev.some((company) => company._id === newCompany._id)
          ? prev.map((company) => company._id === newCompany._id ? newCompany : company) : [newCompany, ...prev])}
        disableRowModal
      />

      {viewedCompany && <CompanyDetailsModal company={viewedCompany} onClose={closeView} />}

      {showEditModal && (
        <ModalShell
          as="form"
          wrapperProps={{ onSubmit: handleEditSubmit }}
          icon="building"
          title="Edit Company"
          subtitle="Update the company's details, contact information, and settings."
          onClose={closeEditModal}
          closeLogTitle="Closed Edit Company form"
          size="lg"
          overlayClassName="mk-company-overlay"
          dismissOnOverlay={false}
          footer={
            <>
              <ModalButton variant="danger" onClick={closeEditModal}><UiText text={"Cancel"} /></ModalButton>
              <ModalButton variant="primary" icon="save" type="submit" disabled={editSaving || storageBusy}><UiText text={"Save Changes"} /></ModalButton>
            </>
          }
        >
          <fieldset disabled={editSaving} className="company-logo-save-fields"><CompanyFormFields
            form={editForm}
            onChange={handleEditChange}
            mode="edit"
            companyId={editCompanyId}
            logoFile={editLogoFile}
            onLogoChange={setEditLogoFile}
            disabled={editSaving}
            onStorageBusyChange={setStorageBusy}
            onStorageUpdated={(documentStorage) => {
              setEditForm((current) => ({ ...current, documentStorage }));
              setCompanies((current) => current.map((company) => company._id === editCompanyId ? { ...company, documentStorage } : company));
            }}
          /></fieldset>
          {editSaveMessage && <p className="company-logo-save-message" role="alert"><UiText text={editSaveMessage} /></p>}
          {editSaveDetail && <p className="company-logo-save-message"><UiText text={editSaveDetail} /></p>}
        </ModalShell>
      )}

      <DeleteConfirmModal
        open={!!deleteTarget}
        itemLabel={deleteTarget ? `company "${deleteTarget.name || ""}"` : "this company"}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          await performDelete(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
