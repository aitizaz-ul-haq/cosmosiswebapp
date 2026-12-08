// Fictitious report records for browser checks and guide screenshots only.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../../src/lib/clientReports.js"), "utf8").replaceAll("export ", "");
const { clientReportSnapshot, isReportClientEligible } = vm.runInNewContext(`${source};({clientReportSnapshot,isReportClientEligible})`);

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

function reportClients(clients, reports) {
  return clients.filter(isReportClientEligible).map((client) => {
    const history = reports.filter((report) => report.profileId === client.profileId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { ...client, ...clientReportSnapshot(client), reportCount: history.length, latestReportAt: history[0]?.createdAt || null };
  });
}

module.exports = { reportFixture, initialReports, reportClients };
