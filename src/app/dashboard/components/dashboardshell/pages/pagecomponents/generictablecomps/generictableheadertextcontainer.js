
import { UiText } from "@/app/context/LanguageContext";
export default function GenericTableHeaderTextContainer({
  title,
  description,
}) {
  return (
    <div className="generic-table-header-text-container">
      <h2 className="generic-table-heading"><UiText text={title} /></h2>
      {description && (
        <p className="generic-table-description"><UiText text={description} /></p>
      )}
    </div>
  );
}
