
import { UiText } from "@/app/context/LanguageContext";
import { flexRender } from "@tanstack/react-table";

export default function GenericTableThead({ table, actions }) {
  return (
    <thead>
      {table.getHeaderGroups().map((hg) => (
        <tr key={hg.id}>
          {hg.headers.map((header) => (
            <th key={header.id}>
              {typeof header.column.columnDef.header === "string" ? <UiText text={header.column.columnDef.header} /> : flexRender(header.column.columnDef.header, header.getContext())}
            </th>
          ))}
          {actions.length > 0 && <th><UiText text={"Actions"} /></th>} {/* ✅ Add header */}
        </tr>
      ))}
    </thead>
  );
}
