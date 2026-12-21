// Compare generated-form prose with the actual phase JSX, not a second fixture
// of expected paragraphs. No database, network, browser or client data is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const babel = require("next/dist/compiled/babel/bundle");
const { createServerModuleLoader } = require("./lib/load-server-module.cjs");
const load = createServerModuleLoader();
const { FORM_EXPLANATION_SOURCES, getFormExplanations, getFormFieldPresentation } = load("src/lib/onboarding/formExplanations.js");
const { ONBOARDING_PHASES, formatOnboardingAnswer } = load("src/lib/onboarding/contract.js");
const firm = "Example Wealth Management";
const normalize = (text) => text.replace(/\s+/g, " ").trim();
const flatten = (value) => typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(flatten) : value && typeof value === "object" ? Object.values(value).flatMap(flatten) : [];
const tag = (node) => node?.openingElement?.name?.name;
function attribute(node, name) { return node.openingElement?.attributes.find((entry) => entry.type === "JSXAttribute" && entry.name.name === name)?.value; }
function literal(node) {
  if (!node) return "";
  if (node.type === "JSXExpressionContainer") return literal(node.expression);
  if (node.type === "StringLiteral") return node.value;
  if (node.type === "Identifier" && ["firm", "companyName"].includes(node.name)) return firm;
  if (node.type === "CallExpression" && node.callee.name === "tUi") return literal(node.arguments[0]).replaceAll("{value0}", firm);
  return "";
}
function childrenText(node) {
  if (node.type === "JSXText") return node.value;
  if (node.type === "JSXExpressionContainer") return literal(node);
  if (tag(node) === "UiText") return literal(attribute(node, "text"));
  return (node.children || []).map(childrenText).join("");
}
function visit(node, callback, ancestors = []) {
  if (!node || typeof node !== "object") return;
  if (node.type) callback(node, ancestors);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) { for (const child of value) if (child?.type) visit(child, callback, [...ancestors, node]); }
    else if (value?.type) visit(value, callback, [...ancestors, node]);
  }
}

let paragraphCount = 0, instructionCount = 0, warningCount = 0, blockCount = 0;
const allIds = new Set();
for (const phase of ONBOARDING_PHASES) {
  const blocks = [null, ...phase.sections.map((section) => section.index)]
    .flatMap((section) => getFormExplanations(phase.phase, section, { companyName: firm }));
  for (const block of blocks) {
    assert(!allIds.has(block.id), `Duplicate explanation ID: ${block.id}`);allIds.add(block.id);
    assert(["before", "after"].includes(block.position));
    assert(["paragraph", "list", "table"].includes(block.type));
    assert.equal(block.source, FORM_EXPLANATION_SOURCES[phase.phase]);
    if (block.type === "table") { assert(block.headers.length);assert(block.rows.every((row) => row.length === block.headers.length)); }
  }
  blockCount += blocks.length;
  const fields = phase.sections.flatMap((section) => section.fields);
  const presentation = fields.flatMap((field) => {
    const exact = getFormFieldPresentation(field.name, { companyName: firm });
    return [exact.label || field.label, ...Object.values(exact.optionLabels || {}), ...(field.options || []).map((option) => formatOnboardingAnswer(field, option))];
  });
  const corpus = normalize([phase.name, ...phase.sections.map((section) => section.title), ...flatten(blocks), ...presentation].join("\n"));
  const contains = (text, kind) => {
    if (!normalize(text)) return;
    assert(corpus.includes(normalize(text)), `Phase ${phase.phase} PDF content omits ${kind}: ${text}`);
  };
  const ast = babel.core().parseSync(fs.readFileSync(FORM_EXPLANATION_SOURCES[phase.phase], "utf8"), {
    sourceType: "module", parserOpts: { plugins: ["jsx"] }, configFile: false, babelrc: false,
  });
  visit(ast, (node) => {
    if (node.type === "JSXElement") {
      const name = tag(node);
      if (name === "Note" || name === "p" && literal(attribute(node, "className")) === "onb-agreement") {
        contains(childrenText(node), "agreement/note");paragraphCount += 1;
      }
      if (["Field", "TextArea", "ChoiceGroup", "CheckRow", "YesNo", "CountrySelect", "AnswerInput"].includes(name)) {
        for (const key of ["help", "placeholder", "label"]) {
          const text = literal(attribute(node, key));
          if (text) { contains(text, `${name} ${key}`);instructionCount += 1; }
        }
      }
      if (["th", "h4"].includes(name)) contains(childrenText(node), "table/group heading");
      if (name === "UiText") contains(literal(attribute(node, "text")), "visible form text");
    }
    if (node.type === "ObjectProperty" && ["desc", "sublabel"].includes(node.key.name) && node.value.type === "StringLiteral") {
      contains(node.value.value, "product warning/row description");warningCount += 1;
    }
  });
}
assert(paragraphCount >= 18, "Phase JSX traversal did not cover the expected explanatory paragraphs.");
assert(instructionCount >= 75, "Phase JSX traversal did not cover the expected field instructions.");
assert.equal(warningCount, 9, "Expected eight product warnings and the source-of-wealth Other description.");
console.log(`PASS source parity: ${paragraphCount} agreements/notes, ${instructionCount} labels/help/placeholders, ${warningCount} warnings/descriptions in ${blockCount} explanation blocks across all six phases.`);

const sharing = getFormExplanations(1, 0, { companyName: firm }).find((block) => block.id === "applicant-information-sharing");
assert.equal(sharing.position, "after");
const declaration = getFormExplanations(1, 2, { companyName: firm }).find((block) => block.id === "non-us-change-of-status");
assert.equal(declaration.position, "after");
assert.equal(getFormExplanations(3, null).length, 3);
assert.deepEqual(getFormExplanations(999, 0), []);
assert.deepEqual(getFormExplanations(1, 999), []);
assert.deepEqual(getFormFieldPresentation("unknown"), {});
console.log("PASS section placement: account-sharing and status-change agreements follow fields; financial suitability notes introduce Phase 3.");

const literalFirm = "Example $& $' $` {companyName} <firm>";
const signature = getFormExplanations(5, 0, { companyName: literalFirm })[0].text;
assert.equal(signature.split(literalFirm).length - 1, 3, "Company names must remain literal template values.");
assert(!signature.includes("undefined"));
assert(getFormExplanations(5, 0)[0].text.includes("the Firm"));
assert(getFormExplanations(5, 0, { companyName: { toString() { throw new Error("Do not evaluate untrusted company objects."); } } })[0].text.includes("the Firm"));
const first = getFormExplanations(1, 0);first[0].rows[0][1] = "changed";
assert.notEqual(getFormExplanations(1, 0)[0].rows[0][1], "changed");
const options = getFormFieldPresentation("investmentService.type");options.optionLabels.discretionary = "changed";
assert.notEqual(getFormFieldPresentation("investmentService.type").optionLabels.discretionary, "changed");
console.log("PASS literal company substitution, fallback, independent returned content and option labels.");
