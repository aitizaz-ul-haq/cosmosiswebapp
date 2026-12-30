import base from "./translations/base.json";
import part1 from "./translations/part1.json";
import part2 from "./translations/part2.json";
import part3a from "./translations/part3a.json";
import part3b from "./translations/part3b.json";
import supplement1 from "./translations/supplement1.json";
import supplement2 from "./translations/supplement2.json";
import supplement3 from "./translations/supplement3.json";
import rootextras from "./translations/rootextras.json";
import passkeys from "./translations/passkeys.json";
import securitysections from "./translations/securitysections.json";
import appearance from "./translations/appearance.json";
import userguide from "./translations/userguide.json";
import sidebargroups from "./translations/sidebargroups.json";
import supervisordashboard from "./translations/supervisordashboard.json";
import rmguide from "./translations/rmguide.json";
import clientreports from "./translations/clientreports.json";
import teamassessments from "./translations/teamassessments.json";
import clientguide from "./translations/clientguide.json";
import clienthelp from "./translations/clienthelp.json";
import companystorage from "./translations/companystorage.json";
import onboardingpersistence from "./translations/onboardingpersistence.json";
import verification from "./translations/verification.json";
import companylogo from "./translations/companylogo.json";
import workflowstages from "./translations/workflowstages.json";
import clientstatus from "./translations/clientstatus.json";
import onboardingreports from "./translations/onboardingreports.json";
import imaccess from "./translations/imaccess.json";
import documentreader from "./translations/documentreader.json";
import internalnotifications from "./translations/internalnotifications.json";
import dashboardreaders from "./translations/dashboardreaders.json";

export const TRANSLATION_LANGUAGES = ["de", "fr", "es", "it", "pl", "nl", "pt", "sv", "tr"];
export const UI_CATALOG = { ...base, ...part1, ...part2, ...part3a, ...part3b, ...supplement1, ...supplement2, ...supplement3, ...rootextras, ...passkeys, ...appearance, ...userguide, ...sidebargroups, ...supervisordashboard, ...rmguide, ...securitysections, ...clientreports, ...teamassessments, ...clientguide, ...clienthelp, ...companystorage, ...onboardingpersistence, ...verification, ...companylogo, ...workflowstages, ...clientstatus, ...onboardingreports, ...imaccess, ...documentreader, ...internalnotifications, ...dashboardreaders };

const normalize = (text) => text.replace(/\s+/g, " ").trim();
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const interpolate = (text, values) => text.replace(/\{(\w+)\}/g, (token, key) => own(values, key) ? String(values[key] ?? "") : token);

// This function is used only at explicit UI display boundaries. Data stays in English.
export function translate(text, language = "en", values = {}) {
  if (typeof text !== "string") return text;
  const key = normalize(text);
  const index = TRANSLATION_LANGUAGES.indexOf(language);
  const translated = index >= 0 && own(UI_CATALOG, key) ? UI_CATALOG[key][index] : undefined;
  const leading = text.match(/^\s*/)?.[0] || "";
  const trailing = text.match(/\s*$/)?.[0] || "";
  if (!key) return text;
  return leading + interpolate(translated || key, values) + trailing;
}

const reverseCatalogs = new Map();

// Click-audit fallback labels must remain English even when their UI is localized.
export function englishUiText(text, language = "en") {
  if (typeof text !== "string" || language === "en") return text;
  const index = TRANSLATION_LANGUAGES.indexOf(language);
  if (index < 0) return text;
  if (!reverseCatalogs.has(language)) {
    reverseCatalogs.set(language, new Map(Object.entries(UI_CATALOG).map(([source, translations]) => [normalize(translations[index]), source])));
  }
  return reverseCatalogs.get(language).get(normalize(text)) || text;
}
