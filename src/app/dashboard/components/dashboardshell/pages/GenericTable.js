"use client";
import { useTranslation } from "@/app/context/LanguageContext";


import { useEffect, useMemo, useRef, useState } from "react";
import { useReactTable, getCoreRowModel, getPaginationRowModel } from "@tanstack/react-table";
import TableModal from "./pagecomponents/tablemodal";
import GenericTableLoader from "./pagecomponents/generictablecomps/generictableloader";
import GenericTableThead from "./pagecomponents/generictablecomps/generictablethead";
import GenericTableTbody from "./pagecomponents/generictablecomps/generictabletbody";
import ManagementTableToolbar from "./pagecomponents/ManagementTableToolbar";
import ManagementTablePagination from "./pagecomponents/ManagementTablePagination";
import TablePageLayout from "./pagecomponents/TablePageLayout";
import { AddCompanyModal, AddUserModal } from "./superadmin/SuperadminForms";
import { logUIAction } from "@/lib/logUIAction";
import { getRoleLabel } from "@/lib/roles";
import { useUser } from "@/app/context/UserContext";
import { getDashboardPageSize } from "@/lib/dashboardPagination";
import { EMPTY_COMPANY_STORAGE } from "./superadmin/CompanyDocumentStorage";
import { uploadCompanyLogo } from "@/lib/clientCompanyLogo";

const NO_FIELDS = [];
const emptyCompanyForm = () => ({
  name: "", legalName: "", tenantKey: "", status: "active", primaryContact: { fullName: "", email: "", phone: "" },
  address: { line1: "", line2: "", city: "", stateOrProvince: "", postalCode: "", country: "" },
  registrationNumber: "", taxId: "", website: "", brand: { primaryColor: "", secondaryColor: "", emailFromName: "" },
  notes: "", documentStorage: { ...EMPTY_COMPANY_STORAGE },
});

export default function GenericTable({
  title = "Table",
  description = "",
  className = "",
  data = [],
  columns = [],
  filterableFields = NO_FIELDS,
  actions = [],
  loading = false,
  onUserCreated,
  onCompanyCreated,
  disableRowModal = false,
  onAddRM,
  onAddClient,
  addDisabled = false,
  addDisabledReason = "",
  onAddTeam,
  hideDefaultFilter = false,
  leadingFiltersSlot = null,
  filtersSlot = null,
  resetPaginationKey,
  matchAllSearchTerms = false,
}) {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const pageSize = getDashboardPageSize(user?.role);
  const [filterField, setFilterField] = useState("all");
  const [filterValue, setFilterValue] = useState("");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize,
  });
  useEffect(() => {
    setPagination({ pageIndex: 0, pageSize });
  }, [pageSize]);
  const [selectedRow, setSelectedRow] = useState(null);
  const [showAddCompanyModal, setShowAddCompanyModal] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [companyForm, setCompanyForm] = useState(emptyCompanyForm);
  const [companyLogoFile, setCompanyLogoFile] = useState(null);
  const [createdCompany, setCreatedCompany] = useState(null);
  const [companySaveMessage, setCompanySaveMessage] = useState("");
  const [companySaveDetail, setCompanySaveDetail] = useState("");
  const [companySaving, setCompanySaving] = useState(false);
  const [companyStorageBusy, setCompanyStorageBusy] = useState(false);
  const savingCompany = useRef(false);
  const companyOperation = useRef(0);
  const companyOwner = `${user?.role || ""}:${user?.companyId || ""}:${user?.id || user?._id || ""}`;
  const companyOwnerRef = useRef(companyOwner);
  companyOwnerRef.current = companyOwner;
  const [userForm, setUserForm] = useState({
    username: "",
    passwordHash: "",
    role: "client",
    companyId: "",
    documentCompanyIds: [],
    fullName: "",
    email: "",
    phone: "",
  });

  useEffect(() => {
    setShowAddCompanyModal(false);
    setCompanyForm(emptyCompanyForm());
    setCompanyLogoFile(null); setCreatedCompany(null); setCompanySaveMessage(""); setCompanySaveDetail("");
    setCompanySaving(false); setCompanyStorageBusy(false); savingCompany.current = false;
    companyOperation.current += 1;
    return () => { companyOperation.current += 1; };
  }, [companyOwner]);

  const closeAddCompany = () => {
    companyOperation.current += 1;
    savingCompany.current = false; setCompanySaving(false); setCompanyStorageBusy(false);
    setShowAddCompanyModal(false); setCompanyForm(emptyCompanyForm());
    setCompanyLogoFile(null); setCreatedCompany(null); setCompanySaveMessage(""); setCompanySaveDetail("");
  };

  useEffect(() => {
    if (!showAddUserModal) return;
    fetch("/api/companies", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => setCompanies(Array.isArray(data.companies) ? data.companies : []))
      .catch(() => setCompanies([]));
  }, [showAddUserModal]);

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

  const handleCompanyChange = (path) => (e) => {
    const value = e?.target?.type === "checkbox" ? e.target.checked : e.target.value;
    setCompanyForm((prev) => setNestedValue(prev, path, value));
  };

  const handleUserChange = (key) => (e) => {
    const value = e?.target?.value ?? "";
    setUserForm((prev) => ({ ...prev, [key]: value,
      ...(key === "role" && value !== "supervisor" ? { documentCompanyIds: [] } : {}),
      ...(key === "companyId" ? { documentCompanyIds: prev.documentCompanyIds.filter((id) => id !== value) } : {}),
    }));
  };

  const isEmpty = (v) =>
    v == null || (typeof v === "string" && v.trim() === "");

  const isCompanyFormValid = (f) =>
    ![
      f.name,
      f.legalName,
      f.tenantKey,
      f.status,
      f.primaryContact.fullName,
      f.primaryContact.email,
      f.primaryContact.phone,
      f.address.line1,
      f.address.line2,
      f.address.city,
      f.address.stateOrProvince,
      f.address.postalCode,
      f.address.country,
      f.registrationNumber,
      f.taxId,
      f.website,
      f.brand.primaryColor,
      f.brand.secondaryColor,
      f.brand.emailFromName,
      f.notes,
    ].some(isEmpty);

  const isUserFormValid = (f) =>
    ![f.username, f.passwordHash, f.role, f.companyId, f.fullName, f.email, f.phone].some(isEmpty);

  const handleCompanySubmit = async (e) => {
    e.preventDefault();
    if (!isCompanyFormValid(companyForm) || savingCompany.current || companyStorageBusy) return;
    const owner = companyOwner, version = ++companyOperation.current;
    const isCurrent = () => companyOperation.current === version && companyOwnerRef.current === owner;
    savingCompany.current = true; setCompanySaving(true);
    setCompanySaveMessage(""); setCompanySaveDetail("");
    const payload = { ...companyForm };
    delete payload.logoUrl;
    if (!payload.documentStorage?.accountEmail?.trim() && !payload.documentStorage?.refreshToken?.trim()) delete payload.documentStorage;
    if (createdCompany) delete payload.documentStorage;
    let savedCompany = createdCompany;
    let detailsSaved = false;
    try {
    const res = await fetch(createdCompany ? `/api/companies?id=${encodeURIComponent(createdCompany._id)}` : "/api/companies", {
      method: createdCompany ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    const result = await res.json().catch(() => ({}));
    if (!isCurrent()) return;
    if (!res.ok || !result.company?._id) {
      setCompanySaveMessage(result?.error || (createdCompany ? "Failed to update company" : "Failed to create company"));
      return;
    }
    savedCompany = result.company;
    detailsSaved = true;
    setCreatedCompany(savedCompany);
    setCompanyForm((current) => ({ ...current, documentStorage: savedCompany.documentStorage || null }));
    onCompanyCreated?.(savedCompany);
    // 🔒 Audit log: company created (store the created entry)
    logUIAction(createdCompany ? "record_updated" : "record_created", {
      title: `${createdCompany ? "Edited" : "Created"} company: ${savedCompany.name || companyForm.name}`,
      entityType: "company",
      entity: {
        id: savedCompany._id,
        name: savedCompany.name || companyForm.name,
        legalName: companyForm.legalName,
        tenantKey: companyForm.tenantKey,
        email: companyForm.primaryContact?.email,
      },
    });
    if (companyLogoFile) {
      const withLogo = await uploadCompanyLogo(savedCompany._id, companyLogoFile);
      if (!isCurrent()) return;
      savedCompany = withLogo;
      setCreatedCompany(withLogo);
      onCompanyCreated?.(withLogo);
    }
    setCompanyForm(emptyCompanyForm());
    setCompanyLogoFile(null); setCreatedCompany(null);
    setShowAddCompanyModal(false);
    if (result.storageWarning) window.alert(tUi("The company was created, but Google Drive is not connected. Open Edit Company to complete the storage connection."));
    } catch (error) {
      if (isCurrent()) {
        setCompanySaveMessage(detailsSaved && companyLogoFile
          ? "Company details were saved, but the logo could not be uploaded. Please try again."
          : createdCompany ? "Failed to update company" : "Failed to create company");
        setCompanySaveDetail(detailsSaved && companyLogoFile ? error.message : "");
      }
    } finally {
      if (isCurrent()) { savingCompany.current = false; setCompanySaving(false); }
    }
  };

  const handleUserSubmit = async (e) => {
    e.preventDefault();
    if (!isUserFormValid(userForm)) return;
    const payload = {
      ...userForm,
      companyId: userForm.companyId || null,
    };
    if (payload.role !== "supervisor") delete payload.documentCompanyIds;
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      window.alert(tUi(result?.error || "Failed to create user"));
      return;
    }
    if (result?.user && typeof onUserCreated === "function") {
      onUserCreated(result.user);
    }
    // 🔒 Audit log: user created (store the created entry, never the password)
    logUIAction("record_created", {
      title: `Created user: ${result?.user?.fullName || userForm.fullName} (${getRoleLabel(userForm.role)})`,
      entityType: "user",
      entity: {
        id: result?.user?._id || null,
        username: userForm.username,
        fullName: userForm.fullName,
        email: userForm.email,
        role: userForm.role,
        companyId: userForm.companyId || null,
        ...(userForm.role === "supervisor" ? { documentCompanyIds: userForm.documentCompanyIds } : {}),
      },
    });
    setUserForm({
      username: "",
      passwordHash: "",
      role: "client",
      companyId: "",
      documentCompanyIds: [],
      fullName: "",
      email: "",
      phone: "",
    });
    setShowAddUserModal(false);
  };

  const searchableFields = useMemo(() => {
    const fields = filterableFields.filter(Boolean);
    if (fields.length && user?.role !== "supervisor") return fields;
    return columns
      .filter((column) => column.accessorKey || column.accessorFn)
      .map((column) => column.accessorKey || column.id)
      .filter(Boolean);
  }, [columns, filterableFields, user?.role]);

  const filteredData = useMemo(() => {
    const query = filterValue.trim().toLowerCase();
    if (!query) return data;
    const terms = matchAllSearchTerms ? query.split(/\s+/) : [query];
    const fields = filterField === "all" ? searchableFields : [filterField];
    return data.filter((row, index) => terms.every((term) => fields.some((field) => {
      const column = columns.find((item) => (item.accessorKey || item.id) === field);
      const value = column?.accessorFn
        ? column.accessorFn(row, index)
        : field.split(".").reduce((current, key) => current?.[key], row);
      const text = field === "role"
        ? getRoleLabel(value)
        : value instanceof Date ? value.toISOString() : String(value ?? "");
      // Supplement broad search while keeping a selected column limited to its own value.
      const extraText = filterField === "all" ? column?.meta?.searchValue?.(row, index) : "";
      return `${text} ${extraText ?? ""}`.toLowerCase().includes(term);
    })));
  }, [data, columns, filterField, filterValue, searchableFields, matchAllSearchTerms]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [filterField, filterValue, resetPaginationKey]);

  useEffect(() => {
    const lastPage = Math.max(0, Math.ceil(filteredData.length / pageSize) - 1);
    setPagination((prev) => prev.pageIndex > lastPage ? { ...prev, pageIndex: lastPage } : prev);
  }, [filteredData.length, pageSize]);

  // Table setup
  const table = useReactTable({
    data: filteredData,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    // Visible refreshes replace the records without changing the user's selected page.
    autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const addAction = title === "Companies"
    ? { onClick: () => setShowAddCompanyModal(true), label: "Add Company", logTitle: "New Company button clicked" }
    : title === "Users"
      ? { onClick: () => setShowAddUserModal(true), label: "Add User", logTitle: "New User button clicked" }
      : onAddTeam
        ? { onClick: onAddTeam, label: "Add Team", logTitle: "Add Team button clicked" }
        : onAddRM
          ? { onClick: onAddRM, label: "Add Investment Manager", logTitle: "New Investment Manager button clicked" }
          : onAddClient
            ? { onClick: onAddClient, label: "Add Client", logTitle: "New Client button clicked" }
            : null;

  return (
    <>
      <TablePageLayout title={title} description={description} loading={loading} className={className}>
        <ManagementTableToolbar
          title={title}
          columns={columns}
          filterableFields={searchableFields}
          filterField={filterField}
          setFilterField={setFilterField}
          filterValue={filterValue}
          setFilterValue={setFilterValue}
          hideDefaultFilter={hideDefaultFilter}
          leadingFilters={leadingFiltersSlot}
          customFilters={filtersSlot}
          onAdd={addAction?.onClick}
          addLabel={addAction?.label}
          addLogTitle={addAction?.logTitle}
          addDisabled={addDisabled}
          addDisabledReason={addDisabledReason}
        />
        {loading ? <GenericTableLoader /> : (
          <>
            <div className="management-table-scroll" role="region" aria-label={tUi("{value0} table", { value0: title })} tabIndex={0}>
              <table className="generic-table">
                <GenericTableThead table={table} actions={actions} />
                <GenericTableTbody
                  table={table}
                  filteredData={filteredData}
                  columns={columns}
                  actions={actions}
                  setSelectedRow={disableRowModal ? null : setSelectedRow}
                />
              </table>
            </div>
            <ManagementTablePagination
              pagination={pagination}
              total={filteredData.length}
              onPageChange={(pageIndex) => table.setPageIndex(pageIndex)}
            />
          </>
        )}
      </TablePageLayout>

      {showAddCompanyModal && (
        <AddCompanyModal
          form={companyForm}
          onChange={handleCompanyChange}
          onSubmit={handleCompanySubmit}
          onClose={closeAddCompany}
          canSubmit={!companySaving && !companyStorageBusy}
          onStorageBusyChange={setCompanyStorageBusy}
          saving={companySaving}
          logoFile={companyLogoFile}
          onLogoChange={setCompanyLogoFile}
          createdCompany={createdCompany}
          saveMessage={companySaveMessage}
          saveDetail={companySaveDetail}
          onStorageUpdated={(documentStorage) => {
            setCompanyForm((current) => ({ ...current, documentStorage }));
            setCreatedCompany((current) => current ? { ...current, documentStorage } : current);
          }}
        />
      )}

      {showAddUserModal && (
        <AddUserModal
          form={userForm}
          onChange={handleUserChange}
          onSubmit={handleUserSubmit}
          onClose={() => setShowAddUserModal(false)}
          companies={companies}
        />
      )}

      {/* Modal */}
      {!disableRowModal && (
        <TableModal
          data={selectedRow}
          onClose={() => setSelectedRow(null)}
          actions={actions.filter((a) => a.type !== "details")}
        />
      )}
    </>
  );
}
