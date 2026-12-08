"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { UiText } from "@/app/context/LanguageContext";
import { useUser } from "@/app/context/UserContext";
import GenericTable from "./GenericTable";
import TeamEvaluationModal from "./TeamEvaluationModal";
import "./styles/teams.css";
import "./styles/teamevaluations.css";

const personName = (person) => person?.fullName || person?.username || "";
const FILTER_FIELDS = ["name", "leader", "members"];
const teamId = (team) => String(team._id || team.id);

// Dashboard membership loading supplies only teams this Investment Manager leads or belongs to.
export default function RMTeamsPage({ teams = [] }) {
  const { user } = useUser();
  const userId = String(user?.id || user?._id || "");
  const accountKey = `${user?.role}:${user?.companyId}:${userId}`;
  const [selection, setSelection] = useState(null);
  const availableTeams = useMemo(() => user?.role === "rm" && userId ? teams.filter((team) =>
    String(team.leaderUserId) === userId || team.memberUserIds?.some((id) => String(id) === userId)) : [], [teams, user?.role, userId]);
  const selectedTeam = selection?.accountKey === accountKey ? availableTeams.find((team) => teamId(team) === selection.teamId) : null;
  const close = useCallback(() => setSelection(null), []);

  useEffect(() => {
    if (selection && !selectedTeam) setSelection(null);
  }, [selection, selectedTeam]);

  const rows = useMemo(() => availableTeams.map((team) => ({
    id: teamId(team),
    name: team.name,
    leader: personName(team.leader) || "—",
    members: team.members?.map(personName).filter(Boolean).join(", ") || "—",
    size: (team.memberUserIds?.length ?? team.members?.length ?? 0) + 1,
  })), [availableTeams]);

  const columns = useMemo(() => [
    { accessorKey: "name", header: "Team Name" },
    { accessorKey: "leader", header: "Team Leader" },
    { accessorKey: "members", header: "Team Members", meta: { showTitle: true } },
    { accessorKey: "size", header: "Team Size" },
    { id: "actions", header: "Actions", cell: ({ row }) => <button type="button" className="management-row-action is-info" data-rm-team-id={row.original.id} onClick={() => setSelection({ teamId: row.original.id, accountKey })} data-log-title={`View Investment Manager team details: ${row.original.name}`}><UiText text="Details" /></button> },
  ], [accountKey]);

  return <>
    <GenericTable
      title="Team"
      description="The teams you lead or belong to. Teams are managed by your Compliance Officer."
      className="rm-teams-page"
      data={rows}
      columns={columns}
      filterableFields={FILTER_FIELDS}
      disableRowModal
    />
    {selectedTeam && <TeamEvaluationModal
      key={`${accountKey}:${teamId(selectedTeam)}:${selectedTeam.leaderUserId}:${selectedTeam.memberUserIds?.join(",")}`}
      team={selectedTeam}
      onClose={close}
    />}
  </>;
}
