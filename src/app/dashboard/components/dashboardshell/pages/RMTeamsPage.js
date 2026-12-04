"use client";
import { UiText } from "@/app/context/LanguageContext";

import { useEffect, useState } from "react";
import GenericTable from "./GenericTable";
import "./styles/teams.css";

const personName = (person) => person?.fullName || person?.username || "";

// Read-only Teams view for Investment Managers: the API only returns teams they lead or belong to.
export default function RMTeamsPage() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/teams", { credentials: "include", cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Failed to load teams");
        if (active) setTeams(data.teams || []);
      } catch (err) {
        if (active) setError(err?.message || "Failed to load teams");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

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
    <>
      {error && <p className="teams-error" role="alert"><UiText text={error} /></p>}
      <GenericTable
        title="Teams"
        description="The teams you lead or belong to. Teams are managed by your Compliance Officer."
        data={rows}
        columns={columns}
        loading={loading}
        filterableFields={["name", "leader", "members"]}
        disableRowModal
      />
    </>
  );
}
