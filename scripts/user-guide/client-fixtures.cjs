// Invented client data for isolated screenshots and browser checks. No live accounts.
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
};
const reviewDocuments = [
  document,
  { id: "64a000000000000000000203", name: "sample-proof-of-address.png", sizeBytes: 8192,
    url: "/api/client-documents/file/64a000000000000000000203", uploadedAt: "2026-12-10T13:45:00.000Z", mimeType: "image/png", previewType: "image" },
  { id: "64a000000000000000000204", name: "sample-document.pdf", sizeBytes: 1024,
    url: "/api/client-documents/file/64a000000000000000000204", uploadedAt: "2026-12-10T13:50:00.000Z", mimeType: "application/pdf", previewType: "pdf" },
];
const onboarding = { status: "in_progress", currentStep: 3, completedSteps: [1, 2], progress: 50 };
const profile = {
  _id: "64a000000000000000000301", userId: me.id, companyName: me.companyName,
  status: "ongoing", onboardingType: "individual", onboarding,
  createdAt: me.createdAt, updatedAt: "2026-12-10T13:40:00.000Z",
  accountHolders: { holder1: { forenames: "Alex", surname: "Morgan", email: me.email,
    mobile: me.phone, nationality: "British", residentialAddress: { city: "London", country: "United Kingdom" } } },
  documents: { utilityBillUploaded: true, passportUploaded: false, uploads: [{
    ...document, originalName: document.name, label: "Proof of Address",
  }] },
};
const clientResponse = { success: true, onboardingType: "individual", onboarding, profile,
  assignedRm: { name: "Taylor Reed", email: "taylor@example.test" } };
module.exports = { NOW, me, document, reviewDocuments, clientResponse };
