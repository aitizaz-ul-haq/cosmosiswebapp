// Fictitious employee assessments for guide screenshots only. No production account data.
const person = (manager) => ({ _id: manager.id || manager._id, fullName: manager.fullName, username: manager.username, email: manager.email });

function assessmentGuideTeams(teams, managers, leader) {
  return teams.map((team, index) => {
    if (index) return { ...team };
    const members = managers.filter((manager) => (manager.id || manager._id) !== (leader.id || leader._id)).slice(0, 2);
    return { ...team, leaderUserId: leader.id || leader._id, leader: person(leader),
      memberUserIds: members.map((member) => member.id || member._id), members: members.map(person) };
  });
}

function assessmentFixture(team, member, leader, now, id, values = {}) {
  return {
    id, teamId: team._id || team.id, teamName: team.name,
    memberId: member._id || member.id, memberName: member.fullName || member.username,
    leaderId: leader._id || leader.id, leaderName: leader.fullName || leader.username,
    rating: 4,
    remarks: "Consistently follows up with clients, keeps onboarding records clear and helps colleagues resolve outstanding requirements.",
    createdAt: new Date(now).toISOString(),
    complianceRemarks: [{ officerName: "Sarah Mitchell", remarks: "The assessment is clear. Continue recording follow-up actions and review progress at the next team meeting.", createdAt: new Date(now).toISOString() }],
    ...values,
  };
}

function initialTeamAssessments(teams, now) {
  const team = teams[0];
  return team?.leader && team.members?.length
    ? [assessmentFixture(team, team.members[0], team.leader, new Date(now).getTime() - 86400000, "64d000000000000000000001")]
    : [];
}

module.exports = { assessmentGuideTeams, assessmentFixture, initialTeamAssessments };
