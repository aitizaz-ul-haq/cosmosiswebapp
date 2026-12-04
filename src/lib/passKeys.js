import bcrypt from "bcrypt";

export const DEFAULT_PASS_KEY = "0000";
export const PASS_KEY_LENGTH = 4;
export const PASS_KEY_MAX_FAILURES = 5;
export const PASS_KEY_LOCK_MS = 5 * 60 * 1000;

// "information" = Pass Key 1 (Submissions / Submitted Information),
// "documents" = Pass Key 2 (Submitted Documents).
export const PASS_KEY_SECTIONS = {
  information: { number: 1, label: "Submitted Information", roles: ["rm", "supervisor"] },
  documents: { number: 2, label: "Submitted Documents", roles: ["rm", "supervisor"] },
};

export const sectionsForRole = (role) =>
  Object.keys(PASS_KEY_SECTIONS).filter((section) => PASS_KEY_SECTIONS[section].roles.includes(role));

export const isPassKeySection = (value) =>
  typeof value === "string" && Object.hasOwn(PASS_KEY_SECTIONS, value);

export const isPassKeyFormat = (value) =>
  typeof value === "string" && new RegExp(`^\\d{${PASS_KEY_LENGTH}}$`).test(value);

// A missing hash means the account still uses the default pass key.
export const isDefaultPassKey = (user, section) => !user?.passKeyHashes?.[section];

export async function matchesPassKey(user, section, passKey) {
  const hash = user?.passKeyHashes?.[section];
  return hash ? bcrypt.compare(passKey, hash) : passKey === DEFAULT_PASS_KEY;
}

export const hashPassKey = (passKey) => bcrypt.hash(passKey, 10);

export function passKeyStatus(user) {
  return Object.fromEntries(
    sectionsForRole(user?.role).map((section) => [section, { isDefault: isDefaultPassKey(user, section) }])
  );
}
