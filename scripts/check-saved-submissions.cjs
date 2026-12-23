// Actual shared/UI helpers; no database, credentials, network or generated client answers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("next/dist/compiled/babel/bundle");
const { loadServerModule } = require("./lib/load-server-module.cjs");
const { completeProfile } = require("./check-onboarding-persistence.cjs");
const root = path.resolve(__dirname, "..");
function uiModule(file) {
  const exports = {};
  const code = babel.core().transformSync(fs.readFileSync(path.join(root, file), "utf8"), {
    presets: [babel.presetReact()], plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false,
  }).code;
  vm.runInNewContext(code, { exports, require: (name) => {
    if (name.endsWith("fontScale")) return { scaledText: (value) => value };
    if (name.includes("LanguageContext")) return {};
    if (name === "@/lib/onboarding/contract") return loadServerModule("src/lib/onboarding/contract.js");
    if (name === "@/lib/clientStatuses") return loadServerModule("src/lib/clientStatuses.js");
    throw new Error(`Unexpected UI helper import: ${name}`);
  } }, { filename: file });
  return exports;
}
const pages = "src/app/dashboard/components/dashboardshell/pages";
const { getPhaseConfig, getOnboardingSectionStatus } = uiModule(`${pages}/clientStatusShared.js`);
const { formatCompletedAt } = uiModule(`${pages}/submissions/PhaseRow.js`);
const { buildSavedSubmissions, emptyForms } = loadServerModule("src/lib/onboarding/contract.js");
let checks = 0;
function check(name, work) { work(); checks += 1; console.log(`ok ${checks} - ${name}`); }

check("legacy currentStep/completed flags cannot fabricate submitted form answers", () => {
  for (const onboarding of [{ currentStep: 5 }, { currentStep: 6, completedSteps: [1, 2, 3, 4, 5, 6], status: "submitted" }]) {
    assert.equal(buildSavedSubmissions({ onboarding }).length, 0);
  }
});
check("blank form records and an unsaved answer do not appear as a saved subsection", () => {
  const forms = emptyForms();
  forms["1"].answers["holder1.forenames"] = "Unsaved invented value";
  assert.equal(buildSavedSubmissions({ forms }).length, 0);
});
check("a saved draft shows exact recorded answers without fabricated completion or timestamps", () => {
  const forms = emptyForms(), savedAt = "2026-12-15T09:00:00.000Z";
  forms["1"].answers["holder1.forenames"] = "Recorded Example";
  Object.assign(forms["1"].sections[0], { savedAt, status: "draft" });
  const phases = buildSavedSubmissions({ forms });
  assert.equal(phases.length, 1); assert.equal(phases[0].completed, false); assert.equal(phases[0].completedAt, null);
  assert.equal(phases[0].sections.length, 1); assert.equal(phases[0].sections[0].status, "draft");
  assert.equal(phases[0].sections[0].updatedAt, savedAt);
  assert.equal(phases[0].sections[0].fields.find((field) => field.key === "holder1.forenames").value, "Recorded Example");
  assert(!JSON.stringify(phases).includes("Sample data"));
});
check("the current phase never awards a fabricated completion percentage", () => {
  assert.equal(getPhaseConfig({ onboarding: { currentStep: 5, progress: 0 } }).pct, 0);
  assert.equal(getPhaseConfig({ onboarding: { currentStep: 6 } }).pct, 0);
  assert.equal(getPhaseConfig({ onboarding: { currentStep: 2, progress: 23.5 } }).pct, 23.5);
});
check("timeline subsections use individual recorded states", () => {
  const client = { onboarding: { currentStep: 3, sectionStatuses: { 1: { 0: "completed", 1: "draft" } } } };
  assert.equal(getOnboardingSectionStatus(client, 1, 0), "completed");
  assert.equal(getOnboardingSectionStatus(client, 1, 1), "draft");
  assert.equal(getOnboardingSectionStatus(client, 1, 2), "not_started");
});
check("missing completion dates never display the Unix epoch", () => {
  for (const value of [undefined, null, "", "invalid"]) assert.equal(formatCompletedAt(value), "—");
});
check("both verification stages and completed phases keep every subsection and protected filled-form document link", () => {
  const profile = completeProfile(), pdf = { id: "filled-form-example", name: "Filled Onboarding Form.pdf", category: "Filled Onboarding Form", sizeBytes: 4567, url: `/api/client-onboarding/pdf?profileId=${profile._id}` };
  const uploads = [...profile.documents.uploads.map((upload) => ({ id: String(upload.storageId), name: upload.originalName, category: upload.category, sizeBytes: upload.sizeBytes, url: `/api/client-documents/file/${upload.storageId}` })), pdf];
  for (const status of ["awaiting_verification", "im_verification", "compliance_verification", "completed"]) {
    const phases = buildSavedSubmissions({ ...profile, status, uploads }); assert.equal(phases.length, 6);
    assert(phases.every((phase) => phase.completed && phase.completedAt)); assert.equal(phases.reduce((total, phase) => total + phase.sections.length, 0), 21);
    const documents = phases[5].sections[0].fields.filter((field) => field.key.startsWith("document:")); assert.equal(documents.length, 3);
    assert.equal(documents.find((field) => field.label === "Filled Onboarding Form.pdf").url, pdf.url);
  }
});
console.log(`Saved submissions checks passed: ${checks} cases.`);
