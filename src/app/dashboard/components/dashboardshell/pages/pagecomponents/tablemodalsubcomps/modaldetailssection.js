
import { UiText } from "@/app/context/LanguageContext";
import { getRoleLabel } from "@/lib/roles";

// Only field captions are localized; the corresponding record values stay English.
const FIELD_LABELS = {
  username: "Username", fullName: "Full Name", email: "Email", phone: "Phone",
  role: "Role", companyId: "Company ID", companyName: "Company Name",
  name: "Name", legalName: "Legal Name", status: "Status", isActive: "Account Status",
  createdAt: "Account Created", createdBy: "Created By", website: "Website",
  registrationNumber: "Registration Number", taxId: "Tax ID", notes: "Notes",
  onboardingType: "Onboarding Type", rmRemarks: "Remarks",
};

export default function ModalDetailsSection({actions, data}) {
  // Define keys to hide
  const hiddenKeys = ["_id", "__v", "updatedAt"];

  return (
    <div className="modal-details-section">
      {Object.keys(data)
        .filter((key) => !hiddenKeys.includes(key)) // 🚫 filter out unwanted keys
        .map((key) => (
          <p key={key}>
            <b><UiText text={FIELD_LABELS[key] || key} />:</b>{" "}
            {key === "role"
              ? getRoleLabel(data[key])
              : key.toLowerCase().includes("date")
              ? new Date(data[key]).toLocaleString("en-GB")
              : data[key]?.toString()}
          </p>
        ))}
      {actions && actions.length > 0 && (
        <div className="generic-table-modal-actions">
          {actions.map((act, idx) => (
            <button
              key={idx}
              className={act.className}
              onClick={() => act.onClick(data._id)}
            >
              <UiText text={act.label} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
