// Run with: node scripts/check-localization.cjs
// Checks explicit UI call sites and catalog contracts without translating records or contacting a service.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('next/dist/compiled/babel/bundle');
const parser = babel.parser();
const traverse = babel.traverse().default;
const directory = path.join(__dirname, '../src/lib/i18n');
const sources = fs.readdirSync(path.join(directory, 'translations')).filter((file) => file.endsWith('.json'));
const catalog = {};
const tokens = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
const normalize = (text) => text.replace(/\s+/g, ' ').trim();
for (const file of sources) {
  const content = JSON.parse(fs.readFileSync(path.join(directory, 'translations', file), 'utf8'));
  for (const [key, translations] of Object.entries(content)) {
    assert(!Object.hasOwn(catalog, key), `${file}: duplicate key ${key}`);
    assert.equal(key, normalize(key), `${file}: noncanonical key ${key}`);
    assert.equal(translations.length, 9, `${file}: missing language for ${key}`);
    for (const text of translations) {
      assert(typeof text === 'string' && text.trim(), `${file}: empty translation ${key}`);
      assert.deepEqual(tokens(text), tokens(key), `${file}: changed placeholders ${key}`);
    }
    catalog[key] = translations;
  }
}
const explicitKeys = new Set();
function scan(directoryName) {
  for (const entry of fs.readdirSync(directoryName, { withFileTypes: true })) {
    const file = path.join(directoryName, entry.name);
    if (entry.isDirectory()) { scan(file); continue; }
    if (!file.endsWith('.js')) continue;
    const ast = parser.parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
    traverse(ast, {
      CallExpression({ node }) {
        if (node.callee.type === 'Identifier' && ['t', 'tUi'].includes(node.callee.name) && node.arguments[0]?.type === 'StringLiteral') explicitKeys.add(normalize(node.arguments[0].value));
      },
      JSXOpeningElement({ node }) {
        if (node.name.name !== 'UiText') return;
        const attribute = node.attributes.find((item) => item.name?.name === 'text');
        const value = attribute?.value?.type === 'JSXExpressionContainer' ? attribute.value.expression : attribute?.value;
        if (value?.type === 'StringLiteral') explicitKeys.add(normalize(value.value));
      },
    });
  }
}
scan(path.join(__dirname, '../src/app/dashboard'));
const missing = [...explicitKeys].filter((key) => !Object.hasOwn(catalog, key));
assert.deepEqual(missing, [], `Missing explicit UI translations: ${missing.join(' | ')}`);
const source = fs.readFileSync(path.join(directory, 'catalog.js'), 'utf8');
const code = babel.core().transformSync(source, { plugins: [babel.pluginTransformModulesCommonjs()], configFile: false, babelrc: false }).code;
const exportsObject = {};
vm.runInNewContext(code, { exports: exportsObject, require: (name) => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')) });
const { translate, englishUiText, TRANSLATION_LANGUAGES, UI_CATALOG } = exportsObject;
assert.deepEqual(Object.keys(UI_CATALOG).sort(), Object.keys(catalog).sort(), 'Runtime UI catalog must include every translation source.');
for (const [key, translations] of Object.entries(catalog)) {
  TRANSLATION_LANGUAGES.forEach((language, index) => {
    assert.equal(translate(key, language), translations[index], `${language}: runtime translation differs for ${key}`);
  });
}
assert.equal(translate('  Settings  ', 'de'), '  Einstellungen  ');
assert.equal(translate('Settings', 'unknown'), 'Settings');
assert.equal(translate(undefined, 'fr'), undefined);
assert.equal(translate('Unrecognized English message', 'tr'), 'Unrecognized English message');
const element = { type: 'span', props: { children: 'English data' } };
assert.equal(translate(element, 'fr'), element);
for (const language of TRANSLATION_LANGUAGES) {
  const data = 'Security / Company / French / english@example.com';
  assert(translate('Language settings: {language}', language, { language: data }).includes(data), `${language}: interpolated English data changed`);
  assert.equal(englishUiText(translate('Settings', language), language), 'Settings');
  assert.equal(translate('Missing {value}', language, { value: 'English' }), 'Missing English');
}
console.log(`Localization checks passed: ${Object.keys(catalog).length} runtime phrases × 9 languages, ${explicitKeys.size} explicit source phrases, interpolation, fallback, English data and audit labels.`);
