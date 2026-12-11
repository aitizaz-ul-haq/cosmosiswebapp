// Check client documentation coverage, translations and real screenshot resources.
// Run after editing client Help or User Guide content or regenerating screenshots.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const babel = require("next/dist/compiled/babel/bundle");
const root = path.join(__dirname, "..");
const modules = new Map();

function readModule(file) {
  const absolute = path.resolve(root, file);
  if (modules.has(absolute)) return modules.get(absolute);
  const exports = {};
  modules.set(absolute, exports);
  const code = babel.core().transformSync(fs.readFileSync(absolute, "utf8"), {
    plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false,
  }).code;
  vm.runInNewContext(code, {
    exports,
    require: (name) => {
      const target = name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : path.resolve(path.dirname(absolute), name);
      return target.endsWith(".json") ? JSON.parse(fs.readFileSync(target, "utf8")) : readModule(`${target}.js`);
    },
  }, { timeout: 1000, filename: absolute });
  return exports;
}

const pages = "src/app/dashboard/components/dashboardshell/pages";
const { clientUserGuideSections: sections, clientUserGuideTopics: topics } = readModule(`${pages}/clientUserGuideContent.js`);
const { clientHelpSections: help } = readModule(`${pages}/clientHelpContent.js`);
const { dashboardConfigs } = readModule("src/app/dashboard/config.js");
const menu = dashboardConfigs.client.sidebar.menu;
const { UI_CATALOG: catalog } = readModule("src/lib/i18n/catalog.js");

assert.equal(new Set(help.map((section) => section.key)).size, help.length, "Duplicate Help section");
assert.equal(new Set(sections).size, sections.length, "Duplicate guide section");
for (const item of menu) {
  assert(help.some((section) => section.key === item.key), `Missing Help page: ${item.label}`);
  assert(sections.includes(item.label), `Missing User Guide page: ${item.label}`);
}
for (const section of sections) assert(topics.some((topic) => topic.section === section), `Empty guide section: ${section}`);
const phrases = new Set(sections);
for (const section of help) {
  assert(menu.some((item) => item.key === section.key), `Help links to an unavailable page: ${section.key}`);
  assert(section.functions.length, `Empty Help section: ${section.key}`);
  phrases.add(section.title); phrases.add(section.description);
  for (const item of section.functions) {
    for (const key of ["title", "action", "data"]) assert(item[key]?.trim(), `Missing Help ${key}: ${section.key}`);
    for (const text of [item.title, item.action, item.data, item.note].filter(Boolean)) phrases.add(text);
  }
}
const ids = new Set(), titles = new Set(), images = new Set();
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
    assert(/^\/images\/user-guide\/client\/[a-z0-9-]+\.webp$/.test(step.image), `Invalid client screenshot path: ${step.image}`);
    images.add(step.image);
  }
}
for (const image of images) {
  const file = path.join(root, "public", image);
  assert(fs.existsSync(file), `Missing client screenshot: ${image}`);
  const bytes = fs.readFileSync(file);
  assert(bytes.length > 20 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP", `Invalid WebP: ${image}`);
}
const missing = [...phrases].filter((phrase) => catalog[phrase]?.length !== 9 || !catalog[phrase].every((text) => typeof text === "string" && text.trim()));
assert.deepEqual(missing, [], `Missing client documentation translations: ${missing.join(" | ")}`);
console.log(`Client documentation checks passed: ${help.length} Help sections, ${topics.length} topics, ${topics.reduce((total, topic) => total + topic.steps.length, 0)} steps, ${images.size} screenshots, ${phrases.size} phrases × 9 languages.`);
