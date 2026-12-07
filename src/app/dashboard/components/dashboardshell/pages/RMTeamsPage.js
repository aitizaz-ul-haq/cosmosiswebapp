"use client";
import GenericTable from "./GenericTable";
import "./styles/teams.css";

const personName = (person) => person?.fullName || person?.username || "";

// Dashboard membership loading supplies only teams this Investment Manager leads or belongs to.
export default function RMTeamsPage({ teams = [] }) {
  const rows = teams.map((team) => ({
    id: String(team._id || team.id),
    name: team.name,
    leader: personName(team.leader) || "—",
    members: team.members?.map(personName).filter(Boolean).join(", ") || "—",
    size: (team.members?.length ?? 0) + 1,
  }));

  const columns = [
    { accessorKey: "name", header: "Team Name" },
    { accessorKey: "leader", header: "Team Leader" },
    { accessorKey: "members", header: "Team Members", meta: { showTitle: true } },
    { accessorKey: "size", header: "Team Size" },
  ];

  return (
    <GenericTable
      title="Team"
      description="The teams you lead or belong to. Teams are managed by your Compliance Officer."
      data={rows}
      columns={columns}
      filterableFields={["name", "leader", "members"]}
      disableRowModal
    />
  );
}
