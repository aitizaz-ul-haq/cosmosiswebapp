// Invented client data for isolated screenshots and browser checks. No live accounts.
const { createServerModuleLoader } = require("../lib/load-server-module.cjs");
const load = createServerModuleLoader({ overrides: {
  "@/lib/mongodb": { connectToDatabase: async () => { throw new Error("Guide fixtures cannot access a database."); } },
  "@/lib/auth": { verifyToken: () => null },
} });
const service = load("src/lib/onboarding/server.js");
const contract = load("src/lib/onboarding/contract.js");
const NOW = new Date("2026-12-11T09:30:00.000Z");
const me = {
  id: "64a000000000000000000101", username: "alex.guide", fullName: "Alex Morgan",
  role: "client", email: "alex@example.test", phone: "+44 7700 900123",
  companyId: "64a000000000000000000001", companyName: "Example Wealth",
  isActive: true, createdAt: "2026-11-20T10:00:00.000Z",
  preferences: { language: "en", theme: "light", headingSize: "default", textSize: "default" },
};
const document = {
  id: "64a000000000000000000201", name: "address-evidence.txt", sizeBytes: 2048,
  url: "/api/client-documents/file/64a000000000000000000201", uploadedAt: "2026-12-10T13:40:00.000Z", mimeType: "text/plain", previewType: "text",
  category: "Proof of Address",
};
const reviewDocuments = [
  document,
  { id: "64a000000000000000000203", name: "sample-proof-of-address.png", sizeBytes: 8192,
    url: "/api/client-documents/file/64a000000000000000000203", uploadedAt: "2026-12-10T13:45:00.000Z", mimeType: "image/png", previewType: "image", category: "Proof of Address" },
  { id: "64a000000000000000000204", name: "sample-document.pdf", sizeBytes: 1024,
    url: "/api/client-documents/file/64a000000000000000000204", uploadedAt: "2026-12-10T13:50:00.000Z", mimeType: "application/pdf", previewType: "pdf", category: "Identity" },
];
const assignedRm = { name: "Taylor Reed", email: "taylor@example.test" };
const baseProfile = {
  _id: "64a000000000000000000301", userId: me.id, companyName: me.companyName,
  companyId: me.companyId, status: "ongoing", onboardingType: "individual",
  createdAt: me.createdAt, updatedAt: "2026-12-10T13:40:00.000Z",
  accountHolders: { holder1: { forenames: "Alex", surname: "Morgan", email: me.email,
    mobile: me.phone, nationality: "British", residentialAddress: { city: "London", country: "United Kingdom" } } },
  documents: { utilityBillUploaded: true, passportUploaded: false, uploads: [] },
};

function bindDocuments(profile, documents) {
  profile.documents.uploads = documents.map((entry) => ({ ...entry,
    storageId: entry.id, storageProvider: "gridfs", originalName: entry.name, label: entry.name,
  }));
}
function save(profile, input) {
  const result = service.prepareOnboardingUpdate(profile, service.validateOnboardingInput(input), NOW.toISOString());
  profile.onboardingForms = result.record; profile.onboarding = result.onboarding; profile.updatedAt = NOW.toISOString();
  for (const [name, value] of Object.entries(service.canonicalFormUpdates(result.forms))) {
    const keys = name.split("."); let target = profile;
    for (const key of keys.slice(0, -1)) target = target[key] ||= {};
    target[keys.at(-1)] = value;
  }
}
function exampleAnswers(phase, section, previous) {
  const answers = { ...previous };
  for (const field of contract.getSectionDefinition(phase, section).fields) {
    if (!contract.isFieldApplicable(field, answers, { isJoint: false })) continue;
    let value = field.type === "checkbox" ? Boolean(field.mustBeTrue) : field.options?.[0]
      || ({ country: "United Kingdom", date: "1990-02-15", email: me.email, tel: "+447700900123", money: "25000 GBP" }[field.type]) || "Example information";
    if (field.name.endsWith(".forenames")) value = "Alex";
    if (field.name.endsWith(".surname")) value = "Morgan";
    if (field.name.endsWith(".primary1")) value = true;
    answers[field.name] = value;
  }
  return Object.fromEntries(contract.getSectionDefinition(phase, section).fields.filter((field) => Object.hasOwn(answers, field.name)).map((field) => [field.name, answers[field.name]]));
}
// Advance through real validation/state transitions, never invented progress flags.
// The current phase has one saved draft; later phases remain locked and unsaved.
function profileAtPhase(currentPhase = 3, documents = [document]) {
  const profile = structuredClone(baseProfile);
  bindDocuments(profile, documents);
  for (const phase of contract.ONBOARDING_PHASES) {
    if (phase.phase > currentPhase) break;
    for (const section of phase.sections) {
      const completing = phase.phase < currentPhase;
      const previous = contract.formsFromProfile(profile)[String(phase.phase)].answers;
      save(profile, { phase: phase.phase, section: section.index, answers: exampleAnswers(phase.phase, section.index, previous),
        revision: profile.onboardingForms?.revision || 0, completeSection: completing, completePhase: completing && section.index === phase.sections.length - 1 });
      if (!completing) break;
    }
  }
  return profile;
}
const snapshot = (profile) => service.serializeOnboarding(profile, { person: me, assignedRm, client: true });
function responseFor(profile) {
  const current = snapshot(profile);
  const { onboardingForms, ...safeProfile } = profile;
  return { success: true, status: profile.status, onboardingType: profile.onboardingType,
    onboarding: current.onboarding, assignedRm,
    profile: { ...safeProfile, onboarding: current.onboarding, documents: { ...profile.documents, uploads: current.uploads.map((entry) => ({ ...entry, label: entry.name })) } },
  };
}
const clientResponse = responseFor(profileAtPhase());
module.exports = { NOW, me, document, reviewDocuments, clientResponse, profileAtPhase, bindDocuments, save, snapshot, responseFor };
