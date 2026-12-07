"use client";

import GenericTable from "./GenericTable";
import { useUser } from "@/app/context/UserContext";
import ClientReportsPage from "./ClientReportsPage";

const columns = [
  { accessorKey: "name", header: "Report" },
  { accessorKey: "companyName", header: "Company" },
  { accessorKey: "type", header: "Type" },
  { accessorKey: "createdDate", header: "Created Date", meta: { filterInputType: "search" } },
  { accessorKey: "status", header: "Status" },
];

export default function ReportsPage({ title = "Reports", description = "View reports across the platform. Search and filter by report, company, type, date, or status." }) {
  const { user } = useUser();
  if (user?.role === "rm" || user?.role === "supervisor") {
    return <ClientReportsPage key={`${user.role}:${user.companyId}:${user.id || user._id}`} user={user} />;
  }
  return (
    <GenericTable
      title={title}
      description={description}
      data={[]}
      columns={columns}
      filterableFields={columns.map((column) => column.accessorKey)}
      disableRowModal
    />
  );
}
