// Verify the dynamic Investment Manager guide strings and screenshot resources.
// Run after editing guide content or generating its screenshots.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

function readDataModule(file, names) {
  const source = fs.readFileSync(path.join(root, file), "utf8").replaceAll("export const ", "const ");
  return vm.runInNewContext(`${source};({${names.join(",")}})`, {}, { timeout: 1000 });
}

const { rmUserGuideSections: sections, rmUserGuideTopics: topics } = readDataModule(
  "src/app/dashboard/components/dashboardshell/pages/rmUserGuideContent.js",
  ["rmUserGuideSections", "rmUserGuideTopics"]
);
const { dashboardConfigs } = readDataModule("src/app/dashboard/config.js", ["dashboardConfigs"]);
const catalog = {};
for (const file of fs.readdirSync(path.join(root, "src/lib/i18n/translations")).filter((file) => file.endsWith(".json"))) {
  Object.assign(catalog, JSON.parse(fs.readFileSync(path.join(root, "src/lib/i18n/translations", file), "utf8")));
}

const ids = new Set(), titles = new Set(), phrases = new Set(sections), images = new Set();
for (const section of sections) assert(topics.some((topic) => topic.section === section), `Empty section: ${section}`);
for (const item of dashboardConfigs.rm.sidebar.menu) assert(sections.includes(item.label), `Missing page section: ${item.label}`);
for (const topic of topics) {
  assert(!ids.has(topic.id), `Duplicate topic ID: ${topic.id}`);
  assert(!titles.has(topic.title), `Duplicate topic title: ${topic.title}`);
  ids.add(topic.id); titles.add(topic.title);
  assert(sections.includes(topic.section), `Unknown section: ${topic.section}`);
  assert(topic.keywords?.length && topic.steps?.length > 1, `Incomplete topic: ${topic.id}`);
  assert(!topic.featured || topic.tag, `Featured topic has no tag: ${topic.id}`);
  for (const text of [topic.title, topic.tag, ...topic.steps.map((step) => step.text)].filter(Boolean)) phrases.add(text);
  for (const step of topic.steps) {
    assert(step.text.trim(), `Empty instruction: ${topic.id}`);
    assert(/^\/images\/user-guide\/rm\/[a-z0-9-]+\.webp$/.test(step.image), `Invalid screenshot path: ${step.image}`);
    images.add(step.image);
  }
}

const missingTranslations = [...phrases].filter((phrase) => !catalog[phrase]?.every((text) => typeof text === "string" && text.trim()) || catalog[phrase].length !== 9);
const missingImages = [];
for (const image of images) {
  const file = path.join(root, "public", image);
  if (!fs.existsSync(file)) { missingImages.push(image); continue; }
  const bytes = fs.readFileSync(file);
  assert(bytes.length > 20 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP", `Invalid WebP: ${image}`);
}
assert.deepEqual(missingTranslations, [], `Missing guide translations: ${missingTranslations.join(" | ")}`);
assert.deepEqual(missingImages, [], `Missing guide screenshots: ${missingImages.join(" | ")}`);
console.log(`Investment Manager guide checks passed: ${topics.length} topics, ${sections.length} sections, ${topics.reduce((total, topic) => total + topic.steps.length, 0)} steps, ${images.size} screenshots, ${phrases.size} phrases × 9 languages.`);
