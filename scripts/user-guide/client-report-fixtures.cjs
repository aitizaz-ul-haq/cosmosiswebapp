// Fictitious report records for browser checks and guide screenshots only.
const { loadServerModule } = require("../lib/load-server-module.cjs");
const { clientReportSnapshot, isReportClientEligible, isReportClientListed } = loadServerModule("src/lib/clientReports.js");

function reportFixture(client, author, date, id, remarks = "Personal details and source of wealth have been reviewed. Follow up with the client to complete the financial profile, risk assessment, signature and documentation.") {
  return { id, profileId: client.profileId, createdAt: new Date(date).toISOString(), authorName: author.fullName, authorEmail: author.email || "",
    clientName: client.fullName, remarks, ...clientReportSnapshot(client) };
}

function initialReports(clients, author, now) {
  const client = clients.find((item) => item.fullName.includes("Isabella")) || clients[0];
  if (!client) return [];
  return Array.from({ length: 13 }, (_, index) => reportFixture(client, author,
    new Date(now).getTime() - (index + 1) * 86400000, `64b${String(index + 1).padStart(21, "0")}`));
}

function reportClients(clients, reports, { includeCompleted = false } = {}) {
  return clients.filter(includeCompleted ? isReportClientEligible : isReportClientListed).map((client) => {
    const history = reports.filter((report) => report.profileId === client.profileId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { ...client, ...clientReportSnapshot(client), reportCount: history.length, latestReportAt: history[0]?.createdAt || null };
  });
}

module.exports = { reportFixture, initialReports, reportClients };
