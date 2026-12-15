// Opt-in, invented examples for the currently visible subsection only.
// Nothing is generated on load and completion still requires the client's action.
import { isJointAnswers } from "@/lib/onboarding/contract";
const names = ["Alex", "Morgan", "Taylor", "Riley", "Jordan", "Casey", "Robin", "Jamie", "Avery", "Cameron", "Blair", "Quinn"];
const surnames = ["Marlow", "Bennett", "Reed", "Hayes", "Ellis", "Brooks", "Foster", "Lawson", "Turner", "Parker", "Bailey", "Cole"];
const countries = ["United Kingdom", "France", "Germany", "Ireland", "Spain", "Netherlands", "Canada", "Australia"];
const integer = (max) => {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] % max;
};
const choose = (values) => values[integer(values.length)];
const dateString = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function randomSectionAnswers(definition, previous = {}, context = {}) {
  const nonce = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  const people = [1, 2].map(() => `${choose(names)} ${choose(surnames)}`);
  const answers = {};
  const includeSecondHolder = context.isJoint || isJointAnswers(previous) || definition.fields.some((field) => field.name === "holder2.forenames");
  for (const field of definition.fields) {
    if (field.holder === 2 && !includeSecondHolder) continue;
    const key = field.name;
    const lower = `${key} ${field.label}`.toLowerCase();
    let value;
    if (field.options?.length) value = choose(field.options);
    else if (field.type === "checkbox") value = field.mustBeTrue ? true : Boolean(integer(2));
    else if (field.type === "country") value = choose(countries);
    else if (field.type === "email") value = `example.${nonce}.${integer(1000)}@example.test`;
    else if (field.type === "tel") value = `+447700900${String(integer(1000)).padStart(3, "0")}`;
    else if (field.type === "date") {
      const date = new Date();
      if (key.endsWith(".dob")) date.setFullYear(date.getFullYear() - 21 - integer(50), integer(12), 1 + integer(27));
      else if (lower.includes("independence")) date.setFullYear(date.getFullYear() + 1 + integer(12), integer(12), 1 + integer(27));
      value = dateString(date);
    } else if (field.type === "money" || /networth|proposedvalue/.test(lower)) value = `${integer(900000)} GBP`;
    else if (/forenames/.test(lower)) value = choose(names);
    else if (/surname/.test(lower)) value = choose(surnames);
    else if (/\.title$/.test(key)) value = choose(["Mr", "Ms", "Mrs", "Dr"]);
    else if (/nationality\d/.test(key)) value = choose(countries);
    else if (/postcode/.test(lower)) value = `SW${1 + integer(9)} ${1 + integer(9)}${choose(["AA", "BD", "EH", "FG"] )}`;
    else if (/nino|\.nci\d$/.test(key)) value = `AB${100000 + integer(900000)}C`;
    else if (/domicile/.test(lower)) value = choose(countries);
    else if (/address/.test(lower)) value = `${10 + integer(900)} Example Avenue, Example Town ${nonce.slice(0, 4)}`;
    else if (/signature\./.test(key)) value = people[key.includes("holder2") ? 1 : 0];
    else if (/name/.test(lower)) value = `${choose(names)} ${choose(surnames)}`;
    else if (/company|entity/.test(lower)) value = `Example Services ${nonce.toUpperCase()}`;
    else value = `Example ${field.label.toLowerCase()} — reference ${nonce}.`;
    answers[key] = value;
  }
  // A nationality must have one primary marker, never two independently random ticks.
  for (const holder of [1, 2]) {
    if (`holder${holder}.nci.primary1` in answers) {
      const primary = 1 + integer(2);
      answers[`holder${holder}.nci.primary1`] = primary === 1;
      answers[`holder${holder}.nci.primary2`] = primary === 2;
    }
  }
  // Even a short radio-only subsection changes across consecutive clicks.
  if (definition.fields.length && definition.fields.every((field) => answers[field.name] === previous[field.name])) {
    const field = definition.fields.find((entry) => entry.options?.length > 1);
    if (field) answers[field.name] = field.options[(field.options.indexOf(answers[field.name]) + 1) % field.options.length];
    else {
      const checkbox = definition.fields.find((entry) => entry.type === "checkbox" && !entry.mustBeTrue);
      if (checkbox) answers[checkbox.name] = !answers[checkbox.name];
    }
  }
  return answers;
}
