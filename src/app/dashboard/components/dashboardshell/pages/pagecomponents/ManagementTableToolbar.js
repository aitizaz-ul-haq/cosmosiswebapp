
import { UiText, useTranslation } from "@/app/context/LanguageContext";
export default function ManagementTableToolbar({
  title = "Table",
  columns = [],
  filterableFields = [],
  filterField = "all",
  setFilterField,
  filterValue,
  setFilterValue,
  onAdd,
  addLabel,
  addLogTitle,
  addDisabled = false,
  addDisabledReason = "",
  searchPlaceholder,
  hideDefaultFilter = false,
  leadingFilters = null,
  customFilters = null,
}) {
  const { t: tUi } = useTranslation();
  const fields = filterableFields.filter(Boolean);
  const selectedColumn = columns.find((column) => (column.accessorKey || column.id) === filterField);
  const dateFilter = (selectedColumn?.meta?.filterInputType || (filterField.toLowerCase().includes("date") ? "date" : "search")) === "date";
  const placeholders = {
    Companies: "Search companies by name, contact, or email...",
    "Compliance Officers": "Search compliance officers by name, email, company, or role...",
    Users: "Search users by name, email, company, or role...",
    Clients: fields.includes("onboardingType")
      ? "Search clients by name, status, progress, type, or assignment..."
      : columns.some((column) => column.accessorKey === "phone")
        ? "Search clients by name, phone, or assignment..."
        : "Search clients by name or assignment...",
    "Investment Managers": "Search investment managers by name, email, phone, or company...",
    Teams: "Search teams by name, leader, or members...",
  };

  if (hideDefaultFilter && !customFilters && !onAdd) return null;

  return (
    <div className={`management-table-toolbar${hideDefaultFilter ? " has-custom-filters" : ""}`}>
      {!hideDefaultFilter && (
        <div className="management-table-filters">
          {leadingFilters}
          <div className="management-filter-select">
            <select aria-label={tUi("Filter {value0} by field", { value0: title.toLowerCase() })} value={filterField} onChange={(event) => setFilterField(event.target.value)}>
              <option value="all"><UiText text="All Fields" /></option>
              {fields.map((field) => (
                <option key={field} value={field}>
                  <UiText text={columns.find((column) => (column.accessorKey || column.id) === field)?.header || field} />
                </option>
              ))}
            </select>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </div>
          <div className="management-filter-search">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></svg>
            <input
              type={dateFilter ? "date" : "search"}
              aria-label={tUi("Search {value0}", { value0: title.toLowerCase() })}
              value={filterValue}
              onChange={(event) => setFilterValue(event.target.value)}
              placeholder={dateFilter ? tUi("Select date") : filterField !== "all" ? tUi("Search {value0}...", { value0: tUi(String(selectedColumn?.header || filterField)) }) : tUi(searchPlaceholder || placeholders[title] || "Search...")}
            />
          </div>
        </div>
      )}
      {customFilters}
      {onAdd && (
        <button type="button" className="management-table-add" onClick={onAdd} disabled={addDisabled} title={addDisabled && addDisabledReason ? tUi(addDisabledReason) : undefined} data-log-title={addLogTitle || `${addLabel} button clicked`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <UiText text={addLabel} />
        </button>
      )}
    </div>
  );
}
