// Fake data used to render the Compliance Officer dashboard for User Guide screenshots.
// Nothing here is real: names, emails and phone numbers are invented.
const COMPANY_ID = "64a0000000000000000000c1";
const COMPANY = "Northbridge Capital";
const oid = (n) => `64a${String(n).padStart(21, "0")}`;

const me = {
  _id: oid(1), id: oid(1), username: "s.mitchell", role: "supervisor", companyId: COMPANY_ID, companyName: COMPANY,
  fullName: "Sarah Mitchell", email: "sarah.mitchell@example.com", phone: "+44 20 7946 0101", isActive: true, createdAt: "2026-03-12T09:00:00.000Z",
  preferences: { language: "en", theme: "light", headingSize: "default", textSize: "default" },
};

const company = {
  _id: COMPANY_ID, name: COMPANY, legalName: "Northbridge Capital Ltd", website: "https://www.northbridge-capital.example",
  registrationNumber: "NB-204518", taxId: "GB 482 7731 09", status: "active",
  primaryContact: { fullName: "Sarah Mitchell", email: "sarah.mitchell@example.com", phone: "+44 20 7946 0101" },
  address: { line1: "12 Harbour Street", line2: "", city: "London", stateOrProvince: "Greater London", postalCode: "EC2A 4NB", country: "United Kingdom" },
};

const rm = (n, fullName, username, phone) => ({
  _id: oid(100 + n), id: oid(100 + n), username, role: "rm", fullName, email: `${username}@example.com`, phone,
  companyId: COMPANY_ID, companyName: COMPANY, isActive: true, createdAt: "2026-09-01T09:00:00.000Z",
});
const managers = [
  rm(1, "Daniel Whitmore", "d.whitmore", "+44 20 7946 0111"),
  rm(2, "Priya Raman", "p.raman", "+44 20 7946 0122"),
  rm(3, "Oliver Hartley", "o.hartley", "+44 20 7946 0133"),
  rm(4, "Chloe Bennett", "c.bennett", "+44 20 7946 0144"),
  rm(5, "Marcus Adler", "m.adler", "+44 20 7946 0155"),
];

// Signed-in persona for Investment Manager screenshots (lib.cjs ROLE=rm): Priya Raman.
const rmMe = {
  ...managers[1],
  preferences: { language: "en", theme: "light", headingSize: "default", textSize: "default" },
};

const person = (u) => ({ _id: u._id, fullName: u.fullName, username: u.username, email: u.email });
const teams = [
  { _id: oid(300), name: "Private Wealth North", leaderUserId: managers[0]._id, memberUserIds: [managers[1]._id, managers[2]._id], leader: person(managers[0]), members: [person(managers[1]), person(managers[2])], createdAt: "2026-10-01T09:00:00.000Z" },
  { _id: oid(301), name: "Family Offices", leaderUserId: managers[3]._id, memberUserIds: [managers[4]._id], leader: person(managers[3]), members: [person(managers[4])], createdAt: "2026-10-05T09:00:00.000Z" },
];

// The preview browser clock is fixed to NOW (lib.cjs) so "this month" always has data, whatever day the script runs.
const NOW = new Date(new Date().getFullYear(), new Date().getMonth(), 27, 12, 0, 0);
const daysAgo = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();
const CREATED_DAYS = [1, 2, 4, 6, 8, 11, 14, 18, 22, 26, 33, 38, 1, 3];
const client = (n, fullName, status, extra = {}) => {
  const slug = fullName.toLowerCase().replace(/[^a-z]+/g, ".");
  const manager = managers[n % 5];
  return {
    _id: oid(500 + n), profileId: oid(500 + n), userId: oid(600 + n), username: slug, fullName, email: `${slug}@example.com`,
    phone: `+44 7700 900${String(100 + n)}`, status, onboardingType: "individual", companyId: COMPANY_ID, companyName: COMPANY,
    assignedToUserId: manager._id, assignedTo: manager._id, assignedToName: manager.fullName, assignedByName: manager.fullName,
    createdByNameSnapshot: manager.fullName, createdByRoleSnapshot: "rm",
    sharedWithUserIds: [], sharedWithNames: [], rmRemarks: "Documents reviewed and the client has confirmed all details.",
    createdAt: daysAgo(CREATED_DAYS[n - 1]), onboarding: { status: "in_progress", currentStep: 2, completedSteps: [1] }, ...extra,
  };
};
const submitted = (days) => ({ status: "submitted", completedSteps: [1, 2, 3, 4, 5, 6], submittedAt: daysAgo(days) });
const clients = [
  client(1, "Amelia Hargreaves", "approval_pending", { onboarding: submitted(2) }),
  client(2, "Henry Caldwell", "approval_pending", { onboarding: submitted(3) }),
  client(3, "Isabella Fontaine", "ongoing", { onboarding: { status: "in_progress", currentStep: 3, completedSteps: [1, 2] } }),
  client(4, "Thomas Ashworth", "under_review", { onboarding: submitted(4) }),
  client(5, "Grace Linwood", "register", { onboarding: submitted(5) }),
  client(6, "Edward Pemberton", "ongoing", { onboarding: { status: "in_progress", currentStep: 4, completedSteps: [1, 2, 3] } }),
  client(7, "Sophie Marlowe", "ongoing", { onboarding: { status: "approved", completedSteps: [1, 2, 3, 4, 5, 6], submittedAt: daysAgo(8), approvedAt: daysAgo(2) } }),
  client(8, "Rupert Valance", "on_hold", { onboarding: { status: "in_progress", currentStep: 2, completedSteps: [1] } }),
  client(9, "Harriet Quinn", "ongoing", { onboarding: { status: "in_progress", currentStep: 5, completedSteps: [1, 2, 3, 4] } }),
  client(10, "Callum Redfern", "cancelled", { onboarding: { status: "in_progress", currentStep: 1, completedSteps: [] } }),
  client(11, "Beatrice Ellwood", "under_review", { onboarding: submitted(6) }),
  client(12, "Jasper Whitlock", "ongoing", { onboarding: { status: "in_progress", currentStep: 2, completedSteps: [1] } }),
  client(13, "Lydia Brennan", "scheduled", { onboarding: { status: "not_started", completedSteps: [] }, scheduledRegistrationAt: new Date(NOW.getTime() + 5 * 86400000).toISOString(), scheduledCountry: "United Kingdom", scheduledCity: "London", scheduledTimeZone: "Europe/London" }),
  client(14, "Felix Marchant", "register", { onboarding: submitted(3) }),
];

const doc = (n, name, mimeType, sizeBytes, days) => ({ id: oid(900 + n), name, mimeType, previewType: "image", sizeBytes, uploadedAt: daysAgo(days), url: `/guide-docs/${n}` });
const documentClients = [3, 7, 9].map((n, i) => {
  const documents = [doc(n * 10 + 1, "Passport.png", "image/png", 482000, 9 + i), doc(n * 10 + 2, "Proof of address.png", "image/png", 356000, 8 + i), doc(n * 10 + 3, "Bank statement.png", "image/png", 611000, 7 + i)];
  const c = clients[n - 1];
  return { _id: c._id, profileId: c.profileId, fullName: c.fullName, username: c.username, documentCount: documents.length, documents, knownSizeBytes: documents.reduce((t, d) => t + d.sizeBytes, 0), totalSizeBytes: documents.reduce((t, d) => t + d.sizeBytes, 0), unknownSizeCount: 0 };
});

module.exports = { NOW, me, rmMe, managers, teams, clients, documentClients, company, COMPANY_ID, COMPANY, oid };
