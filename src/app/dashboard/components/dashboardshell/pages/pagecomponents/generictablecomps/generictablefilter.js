
import { useTranslation, UiText } from "@/app/context/LanguageContext";
// components/pagecomponents/generictablecomps/generictablefilter.js
export default function GenericTableFilter({
  filterField,
  setFilterField,
  filterValue,
  setFilterValue,
  filterableFields,
}) {
  const { t: tUi } = useTranslation();
  return (
    <div className="generic-table-filters">
      <select
        value={filterField}
        onChange={(e) => setFilterField(e.target.value)}
      >
        <option value="all"><UiText text="All Fields" /></option>
        {filterableFields.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
      <input
        type={filterField.toLowerCase().includes("date") ? "date" : "text"}
        value={filterValue}
        onChange={(e) => setFilterValue(e.target.value)}
        placeholder={
          filterField.toLowerCase().includes("date") ? tUi("Select date") : tUi("Enter filter value")
        }
      />
    </div>
  );
}
