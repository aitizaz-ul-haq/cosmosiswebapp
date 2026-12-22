"use client";
import { UiText, useTranslation } from "@/app/context/LanguageContext";


import { useState, useEffect, useRef } from "react";
import { useUser } from "@/app/context/UserContext";
import { getRoleLabel } from "@/lib/roles";
import { useDashboardPageLoading } from "./loading/DashboardPageLoading";
import CosmosisLoader from "./loading/CosmosisLoader";
import { ModalButton, ModalGrid, ModalInput, ModalShell } from "./modalkit/ModalKit";
import SettingsSections from "./SettingsSections";
import CompanyLogoField, { CompanyLogoPreview } from "./superadmin/CompanyLogoField";
import { uploadCompanyLogo } from "@/lib/clientCompanyLogo";
import "./styles/managementtable.css";
import "./styles/profilepage.css";

const companyFormFor = (company = {}) => ({
  name: company.name || "",
  legalName: company.legalName || "",
  website: company.website || "",
  registrationNumber: company.registrationNumber || "",
  taxId: company.taxId || "",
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
});

export default function ProfilePage({ settings = false }) {
  const { t: tUi } = useTranslation();
  const { user } = useUser();
  const identity = `${user?.id || user?._id || ""}:${user?.role || ""}:${user?.companyId || ""}`;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const companyOperation = useRef(0);
  const companyPending = useRef(false);
  const [companyLogoFile, setCompanyLogoFile] = useState(null);
  const [companySaving, setCompanySaving] = useState(false);
  const [userDetails, setUserDetails] = useState(null);
  const [companyDetails, setCompanyDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showCompanyEditModal, setShowCompanyEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: "",
    email: "",
    phone: "",
  });
  const [companyEditForm, setCompanyEditForm] = useState(companyFormFor);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
  });
  const [passwordErrors, setPasswordErrors] = useState({
    currentPassword: "",
    newPassword: "",
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [editMessage, setEditMessage] = useState({ type: "", text: "" });
  const [companyEditMessage, setCompanyEditMessage] = useState({ type: "", text: "" });
  const [submitting, setSubmitting] = useState(false);

  const managedLoading = useDashboardPageLoading(loading || companyLoading);

  // Refresh account/company reads on identity changes and ignore obsolete responses.
  useEffect(() => {
    let active = true;
    const owner = identity;
    const isCurrent = () => active && identityRef.current === owner;
    companyOperation.current += 1;
    companyPending.current = false;
    setCompanyLogoFile(null);
    setCompanySaving(false);
    setCompanyEditMessage({ type: "", text: "" });
    setShowCompanyEditModal(false);
    setUserDetails(null);
    setCompanyDetails(null);
    setCompanyEditForm(companyFormFor());
    setLoading(true);
    setCompanyLoading(false);
    (async () => {
      try {
        const response = await fetch("/api/me", { credentials: "include", cache: "no-store" });
        const data = await response.json();
        if (!isCurrent() || !response.ok || !data.success) return;
        setUserDetails(data.user);
        setEditForm({ fullName: data.user.fullName || "", email: data.user.email || "", phone: data.user.phone || "" });
        if (data.user.companyId && ["supervisor", "rm"].includes(data.user.role)) {
          setCompanyLoading(true);
          const companyResponse = await fetch(`/api/companies?id=${encodeURIComponent(data.user.companyId)}`, { credentials: "include", cache: "no-store" });
          const result = await companyResponse.json();
          if (!isCurrent() || !companyResponse.ok || !result.company) return;
          setCompanyDetails(result.company);
          setCompanyEditForm(companyFormFor(result.company));
        }
      } catch {
        // The existing unavailable profile/company states provide a retry on navigation.
      } finally {
        if (isCurrent()) { setLoading(false); setCompanyLoading(false); }
      }
    })();
    return () => { active = false; companyOperation.current += 1; };
  }, [identity]);

  const openCompanyEdit = () => {
    if (!companyDetails) return;
    companyOperation.current += 1;
    companyPending.current = false;
    setCompanySaving(false);
    setCompanyLogoFile(null);
    setCompanyEditMessage({ type: "", text: "" });
    setCompanyEditForm(companyFormFor(companyDetails));
    setShowCompanyEditModal(true);
  };

  const closeCompanyEdit = () => {
    companyOperation.current += 1;
    companyPending.current = false;
    setCompanySaving(false);
    setCompanyLogoFile(null);
    setCompanyEditMessage({ type: "", text: "" });
    setCompanyEditForm(companyFormFor(companyDetails || {}));
    setShowCompanyEditModal(false);
  };

  const handleEditFormChange = (e) => {
    const { name, value } = e.target;
    setEditForm((prev) => ({ ...prev, [name]: value }));
    setEditMessage({ type: "", text: "" });
  };

  const handleCompanyEditFormChange = (e) => {
    const { name, value } = e.target;
    const keys = name.split(".");
    if (keys.length > 1) {
      setCompanyEditForm((prev) => ({
        ...prev,
        [keys[0]]: { ...prev[keys[0]], [keys[1]]: value },
      }));
    } else {
      setCompanyEditForm((prev) => ({ ...prev, [name]: value }));
    }
    setCompanyEditMessage({ type: "", text: "" });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setEditMessage({ type: "", text: "" });
    setSubmitting(true);

    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(editForm),
      });

      const data = await res.json();

      if (res.ok) {
        setEditMessage({ type: "success", text: "Profile updated successfully" });
        setUserDetails(data.user);
        setTimeout(() => {
          setShowEditModal(false);
          setEditMessage({ type: "", text: "" });
        }, 1500);
      } else {
        setEditMessage({ type: "error", text: data.error || "Failed to update profile" });
      }
    } catch (err) {
      console.error("Profile update error:", err);
      setEditMessage({ type: "error", text: "An error occurred. Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompanyEditSubmit = async (e) => {
    e.preventDefault();
    if (!companyDetails?._id || companyPending.current) return;
    const owner = identity, companyId = companyDetails._id, operation = ++companyOperation.current;
    const isCurrent = () => identityRef.current === owner && companyOperation.current === operation;
    const logoFile = user?.role === "supervisor" ? companyLogoFile : null;
    companyPending.current = true;
    setCompanyEditMessage({ type: "", text: "" });
    setCompanySaving(true);
    let detailsSaved = false;
    try {
      const res = await fetch(`/api/companies?id=${encodeURIComponent(companyId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(companyEditForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!isCurrent()) return;
      if (!res.ok || !data.company) {
        setCompanyEditMessage({ type: "error", text: data.error || "Failed to update company information" });
        return;
      }
      detailsSaved = true;
      setCompanyDetails(data.company);
      if (logoFile) {
        const company = await uploadCompanyLogo(companyId, logoFile);
        if (!isCurrent()) return;
        setCompanyDetails(company);
      }
      setCompanyLogoFile(null);
      setCompanyEditMessage({ type: "", text: "" });
      setShowCompanyEditModal(false);
    } catch (err) {
      if (isCurrent()) setCompanyEditMessage({ type: "error", text: detailsSaved && logoFile
        ? "Company details were saved, but the logo could not be uploaded. Please try again."
        : "An error occurred. Please try again.", detail: detailsSaved && logoFile ? err.message : "" });
    } finally {
      if (isCurrent()) { companyPending.current = false; setCompanySaving(false); }
    }
  };

  const handlePasswordChange = (e) => {
    const { name, value } = e.target;
    setPasswordForm((prev) => ({ ...prev, [name]: value }));
    // Clear error for this field when user starts typing
    setPasswordErrors((prev) => ({ ...prev, [name]: "" }));
    setMessage({ type: "", text: "" });
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordErrors({ currentPassword: "", newPassword: "" });
    setMessage({ type: "", text: "" });

    // Validation
    let hasError = false;
    const errors = { currentPassword: "", newPassword: "" };

    if (!passwordForm.currentPassword) {
      errors.currentPassword = "Current password is required";
      hasError = true;
    }

    if (!passwordForm.newPassword) {
      errors.newPassword = "New password is required";
      hasError = true;
    } else if (passwordForm.newPassword.length < 6) {
      errors.newPassword = "New password must be at least 6 characters";
      hasError = true;
    } else if (passwordForm.currentPassword && passwordForm.newPassword === passwordForm.currentPassword) {
      errors.newPassword = "New password must be different from current password";
      hasError = true;
    }

    if (hasError) {
      setPasswordErrors(errors);
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch("/api/me/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ type: "success", text: "Password changed successfully" });
        setPasswordForm({ currentPassword: "", newPassword: "" });
        setPasswordErrors({ currentPassword: "", newPassword: "" });
      } else {
        // Handle specific error messages from API
        if (data.error === "Current password is incorrect") {
          setPasswordErrors((prev) => ({ ...prev, currentPassword: data.error }));
        } else if (data.error === "New password must be different from current password") {
          setPasswordErrors((prev) => ({ ...prev, newPassword: data.error }));
        } else {
          setMessage({ type: "error", text: data.error || "Failed to change password" });
        }
      }
    } catch (err) {
      console.error("Password change error:", err);
      setMessage({ type: "error", text: "An error occurred. Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="profile-loading">
        {!managedLoading && <CosmosisLoader label="Loading profile…" />}
      </div>
    );
  }

  if (!userDetails) {
    return <div className="profile-page-container"><UiText text={"Failed to load profile information"} /></div>;
  }

  // Format date
  const formatDate = (dateString) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const isSupervisorOrRm =
    userDetails.role === "supervisor" || userDetails.role === "rm";

  const securityForm = (
    <form className="profile-security-form" onSubmit={handlePasswordSubmit}>
      <div className="profile-security-grid">
        <div className="profile-form-group">
          <label htmlFor="currentPassword" className="profile-form-label"><UiText text={"Current Password"} /></label>
          <div className="profile-password-input-wrapper">
            <input
              type={showCurrentPassword ? "text" : "password"}
              id="currentPassword"
              name="currentPassword"
              value={passwordForm.currentPassword}
              onChange={handlePasswordChange}
              className={`profile-form-input ${passwordErrors.currentPassword ? "error" : ""}`}
              placeholder={tUi("Enter your current password")}
              autoComplete="current-password"
            />
            <button
              type="button"
              className="profile-password-toggle"
              aria-label={showCurrentPassword ? tUi("Hide current password") : tUi("Show current password")}
              aria-pressed={showCurrentPassword}
              onClick={() => setShowCurrentPassword(!showCurrentPassword)}
            >
              {showCurrentPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          {passwordErrors.currentPassword && (
            <span className="profile-field-error">{passwordErrors.currentPassword}</span>
          )}
        </div>

        <div className="profile-form-group">
          <label htmlFor="newPassword" className="profile-form-label"><UiText text={"New Password"} /></label>
          <div className="profile-password-input-wrapper">
            <input
              type={showNewPassword ? "text" : "password"}
              id="newPassword"
              name="newPassword"
              value={passwordForm.newPassword}
              onChange={handlePasswordChange}
              className={`profile-form-input ${passwordErrors.newPassword ? "error" : ""}`}
              placeholder={tUi("Enter your new password")}
              autoComplete="new-password"
            />
            <button
              type="button"
              className="profile-password-toggle"
              aria-label={showNewPassword ? tUi("Hide new password") : tUi("Show new password")}
              aria-pressed={showNewPassword}
              onClick={() => setShowNewPassword(!showNewPassword)}
            >
              {showNewPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          {passwordErrors.newPassword && (
            <span className="profile-field-error">{passwordErrors.newPassword}</span>
          )}
        </div>
      </div>

      <div className="profile-security-footer">
        <button type="submit" className="profile-primary-btn" disabled={submitting}>
          <LockIcon />
          {submitting ? <UiText text={"Changing Password..."} /> : <UiText text={"Change Password"} />}
        </button>
        <div className="profile-security-info">
          <InfoBadgeIcon />
          <span><UiText text={"Use a strong password and keep your login credentials secure."} /></span>
        </div>
      </div>

      {message.text && (
        <div className={`profile-message ${message.type}`}><UiText text={message.text} /></div>
      )}
    </form>
  );

  return (
    <div className={`profile-page-container${settings ? " settings-page-container" : ""}`}>
      {/* Header */}
      <div className={settings ? "management-table-heading" : "profile-overview-header"}>
        <h1 className={settings ? undefined : "profile-overview-title"}>{settings ? <UiText text={"Settings"} /> : <UiText text={"Profile Overview"} />}</h1>
        <p className={settings ? undefined : "profile-overview-subtitle"}>
          {settings
            ? <UiText text={"Manage your personal details, account information, security, and appearance from one place."} />
            : <UiText text={"Review and manage your personal details, account information, and security settings from one place."} />}
        </p>
      </div>

      {settings ? (
        <SettingsSections
          userDetails={userDetails}
          companyDetails={companyDetails}
          formatDate={formatDate}
          securityForm={securityForm}
          onEditPersonal={() => setShowEditModal(true)}
          onEditCompany={openCompanyEdit}
        />
      ) : (
        <>
          {/* Stat cards */}
          <div className="profile-stats">
            <div className="profile-stat-card">
              <div className="profile-stat-icon">
                <ShieldIcon />
              </div>
              <div className="profile-stat-body">
                <span className="profile-stat-label"><UiText text={"Account Status"} /></span>
                <span className="profile-stat-value">
                  {userDetails.isActive ? "Active" : "Inactive"}
                </span>
              </div>
            </div>

            <div className="profile-stat-card">
              <div className="profile-stat-icon">
                <UserIcon />
              </div>
              <div className="profile-stat-body">
                <span className="profile-stat-label"><UiText text={"Role"} /></span>
                <span className="profile-stat-value">{getRoleLabel(userDetails.role)}</span>
              </div>
            </div>

            <div className="profile-stat-card">
              <div className="profile-stat-icon">
                <BuildingIcon />
              </div>
              <div className="profile-stat-body">
                <span className="profile-stat-label"><UiText text={"Company"} /></span>
                <span className="profile-stat-value">
                  {userDetails.companyName || "—"}
                </span>
              </div>
            </div>

            <div className="profile-stat-card">
              <div className="profile-stat-icon">
                <CalendarIcon />
              </div>
              <div className="profile-stat-body">
                <span className="profile-stat-label"><UiText text={"Member Since"} /></span>
                <span className="profile-stat-value">
                  {formatDate(userDetails.createdAt) || "—"}
                </span>
              </div>
            </div>
          </div>

          {/* Company Information card - Only for Supervisors and RMs */}
          {isSupervisorOrRm && companyDetails && (
            <div className="profile-card">
              <div className="profile-card-header">
                <span className="profile-card-icon">
                  <BuildingIcon />
                </span>
                <h2 className="profile-card-title"><UiText text={"Company Information"} /></h2>
              </div>

              <CompanyLogoPreview company={companyDetails} />
              <div className="profile-card-grid">
                <div className="profile-card-col">
                  <InfoRow label="Company Name" value={companyDetails.name} />
                  <InfoRow label="Legal Name" value={companyDetails.legalName} />
                  <InfoRow label="Website" value={companyDetails.website} />
                  <InfoRow label="Registration No." value={companyDetails.registrationNumber} />
                </div>
                <div className="profile-card-col">
                  <InfoRow label="Tax ID" value={companyDetails.taxId} />
                  <InfoRow label="Status" value={companyDetails.status} />
                  {companyDetails.primaryContact?.fullName && (
                    <InfoRow label="Contact Name" value={companyDetails.primaryContact.fullName} />
                  )}
                  {companyDetails.primaryContact?.email && (
                    <InfoRow label="Contact Email" value={companyDetails.primaryContact.email} />
                  )}
                </div>
              </div>

              <div className="profile-card-footer">
                <button
                  className="profile-primary-btn profile-primary-btn-wide"
                  onClick={openCompanyEdit}
                >
                  <EditIcon /><UiText text={"Edit Info"} /></button>
              </div>
            </div>
          )}

          {/* Personal Information card */}
          <div className="profile-card">
            <div className="profile-card-header">
              <span className="profile-card-icon">
                <UserIcon />
              </span>
              <h2 className="profile-card-title"><UiText text={"Personal Information"} /></h2>
            </div>

            <div className="profile-card-grid">
              <div className="profile-card-col">
                <InfoRow label="Username" value={userDetails.username} />
                <InfoRow label="Full Name" value={userDetails.fullName} />
                <InfoRow label="Phone" value={userDetails.phone} />
                <InfoRow label="Company" value={userDetails.companyName || "—"} />
              </div>
              <div className="profile-card-col">
                <InfoRow label="Role" value={getRoleLabel(userDetails.role)} />
                <InfoRow label="Email" value={userDetails.email} />
                <InfoRow
                  label="Status"
                  value={userDetails.isActive ? "Active" : "Inactive"}
                />
                <InfoRow
                  label="Account Created"
                  value={formatDate(userDetails.createdAt) || "—"}
                />
              </div>
            </div>

            <div className="profile-card-footer">
              <button
                className="profile-primary-btn profile-primary-btn-wide"
                onClick={() => setShowEditModal(true)}
              >
                <EditIcon /><UiText text={"Edit Profile"} /></button>
            </div>
          </div>

          {/* Security Settings card */}
          <div className="profile-card">
            <div className="profile-card-header">
              <span className="profile-card-icon">
                <LockIcon />
              </span>
              <div>
                <h2 className="profile-card-title"><UiText text={"Security Settings"} /></h2>
                <p className="profile-card-subtitle"><UiText text={"Update your password to help keep your account secure."} /></p>
              </div>
            </div>

            {securityForm}
          </div>
        </>
      )}

      {/* Edit Info Modal */}
      {showEditModal && (
        <ModalShell
          size="sm"
          icon="userEdit"
          title="Edit Personal Information"
          subtitle="Update your name, email and phone number."
          onClose={() => setShowEditModal(false)}
          as="form"
          wrapperProps={{ onSubmit: handleEditSubmit }}
          footer={
            <>
              <ModalButton variant="danger" onClick={() => setShowEditModal(false)}><UiText text={"Cancel"} /></ModalButton>
              <ModalButton type="submit" variant="primary" icon="save" disabled={submitting}>
                {submitting ? <UiText text={"Saving..."} /> : <UiText text={"Save Changes"} />}
              </ModalButton>
            </>
          }
        >
          <ModalInput
            label="Full Name"
            icon="user"
            type="text"
            id="editFullName"
            name="fullName"
            value={editForm.fullName}
            onChange={handleEditFormChange}
            placeholder="Enter your full name"
          />
          <ModalInput
            label="Email"
            icon="mail"
            type="email"
            id="editEmail"
            name="email"
            value={editForm.email}
            onChange={handleEditFormChange}
            placeholder="Enter your email"
          />
          <ModalInput
            label="Phone"
            icon="phone"
            type="tel"
            id="editPhone"
            name="phone"
            value={editForm.phone}
            onChange={handleEditFormChange}
            placeholder="Enter your phone number"
          />

          {editMessage.text && (
            <div className={`profile-message ${editMessage.type}`}><UiText text={editMessage.text} /></div>
          )}
        </ModalShell>
      )}

      {/* Edit Company Info Modal - Only for Supervisors and RMs */}
      {showCompanyEditModal && companyDetails && (
        <ModalShell
          size="md"
          icon="building"
          title="Edit Company Information"
          subtitle="Update your company details."
          onClose={closeCompanyEdit}
          as="form"
          wrapperProps={{ onSubmit: handleCompanyEditSubmit }}
          footer={
            <>
              <ModalButton variant="danger" onClick={closeCompanyEdit}><UiText text={"Cancel"} /></ModalButton>
              <ModalButton type="submit" variant="primary" icon="save" disabled={companySaving}>
                {companySaving ? <UiText text={"Saving..."} /> : <UiText text={"Save Changes"} />}
              </ModalButton>
            </>
          }
        >
          <fieldset disabled={companySaving} style={{ display: "contents" }}>
          <ModalGrid>
            <ModalInput
              label="Company Name"
              icon="building"
              type="text"
              id="companyName"
              name="name"
              value={companyEditForm.name}
              onChange={handleCompanyEditFormChange}
              placeholder="Enter company name"
            />
            <ModalInput
              label="Legal Name"
              icon="file"
              type="text"
              id="legalName"
              name="legalName"
              value={companyEditForm.legalName}
              onChange={handleCompanyEditFormChange}
              placeholder="Enter legal name"
            />
            <ModalInput
              label="Website"
              icon="globe"
              type="text"
              id="website"
              name="website"
              value={companyEditForm.website}
              onChange={handleCompanyEditFormChange}
              placeholder="Enter website URL"
            />
            <ModalInput
              label="Registration Number"
              icon="briefcase"
              type="text"
              id="registrationNumber"
              name="registrationNumber"
              value={companyEditForm.registrationNumber}
              onChange={handleCompanyEditFormChange}
              placeholder="Enter registration number"
            />
            <ModalInput
              label="Tax ID"
              icon="shield"
              type="text"
              id="taxId"
              name="taxId"
              value={companyEditForm.taxId}
              onChange={handleCompanyEditFormChange}
              placeholder="Enter tax ID"
            />
          </ModalGrid>
          {user?.role === "supervisor" && <CompanyLogoField
            company={companyDetails}
            file={companyLogoFile}
            onChange={(file) => { setCompanyLogoFile(file); setCompanyEditMessage({ type: "", text: "" }); }}
            disabled={companySaving}
          />}
          </fieldset>

          {companyEditMessage.text && (
            <div className={`profile-message ${companyEditMessage.type}`} role={companyEditMessage.type === "error" ? "alert" : "status"}>
              <UiText text={companyEditMessage.text} />
              {companyEditMessage.detail && <p><UiText text={companyEditMessage.detail} /></p>}
            </div>
          )}
        </ModalShell>
      )}
    </div>
  );
}

/* ---------- Small presentational helpers ---------- */

function InfoRow({ label, value }) {
  return (
    <div className="profile-info-item">
      <span className="profile-info-label"><UiText text={label} />:</span>
      <span className="profile-info-value">{value || "—"}</span>
    </div>
  );
}

function ShieldIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </svg>
  );
}

function BuildingIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01" />
      <path d="M10 21v-3h4v3" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function InfoBadgeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
      <circle cx="12" cy="12" r="3"></circle>
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
      <line x1="1" y1="1" x2="23" y2="23"></line>
    </svg>
  );
}
