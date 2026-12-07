// Investment Manager-only fixture expansion. Every person and credential is invented.
// Kept separate so regenerating the Compliance Officer guide retains its existing data.
const base = require("./fixtures.cjs");
const owner = base.rmMe;
const clients = base.clients.map((client) => ({ ...client,
  assignedToUserId: owner.id, assignedTo: owner.id, assignedToName: owner.fullName,
  assignedByName: "Sarah Mitchell", sharedWithUserIds: [], sharedWithNames: [],
}));
const names = ["Alice Pembroke", "Noah Ashford", "Clara Westbrook", "Ethan Fairchild", "Sophie Linden", "Lucas Merritt", "Eva Sutton", "Oscar Ellington", "Mia Langford", "Leo Blackwell"];
for (const [group, status] of ["ongoing", "register", "scheduled"].entries()) {
  for (const [index, name] of names.entries()) {
    const template = clients.find((client) => client.status === status);
    const id = 1200 + group * 20 + index;
    clients.push({ ...template, _id: base.oid(id), profileId: base.oid(id), userId: base.oid(id + 100),
      fullName: `${name}${group ? ` ${["", "Foster", "Hale"][group]}` : ""}`,
      username: `${name.toLowerCase().replace(/ /g, ".")}${group || ""}`,
      email: `${name.toLowerCase().replace(/ /g, ".")}${group || ""}@example.com`,
      createdAt: new Date(base.NOW.getTime() - (30 + index) * 86400000).toISOString(),
      ...(status === "scheduled" ? { scheduledRegistrationAt: new Date(base.NOW.getTime() + (7 + index) * 86400000).toISOString() } : {}),
    });
  }
}
const longRemarks = "The client confirmed their current address and contact details during the introductory call. Identity documents and proof of address have been prepared for the onboarding review. The client would like to discuss a balanced investment approach and the available service options before completing the remaining phases. Follow up after the Compliance Officer has reviewed the submitted information. The next conversation should cover the client's preferred contact time, source of wealth, expected funding schedule, and any questions about the documentation checklist. This note is recorded for the onboarding team so that the next reviewer has the same context.";
for (const client of clients) if (client.fullName.includes("Isabella")) client.rmRemarks = longRemarks;
const documentClients = [...base.documentClients, ...clients.filter((client) => client.status === "ongoing").slice(0, 10).map((client) => ({
  _id: client.profileId, profileId: client.profileId, fullName: client.fullName, username: client.username,
  documentCount: 1, documents: [{ ...base.documentClients[0].documents[0], id: base.oid(Number(client.profileId.slice(-4)) + 3000) }],
  knownSizeBytes: 482000, totalSizeBytes: 482000, unknownSizeCount: 0,
}))].filter((client, index, all) => all.findIndex((other) => other.profileId === client.profileId) === index);
documentClients[0] = { ...documentClients[0], documents: [...documentClients[0].documents, {
  id: base.oid(3999), name: "Onboarding notes.txt", mimeType: "text/plain", sizeBytes: 147,
  uploadedAt: base.NOW.toISOString(), url: "/guide-docs/onboarding-notes.txt",
}], documentCount: 4, knownSizeBytes: 1449147, totalSizeBytes: 1449147 };
const memberTeams = base.teams.filter((team) => team.leaderUserId === owner.id || team.memberUserIds.includes(owner.id));
const teams = Array.from({ length: 12 }, (_, index) => ({ ...memberTeams[0],
  _id: base.oid(5000 + index), name: index ? `Private Wealth ${index + 1}` : memberTeams[0].name,
}));
for (const client of documentClients) for (const document of client.documents) {
  document.previewType = document.mimeType === "text/plain" ? "text" : "image";
}
documentClients[0].documents.push({ id: base.oid(4999), name: "Archived document.pdf", mimeType: "application/pdf", sizeBytes: null, uploadedAt: null, url: null, previewType: "unsupported" });
documentClients[0].documentCount = documentClients[0].documents.length;
documentClients.push({ _id: base.oid(5900), profileId: base.oid(5900), fullName: "Nora Kingsley", username: "nora.kingsley", documentCount: 0, documents: [], knownSizeBytes: 0, totalSizeBytes: 0, unknownSizeCount: 0 });
module.exports = { ...base, clients, documentClients, teams };
